"""Testcontainers-only schema bootstrap. Never reads repository .env or secrets.

The parent Java test supplies an ephemeral container URL. The real Alembic tree
remains the sole DDL source; ORM objects below are test fixtures, not migrations.
"""

import os
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session
from prepare_trade_analysis import prepare_portfolio_pnl, prepare_trade_analysis

from crypto_trading_bot.config import settings
from crypto_trading_bot.db.models import (
    AnalysisRun,
    AccountActivity,
    AccountActivitySyncState,
    AccountSnapshot,
    MarketUniverseCandidate,
    MarketUniversePolicyRun,
    OperationalAlert,
    PortfolioSnapshot,
    PortfolioPositionSnapshot,
    PortfolioPerformanceSnapshot,
    BotTradingPnlSummary,
    TradeRecommendationOutcome,
    TradeRecommendation,
    ResearchCandidateAutomationState,
    ResearchCandidateGateEvidence,
    ResearchPolicyCandidate,
    ShadowPolicyEnrollment,
    StrategyReplaySnapshot,
    User,
)


def main():
    # No generic DATABASE_URL fallback: only the test runner may supply this value.
    url = os.environ["BACKEND_TEST_MIGRATION_URL"]
    if not url.startswith("postgresql+psycopg://fixture_owner:fixture-only@"):
        raise RuntimeError("Expected isolated Testcontainers fixture credentials")
    settings.get_settings = lambda: SimpleNamespace(database_url=url)
    engine_root = Path(__file__).resolve().parents[4] / "trading-engine"
    config = Config(str(engine_root / "alembic.ini"))
    config.set_main_option("script_location", str(engine_root / "migrations"))
    command.upgrade(config, "head")
    engine = create_engine(url)
    time = datetime(2026, 1, 1, tzinfo=UTC)
    replay_weights = {
        "liquidity": "0.350000000000000000000000000001",
        "trend_alignment": "0.20",
        "momentum": "0.15",
        "volume_confirmation": "0.10",
        "spread": 0.08,
        "volatility": "0.07",
        "drawdown": "0.05",
        "spread_reference_rate": "0.01",
    }
    with Session(engine) as session:
        session.add_all(
            User(id=i, name=f"fixture-{i}", is_active=i != 3) for i in range(1, 5)
        )
        session.flush()
        for offset, (user, exchange, quote) in enumerate(
            [(1, "UPBIT", "KRW")] * 3
            + [(2, "UPBIT", "KRW"), (1, "BINANCE", "KRW"), (1, "UPBIT", "BTC")]
        ):
            snapshot_id = 101 + offset
            session.add(
                AnalysisRun(
                    id=snapshot_id,
                    user_id=user,
                    run_type="TEST",
                    trading_mode="AI_APPROVAL",
                    status="SUCCESS",
                )
            )
            session.flush()
            snapshot = StrategyReplaySnapshot(
                id=snapshot_id,
                analysis_run_id=snapshot_id,
                pipeline_run_id=str(snapshot_id),
                user_id=user,
                exchange=exchange,
                quote_asset=quote,
                dataset_schema_version="dataset-v1",
                policy_signature="baseline",
                policy_data={
                    "market_universe": {
                        "mode": "STATIC" if offset == 1 else "DYNAMIC",
                        "market_blocklist": ["fixture-private-blocklist"],
                    },
                    "ranking": {
                        "policy_name": "HeuristicMarketRankingPolicy",
                        "weights": {**replay_weights, "spread": "invalid"}
                        if offset == 2
                        else replay_weights,
                    },
                },
                research_candidate_count=20,
                prefilter_candidate_count=10,
                ranked_candidate_count=7,
                final_candidate_count=8,
                captured_at=time + timedelta(hours=min(offset, 1)),
                created_at=time,
            )
            session.add(snapshot)
            session.flush()
            candidate = ResearchPolicyCandidate(
                id=201 + offset,
                candidate_schema_version="candidate-v1",
                user_id=user,
                exchange=exchange,
                quote_asset=quote,
                scenario_name=[
                    "Momentum A",
                    "Momentum B",
                    "Value",
                    "Private",
                    "Other",
                    "BTC",
                ][offset],
                scenario_definition_signature=f"definition-{offset}",
                component_weights={
                    "liquidity": "0.123456789012345678901234567890",
                    "momentum": "0.5",
                },
                reference_snapshot_id=snapshot_id,
                reference_snapshot_captured_at=snapshot.captured_at,
                dataset_schema_version="dataset-v1",
                baseline_policy_signature="baseline",
                effective_top_n=7,
                registered_at=time + timedelta(days=1 if offset == 2 else 0),
                registration_snapshot_id_watermark=snapshot_id,
                registration_captured_at_watermark=snapshot.captured_at,
            )
            session.add(candidate)
            session.flush()
            gate_check = {
                "check_id": "FORWARD_COST_MEAN_DELTA",
                "status": "PASS" if offset != 1 else "FAIL",
                "horizon_minutes": 240,
                "observed_value": "0.1" if offset != 1 else "-1.234E-5",
                "comparator": ">",
                "threshold_value": "0",
                "reason": "fixture-only raw diagnostic",
            }
            if offset in (0, 1, 3):
                session.add(
                    ResearchCandidateGateEvidence(
                        candidate_id=candidate.id,
                        evaluated_at=time + timedelta(days=2),
                        status="NOT_ELIGIBLE" if offset == 1 else "INSUFFICIENT_DATA",
                        policy_version="fixture",
                        forward_snapshot_id_ceiling=snapshot_id,
                        checks=[{k: v for k, v in gate_check.items() if k != "reason"}],
                    )
                )
            if offset in (0, 3, 4, 5):
                session.add(
                    ShadowPolicyEnrollment(
                        id=301 + offset,
                        enrollment_schema_version="enrollment-v1",
                        candidate_id=candidate.id,
                        candidate_schema_version="candidate-v1",
                        user_id=user,
                        exchange=exchange,
                        quote_asset=quote,
                        scenario_name=candidate.scenario_name,
                        scenario_definition_signature=candidate.scenario_definition_signature,
                        component_weights=candidate.component_weights,
                        dataset_schema_version="dataset-v1",
                        baseline_policy_signature="baseline",
                        effective_top_n=7,
                        candidate_registered_at=candidate.registered_at,
                        candidate_registration_snapshot_id_watermark=snapshot_id,
                        candidate_registration_captured_at_watermark=snapshot.captured_at,
                        gate_result_type="fixture",
                        gate_policy_schema_version="fixture",
                        gate_policy_signature="not-exposed",
                        gate_policy_definition={},
                        gate_status="ELIGIBLE_FOR_REVIEW",
                        gate_evaluated_at=time,
                        gate_forward_snapshot_id_ceiling=snapshot_id,
                        gate_checks=[gate_check],
                        gate_evidence_provenance={},
                        gate_decision_signature="not-exposed",
                        shadow_enrolled_at=time,
                        shadow_snapshot_id_watermark=snapshot_id,
                        shadow_captured_at_watermark=snapshot.captured_at,
                    )
                )
        for user, exchange, quote, signature, top_n in [
            (1, "UPBIT", "KRW", "a", 7),
            (1, "UPBIT", "KRW", "b", 5),
            (2, "UPBIT", "KRW", "a", 7),
            (1, "BINANCE", "KRW", "a", 7),
            (1, "UPBIT", "BTC", "a", 7),
        ]:
            session.add(
                ResearchCandidateAutomationState(
                    user_id=user,
                    exchange=exchange,
                    quote_asset=quote,
                    dataset_schema_version="dataset-v1",
                    baseline_policy_signature=signature,
                    effective_top_n=top_n,
                    last_observed_snapshot_id=103,
                    reviewed_snapshot_id=102,
                    reviewed_captured_at=time,
                    reviewed_created_at=time,
                    review_status="OBSERVED",
                    review_cycle_cap=2,
                    review_context_cap=2,
                )
            )
        prepare_overview(session, time)
        prepare_trade_analysis(session, time)
        prepare_account_activities(session, time)
        prepare_analysis_history(session, time)
        prepare_portfolio_pnl(session, time)
        session.add_all(
            OperationalAlert(
                id=alert_id,
                user_id=user_id,
                alert_type="STALE_LIVE_ORDER" if sent else "PIPELINE_FAILURE",
                severity="WARNING" if sent else "CRITICAL",
                pipeline_run_id=pipeline,
                order_log_id=order_id,
                safe_message=message,
                dedup_key=f"private-alert-key-{alert_id}",
                delivery_status="SENT" if sent else "FAILED",
                sent_at=time + timedelta(minutes=1) if sent else None,
                resolved_at=time + timedelta(minutes=2) if alert_id == 9101 else None,
                created_at=time - timedelta(minutes=2)
                if alert_id == 9112
                else time - timedelta(minutes=1)
                if alert_id in (9105, 9107, 9108, 9109, 9110, 9111)
                else time,
            )
            for alert_id, user_id, sent, message, pipeline, order_id in (
                (9101, 1, True, "Fixture resolved order alert", "older-19", None),
                (9102, 1, False, "Fixture analysis failure", "older-19", None),
                (9103, 20, True, "Fixture other account alert", None, 9702),
                (9104, None, False, "Fixture unassigned alert", "older-19", None),
                (
                    9105,
                    1,
                    False,
                    "Fixture failure without a linked run",
                    "other-only",
                    None,
                ),
                (9106, 22, False, "Fixture failure without a pipeline ID", None, None),
                (9107, 20, True, "Fixture alert without an order", None, None),
                (
                    9108,
                    20,
                    True,
                    "Fixture alert with an out-of-scope order",
                    None,
                    9712,
                ),
                (9109, 20, True, "Fixture alert with a mock order", None, 9703),
                (
                    9110,
                    20,
                    False,
                    "Fixture analysis with an order reference",
                    "older-19",
                    9702,
                ),
                (9111, 1, False, "Fixture failure before retry", "older-1", None),
                (9112, 1, False, "Fixture earlier failure in the same run", "older-1", None),
            )
        )
        session.add_all(
            OperationalAlert(
                id=alert_id,
                user_id=22,
                alert_type=alert_type,
                severity="WARNING",
                safe_message=f"Fixture date boundary {alert_id}",
                dedup_key=f"fixture-date-boundary-{alert_id}",
                delivery_status="PENDING",
                created_at=created_at,
            )
            for alert_id, alert_type, created_at in (
                (9113, "PIPELINE_FAILURE", time - timedelta(hours=9, seconds=1)),
                (9114, "PIPELINE_FAILURE", time - timedelta(hours=9)),
                (9115, "PIPELINE_FAILURE", time + timedelta(hours=15, seconds=-1)),
                (9116, "PIPELINE_FAILURE", time + timedelta(hours=15)),
                (9117, "STALE_LIVE_ORDER", time),
            )
        )
        session.commit()
    with engine.begin() as connection:
        connection.execute(
            text(
                "CREATE ROLE backend_reader LOGIN PASSWORD 'reader-fixture-only' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT"
            )
        )
        connection.execute(text("REVOKE ALL ON SCHEMA public FROM PUBLIC"))
        connection.execute(text("REVOKE ALL ON DATABASE backend_fixture FROM PUBLIC"))
        connection.execute(
            text("GRANT CONNECT ON DATABASE backend_fixture TO backend_reader")
        )
        connection.execute(text("GRANT USAGE ON SCHEMA public TO backend_reader"))
        connection.execute(
            text(
                "GRANT SELECT ON users, research_policy_candidates, strategy_replay_snapshots, "
                "research_candidate_automation_states, shadow_policy_enrollments, "
                "research_candidate_gate_evidence, "
                "portfolio_snapshots, portfolio_position_snapshots, portfolio_performance_snapshots, "
                "bot_trading_pnl_summaries, trade_recommendations TO backend_reader"
            )
        )
        connection.execute(
            text(
                "GRANT SELECT (id, user_id, pipeline_run_id, run_type, trading_mode, status, started_at, finished_at) ON analysis_runs TO backend_reader"
            )
        )
        connection.execute(
            text(
                "GRANT SELECT (id, analysis_run_id, user_id, exchange, market, base_asset, quote_asset, rank, score, selection_source, buy_eligible, sell_eligible, quote_trade_value_24h, feature_data, created_at) ON market_universe_candidates TO backend_reader"
            )
        )
        connection.execute(
            text(
                "GRANT SELECT (id, recommendation_id, user_id, status, expires_at, approved_at, rejected_at, created_at, updated_at) ON approval_requests TO backend_reader"
            )
        )
        connection.execute(
            text(
                "GRANT SELECT (id, recommendation_id, approval_request_id, order_log_id, user_id, trading_mode, attempt_number, status, error_code, attempted_at, next_retry_at) ON order_execution_attempts TO backend_reader"
            )
        )
        connection.execute(
            text(
                "GRANT SELECT (id, recommendation_id, approval_request_id, user_id, trading_mode, exchange, market, side, order_type, amount_krw, quantity, price, status, executed_quantity, executed_funds_krw, average_execution_price, paid_fee, remaining_quantity, trades_count, execution_synced_at, created_at, updated_at) ON order_logs TO backend_reader"
            )
        )
        scripts = Path(__file__).resolve().parents[3] / "scripts"
        for name in (
            "account_activity_permissions.sql",
            "portfolio_fill_permissions.sql",
            "recommendation_outcome_permissions.sql",
            "portfolio_pnl_permissions.sql",
            "operations_alert_permissions.sql",
            "analysis_run_policy_permissions.sql",
        ):
            connection.exec_driver_sql((scripts / name).read_text(encoding="utf-8"))
    engine.dispose()


def prepare_analysis_history(session, time):
    shared = "00000000-0000-4000-8000-000000000001"
    complete = "00000000-0000-4000-8000-000000000002"

    def add(owner, pipeline, kind, status, start, end=None, snapshot_id=None):
        run = AnalysisRun() if snapshot_id is None else session.get(AnalysisRun, snapshot_id)
        run.user_id = owner
        run.pipeline_run_id = pipeline
        run.run_type = kind
        run.trading_mode = "AI_APPROVAL"
        run.status = status
        run.started_at = start
        run.finished_at = end
        run.error_message = "private-history-fixture"
        session.add(run)
        if snapshot_id is not None:
            session.get(StrategyReplaySnapshot, snapshot_id).pipeline_run_id = pipeline
        return run

    def record_policy(run, effective_signature="baseline", owner=None):
        session.flush()
        session.add(
            MarketUniversePolicyRun(
                analysis_run_id=run.id, user_id=run.user_id if owner is None else owner,
                exchange="UPBIT", quote_asset="KRW",
                policy_run_schema_version="fixture", mode="BASELINE", baseline_policy_signature="baseline",
                effective_policy_signature=effective_signature,
            )
        )

    # Enough older pipelines to exercise the limit at the pipeline (not row) level.
    for day in range(1, 20):
        at = time - timedelta(days=day)
        status = "FAILED" if day == 19 else "SUCCESS"
        add(1, f"older-{day}", "ACCOUNT_SNAPSHOT", status, at, at)
    at = time - timedelta(days=18)
    add(1, "older-18-tie", "ACCOUNT_SNAPSHOT", "SUCCESS", at, at)
    old = time - timedelta(days=19)
    add(20, "older-19", "MARKET_UNIVERSE", "SUCCESS", old, old)
    add(20, "other-only", "ACCOUNT_SNAPSHOT", "SUCCESS", old, old)
    # The older run starts exactly at KST midnight and its successful retry is the next day.
    old = time - timedelta(days=21, hours=9)
    before = old - timedelta(microseconds=1)
    after = old + timedelta(days=1)
    add(1, "boundary-before", "ACCOUNT_SNAPSHOT", "SUCCESS", before, before)
    add(1, "boundary-after", "ACCOUNT_SNAPSHOT", "SUCCESS", after, after)
    add(1, "older-linked", "ACCOUNT_SNAPSHOT", "SUCCESS", old, old + timedelta(seconds=2))
    failed = after - timedelta(minutes=1)
    add(1, "older-linked", "AI_RECOMMENDATION", "FAILED", failed, failed + timedelta(seconds=4))
    add(20, "older-linked", "PORTFOLIO_VALUATION", "SUCCESS", old, old)
    retry_start = time - timedelta(days=1) + timedelta(minutes=2)
    add(
        1, "older-1", "AI_RECOMMENDATION", "FAILED", retry_start,
        retry_start + timedelta(milliseconds=500),
    )
    for minute, stage in enumerate(
        ["ACCOUNT_SNAPSHOT", "MARKET_UNIVERSE", "PORTFOLIO_VALUATION", "AI_RECOMMENDATION"]
    ):
        at = time + timedelta(minutes=minute)
        snapshot_id = 101 if stage == "MARKET_UNIVERSE" else None
        run = add(1, complete, stage, "SUCCESS", at, at + timedelta(seconds=10), snapshot_id)
        if snapshot_id is not None:
            record_policy(run)
    at = time + timedelta(days=1)
    add(1, shared, "ACCOUNT_SNAPSHOT", "SUCCESS", at, at + timedelta(seconds=2))
    failed = add(1, shared, "MARKET_UNIVERSE", "FAILED", at + timedelta(minutes=1), at + timedelta(minutes=2), 103)
    record_policy(failed, "fixture-inconsistent-signature")
    record_policy(add(1, shared, "MARKET_UNIVERSE", "STARTED", at + timedelta(minutes=3)))
    static_at = time - timedelta(days=2) + timedelta(minutes=1)
    add(1, "older-2", "MARKET_UNIVERSE", "SUCCESS", static_at, static_at, 102)
    missing_at = time - timedelta(days=3) + timedelta(minutes=1)
    # Snapshot 104 belongs to another account even when its attempt ID matches.
    missing = add(1, "older-3", "MARKET_UNIVERSE", "SUCCESS", missing_at, missing_at, 104)
    record_policy(missing, owner=20)
    static_at = time - timedelta(days=4) + timedelta(minutes=1)
    static = add(1, "older-4", "MARKET_UNIVERSE", "SUCCESS", static_at, static_at)
    ranked_at = time - timedelta(days=5) + timedelta(minutes=1)
    ranked = add(1, "older-5", "MARKET_UNIVERSE", "SUCCESS", ranked_at, ranked_at)
    record_policy(ranked)
    for run, owner, quote, source in (
        (missing, 20, "KRW", "STATIC"),
        (missing, 1, "BTC", "STATIC"),
        (static, 1, "KRW", "STATIC"),
        (ranked, 1, "KRW", "RANKED"),
    ):
        session.add(MarketUniverseCandidate(
            analysis_run_id=run.id, user_id=owner, exchange="UPBIT",
            market=f"{quote}-ETH", base_asset="ETH", quote_asset=quote,
            rank=1, selection_source=source, buy_eligible=True, sell_eligible=True,
            feature_data={}, created_at=run.started_at,
        ))
    add(20, shared, "AI_RECOMMENDATION", "SUCCESS", at, at)
    add(1, shared, "APPROVAL_TEST", "SUCCESS", at, at)
    add(1, None, "ACCOUNT_SNAPSHOT", "SUCCESS", at, at)


def prepare_account_activities(session, time):
    for owner, exchange, source, status, success, error in (
        (1, "UPBIT", "UPBIT_CLOSED_ORDER", "COMPLETE", time, None),
        (1, "UPBIT", "UPBIT_DEPOSIT", "FAILED", time - timedelta(hours=1), "ReadTimeout"),
        (20, "UPBIT", "UPBIT_CLOSED_ORDER", "FAILED", time - timedelta(hours=2), "private-provider-fixture"),
        (20, "UPBIT", "UPBIT_WITHDRAWAL", "OUT_OF_SCOPE", None, "OUT_OF_SCOPE"),
        (20, "UPBIT", "UPBIT_DEPOSIT", "NEVER_SYNCED", None, None),
        (1, "OTHER", "UPBIT_WITHDRAWAL", "COMPLETE", time, None),
    ):
        session.add(AccountActivitySyncState(
            user_id=owner, exchange=exchange, source_type=source, sync_status=status,
            last_attempt_at=None if status == "NEVER_SYNCED" else time, last_success_at=success,
            last_safe_error_code=error,
        ))

    rows = [
        (1, "ORDER", "EXTERNAL", "UPBIT", "KRW-BTC", None, "cancel"),
        (1, "ORDER", "BOT", "UPBIT", "KRW-ETH", None, "done"),
        (1, "DEPOSIT", "ACCOUNT_EXTERNAL", "UPBIT", None, "ETH", "ACCEPTED"),
        (20, "WITHDRAWAL", "ACCOUNT_EXTERNAL", "UPBIT", None, "XRP", "PROCESSING"),
        (1, "ORDER", "EXTERNAL", "UPBIT", "BTC-XRP", None, "done"),
        (1, "DEPOSIT", "ACCOUNT_EXTERNAL", "OTHER", None, "USD", "ACCEPTED"),
    ]
    for i, (owner, kind, origin, exchange, market, currency, state) in enumerate(rows):
        session.add(
            AccountActivity(
                id=11001 + i,
                user_id=owner,
                activity_type=kind,
                origin=origin,
                exchange=exchange,
                market=market,
                currency=currency,
                state=state,
                occurred_at=time,
                completed_at=time + timedelta(minutes=5)
                if state == "ACCEPTED"
                else None,
                source_type="UPBIT_CLOSED_ORDER"
                if kind == "ORDER"
                else "UPBIT_" + kind,
                exchange_activity_id=f"fixture-private-{i}",
                identifier="fixture-private",
                source_metadata={"private": "fixture-only"},
                side="SELL" if kind == "ORDER" else None,
                executed_quantity=Decimal("0.125") if kind == "ORDER" else None,
                executed_funds_krw=Decimal("2500")
                if market and market.startswith("KRW-")
                else None,
                amount=Decimal("0.0000000001") if currency else None,
            )
        )

    # These rows belong to the second login and push its uniquely linked order to page two.
    tested_orders = (9701, 9702, 9703, 9704, 9705, 9706, 9999)
    for i, order_id in enumerate((*tested_orders, *range(20))):
        session.add(
            AccountActivity(
                id=11100 + i,
                user_id=20,
                exchange="UPBIT",
                source_type="UPBIT_CLOSED_ORDER",
                activity_type="ORDER",
                origin="BOT" if order_id in tested_orders else "EXTERNAL",
                exchange_activity_id=f"fixture-private-order-{order_id}",
                market="KRW-ETH" if order_id == 9706 else "KRW-BTC",
                side="SELL" if order_id == 9702 else "BUY",
                state="done",
                executed_quantity=Decimal("1"),
                occurred_at=time - timedelta(days=2 if order_id == 9701 else 1),
            )
        )


def prepare_overview(session, time):
    """Separate IDs; do not alter Research fixtures or create any production data."""
    session.add_all(User(id=i, name=f"overview-{i}") for i in (10, 11))
    session.flush()
    big = 9007199254740993
    snapshots = {}
    for sid, user, exchange, quote, day, status, perf in [
        (1001, 1, "UPBIT", "KRW", 0, "COMPLETE", "BASELINE"),
        (big + 1, 1, "UPBIT", "KRW", 1, "COMPLETE", "COMPLETE"),
        (1002, 1, "UPBIT", "KRW", 3, "COMPLETE", "COMPLETE"),
        (big, 1, "UPBIT", "KRW", 3, "PARTIAL", "PARTIAL"),
        (1010, 10, "UPBIT", "KRW", 3, "COMPLETE", "COMPLETE"),
        (1101, 11, "UPBIT", "KRW", 0, "COMPLETE", "BASELINE"),
        (1102, 11, "UPBIT", "KRW", 3, "COMPLETE", None),
        (2001, 2, "UPBIT", "KRW", 9, "COMPLETE", "COMPLETE"),
        (2002, 1, "BINANCE", "KRW", 9, "COMPLETE", "COMPLETE"),
        (2003, 1, "UPBIT", "BTC", 9, "COMPLETE", "COMPLETE"),
        # Inconsistent child owner/exchange rows exercise defensive scope joins.
        (1004, 1, "UPBIT", "KRW", 2, "COMPLETE", None),
        (1005, 1, "UPBIT", "KRW", 2, "COMPLETE", None),
        (2004, 2, "UPBIT", "KRW", 8, "COMPLETE", None),
    ]:
        session.add(
            AnalysisRun(
                id=sid,
                user_id=user,
                run_type="TEST",
                trading_mode="AI_APPROVAL",
                status="SUCCESS",
            )
        )
        session.flush()
        snapshot = PortfolioSnapshot(
            id=sid,
            analysis_run_id=sid,
            pipeline_run_id=str(sid),
            user_id=user,
            exchange=exchange,
            quote_asset=quote,
            valuation_policy_signature="fixture-policy",
            cash_available_krw=Decimal("1000"),
            cash_locked_krw=Decimal("0"),
            cash_total_krw=Decimal("1000"),
            priced_positions_value_krw=Decimal("13000"),
            known_total_value_krw=Decimal("12345678901234567890.1234567890"),
            total_value_krw=None if status == "PARTIAL" else Decimal("14000"),
            unrealized_pnl_krw=None if status == "PARTIAL" else Decimal("0"),
            position_count=3 if sid == big else 0,
            unpriced_asset_count=1 if sid == big else 0,
            missing_cost_basis_count=1 if sid == big else 0,
            valuation_status=status,
            captured_at=time + timedelta(days=day),
        )
        session.add(snapshot)
        session.flush()
        snapshots[sid] = snapshot
        if perf:
            add_performance(session, snapshot, perf, time)
    add_performance(session, snapshots[1004], "COMPLETE", time, user=2)
    add_performance(session, snapshots[1005], "COMPLETE", time, exchange="BINANCE")
    add_performance(session, snapshots[2004], "COMPLETE", time, user=1)
    for pid, sid, currency, market, value, basis, status, exchange in [
        (3001, big, "BTC", "KRW-BTC", "12000", "10000", "PRICED", "UPBIT"),
        (3002, big, "ETH", "KRW-ETH", "1000", None, "PRICED", "UPBIT"),
        (3003, big, "APENFT", None, None, None, "UNPRICED", "UPBIT"),
        (3004, 2001, "OTHER", "KRW-OTHER", "999999", "1", "PRICED", "UPBIT"),
        (3005, big, "WRONG", "KRW-WRONG", "999999", "1", "PRICED", "BINANCE"),
    ]:
        s = snapshots[sid]
        session.add(
            AccountSnapshot(
                id=pid,
                analysis_run_id=s.analysis_run_id,
                user_id=s.user_id,
                exchange=exchange,
                currency=currency,
                balance=Decimal("0.1234567890"),
            )
        )
        session.flush()
        session.add(
            PortfolioPositionSnapshot(
                id=pid,
                portfolio_snapshot_id=sid,
                account_snapshot_id=pid,
                exchange=exchange,
                currency=currency,
                market=market,
                available_quantity=Decimal("0.1234567890"),
                locked_quantity=Decimal("0.1"),
                total_quantity=Decimal("0.2234567890"),
                avg_buy_price=Decimal("100") if basis else None,
                mark_price=Decimal("1000") if value else None,
                market_value_krw=Decimal(value) if value else None,
                estimated_cost_basis_krw=Decimal(basis) if basis else None,
                unrealized_pnl_krw=Decimal("-12.1234567890") if basis else None,
                unrealized_pnl_percentage=Decimal("-0.1234567890") if basis else None,
                valuation_status=status,
                price_source="UNAVAILABLE" if value is None else "MARKET_SNAPSHOT",
            )
        )
    for bid, user, exchange, status in [
        (5001, 1, "UPBIT", "PARTIAL"),
        (5002, 10, "UPBIT", "COMPLETE"),
        (5003, 2, "UPBIT", "COMPLETE"),
        (5004, 1, "BINANCE", "COMPLETE"),
    ]:
        # The source ORM specifies every required accounting field; these are stored fixture values.
        values = {
            column.name: Decimal("0")
            for column in BotTradingPnlSummary.__table__.columns
            if column.type.__class__.__name__ == "Numeric" and not column.nullable
        }
        values.update(
            {
                column.name: 0
                for column in BotTradingPnlSummary.__table__.columns
                if column.type.__class__.__name__ == "Integer" and not column.nullable
            }
        )
        values.update(
            recognized_realized_pnl_krw=Decimal("-12345.6789000000"),
            recognized_realized_return_percentage=Decimal("-1.2345678901"),
            total_fees_krw=Decimal("12.3"),
            processed_order_count=5,
            unmatched_sell_count=1 if status == "PARTIAL" else 0,
        )
        session.add(
            BotTradingPnlSummary(
                id=bid,
                user_id=user,
                exchange=exchange,
                accounting_status=status,
                source_signature="fixture",
                source_last_updated_at=time,
                calculated_at=time + timedelta(hours=2),
                **values,
            )
        )
    for rid, user, exchange, market, action, age in [
        (4001, 1, "UPBIT", "KRW-BTC", "BUY", 0),
        (4002, 1, "UPBIT", "KRW-ETH", "SELL", 0),
        (4003, 1, "UPBIT", "KRW-XRP", "HOLD", 0),
        (big + 10, 1, "UPBIT", "KRW-BTC", "BUY", -1),
        (4004, 2, "UPBIT", "KRW-BTC", "BUY", 1),
        (4005, 1, "BINANCE", "KRW-BTC", "BUY", 1),
        (4006, 1, "UPBIT", "BTC-ETH", "BUY", 1),
        (4007, 1, "UPBIT", "XKRW-BTC", "BUY", 1),
        (4008, 1, "UPBIT", "KRW-", "BUY", 1),
    ]:
        # Two distinct recommendation attempts in the same pipeline, with an empty retry between them.
        history_attempt = rid in (4001, 4002, 4003)
        run_id = 10000 + rid if rid in (4001, 4003) else rid
        history_times = {
            4001: (time - timedelta(days=1) + timedelta(minutes=1), 13),
            4002: (time - timedelta(days=20, hours=9) + timedelta(minutes=2), 29),
            4003: (time - timedelta(days=1) + timedelta(minutes=3), 72),
        }
        started, seconds = history_times.get(rid, (time, 0))
        pipeline = {4001: "older-1", 4002: "older-linked", 4003: "older-1"}.get(rid)
        session.add(
            AnalysisRun(
                id=run_id,
                user_id=user,
                run_type="AI_RECOMMENDATION" if history_attempt else "TEST",
                pipeline_run_id=pipeline,
                trading_mode="AI_APPROVAL",
                status="SUCCESS",
                started_at=started,
                finished_at=started + timedelta(seconds=seconds) if history_attempt else None,
            )
        )
        session.flush()
        session.add(
            TradeRecommendation(
                id=rid,
                # These rows share an attempt but fail the detail reader's owner or market scope.
                analysis_run_id=14001 if 4004 <= rid <= 4008 else run_id,
                user_id=user,
                exchange=exchange,
                market=market,
                action=action,
                confidence=Decimal("0.9876"),
                trade_ratio=None if action == "HOLD" else Decimal("0.123456789"),
                ai_model=None if action == "HOLD" else "fixture-model",
                status="APPROVED",
                reason="private-reason-not-exposed",
                ai_response={"private": "not-exposed"},
                created_at=time + timedelta(days=age),
            )
        )

    session.flush()
    for horizon, user, status in [
        (60, 1, "COMPLETE"),
        (240, 1, "PARTIAL"),
        (1440, 2, "COMPLETE"),
    ]:
        session.add(
            TradeRecommendationOutcome(
                recommendation_id=4001,
                user_id=user,
                exchange="UPBIT",
                market="KRW-BTC",
                horizon_minutes=horizon,
                recommendation_at=time,
                target_at=time + timedelta(minutes=horizon),
                evaluated_at=time + timedelta(minutes=horizon),
                reference_price=Decimal("100"),
                reference_price_source="FIXTURE",
                end_price=Decimal("102") if status == "COMPLETE" else None,
                end_price_source="FIXTURE" if status == "COMPLETE" else "UNAVAILABLE",
                market_return_percentage=Decimal("2") if status == "COMPLETE" else None,
                directional_result="WIN" if status == "COMPLETE" else None,
                evaluation_status=status,
                safe_reason="HISTORICAL_PRICE_UNAVAILABLE" if status == "PARTIAL" else None,
            )
        )


    # A second recommendation exercises all three completed horizons in the browser.
    for horizon, change in [(60, 2), (240, -3), (1440, 0)]:
        target = time + timedelta(minutes=horizon)
        session.add(
            TradeRecommendationOutcome(
                recommendation_id=4003,
                user_id=1,
                exchange="UPBIT",
                market="KRW-XRP",
                horizon_minutes=horizon,
                recommendation_at=time,
                target_at=target,
                evaluated_at=target,
                reference_price=Decimal("100"),
                reference_price_source="FIXTURE",
                end_price=Decimal(100 + change),
                end_price_source="FIXTURE",
                market_return_percentage=Decimal(change),
                directional_result="NOT_APPLICABLE",
                evaluation_status="COMPLETE",
            )
        )


def add_performance(session, snapshot, status, time, user=None, exchange=None):
    partial = status == "PARTIAL"
    baseline = status == "BASELINE"
    inflow = Decimal("20000.0000000001") if snapshot.id == 1002 else Decimal("0")
    outflow = Decimal("25000") if snapshot.id == 1002 else Decimal("0")
    session.add(
        PortfolioPerformanceSnapshot(
            id=snapshot.id,
            portfolio_snapshot_id=snapshot.id,
            user_id=user if user is not None else snapshot.user_id,
            exchange=exchange if exchange is not None else snapshot.exchange,
            period_start_at=None if baseline else time,
            period_end_at=snapshot.captured_at,
            return_method="MODIFIED_DIETZ",
            period_return_percentage=None
            if partial or baseline
            else Decimal("1.1234567890"),
            cumulative_return_percentage=None
            if partial
            else Decimal("0" if baseline else "2.1234567890"),
            performance_index=None
            if partial
            else Decimal("100" if baseline else "102.1234567890"),
            drawdown_index=None if partial else Decimal("0" if baseline else "-3"),
            drawdown_percentage=None
            if partial
            else Decimal("0" if baseline else "-2.1234567890"),
            max_drawdown_percentage=None
            if partial
            else Decimal("0" if baseline else "-4"),
            performance_status=status,
            safe_reason="UNPRICED_ASSET"
            if partial
            else "NO_PREVIOUS_SNAPSHOT"
            if baseline
            else None,
            calculated_at=snapshot.captured_at + timedelta(hours=1),
            end_value_krw=snapshot.total_value_krw,
            external_inflow_krw=None if partial else inflow,
            external_outflow_krw=None if partial else outflow,
            net_external_flow_krw=None if partial else inflow - outflow,
        )
    )


if __name__ == "__main__":
    main()
