package io.github.suover.cryptotradingbot.operations.service;

import com.querydsl.jpa.impl.JPAQueryFactory;
import io.github.suover.cryptotradingbot.global.security.CurrentTradingScope;
import io.github.suover.cryptotradingbot.operations.entity.QOperationalAlertRecord;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisQuery.Pagination;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisResponses.Page;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisResponses.Scope;
import io.github.suover.cryptotradingbot.tradeanalysis.repository.AnalysisReadRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.Objects;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class OperationsAlertService {
    private static final QOperationalAlertRecord ALERT = QOperationalAlertRecord.operationalAlertRecord;
    private static final String STALE_LIVE_ORDER = "STALE_LIVE_ORDER";
    public record Alert(String id, String alertType, String severity, String message,
                        String deliveryStatus, Instant sentAt, Instant resolvedAt, Instant createdAt,
                        String linkedOrderId) {}

    private final CurrentTradingScope tradingScope;
    private final JPAQueryFactory query;
    private final AnalysisReadRepository orders;
    private final Clock clock;

    public OperationsAlertService(CurrentTradingScope tradingScope, JPAQueryFactory query,
                                  AnalysisReadRepository orders, Clock clock) {
        this.tradingScope = tradingScope;
        this.query = query;
        this.orders = orders;
        this.clock = clock;
    }

    public Page<Alert> alerts(Pagination pagination) {
        var scope = tradingScope.resolve();
        // Alerts are user-scoped. Some events have no owner and must stay outside this feed.
        var owned = ALERT.userId.eq(scope.tradingUserId());
        var rows = query.select(ALERT.id,
                        ALERT.alertType, ALERT.severity, ALERT.safeMessage, ALERT.deliveryStatus,
                        ALERT.sentAt, ALERT.resolvedAt, ALERT.createdAt, ALERT.orderLogId)
                .from(ALERT).where(owned).orderBy(ALERT.createdAt.desc(), ALERT.id.desc())
                .offset((long) pagination.page() * pagination.size()).limit(pagination.size()).fetch();
        var referencedIds = rows.stream().filter(row -> STALE_LIVE_ORDER.equals(row.get(ALERT.alertType)))
                .map(row -> row.get(ALERT.orderLogId)).filter(Objects::nonNull).distinct().toList();
        var readableIds = Set.copyOf(orders.liveOrderIds(scope, referencedIds));
        var items = rows.stream().map(row -> {
            String type = row.get(ALERT.alertType);
            Long orderId = row.get(ALERT.orderLogId);
            String linkedOrderId = STALE_LIVE_ORDER.equals(type) && orderId != null && readableIds.contains(orderId)
                    ? orderId.toString() : null;
            return new Alert(row.get(ALERT.id).toString(), type, row.get(ALERT.severity), row.get(ALERT.safeMessage),
                    row.get(ALERT.deliveryStatus), row.get(ALERT.sentAt), row.get(ALERT.resolvedAt),
                    row.get(ALERT.createdAt), linkedOrderId);
        }).toList();
        long total = query.select(ALERT.id.count()).from(ALERT).where(owned).fetchOne();
        return new Page<>(new Scope(Long.toString(scope.tradingUserId()), scope.exchange(), scope.quoteAsset()),
                items, pagination.page(), pagination.size(), total, Math.ceilDiv(total, pagination.size()),
                clock.instant());
    }
}
