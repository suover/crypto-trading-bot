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
import org.springframework.stereotype.Repository;

@Repository
public class AccountActivityReadRepository {
    private static final QAccountActivityRecord A = QAccountActivityRecord.accountActivityRecord;
    private final JPAQueryFactory query;
    public AccountActivityReadRepository(JPAQueryFactory query) { this.query = query; }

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
