package io.github.suover.cryptotradingbot.portfolio.service;

import io.github.suover.cryptotradingbot.global.security.CurrentTradingScope;
import io.github.suover.cryptotradingbot.portfolio.entity.OrderFillRecord;
import io.github.suover.cryptotradingbot.portfolio.repository.OrderFillReadRepository;
import io.github.suover.cryptotradingbot.portfolio.repository.FifoMatchReadRepository;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisQuery.Pagination;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisResponses.*;
import io.github.suover.cryptotradingbot.tradeanalysis.repository.AnalysisReadRepository;
import io.github.suover.cryptotradingbot.portfolio.entity.AccountActivityRecord;
import io.github.suover.cryptotradingbot.portfolio.entity.AccountActivitySyncRecord;
import io.github.suover.cryptotradingbot.portfolio.repository.AccountActivityReadRepository;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class PortfolioHistoryService {
    public record Fill(String id, String price, String quantity, String fundsKrw, Instant recordedAt) {
        static Fill from(OrderFillRecord fill) {
            return new Fill(fill.getId().toString(), fill.getPrice().toPlainString(),
                    fill.getVolume().toPlainString(), fill.getFundsKrw().toPlainString(), fill.getRecordedAt());
        }
    }
    public record FillsPage(Scope scope, String orderId, List<Fill> items, int page, int size,
                            long totalElements, long totalPages, Instant generatedAt) {}
    public record FifoMatch(String id, Instant buyRecordedAt, String matchedQuantity, String buyCostBasisKrw,
                            String sellNetProceedsKrw, String sellFeeKrw, String realizedPnlKrw) {
        static FifoMatch from(FifoMatchReadRepository.Match row) {
            return new FifoMatch(row.buyOrderId().toString(), row.buyRecordedAt(), decimal(row.matchedQuantity()),
                    decimal(row.buyCostBasisKrw()), decimal(row.sellNetProceedsKrw()), decimal(row.sellFeeKrw()),
                    decimal(row.realizedPnlKrw()));
        }
    }
    public record FifoMatchesPage(Scope scope, RealizedSell sell, List<FifoMatch> items, int page, int size,
                                  long totalElements, long totalPages, Instant generatedAt) {}
    public record RealizedSell(String id, Order order, String status, String soldQuantity, String matchedQuantity,
                               String unmatchedQuantity, String recognizedNetProceedsKrw, String recognizedSellFeeKrw,
                               String recognizedCostBasisKrw, String recognizedRealizedPnlKrw) {
        static RealizedSell from(AnalysisReadRepository.RealizedSell result) {
            var row = result.realization();
            var order = Order.from(result.order());
            return new RealizedSell(order.id(), order, row.getStatus(), row.getSoldQuantity().toPlainString(),
                    row.getMatchedQuantity().toPlainString(), row.getUnmatchedQuantity().toPlainString(),
                    decimal(row.getRecognizedNetProceedsKrw()), decimal(row.getRecognizedSellFeeKrw()),
                    decimal(row.getRecognizedCostBasisKrw()), decimal(row.getRecognizedRealizedPnlKrw()));
        }

    }

    private static String decimal(BigDecimal value) {
        return value == null ? null : value.toPlainString();
    }

    public record Activity(String id, String activityType, String origin, String market, String currency,
                           String side, String state, String transferAmount, String executedQuantity,
                           String executedFundsKrw, Instant occurredAt, Instant completedAt, String linkedOrderId) {
        static Activity from(AccountActivityRecord r, Long linkedOrderId) {
            return new Activity(r.getId().toString(), r.getActivityType(), r.getOrigin(), r.getMarket(),
                    r.getCurrency(), r.getSide(), r.getState(), "ORDER".equals(r.getActivityType()) ? null : decimal(r.getAmount()),
                    decimal(r.getExecutedQuantity()), decimal(r.getExecutedFundsKrw()), r.getOccurredAt(), r.getCompletedAt(),
                    linkedOrderId == null ? null : linkedOrderId.toString());
        }
    }

    public enum SyncFailureReason {
        TIMEOUT, CONNECTION_FAILED, INVALID_UPBIT_RESPONSE, INVALID_ACTIVITY_DATA, INCOMPLETE_COVERAGE, UPBIT_HTTP_ERROR;

        static SyncFailureReason fromStoredCode(String code) {
            if (code == null) return null;
            return switch (code) {
                case "ReadTimeout", "ConnectTimeout" -> TIMEOUT;
                case "ConnectError" -> CONNECTION_FAILED;
                case "InvalidResponse" -> INVALID_UPBIT_RESPONSE;
                case "AccountActivityNormalizationError" -> INVALID_ACTIVITY_DATA;
                case "AccountActivityCoverageError" -> INCOMPLETE_COVERAGE;
                case "HTTPStatusError" -> UPBIT_HTTP_ERROR;
                default -> null;
            };
        }
    }

    public record SyncState(String sourceType, String status, Instant lastAttemptAt, Instant lastSuccessAt,
                            SyncFailureReason failureReason) {
        static SyncState from(AccountActivitySyncRecord row) {
            var status = row.getSyncStatus();
            var reason = "FAILED".equals(status) ? SyncFailureReason.fromStoredCode(row.getLastSafeErrorCode()) : null;
            return new SyncState(row.getSourceType(), status, row.getLastAttemptAt(), row.getLastSuccessAt(), reason);
        }
    }
    public record ActivitySyncStatus(Scope scope, List<SyncState> items, Instant generatedAt) {}

    private final CurrentTradingScope tradingScope;
    private final AnalysisReadRepository orders;
    private final OrderFillReadRepository fills;
    private final FifoMatchReadRepository fifo;
    private final AccountActivityReadRepository activities;
    private final Clock clock;

    public PortfolioHistoryService(CurrentTradingScope tradingScope, AnalysisReadRepository orders,
                                  OrderFillReadRepository fills, AccountActivityReadRepository activities,
                                  FifoMatchReadRepository fifo, Clock clock) {
        this.activities = activities;
        this.tradingScope = tradingScope;
        this.orders = orders;
        this.fills = fills;
        this.fifo = fifo;
        this.clock = clock;
    }

    public ActivitySyncStatus activitySyncStatus() {
        var scope = tradingScope.resolve();
        var items = activities.syncStates(scope).stream()
                .map(SyncState::from)
                .toList();
        return new ActivitySyncStatus(responseScope(scope), items, clock.instant());
    }

    public Page<Activity> activities(String type, Pagination pagination) {
        var scope = tradingScope.resolve();
        var records = activities.activities(scope, type, pagination);
        var links = activities.linkedLiveOrders(scope, records.stream()
                .filter(r -> "ORDER".equals(r.getActivityType()) && "BOT".equals(r.getOrigin()))
                .map(AccountActivityRecord::getId).toList());
        var readableIds = Set.copyOf(orders.liveOrderIds(scope, List.copyOf(links.values())));
        var rows = records.stream().map(r -> {
            Long orderId = links.get(r.getId());
            return Activity.from(r, orderId != null && readableIds.contains(orderId) ? orderId : null);
        }).toList();
        long total = activities.count(scope, type);
        return new Page<>(responseScope(scope), rows, pagination.page(), pagination.size(), total,
                Math.ceilDiv(total, pagination.size()), clock.instant());
    }

    public Page<Order> orders(Pagination pagination) {
        var scope = tradingScope.resolve();
        var rows = orders.orders(scope, pagination).stream().map(Order::from).toList();
        long total = orders.orderCount(scope);
        return new Page<>(responseScope(scope), rows, pagination.page(), pagination.size(), total,
                Math.ceilDiv(total, pagination.size()), clock.instant());
    }

    public Page<Order> orderById(long orderId) {
        var scope = tradingScope.resolve();
        var order = orders.orderById(scope, orderId).orElseThrow(OrderNotFoundException::new);
        return singleItem(scope, Order.from(order));
    }

    private static boolean supportsRealizedSells(CurrentTradingScope.Scope scope) {
        return scope.exchange().equals("UPBIT") && scope.quoteAsset().equals("KRW");
    }

    public Page<RealizedSell> realizedSells(Pagination pagination) {
        var scope = tradingScope.resolve();
        boolean supported = supportsRealizedSells(scope);
        List<RealizedSell> rows = supported
                ? orders.realizedSells(scope, pagination).stream().map(RealizedSell::from).toList() : List.of();
        long total = supported ? orders.realizedSellCount(scope) : 0;
        return new Page<>(responseScope(scope), rows, pagination.page(), pagination.size(), total,
                Math.ceilDiv(total, pagination.size()), clock.instant());
    }

    public Page<RealizedSell> realizedSellByOrderId(long orderId) {
        var scope = tradingScope.resolve();
        return singleItem(scope, RealizedSell.from(requireRealizedSell(scope, orderId)));
    }

    public FifoMatchesPage fifoMatches(long orderId, Pagination pagination) {
        var scope = tradingScope.resolve();
        var sell = requireRealizedSell(scope, orderId);
        var totals = fifo.totals(sell);
        if (totals.count() > 0 && totals.quantity().compareTo(sell.realization().getMatchedQuantity()) != 0)
            throw new IllegalStateException("Stored FIFO match quantities are inconsistent");
        var items = totals.count() == 0 ? List.<FifoMatch>of()
                : fifo.matches(sell, pagination).stream().map(FifoMatch::from).toList();
        return new FifoMatchesPage(responseScope(scope), RealizedSell.from(sell), items, pagination.page(),
                pagination.size(), totals.count(), Math.ceilDiv(totals.count(), pagination.size()), clock.instant());
    }

    private AnalysisReadRepository.RealizedSell requireRealizedSell(CurrentTradingScope.Scope scope, long orderId) {
        if (!supportsRealizedSells(scope)) throw new OrderNotFoundException();
        return orders.realizedSellByOrderId(scope, orderId).orElseThrow(OrderNotFoundException::new);
    }

    private <T> Page<T> singleItem(CurrentTradingScope.Scope scope, T item) {
        return new Page<>(responseScope(scope), List.of(item), 0, 1, 1, 1, clock.instant());
    }

    public FillsPage fills(long orderId, Pagination pagination) {
        var scope = tradingScope.resolve();
        // Fill rows only carry the parent FK. Verify that parent in this same repeatable-read snapshot.
        if (!orders.containsOrder(scope, orderId)) throw new OrderNotFoundException();
        var rows = fills.fills(orderId, pagination).stream().map(Fill::from).toList();
        long total = fills.count(orderId);
        return new FillsPage(responseScope(scope), Long.toString(orderId), rows, pagination.page(), pagination.size(),
                total, Math.ceilDiv(total, pagination.size()), clock.instant());
    }

    private static Scope responseScope(CurrentTradingScope.Scope scope) {
        return new Scope(Long.toString(scope.tradingUserId()), scope.exchange(), scope.quoteAsset());
    }
}
