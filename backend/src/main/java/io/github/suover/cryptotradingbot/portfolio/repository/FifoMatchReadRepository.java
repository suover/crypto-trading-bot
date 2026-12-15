package io.github.suover.cryptotradingbot.portfolio.repository;

import com.querydsl.core.types.Expression;
import com.querydsl.core.types.Projections;
import com.querydsl.core.types.dsl.Expressions;
import com.querydsl.jpa.impl.JPAQuery;
import com.querydsl.jpa.impl.JPAQueryFactory;
import io.github.suover.cryptotradingbot.portfolio.entity.QFifoMatchRecord;
import io.github.suover.cryptotradingbot.portfolio.entity.QInventoryLotRecord;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisQuery.Pagination;
import io.github.suover.cryptotradingbot.tradeanalysis.entity.QOrderRecord;
import io.github.suover.cryptotradingbot.tradeanalysis.repository.AnalysisReadRepository.RealizedSell;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import org.springframework.stereotype.Repository;

@Repository
public class FifoMatchReadRepository {
    private static final QFifoMatchRecord MATCH = QFifoMatchRecord.fifoMatchRecord;
    private static final QInventoryLotRecord LOT = QInventoryLotRecord.inventoryLotRecord;
    private static final QOrderRecord BUY = new QOrderRecord("fifoBuyOrder");
    private final JPAQueryFactory query;

    public record Match(Long buyOrderId, Instant buyRecordedAt, BigDecimal matchedQuantity,
                        BigDecimal buyCostBasisKrw, BigDecimal sellNetProceedsKrw,
                        BigDecimal sellFeeKrw, BigDecimal realizedPnlKrw) {}
    public record Totals(long count, BigDecimal quantity) {}

    public FifoMatchReadRepository(JPAQueryFactory query) { this.query = query; }

    private <T> JPAQuery<T> ownedMatches(RealizedSell sell, Expression<T> projection) {
        var order = sell.order();
        return query.select(projection).from(MATCH).join(LOT).on(LOT.id.eq(MATCH.buyLotId))
                .join(BUY).on(BUY.id.eq(LOT.sourceBuyOrderLogId))
                .where(MATCH.sellRealizationId.eq(sell.realization().getId()),
                        LOT.userId.eq(order.getUserId()), LOT.exchange.eq(order.getExchange()),
                        LOT.market.eq(order.getMarket()), BUY.userId.eq(LOT.userId),
                        BUY.exchange.eq(LOT.exchange), BUY.market.eq(LOT.market),
                        BUY.side.eq("BUY"), BUY.tradingMode.eq("LIVE"),
                        BUY.status.in("LIVE_DONE", "LIVE_EXECUTED_CANCELLED"),
                        BUY.createdAt.lt(order.getCreatedAt()).or(BUY.createdAt.eq(order.getCreatedAt())
                                .and(BUY.id.lt(order.getId()))));
    }

    public Totals totals(RealizedSell sell) {
        var count = MATCH.id.count();
        var quantity = Expressions.numberTemplate(BigDecimal.class, "coalesce(sum({0}), 0)", MATCH.matchedQuantity);
        var totals = ownedMatches(sell, Projections.tuple(count, quantity)).fetchOne();
        return new Totals(totals.get(count), totals.get(quantity));
    }

    public List<Match> matches(RealizedSell sell, Pagination page) {
        return ownedMatches(sell, Projections.constructor(Match.class, BUY.id, BUY.createdAt,
                        MATCH.matchedQuantity, MATCH.allocatedBuyCostBasisKrw,
                        MATCH.allocatedSellNetProceedsKrw, MATCH.allocatedSellFeeKrw, MATCH.realizedPnlKrw))
                .orderBy(LOT.openedAt.asc(), BUY.id.asc())
                .offset((long) page.page() * page.size()).limit(page.size()).fetch();
    }
}
