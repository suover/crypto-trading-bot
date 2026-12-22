import { useQuery } from '@tanstack/react-query';
import { EmptyState, Panel, SectionHeading, StatusBadge } from '@/components/common';
import { useSearchParams } from 'react-router';
import { useLinkedOrderNavigation } from '@/hooks/use-linked-order-navigation';
import { accountReadOptions } from '@/hooks/use-overview-api';
import { decimalText, moneySummary, moneyText } from '@/lib/overview-format';
import { validId } from '@/lib/research-api-parser';
import { analysisDetailLabel } from '@/pages/ai-analysis/status-labels';
import { Pages, QueryContent, Time } from '@/pages/overview/api-components';
import { StoredPositions } from '@/pages/overview/StoredPositions';
import { overviewApi } from '@/services/overview-api-client';
import { portfolioApi } from '@/services/portfolio-api-client';
import type { Scope } from '@/types/overview-api';
import { AccountActivityHistory } from './AccountActivityHistory';
import { OrderDetailDrawer } from './OrderDetailDrawer';
import { RealizedPnlHistory } from './RealizedPnlHistory';
import { useOrderHistoryNavigation } from './use-order-history-navigation';
import '@/pages/overview/overview.css';

function OrderHistory({ expectedScope }: { expectedScope?: Scope }) {
  const { page, setPage, selectedId, selectedScope, openOrder, closeOrder } =
    useOrderHistoryNavigation();
  const { linkedOrderId, closeLinkedOrder } = useLinkedOrderNavigation();
  const directId = linkedOrderId && validId(linkedOrderId) ? linkedOrderId : undefined;
  const orderId = selectedId ?? directId;
  const query = useQuery({
    ...accountReadOptions,
    queryKey: ['portfolio-api', 'orders', page],
    queryFn: ({ signal }) => portfolioApi.orders(page, signal),
  });
  return (
    <Panel
      title="봇 주문 이력"
      description="주문 기록 시각순 · LIVE 실거래와 MOCK 모의거래를 구분합니다."
    >
      <QueryContent query={query} expectedScope={expectedScope}>
        {(data) => {
          const selected = data.items.find((order) => order.id === selectedId);
          return (
            <>
              {data.items.length > 0 ? (
                <div className="portfolio-order-history">
                  <div className="table-scroll portfolio-order-scroll">
                    <table className="data-table portfolio-order-table" role="table">
                      <caption className="sr-only">봇 주문 이력</caption>
                      <thead role="rowgroup">
                        <tr role="row">
                          <th scope="col">마켓 / 거래 모드</th>
                          <th scope="col">주문 기록 시각 · KST</th>
                          <th scope="col">방향</th>
                          <th scope="col">주문 상태</th>
                          <th scope="col" className="numeric">
                            체결 수량
                          </th>
                          <th scope="col" className="numeric">
                            체결 금액
                          </th>
                        </tr>
                      </thead>
                      <tbody role="rowgroup">
                        {data.items.map((order) => (
                          <tr key={order.id} role="row">
                            <td role="cell">
                              <button
                                type="button"
                                className="text-button"
                                aria-label={`${order.market} 주문 ${order.id} 체결 상세`}
                                onClick={() => openOrder(order.id, data.scope)}
                              >
                                {order.market}
                              </button>
                              <span className="table-subtext">
                                {analysisDetailLabel('executionMode', order.tradingMode)}
                              </span>
                            </td>
                            <td role="cell">
                              <Time value={order.createdAt} />
                            </td>
                            <td role="cell">
                              <StatusBadge
                                status={order.side}
                                label={analysisDetailLabel('orderSide', order.side)}
                              />
                            </td>
                            <td role="cell">
                              <span className="portfolio-order-field-label" aria-hidden="true">
                                주문 상태
                              </span>
                              <StatusBadge
                                status={order.status}
                                label={analysisDetailLabel('order', order.status)}
                              />
                            </td>
                            <td role="cell" className="numeric">
                              <span className="portfolio-order-field-label" aria-hidden="true">
                                체결 수량
                              </span>
                              {decimalText(order.executedQuantity)}
                            </td>
                            <td role="cell" className="numeric">
                              <span className="portfolio-order-field-label" aria-hidden="true">
                                체결 금액
                              </span>
                              <span title={moneyText(order.executedFundsKrw)}>
                                {moneySummary(order.executedFundsKrw)}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <EmptyState title="저장된 봇 주문이 없습니다" />
              )}
              <Pages data={data} label="주문" change={setPage} />
              {orderId && (
                <OrderDetailDrawer
                  source="orders"
                  orderId={orderId}
                  pageItem={selected}
                  scope={data.scope}
                  selectedScope={selectedScope}
                  onClose={selectedId ? closeOrder : closeLinkedOrder}
                />
              )}
            </>
          );
        }}
      </QueryContent>
    </Panel>
  );
}

export default function PortfolioApiView() {
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const tab =
    requested === 'pnl' || requested === 'orders' || requested === 'activities'
      ? requested
      : 'holdings';
  function setTab(next: typeof tab) {
    setParams(next === 'holdings' ? {} : { tab: next }, { preventScrollReset: true });
  }
  const positions = useQuery({
    ...accountReadOptions,
    queryKey: ['portfolio-api', 'positions'],
    queryFn: ({ signal }) => overviewApi.latestPositions(signal),
    enabled: tab === 'holdings',
  });
  return (
    <div className="page-stack overview-api">
      <SectionHeading title="자산 및 거래" />
      <div className="tabs" aria-label="자산 및 거래 보기">
        <button
          type="button"
          className={`tab ${tab === 'holdings' ? 'active' : ''}`}
          aria-pressed={tab === 'holdings'}
          onClick={() => setTab('holdings')}
        >
          보유 자산
        </button>
        <button
          type="button"
          className={`tab ${tab === 'orders' ? 'active' : ''}`}
          aria-pressed={tab === 'orders'}
          onClick={() => setTab('orders')}
        >
          주문·체결 이력
        </button>
        <button
          type="button"
          className={`tab ${tab === 'pnl' ? 'active' : ''}`}
          aria-pressed={tab === 'pnl'}
          onClick={() => setTab('pnl')}
        >
          봇 실현손익
        </button>
        <button
          type="button"
          className={`tab ${tab === 'activities' ? 'active' : ''}`}
          aria-pressed={tab === 'activities'}
          onClick={() => setTab('activities')}
        >
          계좌 활동
        </button>
      </div>
      {tab === 'holdings' ? (
        <Panel title="보유 자산" description="최근 계좌 평가 시점에 기록된 보유 수량과 가격입니다.">
          <QueryContent query={positions}>
            {(data) => (
              <>
                {data.portfolio && (
                  <dl className="overview-provenance">
                    <div>
                      <dt>총 계좌 평가금액</dt>
                      <dd>
                        <span title={moneyText(data.portfolio.totalValueKrw)}>
                          {moneySummary(data.portfolio.totalValueKrw)}
                        </span>{' '}
                        · <StatusBadge status={data.portfolio.valuationStatus} />
                      </dd>
                    </div>
                    <div>
                      <dt>보유 현금 · KRW</dt>
                      <dd title={moneyText(data.portfolio.cashTotalKrw)}>
                        {moneySummary(data.portfolio.cashTotalKrw)}
                      </dd>
                    </div>
                  </dl>
                )}
                <StoredPositions data={data} />
              </>
            )}
          </QueryContent>
        </Panel>
      ) : tab === 'orders' ? (
        <OrderHistory expectedScope={positions.data?.scope} />
      ) : tab === 'activities' ? (
        <AccountActivityHistory expectedScope={positions.data?.scope} />
      ) : (
        <RealizedPnlHistory expectedScope={positions.data?.scope} />
      )}
    </div>
  );
}
