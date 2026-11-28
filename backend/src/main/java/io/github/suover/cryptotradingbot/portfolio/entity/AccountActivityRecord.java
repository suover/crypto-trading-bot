package io.github.suover.cryptotradingbot.portfolio.entity;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;
import org.hibernate.annotations.Immutable;

@Entity
@Table(name = "account_activities")
@Immutable
public class AccountActivityRecord {
    @Id private Long id;
    @Column(name = "user_id") private Long userId;
    private String exchange;
    @Column(name = "activity_type") private String activityType;
    private String origin;
    private String market;
    private String currency;
    private String side;
    private String state;
    private BigDecimal amount;
    @Column(name = "executed_quantity") private BigDecimal executedQuantity;
    @Column(name = "executed_funds_krw") private BigDecimal executedFundsKrw;
    @Column(name = "occurred_at") private Instant occurredAt;
    @Column(name = "completed_at") private Instant completedAt;

    public Long getId() { return id; }
    public String getActivityType() { return activityType; }
    public String getOrigin() { return origin; }
    public String getMarket() { return market; }
    public String getCurrency() { return currency; }
    public String getSide() { return side; }
    public String getState() { return state; }
    public BigDecimal getAmount() { return amount; }
    public BigDecimal getExecutedQuantity() { return executedQuantity; }
    public BigDecimal getExecutedFundsKrw() { return executedFundsKrw; }
    public Instant getOccurredAt() { return occurredAt; }
    public Instant getCompletedAt() { return completedAt; }
}
