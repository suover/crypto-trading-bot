package io.github.suover.cryptotradingbot.tradeanalysis.entity;

import jakarta.persistence.*;
import org.hibernate.annotations.Immutable;
import java.math.BigDecimal;

@Entity
@Table(name = "trade_recommendation_outcomes")
@Immutable
public class OutcomeRecord {
    @Id private Long id;
    @Column(name = "recommendation_id") private Long recommendationId;
    @Column(name = "user_id") private Long userId;
    private String exchange;
    private String market;
    @Column(name = "horizon_minutes") private Integer horizonMinutes;
    @Column(name = "reference_price") private BigDecimal referencePrice;
    @Column(name = "end_price") private BigDecimal endPrice;
    @Column(name = "market_return_percentage") private BigDecimal marketReturnPercentage;
    @Column(name = "directional_result") private String directionalResult;
    @Column(name = "evaluation_status") private String evaluationStatus;
    @Column(name = "safe_reason") private String safeReason;

    public Integer getHorizonMinutes() { return horizonMinutes; }
    public BigDecimal getReferencePrice() { return referencePrice; }
    public BigDecimal getEndPrice() { return endPrice; }
    public BigDecimal getMarketReturnPercentage() { return marketReturnPercentage; }
    public String getDirectionalResult() { return directionalResult; }
    public String getEvaluationStatus() { return evaluationStatus; }
    public String getSafeReason() { return safeReason; }
}
