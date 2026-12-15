package io.github.suover.cryptotradingbot.portfolio.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import org.hibernate.annotations.Immutable;

@Entity
@Table(name = "bot_sell_realizations")
@Immutable
public class SellRealizationRecord {
    @Id private Long id;
    @Column(name = "source_sell_order_log_id") private Long sourceSellOrderLogId;
    @Column(name = "user_id") private Long userId;
    @Column private String exchange;
    @Column private String market;
    @Column(name = "attribution_method") private String attributionMethod;
    @Column private String status;
    @Column(name = "sold_quantity", precision = 30, scale = 10) private BigDecimal soldQuantity;
    @Column(name = "matched_quantity", precision = 30, scale = 10) private BigDecimal matchedQuantity;
    @Column(name = "unmatched_quantity", precision = 30, scale = 10) private BigDecimal unmatchedQuantity;
    @Column(name = "recognized_net_proceeds_krw", precision = 30, scale = 10)
    private BigDecimal recognizedNetProceedsKrw;
    @Column(name = "recognized_sell_fee_krw", precision = 30, scale = 10)
    private BigDecimal recognizedSellFeeKrw;
    @Column(name = "recognized_cost_basis_krw", precision = 30, scale = 10)
    private BigDecimal recognizedCostBasisKrw;
    @Column(name = "recognized_realized_pnl_krw", precision = 30, scale = 10)
    private BigDecimal recognizedRealizedPnlKrw;

    protected SellRealizationRecord() {}

    public Long getId() { return id; }
    public String getStatus() { return status; }
    public BigDecimal getSoldQuantity() { return soldQuantity; }
    public BigDecimal getMatchedQuantity() { return matchedQuantity; }
    public BigDecimal getUnmatchedQuantity() { return unmatchedQuantity; }
    public BigDecimal getRecognizedNetProceedsKrw() { return recognizedNetProceedsKrw; }
    public BigDecimal getRecognizedSellFeeKrw() { return recognizedSellFeeKrw; }
    public BigDecimal getRecognizedCostBasisKrw() { return recognizedCostBasisKrw; }
    public BigDecimal getRecognizedRealizedPnlKrw() { return recognizedRealizedPnlKrw; }
}
