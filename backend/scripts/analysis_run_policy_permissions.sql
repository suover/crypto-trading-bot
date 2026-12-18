GRANT SELECT (analysis_run_id, user_id, exchange, quote_asset, mode, effective_policy_signature)
    ON public.market_universe_policy_runs TO backend_reader;
