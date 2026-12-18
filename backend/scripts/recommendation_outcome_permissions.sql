GRANT SELECT (id, recommendation_id, user_id, exchange, market, horizon_minutes, reference_price,
              end_price, market_return_percentage, directional_result, evaluation_status, safe_reason)
    ON public.trade_recommendation_outcomes TO backend_reader;
