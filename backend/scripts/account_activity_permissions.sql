GRANT SELECT (id, user_id, exchange, activity_type, origin, market, currency, side, state,
              amount, executed_quantity, executed_funds_krw, occurred_at, completed_at)
    ON public.account_activities TO backend_reader;

GRANT SELECT (exchange_activity_id) ON public.account_activities TO backend_reader;
GRANT SELECT (exchange_order_id) ON public.order_logs TO backend_reader;

GRANT SELECT (id, user_id, exchange, source_type, sync_status, last_attempt_at, last_success_at, last_safe_error_code)
    ON public.account_activity_sync_states TO backend_reader;
