import { execFileSync } from 'node:child_process';

// Only the disposable HTTPS harness creates this container, role and database.
// The browser and application continue to use the normal read-only API.
export function orderPageFixture(
  sourceOrder: string,
  firstId: number,
  lastId: number,
  action: 'insert' | 'remove',
) {
  const container = process.env.WEB_TEST_DB_CONTAINER ?? '';
  if (!/^web-test-[0-9a-f]{10}$/.test(container)) throw new Error('Fixture container required');
  const sql =
    action === 'insert'
      ? `
        WITH recommendations AS (
          INSERT INTO trade_recommendations (id, analysis_run_id, user_id, exchange, market, action, status, reason)
          SELECT n, r.analysis_run_id, r.user_id, r.exchange, r.market, r.action, r.status, 'order-page-fixture'
          FROM order_logs o JOIN trade_recommendations r ON o.recommendation_id = r.id
          CROSS JOIN generate_series(:'first_id'::bigint, :'last_id'::bigint) n
          WHERE o.id = :'source_id'::bigint
          RETURNING id, user_id, exchange, market
        ), orders AS (
          INSERT INTO order_logs (id, recommendation_id, user_id, exchange, market, trading_mode,
                                  side, order_type, status, executed_quantity, executed_funds_krw)
          SELECT r.id, r.id, r.user_id, r.exchange, r.market, o.trading_mode,
                 o.side, o.order_type, o.status, o.executed_quantity, o.executed_funds_krw
          FROM recommendations r JOIN order_logs o ON o.id = :'source_id'::bigint
          RETURNING id
        )
        INSERT INTO bot_sell_realizations (user_id, exchange, market, source_sell_order_log_id,
            sold_quantity, gross_sell_proceeds_krw, sell_fee_krw, matched_quantity, unmatched_quantity, status)
        SELECT s.user_id, s.exchange, s.market, o.id, s.sold_quantity, s.gross_sell_proceeds_krw,
               s.sell_fee_krw, 0, s.sold_quantity, 'UNMATCHED'
        FROM orders o JOIN bot_sell_realizations s ON s.source_sell_order_log_id = :'source_id'::bigint;`
      : `
        BEGIN;
        DELETE FROM order_logs o USING trade_recommendations r
        WHERE o.recommendation_id = r.id AND r.reason = 'order-page-fixture'
          AND o.id BETWEEN :'first_id'::bigint AND :'last_id'::bigint;
        DELETE FROM trade_recommendations WHERE reason = 'order-page-fixture'
          AND id BETWEEN :'first_id'::bigint AND :'last_id'::bigint;
        COMMIT;`;
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      container,
      'psql',
      '-X',
      '-U',
      'fixture_owner',
      '-d',
      'backend_fixture',
      '-v',
      'ON_ERROR_STOP=1',
      '-v',
      'source_id=' + sourceOrder,
      '-v',
      'first_id=' + firstId,
      '-v',
      'last_id=' + lastId,
    ],
    { input: sql, encoding: 'utf8' },
  );
}
