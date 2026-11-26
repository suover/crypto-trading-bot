import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { EmptyState, Panel, StatusBadge } from '@/components/common';
import { Button } from '@/components/ui/button';
import { accountReadOptions } from '@/hooks/use-overview-api';
import { decimalText, moneyText, valueTone } from '@/lib/overview-format';
import { Pages, QueryContent, Time } from '@/pages/overview/api-components';
import { portfolioApi } from '@/services/portfolio-api-client';
import type { Scope } from '@/types/overview-api';
import { OrderDetailDrawer } from './OrderDetailDrawer';

export function RealizedPnlHistory({ expectedScope }: { expectedScope?: Scope }) {
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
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
                        <th scope="col">매도 주문 기록 시각 · KST</th>
                        <th scope="col">마켓</th>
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
                        <th scope="col">주문·체결</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((row) => (
                        <tr key={row.id}>
                          <td>
                            <Time value={row.order.createdAt} />
                          </td>
                          <td>{row.order.market}</td>
                          <td>
                            <StatusBadge status={row.status} />
                          </td>
                          <td className="numeric">{decimalText(row.soldQuantity)}</td>
                          <td className="numeric">{decimalText(row.matchedQuantity)}</td>
                          <td className="numeric">{decimalText(row.unmatchedQuantity)}</td>
                          <td className={`numeric ${valueTone(row.recognizedRealizedPnlKrw)}`}>
                            {row.recognizedRealizedPnlKrw === null
                              ? '미확인'
                              : moneyText(row.recognizedRealizedPnlKrw)}
                          </td>
                          <td>
                            <Button
                              variant="ghost"
                              aria-label={`주문 ${row.id} 체결 상세`}
                              onClick={() => setSelectedId(row.id)}
                            >
                              상세
                            </Button>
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
              {selected && (
                <OrderDetailDrawer
                  order={selected.order}
                  scope={data.scope}
                  onClose={() => setSelectedId(null)}
                >
                  <section className="stack" aria-label="FIFO 매칭분 손익">
                    <h3>FIFO 매칭분 손익</h3>
                    <dl className="detail-grid">
                      {[
                        ['인식 매도 순액', selected.recognizedNetProceedsKrw],
                        ['인식 매도 수수료', selected.recognizedSellFeeKrw],
                        ['인식 매수 원가', selected.recognizedCostBasisKrw],
                        ['인식 실현손익', selected.recognizedRealizedPnlKrw],
                      ].map(([label, value]) => (
                        <div key={label}>
                          <dt className="stat-label">{label}</dt>
                          <dd className="stat-value mono">
                            {value === null ? '미확인' : moneyText(value)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                </OrderDetailDrawer>
              )}
            </>
          );
        }}
      </QueryContent>
    </Panel>
  );
}
