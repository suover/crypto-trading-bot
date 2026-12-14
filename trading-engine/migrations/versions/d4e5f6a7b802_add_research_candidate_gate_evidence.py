"""Store the latest research candidate gate evidence for dashboard queries."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "d4e5f6a7b802"
down_revision = "c2f84b7a931e"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "research_candidate_gate_evidence",
        sa.Column(
            "candidate_id",
            sa.BigInteger(),
            sa.ForeignKey("research_policy_candidates.id", ondelete="CASCADE"),
            primary_key=True,
            autoincrement=False,
        ),
        sa.Column("evaluated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(40), nullable=False),
        sa.Column("policy_version", sa.String(50), nullable=False),
        sa.Column("forward_snapshot_id_ceiling", sa.BigInteger(), nullable=False),
        sa.Column("checks", postgresql.JSONB(), nullable=False),
        sa.CheckConstraint(
            "status IN ('ELIGIBLE_FOR_REVIEW', 'NOT_ELIGIBLE', "
            "'INSUFFICIENT_DATA', 'INVALID_PROMOTION_DATA')",
            name="ck_research_candidate_gate_status",
        ),
        sa.CheckConstraint(
            "forward_snapshot_id_ceiling >= 0",
            name="ck_research_candidate_gate_ceiling",
        ),
    )


def downgrade() -> None:
    op.drop_table("research_candidate_gate_evidence")
