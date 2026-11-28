package io.github.suover.cryptotradingbot.operations.service;

import com.querydsl.jpa.impl.JPAQueryFactory;
import io.github.suover.cryptotradingbot.global.security.CurrentTradingScope;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisResponses.Scope;
import io.github.suover.cryptotradingbot.tradeanalysis.entity.QAnalysisRecord;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class AnalysisRunHistoryService {
    private static final QAnalysisRecord RUN = QAnalysisRecord.analysisRecord;
    private static final int RECENT_RUNS = 20;
    private static final List<String> STAGES = List.of(
            "ACCOUNT_SNAPSHOT", "MARKET_UNIVERSE", "PORTFOLIO_VALUATION", "AI_RECOMMENDATION");

    public record StageRecord(String id, String stage, String status, Instant startedAt, Instant finishedAt) {}
    public record Run(String pipelineRunId, Instant firstStartedAt, List<StageRecord> records) {}
    public record History(Scope scope, List<Run> items, Instant generatedAt) {}

    private final CurrentTradingScope tradingScope;
    private final JPAQueryFactory query;
    private final Clock clock;

    public AnalysisRunHistoryService(CurrentTradingScope tradingScope, JPAQueryFactory query, Clock clock) {
        this.tradingScope = tradingScope;
        this.query = query;
        this.clock = clock;
    }

    public History recent() {
        var scope = tradingScope.resolve();
        var owned = RUN.userId.eq(scope.tradingUserId()).and(RUN.runType.in(STAGES))
                .and(RUN.pipelineRunId.isNotNull()).and(RUN.pipelineRunId.ne(""));
        var firstStart = RUN.startedAt.min();
        var latest = query.select(RUN.pipelineRunId, firstStart).from(RUN).where(owned)
                .groupBy(RUN.pipelineRunId).orderBy(firstStart.desc(), RUN.pipelineRunId.asc())
                .limit(RECENT_RUNS).fetch();
        var runs = new LinkedHashMap<String, Run>();
        for (var row : latest) {
            String pipeline = row.get(RUN.pipelineRunId);
            runs.put(pipeline, new Run(pipeline, row.get(firstStart), new ArrayList<>()));
        }
        // Limit pipelines before fetching their records so a page cannot truncate a stage or retry.
        if (!runs.isEmpty()) {
            var records = query.selectFrom(RUN).where(owned, RUN.pipelineRunId.in(runs.keySet()))
                    .orderBy(RUN.startedAt.asc(), RUN.id.asc()).fetch();
            for (var row : records) {
                runs.get(row.getPipelineRunId()).records().add(new StageRecord(row.getId().toString(),
                        row.getRunType(), row.getStatus(), row.getStartedAt(), row.getFinishedAt()));
            }
        }
        return new History(new Scope(Long.toString(scope.tradingUserId()), scope.exchange(), scope.quoteAsset()),
                List.copyOf(runs.values()), clock.instant());
    }
}
