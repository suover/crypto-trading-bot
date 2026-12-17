package io.github.suover.cryptotradingbot.portfolio.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import org.hibernate.annotations.Immutable;

@Entity
@Immutable
@Table(name = "account_activity_sync_states")
public class AccountActivitySyncRecord {
    @Id private Long id;
    @Column(name = "user_id") private Long userId;
    private String exchange;
    @Column(name = "source_type") private String sourceType;
    @Column(name = "sync_status") private String syncStatus;
    @Column(name = "last_attempt_at") private Instant lastAttemptAt;
    @Column(name = "last_success_at") private Instant lastSuccessAt;
    @Column(name = "last_safe_error_code") private String lastSafeErrorCode;

    public String getSourceType() { return sourceType; }
    public String getSyncStatus() { return syncStatus; }
    public Instant getLastAttemptAt() { return lastAttemptAt; }
    public Instant getLastSuccessAt() { return lastSuccessAt; }
    public String getLastSafeErrorCode() { return lastSafeErrorCode; }
}
