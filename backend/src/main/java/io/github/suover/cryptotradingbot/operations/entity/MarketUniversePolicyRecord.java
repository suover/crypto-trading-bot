package io.github.suover.cryptotradingbot.operations.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.Immutable;

@Entity
@Table(name = "market_universe_policy_runs")
@Immutable
public class MarketUniversePolicyRecord {
    @Id private Long id;
    @Column(name = "analysis_run_id") private Long analysisRunId;
    @Column(name = "user_id") private Long userId;
    private String exchange;
    @Column(name = "quote_asset") private String quoteAsset;
    private String mode;
    @Column(name = "effective_policy_signature") private String effectivePolicySignature;

    protected MarketUniversePolicyRecord() {}
}
