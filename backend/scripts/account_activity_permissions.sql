GRANT SELECT (id, user_id, exchange, activity_type, origin, market, currency, side, state,
              amount, executed_quantity, executed_funds_krw, occurred_at, completed_at)
    ON public.account_activities TO backend_reader;
