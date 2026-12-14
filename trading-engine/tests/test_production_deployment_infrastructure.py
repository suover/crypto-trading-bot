import json
from pathlib import Path
import re
import shutil
import subprocess

import pytest


ENGINE_ROOT = Path(__file__).resolve().parents[1]
REPOSITORY_ROOT = ENGINE_ROOT.parent


def read_repository_file(relative_path: str) -> str:
    return (REPOSITORY_ROOT / relative_path).read_text(encoding="utf-8")


def read_engine_file(relative_path: str) -> str:
    return (ENGINE_ROOT / relative_path).read_text(encoding="utf-8")


def test_production_runtime_safety_mode_preserves_limited_live_policy() -> None:
    script = read_repository_file("scripts/check_server_runtime_safety.sh")

    assert "--strict-live" in script
    assert "--production-live" in script
    assert "MAX_ORDER_AMOUNT_KRW가 5000 이하" in script
    assert "Production LIVE에서는 ai-trade-scheduler가 실행 중이어야 합니다" in script
    assert "get_env_value TRADING_USER_ID" in script
    assert "TRADING_USER_ID must be a positive integer" in script
    assert "configured trading user exists and is active" in script
    assert 'TRADING_MODE" == "AI_APPROVAL"' in script
    assert 'LIVE_ORDER_CONFIRMATION" == "ENABLE_LIVE_UPBIT_ORDERS"' in script
    assert "DAILY_MAX_ORDER_AMOUNT_KRW가 유효한 양의 정수가 아닙니다" in script
    assert "더 보수적인 유효한 안전 정책입니다" in script
    assert "Upbit Order Chance preflight가 활성화되어 있습니다" in script
    assert "current order-condition preflight는 사용하지 않습니다" in script
    assert 'fail_check "production-live: DAILY_MAX_ORDER_AMOUNT_KRW가 MAX' not in script
    assert "LIVE_ORDER_CONFIRMATION=${" not in script


def test_production_runtime_safety_does_not_print_runtime_value_summary() -> None:
    script = read_repository_file("scripts/check_server_runtime_safety.sh")

    summary_guard = 'if [[ "$MODE" != "production-live" ]]; then'
    summary_guard_start = script.index(summary_guard)
    summary_start = script.index(
        'echo ".env 라이브 관련 요약(비밀값 제외):"', summary_guard_start
    )
    summary_guard_end = script.index("\nfi\n", summary_start)
    production_start = script.index(
        'if [[ "$MODE" == "production-live" ]]; then', summary_guard_end
    )

    assert summary_guard_start < summary_start < summary_guard_end < production_start
    summary_block = script[summary_start:summary_guard_end]
    for setting in (
        "TRADING_MODE",
        "ORDER_EXECUTION_MODE",
        "LIVE_ORDER_ENABLED",
        "MAX_ORDER_AMOUNT_KRW",
        "DAILY_MAX_ORDER_AMOUNT_KRW",
        "ALLOWED_MARKETS",
        "MARKET_UNIVERSE_MODE",
        "LIVE_DYNAMIC_MARKET_ENABLED",
        "AI_ANALYSIS_SCHEDULER_ENABLED",
        "AI_ANALYSIS_SCHEDULE_TIMES",
    ):
        raw_value_echo = f'echo "- {setting}=${{{setting}'
        assert raw_value_echo in summary_block
        assert script.count(raw_value_echo) == 1

    production_block = script[production_start:]
    assert '[[ "$TRADING_MODE" == "AI_APPROVAL" ]]' in production_block
    assert '[[ "$ORDER_EXECUTION_MODE" == "LIVE" ]]' in production_block
    assert '[[ "$LIVE_ORDER_ENABLED" == "true" ]]' in production_block
    assert '[[ -n "$AI_ANALYSIS_SCHEDULE_TIMES" ]]' in production_block
    assert 'is_positive_integer "$MAX_ORDER_AMOUNT_KRW"' in production_block
    assert 'is_positive_integer "$DAILY_MAX_ORDER_AMOUNT_KRW"' in production_block


def test_deploy_script_is_fast_forward_exact_sha_and_fail_closed() -> None:
    script = read_repository_file("scripts/deploy_production.sh")

    assert "set -euo pipefail" in script
    assert "git merge --ff-only refs/remotes/origin/main" in script
    assert "--expected-sha" in script
    assert "git reset" not in script
    assert "git stash" not in script
    assert "docker compose down" not in script
    assert "migration downgrade" not in script
    assert "DEPLOY_PRODUCTION_FROM_TEMP" in script
    assert script.index("--help|-h)") < script.index("for required_command")
    assert script.index(
        'CURRENT_STAGE="Compose configuration validation"'
    ) < script.index('CURRENT_STAGE="fetch and exact SHA validation"')
    assert script.index(
        'CURRENT_STAGE="fetch and exact SHA validation"'
    ) < script.index('CURRENT_STAGE="database backup"')
    assert script.index('CURRENT_STAGE="database backup"') < script.index(
        'CURRENT_STAGE="environment backup"'
    )
    assert script.index('CURRENT_STAGE="environment backup"') < script.index(
        'CURRENT_STAGE="scheduler stop"'
    )
    assert script.index('CURRENT_STAGE="scheduler stop"') < script.index(
        'CURRENT_STAGE="fast-forward main update"'
    )
    assert script.index('CURRENT_STAGE="all application image build"') < script.index(
        'CURRENT_STAGE="application runtime stop"'
    )
    assert script.index('CURRENT_STAGE="application runtime stop"') < script.index(
        'CURRENT_STAGE="database migration"'
    )
    for service in (
        "migrate",
        "telegram-listener",
        "mock-order-retry-worker",
        "live-order-reconciliation-worker",
        "account-activity-sync-worker",
        "bot-trading-pnl-worker",
        "portfolio-performance-worker",
        "operational-alert-worker",
        "ai-trade-analysis",
        "ai-trade-scheduler",
    ):
        assert service in script


def test_ci_covers_all_branches_profiles_and_shell_syntax() -> None:
    workflow = read_repository_file(".github/workflows/ci.yml")

    for branch_pattern in (
        "main",
        '"feature/**"',
        '"fix/**"',
        '"refactor/**"',
        '"chore/**"',
        '"docs/**"',
        '"ci/**"',
    ):
        assert branch_pattern in workflow
    assert "bash -n scripts/check_server_runtime_safety.sh" in workflow
    assert "bash -n scripts/deploy_production.sh" in workflow
    assert "bash -n scripts/backup_db.sh" in workflow
    assert 'python-version-file: "trading-engine/.python-version"' in workflow
    for command in (
        "uv sync --dev --locked",
        "uv run alembic upgrade head",
        "uv run ruff format --check .",
        "uv run ruff check .",
        "uv run pytest -q",
    ):
        assert f"working-directory: trading-engine\n        run: {command}" in workflow
    assert (
        "docker compose --profile manual --profile scheduler config --quiet" in workflow
    )
    assert "docker compose --profile manual --profile scheduler build" in workflow


def test_production_workflow_is_manual_exact_sha_and_verified_ssh_only() -> None:
    workflow = read_repository_file(".github/workflows/deploy-production.yml")

    assert "on:\n  workflow_dispatch:" in workflow
    assert "\n  push:" not in workflow
    assert "confirmation" in workflow
    assert '!= "DEPLOY"' in workflow
    assert 'GITHUB_REF" != "refs/heads/main' in workflow
    assert "EXPECTED_SHA: ${{ github.sha }}" in workflow
    assert '--expected-sha "$EXPECTED_SHA"' in workflow
    assert "cancel-in-progress: false" in workflow
    assert "contents: read" in workflow
    assert "StrictHostKeyChecking=yes" in workflow
    assert "StrictHostKeyChecking=no" not in workflow
    assert 'git show "${EXPECTED_SHA}:scripts/deploy_production.sh"' in workflow


def test_reconciliation_worker_is_in_default_runtime_and_all_deploy_stages() -> None:
    compose = read_repository_file("docker-compose.yml")
    service = compose.split("  live-order-reconciliation-worker:", 1)[1].split(
        "\nsecrets:", 1
    )[0]
    assert "profiles:" not in service
    assert "restart: unless-stopped" in service
    assert "condition: service_healthy" in service
    assert "condition: service_completed_successfully" in service
    assert "scripts.run_live_order_reconciliation_worker" in service
    deploy = read_repository_file("scripts/deploy_production.sh")
    stages = [
        "all application image build",
        "application runtime stop",
        "default runtime recreate",
        "post-deployment health check",
    ]
    for stage in stages:
        block = deploy.split(f'CURRENT_STAGE="{stage}"', 1)[1].split(
            "CURRENT_STAGE=", 1
        )[0]
        assert "live-order-reconciliation-worker" in block
    safety = read_repository_file("scripts/check_server_runtime_safety.sh")
    production_block = safety.split(
        'if [[ "$MODE" == "production-live" ]]; then\n  container_running "crypto-trading-ai-trade-scheduler"',
        1,
    )[1].split("elif container_running", 1)[0]
    assert "crypto-trading-live-order-reconciliation-worker" in production_block
    assert "LIVE_ORDER_RECONCILIATION_ENABLED" in production_block


def test_bot_pnl_worker_is_db_only_default_runtime_and_deploy_managed() -> None:
    compose = read_repository_file("docker-compose.yml")
    service = compose.split("  bot-trading-pnl-worker:", 1)[1].split("\nsecrets:", 1)[0]
    assert "profiles:" not in service
    assert "restart: unless-stopped" in service
    assert "scripts.run_bot_trading_pnl_worker" in service
    secret_block = service.split("    secrets:", 1)[1].split("    depends_on:", 1)[0]
    assert "postgres_password" in secret_block
    assert "upbit_access_key" not in secret_block
    assert "upbit_secret_key" not in secret_block
    assert "openai_api_key" not in secret_block
    assert "telegram_bot_token" not in secret_block
    for variable in (
        "OPENAI_API_KEY_FILE",
        "TELEGRAM_BOT_TOKEN_FILE",
        "UPBIT_ACCESS_KEY_FILE",
        "UPBIT_SECRET_KEY_FILE",
    ):
        assert f'{variable}: ""' in service
    deploy = read_repository_file("scripts/deploy_production.sh")
    for stage in (
        "all application image build",
        "application runtime stop",
        "default runtime recreate",
        "post-deployment health check",
    ):
        block = deploy.split(f'CURRENT_STAGE="{stage}"', 1)[1].split(
            "CURRENT_STAGE=", 1
        )[0]
        assert "bot-trading-pnl-worker" in block
    worker = read_engine_file("scripts/run_bot_trading_pnl_worker.py")
    for forbidden in ("UpbitClient", "OpenAI", "Telegram", "requests", "httpx"):
        assert forbidden not in worker


def test_portfolio_performance_worker_is_opt_in_and_minimum_secret() -> None:
    compose = read_repository_file("docker-compose.yml")
    service = compose.split("  portfolio-performance-worker:", 1)[1].split(
        "  operational-alert-worker:", 1
    )[0]
    assert "profiles:" not in service
    assert "restart: unless-stopped" in service
    assert "scripts.run_portfolio_performance_worker" in service
    secret_block = service.split("    secrets:", 1)[1].split("    depends_on:", 1)[0]
    assert "postgres_password" in secret_block
    for forbidden_secret in (
        "upbit_access_key",
        "upbit_secret_key",
        "openai_api_key",
        "telegram_bot_token",
    ):
        assert forbidden_secret not in secret_block
    worker = read_engine_file("scripts/run_portfolio_performance_worker.py")
    assert "portfolio_performance_enabled" in worker
    for forbidden in (
        "create_market_buy_order",
        "create_market_sell_order",
        "Telegram",
        "OpenAI",
    ):
        assert forbidden not in worker
    deploy = read_repository_file("scripts/deploy_production.sh")
    for stage in (
        "all application image build",
        "application runtime stop",
        "default runtime recreate",
        "post-deployment health check",
    ):
        block = deploy.split(f'CURRENT_STAGE="{stage}"', 1)[1].split(
            "CURRENT_STAGE=", 1
        )[0]
        assert "portfolio-performance-worker" in block
    safety = read_repository_file("scripts/check_server_runtime_safety.sh")
    assert "PORTFOLIO_PERFORMANCE_ENABLED" in safety
    assert "거래 실행에는 영향이 없습니다" in safety


def test_recommendation_outcome_worker_is_opt_in_public_only_and_deploy_managed() -> (
    None
):
    compose = read_repository_file("docker-compose.yml")
    service = re.split(
        r"\n(?:  [\w-]+:|secrets:)",
        compose.split("  recommendation-outcome-worker:", 1)[1],
        maxsplit=1,
    )[0]
    assert "scripts.run_recommendation_outcome_worker" in service
    assert "postgres_password" in service
    for forbidden in (
        "openai_api_key",
        "telegram_bot_token\n",
        "upbit_access_key\n",
        "upbit_secret_key\n",
    ):
        assert f"- {forbidden}" not in service
    worker = read_engine_file("scripts/run_recommendation_outcome_worker.py")
    assert "recommendation_outcome_enabled" in worker
    for forbidden in ("create_order", "OpenAI", "Telegram", "ApprovalRequest"):
        assert forbidden not in worker
    deploy = read_repository_file("scripts/deploy_production.sh")
    assert deploy.count("recommendation-outcome-worker") >= 4
    safety = read_repository_file("scripts/check_server_runtime_safety.sh")
    assert "crypto-trading-recommendation-outcome-worker" in safety
    assert "RESEARCH_CANDIDATE_OUTCOME_ENABLED" in safety
    assert "Research Candidate Outcome analytics가 비활성화" in safety
    assert "Shadow Selection Evaluation analytics가 비활성화" in safety
    assert "거래 실행에는 영향이 없습니다" in safety
    assert "research-candidate-outcome-worker:" not in compose


def test_operational_alert_worker_is_minimum_secret_default_runtime() -> None:
    compose = read_repository_file("docker-compose.yml")
    service = compose.split("  operational-alert-worker:", 1)[1].split("\nsecrets:", 1)[
        0
    ]
    assert "profiles:" not in service
    assert "restart: unless-stopped" in service
    assert "scripts.run_operational_alert_worker" in service
    secret_block = service.split("    secrets:", 1)[1].split("    depends_on:", 1)[0]
    assert "postgres_password" in secret_block
    assert "telegram_bot_token" in secret_block
    assert "upbit_access_key" not in secret_block
    assert "upbit_secret_key" not in secret_block
    assert "openai_api_key" not in secret_block
    for variable in (
        "OPENAI_API_KEY_FILE",
        "UPBIT_ACCESS_KEY_FILE",
        "UPBIT_SECRET_KEY_FILE",
    ):
        assert f'{variable}: ""' in service
    deploy = read_repository_file("scripts/deploy_production.sh")
    for stage in (
        "all application image build",
        "application runtime stop",
        "default runtime recreate",
        "post-deployment health check",
    ):
        block = deploy.split(f'CURRENT_STAGE="{stage}"', 1)[1].split(
            "CURRENT_STAGE=", 1
        )[0]
        assert "operational-alert-worker" in block
    worker = read_engine_file("scripts/run_operational_alert_worker.py")
    for forbidden in ("UpbitClient", "OpenAI", "requests", "httpx"):
        assert forbidden not in worker


def test_operational_alert_diagnostic_is_read_only_and_network_free() -> None:
    diagnostic = read_engine_file("scripts/check_operational_alerts.py")
    for forbidden in (
        ".add(",
        ".flush(",
        ".commit(",
        "TelegramClient",
        "UpbitClient",
        "OpenAI",
        "requests",
        "httpx",
    ):
        assert forbidden not in diagnostic
    assert "session.rollback()" in diagnostic


def test_account_activity_worker_is_opt_in_get_only_and_minimum_secret() -> None:
    compose = read_repository_file("docker-compose.yml")
    service = compose.split("  account-activity-sync-worker:", 1)[1].split(
        "  bot-trading-pnl-worker:", 1
    )[0]
    assert "restart: unless-stopped" in service
    assert "scripts.run_account_activity_sync_worker" in service
    secret_block = service.split("    secrets:", 1)[1].split("    depends_on:", 1)[0]
    for required in ("postgres_password", "upbit_access_key", "upbit_secret_key"):
        assert required in secret_block
    assert "openai_api_key" not in secret_block
    assert "telegram_bot_token" not in secret_block
    for variable in ("OPENAI_API_KEY_FILE", "TELEGRAM_BOT_TOKEN_FILE"):
        assert f'{variable}: ""' in service

    worker = read_engine_file("scripts/run_account_activity_sync_worker.py")
    assert "account_activity_sync_enabled" in worker
    for forbidden in (
        "create_market_buy_order",
        "create_market_sell_order",
        "withdraws/coin",
        "withdraws/krw",
        "Telegram",
        "OpenAI",
    ):
        assert forbidden not in worker

    deploy = read_repository_file("scripts/deploy_production.sh")
    for stage in (
        "all application image build",
        "application runtime stop",
        "default runtime recreate",
        "post-deployment health check",
    ):
        block = deploy.split(f'CURRENT_STAGE="{stage}"', 1)[1].split(
            "CURRENT_STAGE=", 1
        )[0]
        assert "account-activity-sync-worker" in block


def test_account_activity_scripts_do_not_contain_write_endpoints_or_other_systems() -> (
    None
):
    combined = "\n".join(
        read_engine_file(path)
        for path in (
            "scripts/sync_account_activities.py",
            "scripts/check_upbit_account_activity_access.py",
            "scripts/run_account_activity_sync_worker.py",
            "crypto_trading_bot/services/account_activity_sync_service.py",
        )
    )
    for forbidden in (
        "create_market_buy_order",
        "create_market_sell_order",
        "/v1/withdraws/coin",
        "/v1/withdraws/krw",
        "cancel_order",
        "TelegramClient",
        "OpenAI",
        "BotInventoryLot",
        "PortfolioPositionSnapshot",
        "LiveExecutionLedgerService",
    ):
        assert forbidden not in combined


@pytest.mark.parametrize(
    ("name", "disabled_message"),
    [
        ("research-lifecycle", "Research Lifecycle은 정상 비활성 상태"),
        ("research-candidate-automation", "연구 후보 자동화는 정상 비활성 상태"),
    ],
)
def test_research_workers_are_db_only_default_runtime_and_deploy_managed(
    name, disabled_message
) -> None:
    worker = f"{name}-worker"
    module = name.replace("-", "_")
    compose = read_repository_file("docker-compose.yml")
    service = re.split(
        r"\n(?:  [\w-]+:|secrets:)", compose.split(f"  {worker}:", 1)[1], maxsplit=1
    )[0]
    assert "profiles:" not in service
    assert "restart: unless-stopped" in service
    assert f"scripts.run_{module}_worker" in service
    assert "condition: service_healthy" in service
    assert "condition: service_completed_successfully" in service
    secrets = service.split("    secrets:", 1)[1].split("    depends_on:", 1)[0]
    assert secrets.strip() == "- postgres_password"
    for name in (
        "OPENAI_API_KEY",
        "OPENAI_API_KEY_FILE",
        "TELEGRAM_BOT_TOKEN",
        "TELEGRAM_BOT_TOKEN_FILE",
        "UPBIT_ACCESS_KEY",
        "UPBIT_ACCESS_KEY_FILE",
        "UPBIT_SECRET_KEY",
        "UPBIT_SECRET_KEY_FILE",
        "COINGECKO_API_KEY",
    ):
        assert f'{name}: ""' in service
    deploy = read_repository_file("scripts/deploy_production.sh")
    for stage in (
        "all application image build",
        "application runtime stop",
        "default runtime recreate",
        "post-deployment health check",
    ):
        block = deploy.split(f'CURRENT_STAGE="{stage}"', 1)[1].split(
            "CURRENT_STAGE=", 1
        )[0]
        assert worker in block
    safety = read_repository_file("scripts/check_server_runtime_safety.sh")
    assert f"crypto-trading-{worker}" in safety
    assert disabled_message in safety
    combined = read_engine_file(f"scripts/run_{module}_worker.py") + read_engine_file(
        f"crypto_trading_bot/services/{module}_service.py"
    )
    for forbidden in (
        "UpbitClient",
        "OpenAI",
        "TelegramClient",
        "FullLivePolicyActivationService",
        "ShadowPolicyPromotionApprovalService",
        "create_order",
    ):
        assert forbidden not in combined


def test_shadow_review_worker_mounts_only_db_and_telegram_and_is_deploy_managed():
    worker = "shadow-review-monitor-worker"
    compose = read_repository_file("docker-compose.yml")
    service = compose.split(f"  {worker}:", 1)[1].split("\nsecrets:", 1)[0]
    secrets = service.split("    secrets:", 1)[1].split("    depends_on:", 1)[0]
    assert secrets.split() == ["-", "postgres_password", "-", "telegram_bot_token"]
    assert "condition: service_healthy" in service
    assert "condition: service_completed_successfully" in service
    assert "scripts.run_shadow_review_monitor_worker" in service
    for name in ("UPBIT_ACCESS_KEY", "UPBIT_SECRET_KEY", "OPENAI_API_KEY"):
        assert f'{name}: ""' in service and f'{name}_FILE: ""' in service
    deploy = read_repository_file("scripts/deploy_production.sh")
    for stage in (
        "all application image build",
        "application runtime stop",
        "default runtime recreate",
        "post-deployment health check",
    ):
        block = deploy.split(f'CURRENT_STAGE="{stage}"', 1)[1].split(
            "CURRENT_STAGE=", 1
        )[0]
        assert worker in block
    safety = read_repository_file("scripts/check_server_runtime_safety.sh")
    assert f"crypto-trading-{worker}" in safety
    assert "shadow_review_telegram_notifications_enabled" in safety
    assert "OUTBOX_ONLY) pass_check" in safety
    assert "Shadow Review 설정 검증에 실패했습니다." in safety


@pytest.mark.parametrize("policy_telegram_enabled", ["false", "true"])
def test_compose_isolates_telegram_settings_from_workers_without_a_bot(
    tmp_path, policy_telegram_enabled
) -> None:
    docker = shutil.which("docker")
    if (
        docker is None
        or subprocess.run(
            [docker, "compose", "version"], capture_output=True, check=False
        ).returncode
    ):
        pytest.skip("Docker Compose CLI is required to resolve service environments")

    telegram_flags = {
        "SHADOW_REVIEW_TELEGRAM_NOTIFICATIONS_ENABLED": "true",
        "POLICY_TELEGRAM_REVIEW_ENABLED": policy_telegram_enabled,
        "POLICY_TELEGRAM_APPROVAL_ENABLED": policy_telegram_enabled,
    }
    fixture_env = tmp_path / "worker-settings.env"
    fixture_env.write_text(
        "".join(f"{name}={value}\n" for name, value in telegram_flags.items())
        + "RESEARCH_LIFECYCLE_ENABLED=true\n"
        + "RESEARCH_LIFECYCLE_RECORD_GATE_EVIDENCE=true\n",
        encoding="utf-8",
    )
    compose = tmp_path / "compose.yml"
    compose.write_text(
        read_repository_file("docker-compose.yml").replace(
            "      - .env\n", f"      - {fixture_env.name}\n"
        ),
        encoding="utf-8",
    )
    resolved = subprocess.run(
        [
            docker,
            "compose",
            "--project-name",
            "worker-settings-test",
            "--env-file",
            str(fixture_env),
            "-f",
            str(compose),
            "--profile",
            "manual",
            "--profile",
            "scheduler",
            "config",
            "--format",
            "json",
        ],
        cwd=tmp_path,
        capture_output=True,
        check=True,
        text=True,
        encoding="utf-8",
    )
    services = json.loads(resolved.stdout)["services"]
    for name in (
        "account-activity-sync-worker",
        "bot-trading-pnl-worker",
        "portfolio-performance-worker",
        "recommendation-outcome-worker",
        "research-candidate-automation-worker",
        "research-lifecycle-worker",
    ):
        service = services[name]
        env = service["environment"]
        assert {flag: env.get(flag) for flag in telegram_flags} == dict.fromkeys(
            telegram_flags, "false"
        ), name
        assert env["TELEGRAM_BOT_TOKEN"] == env["TELEGRAM_BOT_TOKEN_FILE"] == ""
        assert "telegram_bot_token" not in {
            secret["source"] for secret in service["secrets"]
        }

    for name in ("shadow-review-monitor-worker", "telegram-listener"):
        env = services[name]["environment"]
        assert {flag: env[flag] for flag in telegram_flags} == telegram_flags, name
        assert env["TELEGRAM_BOT_TOKEN_FILE"] == "/run/secrets/telegram_bot_token"

    research = services["research-lifecycle-worker"]["environment"]
    assert research["RESEARCH_LIFECYCLE_ENABLED"] == "true"
    assert research["RESEARCH_LIFECYCLE_RECORD_GATE_EVIDENCE"] == "true"


def test_policy_review_reuses_single_listener_and_checks_runtime_flags():
    compose = read_repository_file("docker-compose.yml")
    assert compose.count("scripts.run_telegram_approval_listener") == 1
    for worker in ("telegram-listener", "shadow-review-monitor-worker"):
        service = re.split(
            r"\n(?:  [\w-]+:|secrets:)",
            compose.split(f"  {worker}:", 1)[1],
            maxsplit=1,
        )[0]
        assert "env_file:\n      - .env" in service
    safety = read_repository_file("scripts/check_server_runtime_safety.sh")
    assert "docker compose exec -T telegram-listener python" in safety
    assert "policy_telegram_admin_ids" in safety and "REVIEW_ONLY) pass_check" in safety
    assert "Telegram 정책 설정 검증에 실패했습니다." in safety
    listener = read_engine_file("scripts/run_telegram_approval_listener.py")
    assert listener.count("telegram_client.get_updates(") == 1
