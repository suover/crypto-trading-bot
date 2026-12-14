package io.github.suover.cryptotradingbot.research.entity;

import jakarta.persistence.*;
import java.time.Instant;
import org.hibernate.annotations.Immutable;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "research_candidate_gate_evidence")
@Immutable
public class ResearchCandidateGateEvidence {
    @Id
    @Column(name = "candidate_id")
    private Long candidateId;
    @Column(name = "evaluated_at")
    private Instant evaluatedAt;
    private String status;
    @Column(name = "policy_version")
    private String policyVersion;
    @Column(name = "forward_snapshot_id_ceiling")
    private Long forwardSnapshotIdCeiling;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(columnDefinition = "jsonb")
    private String checks;

    protected ResearchCandidateGateEvidence() {}

    public Long getCandidateId() { return candidateId; }
    public Instant getEvaluatedAt() { return evaluatedAt; }
    public String getStatus() { return status; }
    public String getPolicyVersion() { return policyVersion; }
    public Long getForwardSnapshotIdCeiling() { return forwardSnapshotIdCeiling; }
    public String getChecks() { return checks; }
}
