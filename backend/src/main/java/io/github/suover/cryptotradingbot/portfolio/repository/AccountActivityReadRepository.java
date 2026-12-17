package io.github.suover.cryptotradingbot.portfolio.repository;

import com.querydsl.core.types.dsl.BooleanExpression;
import com.querydsl.jpa.impl.JPAQueryFactory;
import io.github.suover.cryptotradingbot.global.security.CurrentTradingScope.Scope;
import io.github.suover.cryptotradingbot.portfolio.entity.AccountActivityRecord;
import io.github.suover.cryptotradingbot.portfolio.entity.QAccountActivityRecord;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisQuery.Pagination;
import io.github.suover.cryptotradingbot.portfolio.entity.AccountActivitySyncRecord;
import io.github.suover.cryptotradingbot.portfolio.entity.QAccountActivitySyncRecord;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class AccountActivityReadRepository {
    private static final QAccountActivityRecord A = QAccountActivityRecord.accountActivityRecord;
    private final JPAQueryFactory query;
    private final JdbcClient jdbc;
    public AccountActivityReadRepository(JPAQueryFactory query, JdbcClient jdbc) {
        this.query = query;
        this.jdbc = jdbc;
    }

    private record OrderLink(long activityId, long orderId) {}

    private BooleanExpression filter(Scope scope, String type) {
        // Transfers are account-wide and do not carry a trading pair.
        var visible = A.userId.eq(scope.tradingUserId()).and(A.exchange.eq(scope.exchange()))
                .and(A.exchange.eq("UPBIT"))
                .and(A.activityType.in("DEPOSIT", "WITHDRAWAL").or(A.activityType.eq("ORDER")
                        .and(A.market.startsWith(scope.quoteAsset() + "-"))
                        .and(A.market.length().gt(scope.quoteAsset().length() + 1))));
        return type == null ? visible : visible.and(A.activityType.eq(type));
    }

    public List<AccountActivityRecord> activities(Scope scope, String type, Pagination pagination) {
        return query.selectFrom(A).where(filter(scope, type)).orderBy(A.occurredAt.desc(), A.id.desc())
                .offset((long) pagination.page() * pagination.size()).limit(pagination.size()).fetch();
    }

    public Map<Long, Long> linkedLiveOrders(Scope scope, List<Long> activityIds) {
        if (activityIds.isEmpty()) return Map.of();
        // Count all owned LIVE records for this UUID before checking the market and side.
        return jdbc.sql("""
                    SELECT a.id, min(o.id)
                    FROM account_activities a
                    JOIN order_logs o ON o.exchange_order_id = a.exchange_activity_id
                        AND o.user_id = a.user_id AND o.exchange = a.exchange AND o.trading_mode = 'LIVE'
                    WHERE a.id IN (:activityIds) AND a.user_id = :userId AND a.exchange = 'UPBIT'
                        AND a.activity_type = 'ORDER' AND a.origin = 'BOT'
                    GROUP BY a.id
                    HAVING count(*) = 1 AND bool_and(coalesce(o.market = a.market AND o.side = a.side, false))
                    """)
                .param("activityIds", activityIds).param("userId", scope.tradingUserId())
                .query((row, index) -> new OrderLink(row.getLong(1), row.getLong(2))).list().stream()
                .collect(Collectors.toMap(OrderLink::activityId, OrderLink::orderId));
    }

    public List<AccountActivitySyncRecord> syncStates(Scope scope) {
        var state = QAccountActivitySyncRecord.accountActivitySyncRecord;
        return query.selectFrom(state)
                .where(state.userId.eq(scope.tradingUserId()), state.exchange.eq(scope.exchange()),
                        state.exchange.eq("UPBIT"), state.sourceType.in("UPBIT_CLOSED_ORDER", "UPBIT_DEPOSIT", "UPBIT_WITHDRAWAL"))
                .orderBy(state.sourceType.asc()).fetch();
    }

    public long count(Scope scope, String type) {
        return query.select(A.id.count()).from(A).where(filter(scope, type)).fetchOne();
    }
}
