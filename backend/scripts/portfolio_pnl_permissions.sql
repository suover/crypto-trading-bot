GRANT SELECT (id, source_sell_order_log_id, user_id, exchange, market, attribution_method, status,
              sold_quantity, matched_quantity, unmatched_quantity, recognized_net_proceeds_krw,
              recognized_sell_fee_krw, recognized_cost_basis_krw, recognized_realized_pnl_krw)
    ON public.bot_sell_realizations TO backend_reader;

GRANT SELECT (id, source_buy_order_log_id, user_id, exchange, market, opened_at)
    ON public.bot_inventory_lots TO backend_reader;

GRANT SELECT (id, sell_realization_id, buy_lot_id, matched_quantity, allocated_buy_cost_basis_krw,
              allocated_sell_net_proceeds_krw, allocated_sell_fee_krw, realized_pnl_krw)
    ON public.bot_pnl_matches TO backend_reader;
