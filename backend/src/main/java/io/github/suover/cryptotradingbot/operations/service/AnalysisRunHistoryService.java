package io.github.suover.cryptotradingbot.operations.service;

import com.querydsl.core.Tuple;
import com.querydsl.core.types.dsl.BooleanExpression;
import com.querydsl.core.types.dsl.DateTimeExpression;
import com.querydsl.core.types.dsl.Expressions;
import com.querydsl.jpa.impl.JPAQuery;
import com.querydsl.jpa.impl.JPAQueryFactory;
import io.github.suover.cryptotradingbot.global.security.CurrentTradingScope;
import io.github.suover.cryptotradingbot.operations.entity.QMarketUniversePolicyRecord;
import io.github.suover.cryptotradingbot.operations.entity.QOperationalAlertRecord;
import io.github.suover.cryptotradingbot.research.entity.QReplaySnapshot;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisResponses.Scope;
import io.github.suover.cryptotradingbot.tradeanalysis.entity.AnalysisRecord;
import io.github.suover.cryptotradingbot.tradeanalysis.entity.QAnalysisRecord;
import io.github.suover.cryptotradingbot.tradeanalysis.entity.QUniverseCandidateRecord;
import io.github.suover.cryptotradingbot.tradeanalysis.repository.AnalysisReadRepository;
import io.github.suover.cryptotradingbot.tradeanalysis.service.AnalysisNotFoundException;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class AnalysisRunHistoryService {
    private static final QAnalysisRecord RUN = QAnalysisRecord.analysisRecord;
    private static final QOperationalAlertRecord ALERT = QOperationalAlertRecord.operationalAlertRecord;
    private static final QMarketUniversePolicyRecord POLICY = QMarketUniversePolicyRecord.marketUniversePolicyRecord;
    private static final QReplaySnapshot REPLAY = QReplaySnapshot.replaySnapshot;
    private static final QUniverseCandidateRecord CANDIDATE = QUniverseCandidateRecord.universeCandidateRecord;
    private static final String MARKET_UNIVERSE = "MARKET_UNIVERSE";
    private static final String PIPELINE_FAILURE = "PIPELINE_FAILURE";
    private static final DateTimeExpression<Instant> FIRST_START = RUN.startedAt.min();
    private static final int PAGE_SIZE = 20;
    private static final List<String> STAGES = List.of(
            "ACCOUNT_SNAPSHOT", MARKET_UNIVERSE, "PORTFOLIO_VALUATION", "AI_RECOMMENDATION");

    public record RecommendationLink(String id, String market, String action) {}
    public record RankingPolicy(String mode, String universeMode, String replaySnapshotId) {}
    public record StageRecord(String id, String stage, String status, Instant startedAt, Instant finishedAt,
                              List<RecommendationLink> recommendations, RankingPolicy rankingPolicy) {}
    public record FailureAlert(String id, String message, Instant createdAt) {}
    public record Run(String pipelineRunId, Instant firstStartedAt, List<StageRecord> records,
                      List<FailureAlert> failureAlerts) {}
    public record History(Scope scope, List<Run> items, Instant generatedAt) {}
    public record AlertHistory(Scope scope, List<Run> items, Instant generatedAt, FailureAlert alert) {}
    public record RunCursor(Instant firstStartedAt, String pipelineRunId) {}
    public record HistoryPage(Scope scope, List<Run> items, Instant generatedAt, RunCursor nextCursor) {}

    private final CurrentTradingScope tradingScope;
    private final JPAQueryFactory query;
    private final AnalysisReadRepository analysis;
    private final Clock clock;

    public AnalysisRunHistoryService(CurrentTradingScope tradingScope, JPAQueryFactory query,
                                     AnalysisReadRepository analysis, Clock clock) {
        this.tradingScope = tradingScope;
        this.query = query;
        this.analysis = analysis;
        this.clock = clock;
    }

    public HistoryPage page(Instant from, Instant toExclusive, RunCursor start) {
        var scope = tradingScope.resolve();
        var starts = firstStarts(scope);
        // Filter the pipeline's original start, then fetch the complete records for the selected IDs.
        if (from != null) starts.having(FIRST_START.goe(from));
        if (toExclusive != null) starts.having(FIRST_START.lt(toExclusive));
        if (start != null) {
            Instant time = start.firstStartedAt();
            starts.having(FIRST_START.lt(time).or(FIRST_START.eq(time).and(RUN.pipelineRunId.goe(start.pipelineRunId()))));
        }
        var rows = starts.orderBy(FIRST_START.desc(), RUN.pipelineRunId.asc()).limit(PAGE_SIZE + 1L).fetch();
        RunCursor next = null;
        if (rows.size() > PAGE_SIZE) {
            var firstOlder = rows.get(PAGE_SIZE);
            next = new RunCursor(firstOlder.get(FIRST_START), firstOlder.get(RUN.pipelineRunId));
        }
        var page = history(scope, rows.subList(0, Math.min(rows.size(), PAGE_SIZE)));
        return new HistoryPage(page.scope(), page.items(), page.generatedAt(), next);
    }

    public Optional<AlertHistory> forFailureAlert(long alertId) {
        var scope = tradingScope.resolve();
        var alert = query.select(ALERT.id, ALERT.pipelineRunId, ALERT.safeMessage, ALERT.createdAt).from(ALERT)
                .where(ALERT.id.eq(alertId), ALERT.userId.eq(scope.tradingUserId()),
                        ALERT.alertType.eq(PIPELINE_FAILURE)).fetchOne();
        if (alert == null) return Optional.empty();
        var history = pipelineHistory(scope, alert.get(ALERT.pipelineRunId));
        return Optional.of(new AlertHistory(history.scope(), history.items(), history.generatedAt(),
                failureAlert(alert)));
    }

    public History forRecommendation(long recommendationId) {
        var scope = tradingScope.resolve();
        var recommendation = analysis.recommendation(scope, recommendationId)
                .orElseThrow(AnalysisNotFoundException::new);
        var attempt = analysis.analysis(scope, recommendation.getAnalysisRunId());
        String pipeline = attempt != null && "AI_RECOMMENDATION".equals(attempt.getRunType())
                ? attempt.getPipelineRunId() : null;
        return pipelineHistory(scope, pipeline);
    }

    private History pipelineHistory(CurrentTradingScope.Scope scope, String pipeline) {
        List<Tuple> starts = pipeline == null || pipeline.isBlank() ? List.of()
                : firstStarts(scope).where(RUN.pipelineRunId.eq(pipeline)).fetch();
        return history(scope, starts);
    }

    private BooleanExpression ownedRuns(CurrentTradingScope.Scope scope) {
        return RUN.userId.eq(scope.tradingUserId()).and(RUN.runType.in(STAGES))
                .and(RUN.pipelineRunId.isNotNull()).and(RUN.pipelineRunId.ne(""));
    }

    private JPAQuery<Tuple> firstStarts(CurrentTradingScope.Scope scope) {
        return query.select(RUN.pipelineRunId, FIRST_START).from(RUN).where(ownedRuns(scope))
                .groupBy(RUN.pipelineRunId);
    }

    private History history(CurrentTradingScope.Scope scope, List<Tuple> starts) {
        var pipelines = starts.stream().map(row -> row.get(RUN.pipelineRunId)).toList();
        var stages = stageRecords(scope, pipelines);
        var failedPipelines = stages.entrySet().stream()
                .filter(entry -> entry.getValue().stream().anyMatch(record -> "FAILED".equals(record.status())))
                .map(Map.Entry::getKey).toList();
        var alerts = failureAlerts(scope, failedPipelines);
        var runs = starts.stream().map(row -> {
            String pipeline = row.get(RUN.pipelineRunId);
            return new Run(pipeline, row.get(FIRST_START), stages.getOrDefault(pipeline, List.of()),
                    alerts.getOrDefault(pipeline, List.of()));
        }).toList();
        return new History(new Scope(Long.toString(scope.tradingUserId()), scope.exchange(), scope.quoteAsset()),
                runs, clock.instant());
    }

    private Map<String, List<StageRecord>> stageRecords(CurrentTradingScope.Scope scope, List<String> pipelines) {
        if (pipelines.isEmpty()) return Map.of();
        // Limit pipelines before fetching their records so a page cannot truncate a stage or retry.
        var records = query.selectFrom(RUN).where(ownedRuns(scope), RUN.pipelineRunId.in(pipelines))
                .orderBy(RUN.startedAt.asc(), RUN.id.asc()).fetch();
        var attemptIds = records.stream().filter(r -> "AI_RECOMMENDATION".equals(r.getRunType()))
                .map(AnalysisRecord::getId).toList();
        var universeAttempts = records.stream().filter(r -> MARKET_UNIVERSE.equals(r.getRunType())).toList();
        var policies = rankingPolicies(scope, universeAttempts);
        var links = new HashMap<Long, List<RecommendationLink>>();
        for (var rec : analysis.recommendationsForAttempts(scope, attemptIds)) {
            links.computeIfAbsent(rec.analysisRunId(), key -> new ArrayList<>())
                    .add(new RecommendationLink(rec.id().toString(), rec.market(), rec.action()));
        }
        var stages = new HashMap<String, List<StageRecord>>();
        for (var row : records) {
            stages.computeIfAbsent(row.getPipelineRunId(), key -> new ArrayList<>())
                    .add(new StageRecord(row.getId().toString(), row.getRunType(), row.getStatus(),
                            row.getStartedAt(), row.getFinishedAt(), links.getOrDefault(row.getId(), List.of()),
                            policies.get(row.getId())));
        }
        return stages;
    }

    private Map<Long, RankingPolicy> rankingPolicies(CurrentTradingScope.Scope scope, List<AnalysisRecord> attempts) {
        if (attempts.isEmpty()) return Map.of();
        var ids = attempts.stream().map(AnalysisRecord::getId).toList();
        var universeMode = Expressions.stringTemplate(
                "cast(function('jsonb_extract_path_text', {0}, 'market_universe', 'mode') as string)",
                REPLAY.policyData);
        var rows = query.select(RUN.id, POLICY.mode, universeMode, REPLAY.id).from(RUN)
                .leftJoin(POLICY).on(POLICY.analysisRunId.eq(RUN.id),
                        POLICY.userId.eq(RUN.userId), POLICY.exchange.eq(scope.exchange()),
                        POLICY.quoteAsset.eq(scope.quoteAsset()))
                .leftJoin(REPLAY).on(REPLAY.analysisRunId.eq(RUN.id),
                        REPLAY.userId.eq(RUN.userId), REPLAY.exchange.eq(scope.exchange()),
                        REPLAY.quoteAsset.eq(scope.quoteAsset()),
                        POLICY.analysisRunId.isNull().or(REPLAY.policySignature.eq(POLICY.effectivePolicySignature)))
                .where(RUN.userId.eq(scope.tradingUserId()), RUN.runType.eq(MARKET_UNIVERSE), RUN.id.in(ids))
                .fetch();
        var policies = new HashMap<Long, RankingPolicy>();
        for (var row : rows) {
            String selected = row.get(POLICY.mode);
            Long snapshot = row.get(REPLAY.id);
            if (selected == null && snapshot == null) continue;
            String mode = row.get(universeMode);
            if (!"STATIC".equals(mode) && !"DYNAMIC".equals(mode)) mode = null;
            policies.put(row.get(RUN.id),
                    new RankingPolicy(selected, mode, snapshot == null ? null : snapshot.toString()));
        }
        var withoutMode = attempts.stream().filter(run -> "SUCCESS".equals(run.getStatus())).map(AnalysisRecord::getId)
                .filter(id -> !policies.containsKey(id) || policies.get(id).universeMode() == null).toList();
        if (!withoutMode.isEmpty()) {
            // Replay is optional. A completed attempt can still have explicit selection sources.
            var source = CANDIDATE.selectionSource.min();
            var candidates = query.select(CANDIDATE.analysisRunId, source).from(CANDIDATE)
                    .where(CANDIDATE.analysisRunId.in(withoutMode), CANDIDATE.userId.eq(scope.tradingUserId()),
                            CANDIDATE.exchange.eq(scope.exchange()), CANDIDATE.quoteAsset.eq(scope.quoteAsset()),
                            CANDIDATE.selectionSource.in("STATIC", "RANKED"))
                    .groupBy(CANDIDATE.analysisRunId).having(source.eq(CANDIDATE.selectionSource.max()))
                    .fetch();
            for (var row : candidates) {
                Long id = row.get(CANDIDATE.analysisRunId);
                RankingPolicy policy = policies.get(id);
                String mode = "STATIC".equals(row.get(source)) ? "STATIC" : "DYNAMIC";
                policies.put(id, new RankingPolicy(policy == null ? null : policy.mode(), mode,
                        policy == null ? null : policy.replaySnapshotId()));
            }
        }
        return policies;
    }

    private Map<String, List<FailureAlert>> failureAlerts(CurrentTradingScope.Scope scope, List<String> pipelines) {
        if (pipelines.isEmpty()) return Map.of();
        var rows = query.select(ALERT.pipelineRunId, ALERT.id, ALERT.safeMessage, ALERT.createdAt)
                .from(ALERT).where(ALERT.userId.eq(scope.tradingUserId()), ALERT.alertType.eq(PIPELINE_FAILURE),
                        ALERT.pipelineRunId.in(pipelines))
                .orderBy(ALERT.createdAt.desc(), ALERT.id.desc()).fetch();
        var alerts = new HashMap<String, List<FailureAlert>>();
        for (var row : rows) {
            alerts.computeIfAbsent(row.get(ALERT.pipelineRunId), key -> new ArrayList<>())
                    .add(failureAlert(row));
        }
        return alerts;
    }

    private static FailureAlert failureAlert(Tuple row) {
        return new FailureAlert(row.get(ALERT.id).toString(), row.get(ALERT.safeMessage), row.get(ALERT.createdAt));
    }
}
