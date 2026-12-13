import { useQuery } from '@tanstack/react-query';
import { EmptyState, Panel, StatusBadge } from '@/components/common';
import { accountReadOptions } from '@/hooks/use-overview-api';
import { decimalText, moneySummary, moneyText, valueTone } from '@/lib/overview-format';
import { Pages, QueryContent, Time } from '@/pages/overview/api-components';
import { portfolioApi } from '@/services/portfolio-api-client';
import type { Scope } from '@/types/overview-api';
import { OrderDetailDrawer } from './OrderDetailDrawer';
import { useOrderHistoryNavigation } from './use-order-history-navigation';

export function RealizedPnlHistory({ expectedScope }: { expectedScope?: Scope }) {
  const { page, setPage, selectedId, selectedScope, openOrder, closeOrder } =
    useOrderHistoryNavigation();
  const query = useQuery({
    ...accountReadOptions,
    queryKey: ['portfolio-api', 'realized-pnl', page],
    queryFn: ({ signal }) => portfolioApi.realizedPnl(page, signal),
  });
  return (
    <Panel
      title="봇 실현손익"
      description="봇 매도 중 매수 원가를 FIFO로 확인한 수량의 손익입니다."
    >
      <QueryContent query={query} expectedScope={expectedScope}>
        {(data) => {
          const selected = data.items.find((row) => row.id === selectedId);
          return (
            <>
              {data.items.length > 0 ? (
                <div
                  className="table-scroll"
                  role="region"
                  aria-label="매도별 실현손익 목록"
                  tabIndex={0}
                >
                  <table className="data-table">
                    <caption className="sr-only">매도별 봇 실현손익</caption>
                    <thead>
                      <tr>
                        <th scope="col">마켓</th>
                        <th scope="col">매도 주문 기록 시각 · KST</th>
                        <th scope="col">FIFO 매칭</th>
                        <th scope="col" className="numeric">
                          매도 수량
                        </th>
                        <th scope="col" className="numeric">
                          매칭 수량
                        </th>
                        <th scope="col" className="numeric">
                          미매칭 수량
                        </th>
                        <th scope="col" className="numeric">
                          인식 실현손익
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((row) => (
                        <tr key={row.id}>
                          <td>
                            <button
                              type="button"
                              className="text-button"
                              aria-label={`${row.order.market} 주문 ${row.order.id} 체결 상세`}
                              onClick={() => openOrder(row.order.id, data.scope)}
                            >
                              {row.order.market}
                            </button>
                          </td>
                          <td>
                            <Time value={row.order.createdAt} />
                          </td>
                          <td>
                            <StatusBadge status={row.status} />
                          </td>
                          <td className="numeric">{decimalText(row.soldQuantity)}</td>
                          <td className="numeric">{decimalText(row.matchedQuantity)}</td>
                          <td className="numeric">{decimalText(row.unmatchedQuantity)}</td>
                          <td
                            className={`numeric ${valueTone(row.recognizedRealizedPnlKrw)}`}
                            title={
                              row.recognizedRealizedPnlKrw === null
                                ? undefined
                                : moneyText(row.recognizedRealizedPnlKrw)
                            }
                          >
                            {row.recognizedRealizedPnlKrw === null
                              ? '미확인'
                              : moneySummary(row.recognizedRealizedPnlKrw, true)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState
                  title={
                    data.scope.exchange !== 'UPBIT' || data.scope.quoteAsset !== 'KRW'
                      ? '봇 실현손익은 UPBIT KRW 마켓에서 제공됩니다'
                      : '이 페이지에 저장된 봇 매도 손익이 없습니다'
                  }
                />
              )}
              <Pages data={data} label="실현손익" change={setPage} />
              {selectedId && (
                <OrderDetailDrawer
                  source="realized-pnl"
                  orderId={selectedId}
                  pageItem={selected}
                  scope={data.scope}
                  selectedScope={selectedScope}
                  onClose={closeOrder}
                />
              )}
            </>
          );
        }}
      </QueryContent>
    </Panel>
  );
}
