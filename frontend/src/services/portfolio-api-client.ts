import {
  parseActivitySyncStatus,
  parseActivityPage,
  parseOrderPage,
  parseOrderFillPage,
  parseRealizedPnlPage,
  parseFifoMatchesPage,
} from '@/lib/analysis-api-parser';
import { sameScope } from '@/lib/overview-api-parser';
import { validId } from '@/lib/research-api-parser';
import type { Page, Scope } from '@/types/overview-api';
import { OverviewApiError, readAccountApi } from './overview-api-client';

const pageSize = 20;
function pageQuery(page: number) {
  if (!Number.isSafeInteger(page) || page < 0 || page * pageSize > 1_000_000)
    throw new OverviewApiError('input');
  return `page=${page}&size=${pageSize}`;
}
function checkedPage<T extends Page<unknown>>(data: T, page: number) {
  if (data.size !== pageSize || data.page !== page) throw new OverviewApiError('data');
  return data;
}

export type ActivityType = ReturnType<typeof parseActivityPage>['items'][number]['activityType'];
export type OrderHistorySource = 'orders' | 'realized-pnl';
export type RealizedSell = ReturnType<typeof parseRealizedPnlPage>['items'][number];

export const portfolioApi = {
  activitySyncStatus(signal?: AbortSignal) {
    return readAccountApi(
      '/api/v1/portfolio/activities/sync-status',
      parseActivitySyncStatus,
      signal,
    );
  },
  activities(type: ActivityType | '', page: number, signal?: AbortSignal) {
    const params = new URLSearchParams(pageQuery(page));
    if (type) params.set('type', type);
    return readAccountApi(
      `/api/v1/portfolio/activities?${params}`,
      (raw) => {
        const data = checkedPage(parseActivityPage(raw), page);
        if (type && data.items.some((row) => row.activityType !== type))
          throw new OverviewApiError('consistency');
        return data;
      },
      signal,
    );
  },
  realizedPnl(page: number, signal?: AbortSignal) {
    return readAccountApi(
      `/api/v1/portfolio/realized-pnl?${pageQuery(page)}`,
      (raw) => checkedPage(parseRealizedPnlPage(raw), page),
      signal,
    );
  },
  orders(page: number, signal?: AbortSignal) {
    return readAccountApi(
      `/api/v1/portfolio/orders?${pageQuery(page)}`,
      (raw) => checkedPage(parseOrderPage(raw), page),
      signal,
    );
  },
  orderById(source: OrderHistorySource, orderId: string, scope: Scope, signal?: AbortSignal) {
    if (!validId(orderId)) throw new OverviewApiError('input');
    return readAccountApi(
      `/api/v1/portfolio/${source}?orderId=${orderId}`,
      (raw) => {
        const result = source === 'orders' ? parseOrderPage(raw) : parseRealizedPnlPage(raw);
        const [item] = result.items;
        if (
          result.page !== 0 ||
          result.size !== 1 ||
          result.totalElements !== '1' ||
          item?.id !== orderId ||
          !sameScope(result.scope, scope)
        )
          throw new OverviewApiError('consistency');
        return { scope: result.scope, item, generatedAt: result.generatedAt };
      },
      signal,
    );
  },
  fills(orderId: string, scope: Scope, page: number, signal?: AbortSignal) {
    if (!validId(orderId)) throw new OverviewApiError('input');
    return readAccountApi(
      `/api/v1/portfolio/orders/${orderId}/fills?${pageQuery(page)}`,
      (raw) => {
        const data = checkedPage(parseOrderFillPage(raw), page);
        if (data.orderId !== orderId || !sameScope(data.scope, scope))
          throw new OverviewApiError('consistency');
        return data;
      },
      signal,
    );
  },
  fifoMatches(orderId: string, scope: Scope, page: number, signal?: AbortSignal) {
    if (!validId(orderId)) throw new OverviewApiError('input');
    return readAccountApi(
      `/api/v1/portfolio/realized-pnl/${orderId}/fifo-matches?${pageQuery(page)}`,
      (raw) => {
        const data = checkedPage(parseFifoMatchesPage(raw), page);
        if (data.sell.id !== orderId || !sameScope(data.scope, scope))
          throw new OverviewApiError('consistency');
        return data;
      },
      signal,
    );
  },
};
