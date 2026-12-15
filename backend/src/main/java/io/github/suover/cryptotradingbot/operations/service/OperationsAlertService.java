package io.github.suover.cryptotradingbot.operations.service;

import com.querydsl.core.types.Projections;
import com.querydsl.jpa.impl.JPAQueryFactory;
import io.github.suover.cryptotradingbot.global.security.CurrentTradingScope;
import io.github.suover.cryptotradingbot.operations.entity.QOperationalAlertRecord;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisQuery.Pagination;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisResponses.Page;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisResponses.Scope;
import java.time.Clock;
import java.time.Instant;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class OperationsAlertService {
    private static final QOperationalAlertRecord ALERT = QOperationalAlertRecord.operationalAlertRecord;
    public record Alert(String id, String alertType, String severity, String message,
                        String deliveryStatus, Instant sentAt, Instant resolvedAt, Instant createdAt) {}

    private final CurrentTradingScope tradingScope;
    private final JPAQueryFactory query;
    private final Clock clock;

    public OperationsAlertService(CurrentTradingScope tradingScope, JPAQueryFactory query, Clock clock) {
        this.tradingScope = tradingScope;
        this.query = query;
        this.clock = clock;
    }

    public Page<Alert> alerts(Pagination pagination) {
        var scope = tradingScope.resolve();
        // Alerts are user-scoped. Some events have no owner and must stay outside this feed.
        var owned = ALERT.userId.eq(scope.tradingUserId());
        var items = query.select(Projections.constructor(Alert.class, ALERT.id.stringValue(),
                        ALERT.alertType, ALERT.severity, ALERT.safeMessage, ALERT.deliveryStatus,
                        ALERT.sentAt, ALERT.resolvedAt, ALERT.createdAt))
                .from(ALERT).where(owned).orderBy(ALERT.createdAt.desc(), ALERT.id.desc())
                .offset((long) pagination.page() * pagination.size()).limit(pagination.size()).fetch();
        long total = query.select(ALERT.id.count()).from(ALERT).where(owned).fetchOne();
        return new Page<>(new Scope(Long.toString(scope.tradingUserId()), scope.exchange(), scope.quoteAsset()),
                items, pagination.page(), pagination.size(), total, Math.ceilDiv(total, pagination.size()),
                clock.instant());
    }
}
