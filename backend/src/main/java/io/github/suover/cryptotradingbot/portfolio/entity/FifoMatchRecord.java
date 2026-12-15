package io.github.suover.cryptotradingbot.portfolio.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import org.hibernate.annotations.Immutable;

@Entity
@Table(name = "bot_pnl_matches")
@Immutable
public class FifoMatchRecord {
    @Id private Long id;
    @Column(name = "sell_realization_id") private Long sellRealizationId;
    @Column(name = "buy_lot_id") private Long buyLotId;
    @Column(name = "matched_quantity", precision = 30, scale = 10) private BigDecimal matchedQuantity;
    @Column(name = "allocated_buy_cost_basis_krw", precision = 30, scale = 10)
    private BigDecimal allocatedBuyCostBasisKrw;
    @Column(name = "allocated_sell_net_proceeds_krw", precision = 30, scale = 10)
    private BigDecimal allocatedSellNetProceedsKrw;
    @Column(name = "allocated_sell_fee_krw", precision = 30, scale = 10) private BigDecimal allocatedSellFeeKrw;
    @Column(name = "realized_pnl_krw", precision = 30, scale = 10) private BigDecimal realizedPnlKrw;

    protected FifoMatchRecord() {}
}
