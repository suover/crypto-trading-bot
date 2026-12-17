package io.github.suover.cryptotradingbot.operations.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import org.hibernate.annotations.Immutable;

@Entity
@Table(name = "operational_alerts")
@Immutable
public class OperationalAlertRecord {
    @Id private Long id;
    @Column(name = "user_id") private Long userId;
    @Column(name = "alert_type") private String alertType;
    @Column(name = "pipeline_run_id") private String pipelineRunId;
    @Column(name = "order_log_id") private Long orderLogId;
    @Column private String severity;
    @Column(name = "safe_message") private String safeMessage;
    @Column(name = "delivery_status") private String deliveryStatus;
    @Column(name = "sent_at") private Instant sentAt;
    @Column(name = "resolved_at") private Instant resolvedAt;
    @Column(name = "created_at") private Instant createdAt;

    protected OperationalAlertRecord() {}

    public Long getId() { return id; }
    public String getAlertType() { return alertType; }
    public String getSeverity() { return severity; }
    public String getSafeMessage() { return safeMessage; }
    public String getDeliveryStatus() { return deliveryStatus; }
    public Instant getSentAt() { return sentAt; }
    public Instant getResolvedAt() { return resolvedAt; }
    public Instant getCreatedAt() { return createdAt; }
}
