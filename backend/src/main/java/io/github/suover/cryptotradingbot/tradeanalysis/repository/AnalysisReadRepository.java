package io.github.suover.cryptotradingbot.tradeanalysis.repository;

import com.querydsl.core.BooleanBuilder;
import com.querydsl.core.types.Expression;
import com.querydsl.core.types.Projections;
import com.querydsl.jpa.impl.JPAQuery;
import com.querydsl.jpa.impl.JPAQueryFactory;
import io.github.suover.cryptotradingbot.global.security.CurrentTradingScope.Scope;
import io.github.suover.cryptotradingbot.portfolio.entity.QSellRealizationRecord;
import io.github.suover.cryptotradingbot.portfolio.entity.SellRealizationRecord;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisQuery;
import io.github.suover.cryptotradingbot.tradeanalysis.entity.*;
import java.util.List;
import java.util.Optional;
import org.springframework.stereotype.Repository;

@Repository
public class AnalysisReadRepository {
    private static final QRecommendationRecord R = QRecommendationRecord.recommendationRecord;
    private static final QAnalysisRecord A = QAnalysisRecord.analysisRecord;
    private static final QUniverseCandidateRecord C = QUniverseCandidateRecord.universeCandidateRecord;
    private static final QAnalysisRecord U = new QAnalysisRecord("universeRun");
    private static final QApprovalRecord P = QApprovalRecord.approvalRecord;
    private static final QExecutionAttemptRecord T = QExecutionAttemptRecord.executionAttemptRecord;
    private static final QOrderRecord O = QOrderRecord.orderRecord;
    private static final QSellRealizationRecord S = QSellRealizationRecord.sellRealizationRecord;
    public record RealizedSell(SellRealizationRecord realization, OrderRecord order) {}
    public static final int MAX_RELATED_RECORDS = 1000;
    private final JPAQueryFactory query;
    public AnalysisReadRepository(JPAQueryFactory query) {
        this.query = query;
    }
    private BooleanBuilder owned(Scope scope) {
        return new BooleanBuilder(R.userId.eq(scope.tradingUserId())).and(A.userId.eq(R.userId))
                .and(R.exchange.eq(scope.exchange())).and(R.exchange.eq("UPBIT"))
                .and(R.market.startsWith(scope.quoteAsset() + "-"))
                .and(R.market.length().gt(scope.quoteAsset().length() + 1));
    }
    private BooleanBuilder filter(Scope scope, AnalysisQuery.Search f) {
        var where = owned(scope);
        if (f.from() != null) where.and(R.createdAt.goe(f.from()));
        if (f.to() != null) where.and(R.createdAt.loe(f.to()));
        if (f.market() != null) where.and(R.market.eq(f.market()));
        if (f.action() != null) where.and(R.action.eq(f.action()));
        return where;
    }
    public List<RecommendationRecord> recommendations(Scope scope, AnalysisQuery.Search f) {
        return query.select(R).from(R).join(A).on(R.analysisRunId.eq(A.id)).where(filter(scope, f))
                .orderBy(R.createdAt.desc(), R.id.desc()).offset((long) f.page() * f.size()).limit(f.size()).fetch();
    }
    public long count(Scope scope, AnalysisQuery.Search f) {
        return query.select(R.id.count()).from(R).join(A).on(R.analysisRunId.eq(A.id)).where(filter(scope, f)).fetchOne();
    }
    public Optional<RecommendationRecord> recommendation(Scope scope, long id) {
        return Optional.ofNullable(query.select(R).from(R).join(A).on(R.analysisRunId.eq(A.id))
                .where(owned(scope), R.id.eq(id)).fetchOne());
    }
    public record RunRecommendation(Long analysisRunId, Long id, String market, String action) {}

    public List<RunRecommendation> recommendationsForAttempts(Scope scope, List<Long> attemptIds) {
        if (attemptIds.isEmpty()) return List.of();
        return query.select(Projections.constructor(RunRecommendation.class, R.analysisRunId, R.id, R.market, R.action))
                .from(R).join(A).on(R.analysisRunId.eq(A.id))
                .where(owned(scope), A.runType.eq("AI_RECOMMENDATION"), A.id.in(attemptIds))
                .orderBy(R.id.asc()).fetch();
    }
    public List<OutcomeRecord> outcomes(Scope scope, RecommendationRecord recommendation) {
        var o = QOutcomeRecord.outcomeRecord;
        return query.selectFrom(o).where(o.recommendationId.eq(recommendation.getId()),
                        o.userId.eq(scope.tradingUserId()), o.exchange.eq(scope.exchange()),
                        o.market.eq(recommendation.getMarket()), o.horizonMinutes.in(AnalysisQuery.OUTCOME_HORIZONS))
                .orderBy(o.horizonMinutes.asc()).fetch();
    }
    public AnalysisRecord analysis(Scope scope, long id) {
        return query.selectFrom(A).where(A.id.eq(id), A.userId.eq(scope.tradingUserId())).fetchOne();
    }
    public Optional<UniverseCandidateRecord> selectedCandidate(Scope scope, RecommendationRecord r, AnalysisRecord a) {
        if (r.getUniverseCandidateId() == null || a.getPipelineRunId() == null || a.getPipelineRunId().isBlank())
            return Optional.empty();
        return Optional.ofNullable(query.select(C).from(C).join(U).on(C.analysisRunId.eq(U.id))
                .where(C.id.eq(r.getUniverseCandidateId()), C.userId.eq(scope.tradingUserId()),
                        U.userId.eq(C.userId), C.exchange.eq(scope.exchange()), C.quoteAsset.eq(scope.quoteAsset()),
                        C.market.eq(r.getMarket()), U.pipelineRunId.eq(a.getPipelineRunId()),
                        U.runType.eq("MARKET_UNIVERSE"), U.status.eq("SUCCESS")).fetchOne());
    }
    private BooleanBuilder universeScope(Scope scope, long runId) {
        return new BooleanBuilder(C.analysisRunId.eq(runId)).and(C.userId.eq(scope.tradingUserId()))
                .and(U.userId.eq(C.userId)).and(U.runType.eq("MARKET_UNIVERSE")).and(U.status.eq("SUCCESS"))
                .and(C.exchange.eq(scope.exchange())).and(C.quoteAsset.eq(scope.quoteAsset()))
                .and(C.market.startsWith(scope.quoteAsset() + "-"))
                .and(C.market.length().gt(scope.quoteAsset().length() + 1));
    }
    public List<UniverseCandidateRecord> candidates(Scope scope, long runId, AnalysisQuery.Pagination f) {
        return query.select(C).from(C).join(U).on(C.analysisRunId.eq(U.id)).where(universeScope(scope, runId))
                .orderBy(C.rank.asc().nullsLast(), C.id.asc()).offset((long) f.page() * f.size()).limit(f.size()).fetch();
    }
    public long candidateCount(Scope scope, long runId) {
        return query.select(C.id.count()).from(C).join(U).on(C.analysisRunId.eq(U.id))
                .where(universeScope(scope, runId)).fetchOne();
    }
    public List<ApprovalRecord> approvals(Scope scope, long recommendationId) {
        return bounded(query.select(P).from(P).join(R).on(P.recommendationId.eq(R.id))
                .join(A).on(R.analysisRunId.eq(A.id))
                .where(owned(scope), R.id.eq(recommendationId), P.userId.eq(R.userId))
                .orderBy(P.createdAt.asc(), P.id.asc()).limit(MAX_RELATED_RECORDS + 1L).fetch());
    }
    public Optional<OrderRecord> order(Scope scope, long recommendationId) {
        return Optional.ofNullable(ownedOrders(scope, O).where(R.id.eq(recommendationId)).fetchOne());
    }
    // The recommendation detail and portfolio history must agree on order ownership,
    // including legacy orders with no approval and records with inconsistent foreign keys.
    private <T> JPAQuery<T> ownedOrders(Scope scope, Expression<T> projection) {
        return query.select(projection).from(O).join(R).on(O.recommendationId.eq(R.id))
                .join(A).on(R.analysisRunId.eq(A.id))
                .leftJoin(P).on(O.approvalRequestId.eq(P.id))
                .where(owned(scope), O.userId.eq(R.userId),
                        O.exchange.eq(R.exchange), O.market.eq(R.market),
                        O.approvalRequestId.isNull().or(P.recommendationId.eq(R.id).and(P.userId.eq(R.userId))));
    }
    public List<OrderRecord> orders(Scope scope, AnalysisQuery.Pagination page) {
        return ownedOrders(scope, O).orderBy(O.createdAt.desc(), O.id.desc())
                .offset((long) page.page() * page.size()).limit(page.size()).fetch();
    }
    public Optional<OrderRecord> orderById(Scope scope, long orderId) {
        return Optional.ofNullable(ownedOrders(scope, O).where(O.id.eq(orderId)).fetchOne());
    }
    public long orderCount(Scope scope) {
        return ownedOrders(scope, O.id.count()).fetchOne();
    }
    public boolean containsOrder(Scope scope, long orderId) {
        return ownedOrders(scope, O.id).where(O.id.eq(orderId)).fetchOne() != null;
    }
    public List<Long> liveOrderIds(Scope scope, List<Long> orderIds) {
        if (orderIds.isEmpty()) return List.of();
        return ownedOrders(scope, O.id).where(O.id.in(orderIds), O.tradingMode.eq("LIVE")).fetch();
    }
    private <T> JPAQuery<T> ownedRealizedSells(Scope scope, Expression<T> projection) {
        return ownedOrders(scope, projection).join(S).on(S.sourceSellOrderLogId.eq(O.id))
                .where(S.userId.eq(O.userId), S.exchange.eq(O.exchange), S.market.eq(O.market),
                        S.attributionMethod.eq("BOT_FIFO"), O.tradingMode.eq("LIVE"), O.side.eq("SELL"),
                        O.status.in("LIVE_DONE", "LIVE_EXECUTED_CANCELLED"));
    }
    public List<RealizedSell> realizedSells(Scope scope, AnalysisQuery.Pagination page) {
        return realizedSellRows(scope)
                .orderBy(O.createdAt.desc(), O.id.desc())
                .offset((long) page.page() * page.size()).limit(page.size()).fetch();
    }
    public Optional<RealizedSell> realizedSellByOrderId(Scope scope, long orderId) {
        return Optional.ofNullable(realizedSellRows(scope).where(O.id.eq(orderId)).fetchOne());
    }
    private JPAQuery<RealizedSell> realizedSellRows(Scope scope) {
        return ownedRealizedSells(scope, Projections.constructor(RealizedSell.class, S, O));
    }
    public long realizedSellCount(Scope scope) {
        return ownedRealizedSells(scope, S.id.count()).fetchOne();
    }
    public List<ExecutionAttemptRecord> attempts(Scope scope, long recommendationId) {
        return bounded(query.select(T).from(T).join(R).on(T.recommendationId.eq(R.id))
                .join(A).on(R.analysisRunId.eq(A.id)).join(P).on(T.approvalRequestId.eq(P.id))
                .leftJoin(O).on(T.orderLogId.eq(O.id))
                .where(owned(scope), R.id.eq(recommendationId), T.userId.eq(R.userId),
                        P.userId.eq(R.userId), P.recommendationId.eq(R.id),
                        T.orderLogId.isNull().or(O.recommendationId.eq(R.id).and(O.userId.eq(R.userId))
                                .and(O.exchange.eq(R.exchange)).and(O.market.eq(R.market))
                                .and(O.tradingMode.eq(T.tradingMode)).and(O.approvalRequestId.eq(P.id))))
                .orderBy(T.attemptedAt.asc(), T.id.asc()).limit(MAX_RELATED_RECORDS + 1L).fetch());
    }
    private static <T> List<T> bounded(List<T> records) {
        if (records.size() > MAX_RELATED_RECORDS) throw new IllegalStateException("Related read bound exceeded");
        return records;
    }
}
