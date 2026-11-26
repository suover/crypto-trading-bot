GRANT SELECT (id, source_sell_order_log_id, user_id, exchange, market, attribution_method, status,
              sold_quantity, matched_quantity, unmatched_quantity, recognized_net_proceeds_krw,
              recognized_sell_fee_krw, recognized_cost_basis_krw, recognized_realized_pnl_krw)
    ON public.bot_sell_realizations TO backend_reader;
