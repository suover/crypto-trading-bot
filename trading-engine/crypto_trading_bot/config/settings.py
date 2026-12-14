from hashlib import sha256
from functools import lru_cache
from pathlib import Path
from decimal import Decimal
import re
from typing import Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL


def _configuration_root() -> Path:
    """Keep host .env and relative secret paths at the monorepo root."""
    engine_root = Path(__file__).resolve().parents[2]
    if engine_root.name == "trading-engine" and Path.cwd() == engine_root:
        return engine_root.parent
    # Preserve cwd-relative configuration in /app and other execution contexts.
    return Path.cwd()


class Settings(BaseSettings):
    app_env: str = "local"

    # Explicit identity for the current single-user trading deployment.
    trading_user_id: int | None = None

    # Secret file location used by Docker Compose on the host.
    secret_dir: str = ".secrets"

    # PostgreSQL
    database_url: str = Field(default="", repr=False)
    database_host: str = "localhost"
    database_port: int = 5432
    database_name: str = "crypto_trading_bot"
    database_user: str = "trading_user"
    database_password: str = Field(default="", repr=False)
    database_password_file: str = ""

    # OpenAI
    openai_api_key: str = Field(default="", repr=False)
    openai_api_key_file: str = ""
    openai_trade_model: str = "gpt-5.6-sol"
    openai_reasoning_effort: Literal["", "none", "low", "medium", "high", "xhigh"] = (
        "medium"
    )

    # Telegram
    telegram_bot_token: str = Field(default="", repr=False)
    telegram_bot_token_file: str = ""
    telegram_chat_id: str = ""

    # Upbit
    upbit_access_key: str = Field(default="", repr=False)
    upbit_access_key_file: str = ""
    upbit_secret_key: str = Field(default="", repr=False)
    upbit_secret_key_file: str = ""

    upbit_orderbook_enabled: bool = True
    upbit_orderbook_count: int = 15

    # CoinGecko
    coingecko_enabled: bool = True
    coingecko_api_base_url: str = "https://api.coingecko.com/api/v3"
    coingecko_api_key: str = Field(default="", repr=False)
    coingecko_request_timeout_seconds: float = 5.0
    portfolio_coingecko_asset_mapping: str = ""
    portfolio_excluded_assets: str = ""

    # Fear & Greed Index
    fear_greed_enabled: bool = True
    fear_greed_api_base_url: str = "https://api.alternative.me"
    fear_greed_request_timeout_seconds: float = 5.0

    # Trading
    trading_mode: str = "AI_APPROVAL"
    order_execution_mode: str = "MOCK"
    max_order_amount_krw: int = 10000
    daily_max_order_amount_krw: int = 30000
    allowed_markets: str = "KRW-BTC,KRW-ETH"

    # Market universe. STATIC intentionally remains the rollout-safe default.
    market_universe_mode: Literal["STATIC", "DYNAMIC"] = "STATIC"
    market_universe_exchange: str = "UPBIT"
    market_universe_quote_asset: str = "KRW"
    market_universe_top_n: int = 7
    market_universe_prefilter_n: int = 20
    market_universe_min_24h_trade_value_krw: Decimal = Decimal("0")
    market_universe_exclude_warnings: bool = True
    market_universe_exclude_cautions: bool = True
    market_blocklist: str = ""
    analysis_timeframes: str = "15m,60m,240m,1d"
    analysis_candle_count: int = 50
    live_dynamic_market_enabled: bool = False

    live_order_enabled: bool = False
    live_order_confirmation: str = Field(default="", repr=False)
    live_order_chance_preflight_enabled: bool = False

    # Read-only status polling; the worker stays idle in non-LIVE mode.
    live_order_reconciliation_enabled: bool = True
    live_order_reconciliation_interval_seconds: int = Field(default=60, ge=10, le=3600)
    live_order_reconciliation_batch_size: int = Field(default=20, ge=1, le=100)

    # DB-only derived bot execution accounting. Disabled until explicitly rolled out.
    bot_trading_pnl_enabled: bool = False
    bot_trading_pnl_interval_seconds: int = Field(default=300, ge=30, le=86400)

    # DB + Telegram operational alerts. Background worker rollout is opt-in.
    operational_alerting_enabled: bool = False
    operational_alert_interval_seconds: int = Field(default=60, ge=10, le=3600)
    live_order_stale_alert_after_seconds: int = Field(default=600, ge=1, le=604800)
    operational_alert_max_retries: int = Field(default=3, ge=0, le=10)
    operational_alert_retry_delays_minutes: str = "1,5,15"

    # Read-only Upbit account activity collection. Rollout is explicitly opt-in.
    account_activity_sync_enabled: bool = False
    account_activity_sync_interval_seconds: int = Field(default=300, ge=30, le=86400)
    account_activity_sync_overlap_hours: int = Field(default=168, ge=1, le=720)

    # Derived account-level performance. Rollout is explicitly opt-in.
    portfolio_performance_enabled: bool = False
    portfolio_performance_interval_seconds: int = Field(default=300, ge=30, le=86400)

    # Public-market, derived recommendation analytics. Rollout is opt-in.
    recommendation_outcome_enabled: bool = False
    recommendation_outcome_interval_seconds: int = Field(default=300, ge=30, le=86400)
    recommendation_outcome_horizons_minutes: str = "60,240,1440"
    recommendation_outcome_batch_size: int = Field(default=50, ge=1, le=500)

    # Ranking-candidate future market movement. Shares the public-data worker.
    research_candidate_outcome_enabled: bool = False
    research_candidate_outcome_interval_seconds: int = Field(
        default=300, ge=30, le=86400
    )
    research_candidate_outcome_horizons_minutes: str = "60,240,1440"
    research_candidate_outcome_batch_size: int = Field(default=20, ge=1, le=500)

    # DB-only Shadow selection evidence. Shares the analytics worker, opt-in.
    shadow_selection_evaluation_enabled: bool = False
    shadow_selection_evaluation_interval_seconds: int = Field(
        default=300, ge=30, le=86400
    )

    # In-pipeline, DB-only research dataset. Disabled by default for safe rollout.
    strategy_replay_dataset_enabled: bool = False

    # DB-only Gate evaluation and optional Shadow enrollment, never activation.
    research_lifecycle_enabled: bool = False
    research_lifecycle_record_gate_evidence: bool = False
    research_auto_shadow_enrollment_enabled: bool = False
    research_lifecycle_interval_seconds: int = Field(default=21600, ge=60, le=604800)
    research_lifecycle_batch_size: int = Field(default=10, ge=1, le=500)

    # DB-only candidate discovery and separately gated registry writes.
    research_candidate_automation_enabled: bool = False
    research_candidate_auto_registration_enabled: bool = False
    research_candidate_automation_interval_seconds: int = Field(
        default=86400, ge=60, le=604800
    )
    research_candidate_min_new_snapshots: int = Field(default=21, ge=1, le=10000)
    research_candidate_generation_step: Decimal = Field(
        default=Decimal("0.05"), gt=0, le=Decimal("0.10"), allow_inf_nan=False
    )
    research_candidate_max_registrations_per_cycle: int = Field(default=5, ge=1, le=100)
    research_candidate_max_registered_per_context: int = Field(
        default=30, ge=1, le=10000
    )

    # Shadow Review monitoring and Telegram delivery are independent opt-ins.
    shadow_review_monitor_enabled: bool = False
    shadow_review_telegram_notifications_enabled: bool = False
    shadow_review_monitor_interval_seconds: int = Field(default=21600, ge=60, le=604800)
    shadow_review_monitor_batch_size: int = Field(default=10, ge=1, le=500)
    shadow_review_notification_max_per_cycle: int = Field(default=5, ge=1, le=100)
    shadow_review_notification_max_retries: int = Field(default=3, ge=0, le=10)
    shadow_review_notification_retry_delays_minutes: str = "1,5,15"

    # Policy buttons share Telegram polling but use their own authorization.
    policy_telegram_review_enabled: bool = False
    policy_telegram_approval_enabled: bool = False
    policy_telegram_allowed_user_ids: str = ""
    policy_telegram_review_token_ttl_seconds: int = Field(
        default=604800, ge=60, le=2592000
    )
    policy_telegram_confirmation_ttl_seconds: int = Field(default=900, ge=30, le=3600)

    # Mock order retry
    mock_order_retry_max_retries: int = 3
    mock_order_retry_delays_minutes: str = "5,15,30"

    # Scheduler
    ai_analysis_scheduler_enabled: bool = True
    ai_analysis_schedule_times: str = "09:00"
    ai_analysis_run_on_startup: bool = False

    @field_validator("market_universe_mode", mode="before")
    @classmethod
    def normalize_market_universe_mode(cls, value: object) -> object:
        return value.strip().upper() if isinstance(value, str) else value

    @field_validator("trading_user_id", mode="before")
    @classmethod
    def validate_trading_user_id(cls, value: object) -> object:
        if value is None or value == "":
            return None
        if isinstance(value, bool):
            raise ValueError("TRADING_USER_ID must be a positive integer")
        if isinstance(value, str):
            normalized = value.strip()
            if not normalized:
                return None
            if not normalized.isdecimal():
                raise ValueError("TRADING_USER_ID must be a positive integer")
            value = int(normalized)
        if not isinstance(value, int) or value <= 0:
            raise ValueError("TRADING_USER_ID must be a positive integer")
        return value

    @staticmethod
    def _read_secret_file(
        file_path: str,
        variable_name: str,
        *,
        required: bool,
    ) -> str:
        path = Path(file_path)
        if not path.is_absolute():
            path = _configuration_root() / path

        try:
            value = path.read_text(encoding="utf-8").strip()
        except OSError as exc:
            raise ValueError(f"{variable_name}_FILE could not be read: {path}") from exc

        if required and not value:
            raise ValueError(f"{variable_name}_FILE must not be empty")

        return value

    @classmethod
    def _resolve_secret(
        cls,
        *,
        variable_name: str,
        direct_value: str,
        file_path: str,
        required: bool = False,
    ) -> str:
        normalized_file_path = file_path.strip()

        if normalized_file_path:
            return cls._read_secret_file(
                normalized_file_path,
                variable_name,
                required=required,
            )

        normalized_direct_value = direct_value.strip()

        if required and not normalized_direct_value:
            raise ValueError(
                f"{variable_name} or {variable_name}_FILE must be configured"
            )

        return normalized_direct_value

    @model_validator(mode="after")
    def resolve_secret_values(self) -> "Settings":
        self.openai_api_key = self._resolve_secret(
            variable_name="OPENAI_API_KEY",
            direct_value=self.openai_api_key,
            file_path=self.openai_api_key_file,
        )

        self.telegram_bot_token = self._resolve_secret(
            variable_name="TELEGRAM_BOT_TOKEN",
            direct_value=self.telegram_bot_token,
            file_path=self.telegram_bot_token_file,
        )

        self.upbit_access_key = self._resolve_secret(
            variable_name="UPBIT_ACCESS_KEY",
            direct_value=self.upbit_access_key,
            file_path=self.upbit_access_key_file,
        )

        self.upbit_secret_key = self._resolve_secret(
            variable_name="UPBIT_SECRET_KEY",
            direct_value=self.upbit_secret_key,
            file_path=self.upbit_secret_key_file,
        )

        if self.database_password_file.strip() or self.database_password.strip():
            database_password = self._resolve_secret(
                variable_name="DATABASE_PASSWORD",
                direct_value=self.database_password,
                file_path=self.database_password_file,
                required=True,
            )

            self.database_url = URL.create(
                drivername="postgresql+psycopg",
                username=self.database_user,
                password=database_password,
                host=self.database_host,
                port=self.database_port,
                database=self.database_name,
            ).render_as_string(hide_password=False)

        elif not self.database_url.strip():
            raise ValueError(
                "Database configuration requires DATABASE_PASSWORD_FILE or DATABASE_URL"
            )

        if self.market_universe_top_n <= 0:
            raise ValueError("MARKET_UNIVERSE_TOP_N must be greater than 0")
        if self.market_universe_prefilter_n < self.market_universe_top_n:
            raise ValueError(
                "MARKET_UNIVERSE_PREFILTER_N must be at least MARKET_UNIVERSE_TOP_N"
            )
        if not 1 <= self.analysis_candle_count <= 200:
            raise ValueError("ANALYSIS_CANDLE_COUNT must be between 1 and 200")
        if (
            not self.market_universe_min_24h_trade_value_krw.is_finite()
            or self.market_universe_min_24h_trade_value_krw < 0
        ):
            raise ValueError(
                "MARKET_UNIVERSE_MIN_24H_TRADE_VALUE_KRW must be finite and non-negative"
            )

        # Validate the configured retry schedule during Settings construction rather
        # than waiting for the background worker to start.
        self.operational_alert_retry_delay_list
        self.portfolio_coingecko_asset_identity_map
        self.recommendation_outcome_horizon_list
        self.research_candidate_outcome_horizon_list
        self.shadow_review_retry_delays
        self.policy_telegram_admin_ids
        if (
            self.policy_telegram_approval_enabled
            and not self.policy_telegram_review_enabled
        ):
            raise ValueError("Telegram policy approval requires policy review")
        telegram_required = (
            self.shadow_review_telegram_notifications_enabled
            or self.policy_telegram_review_enabled
        )
        if self.shadow_review_monitor_enabled or telegram_required:
            destination = self.shadow_review_destination
            if telegram_required:
                if destination is None:
                    raise ValueError(
                        "Shadow Review delivery or policy review requires TELEGRAM_CHAT_ID"
                    )
                if self.policy_telegram_review_enabled and int(destination) < 0:
                    raise ValueError("Telegram policy review requires a private chat")
                if not re.fullmatch(
                    r"[1-9][0-9]*:[A-Za-z0-9_-]{20,128}", self.telegram_bot_token
                ):
                    raise ValueError(
                        "Shadow Review delivery or policy review requires a valid Telegram bot token format"
                    )

        return self

    @property
    def allowed_market_list(self) -> list[str]:
        return [
            market.strip()
            for market in self.allowed_markets.split(",")
            if market.strip()
        ]

    @property
    def market_block_list(self) -> list[str]:
        return [
            market.strip().upper()
            for market in self.market_blocklist.split(",")
            if market.strip()
        ]

    @property
    def portfolio_coingecko_asset_identity_map(self) -> dict[str, str]:
        mapping: dict[str, str] = {}
        for raw_entry in self.portfolio_coingecko_asset_mapping.split(","):
            entry = raw_entry.strip()
            if not entry:
                continue
            asset, separator, coin_id = entry.partition("=")
            normalized_asset = asset.strip().upper()
            normalized_coin_id = coin_id.strip().lower()
            if not separator or not normalized_asset or not normalized_coin_id:
                raise ValueError(
                    "PORTFOLIO_COINGECKO_ASSET_MAPPING entries must use "
                    "ASSET=coingecko-id"
                )
            if normalized_asset in mapping:
                raise ValueError(
                    "PORTFOLIO_COINGECKO_ASSET_MAPPING contains duplicate asset: "
                    f"{normalized_asset}"
                )
            mapping[normalized_asset] = normalized_coin_id
        return mapping

    @property
    def portfolio_excluded_asset_set(self) -> set[str]:
        return {
            asset.strip().upper()
            for asset in self.portfolio_excluded_assets.split(",")
            if asset.strip()
        }

    @property
    def recommendation_outcome_horizon_list(self) -> tuple[int, ...]:
        return self._positive_horizon_list(
            self.recommendation_outcome_horizons_minutes,
            "RECOMMENDATION_OUTCOME_HORIZONS_MINUTES",
        )

    @property
    def research_candidate_outcome_horizon_list(self) -> tuple[int, ...]:
        return self._positive_horizon_list(
            self.research_candidate_outcome_horizons_minutes,
            "RESEARCH_CANDIDATE_OUTCOME_HORIZONS_MINUTES",
        )

    @staticmethod
    def _positive_horizon_list(raw: str, variable_name: str) -> tuple[int, ...]:
        raw_values = raw.split(",")
        if not raw_values or any(not value.strip() for value in raw_values):
            raise ValueError(f"{variable_name} must contain positive integers")
        try:
            horizons = {int(value.strip()) for value in raw_values}
        except ValueError as exc:
            raise ValueError(f"{variable_name} must contain positive integers") from exc
        if not horizons or any(value <= 0 for value in horizons):
            raise ValueError(f"{variable_name} must contain positive integers")
        return tuple(sorted(horizons))

    @property
    def portfolio_valuation_policy_signature(self) -> str | None:
        excluded_assets = self.portfolio_excluded_asset_set
        if not excluded_assets:
            # Legacy snapshots predate policy identity and therefore contain NULL.
            # Keeping the empty policy as NULL avoids a false rollout discontinuity.
            return None
        canonical = ",".join(sorted(excluded_assets))
        digest = sha256(canonical.encode("utf-8")).hexdigest()
        return f"excluded-assets-v1:{digest}"

    @property
    def analysis_timeframe_list(self) -> list[str]:
        aliases = {
            "15m": "15m",
            "60m": "60m",
            "1h": "60m",
            "240m": "240m",
            "4h": "240m",
            "1d": "1d",
            "day": "1d",
        }
        values: list[str] = []
        for raw_value in self.analysis_timeframes.split(","):
            value = raw_value.strip().lower()
            if not value:
                continue
            try:
                normalized = aliases[value]
            except KeyError:
                raise ValueError(
                    f"Unsupported analysis timeframe: {raw_value}"
                ) from None
            if normalized not in values:
                values.append(normalized)
        if not values:
            raise ValueError("analysis_timeframes must not be empty")
        return values

    @property
    def mock_order_retry_delay_list(self) -> list[int]:
        delays = [
            int(value.strip())
            for value in self.mock_order_retry_delays_minutes.split(",")
            if value.strip()
        ]

        if not delays:
            raise ValueError("mock_order_retry_delays_minutes must not be empty")

        if any(delay <= 0 for delay in delays):
            raise ValueError("mock order retry delays must be greater than 0")

        return delays

    @property
    def policy_telegram_admin_ids(self) -> frozenset[int]:
        raw = self.policy_telegram_allowed_user_ids.strip()
        if not raw:
            return frozenset()
        parts = tuple(item.strip() for item in raw.split(","))
        if any(not re.fullmatch(r"[1-9][0-9]{0,15}", item) for item in parts):
            raise ValueError(
                "POLICY_TELEGRAM_ALLOWED_USER_IDS requires positive numeric IDs"
            )
        ids = frozenset(map(int, parts))
        if any(value >= 2**52 for value in ids):
            raise ValueError("Policy Telegram User ID is out of range")
        return ids

    @property
    def shadow_review_destination(self) -> str | None:
        value = self.telegram_chat_id.strip()
        if not value:
            return None
        if not re.fullmatch(r"-?[0-9]{1,16}", value):
            raise ValueError("Shadow Review requires a numeric Telegram chat ID")
        number = int(value)
        if not 0 < abs(number) < 2**52:
            raise ValueError("Shadow Review Telegram chat ID is out of range")
        return str(number)

    @property
    def shadow_review_retry_delays(self) -> tuple[int, ...]:
        raw = self.shadow_review_notification_retry_delays_minutes.strip()
        if raw and not re.fullmatch(r"[0-9]{1,5}(?:\s*,\s*[0-9]{1,5})*", raw):
            raise ValueError(
                "Shadow Review retry delays must be comma-separated integers"
            )
        delays = tuple(int(value) for value in raw.split(",")) if raw else ()
        if len(delays) < self.shadow_review_notification_max_retries or any(
            not 1 <= delay <= 10080 for delay in delays
        ):
            raise ValueError(
                "Shadow Review retry delays must cover retries and be 1–10080 minutes"
            )
        return delays

    @property
    def operational_alert_retry_delay_list(self) -> list[int]:
        try:
            delays = [
                int(value.strip())
                for value in self.operational_alert_retry_delays_minutes.split(",")
                if value.strip()
            ]
        except ValueError:
            raise ValueError(
                "OPERATIONAL_ALERT_RETRY_DELAYS_MINUTES must contain integers"
            ) from None
        if len(delays) < self.operational_alert_max_retries:
            raise ValueError(
                "OPERATIONAL_ALERT_RETRY_DELAYS_MINUTES must cover max retries"
            )
        if any(delay <= 0 for delay in delays):
            raise ValueError("operational alert retry delays must be greater than 0")
        return delays

    model_config = SettingsConfigDict(
        env_file=_configuration_root() / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
