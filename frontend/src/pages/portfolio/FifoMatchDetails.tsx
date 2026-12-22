import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { EmptyState, MobileRecordLabel } from '@/components/common';
import { linkedOrderPath } from '@/hooks/use-linked-order-navigation';
import { accountReadOptions } from '@/hooks/use-overview-api';
import { decimalText, moneyText, valueTone } from '@/lib/overview-format';
import { Pages, QueryContent, Time } from '@/pages/overview/api-components';
import { portfolioApi, type RealizedSell } from '@/services/portfolio-api-client';
import type { Scope } from '@/types/overview-api';

export function FifoMatchDetails({ sell, scope }: { sell: RealizedSell; scope: Scope }) {
  const [page, setPage] = useState(0);
  const matches = useQuery({
    ...accountReadOptions,
    queryKey: ['portfolio-api', 'fifo-matches', scope, sell.id, page],
    queryFn: ({ signal }) => portfolioApi.fifoMatches(sell.id, scope, page, signal),
  });
  const summary = matches.data?.sell ?? sell;
  return (
    <>
      <section className="stack" aria-label="FIFO 매칭분 손익">
        <h3>FIFO 매칭분 손익</h3>
        <dl className="detail-grid">
          {[
            ['인식 매도 순액', summary.recognizedNetProceedsKrw],
            ['인식 매도 수수료', summary.recognizedSellFeeKrw],
            ['인식 매수 원가', summary.recognizedCostBasisKrw],
            ['인식 실현손익', summary.recognizedRealizedPnlKrw],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="stat-label">{label}</dt>
              <dd className="stat-value mono">{value === null ? '미확인' : moneyText(value)}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="stack" aria-label="FIFO 매수 근거">
        <h3>FIFO 매수 근거</h3>
        <QueryContent query={matches} expectedScope={scope}>
          {(data) => (
            <>
              {data.sell.status !== 'FULLY_MATCHED' && (
                <p className="small text-muted">
                  원가 미확인 수량 · {decimalText(data.sell.unmatchedQuantity)}
                </p>
              )}
              {data.totalElements === '0' ? (
                <EmptyState
                  title={
                    data.sell.status === 'UNMATCHED'
                      ? '매칭된 매수 기록이 없습니다'
                      : '저장된 FIFO 매칭 상세 기록이 없습니다'
                  }
                />
              ) : (
                <>
                  {data.items.length > 0 ? (
                    <div
                      className="table-scroll record-table-scroll"
                      role="region"
                      aria-label="매수 주문별 매칭 내역"
                      tabIndex={0}
                    >
                      <table className="data-table compact-table record-table" role="table">
                        <caption className="sr-only">FIFO 매수 주문별 근거</caption>
                        <thead>
                          <tr>
                            <th scope="col">매수 주문 · 기록 시각</th>
                            <th scope="col" className="numeric">
                              매칭 수량
                            </th>
                            <th scope="col" className="numeric">
                              배분 매수 원가
                            </th>
                            <th scope="col" className="numeric">
                              배분 매도 순액
                            </th>
                            <th scope="col" className="numeric">
                              실현손익
                            </th>
                          </tr>
                        </thead>
                        <tbody role="rowgroup">
                          {data.items.map((match) => (
                            <tr key={match.id} role="row">
                              <th scope="row" role="rowheader" className="record-primary">
                                <Link
                                  className="text-button"
                                  to={linkedOrderPath(match.id)}
                                  state={{ orderDetailFromFifo: true, orderScope: scope }}
                                  aria-label={`매수 주문 ${match.id} 체결 상세`}
                                >
                                  주문 {match.id}
                                </Link>
                                <span className="table-subtext">
                                  <Time value={match.buyRecordedAt} />
                                </span>
                              </th>
                              <td role="cell" className="numeric">
                                <MobileRecordLabel>매칭 수량</MobileRecordLabel>
                                <span>{decimalText(match.matchedQuantity)}</span>
                              </td>
                              <td role="cell" className="numeric record-priority">
                                <MobileRecordLabel>배분 매수 원가</MobileRecordLabel>
                                <span>{moneyText(match.buyCostBasisKrw)}</span>
                              </td>
                              <td role="cell" className="numeric record-priority">
                                <MobileRecordLabel>배분 매도 순액</MobileRecordLabel>
                                <span>{moneyText(match.sellNetProceedsKrw)}</span>
                                <span className="table-subtext">
                                  매도 수수료 {moneyText(match.sellFeeKrw)}
                                </span>
                              </td>
                              <td
                                role="cell"
                                className={`numeric record-primary ${valueTone(match.realizedPnlKrw)}`}
                              >
                                <MobileRecordLabel>실현손익</MobileRecordLabel>
                                <span>{moneyText(match.realizedPnlKrw)}</span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <EmptyState title="이 페이지에 매칭 기록이 없습니다" />
                  )}
                  <p className="small text-muted">
                    매수 원가는 매수 수수료를 포함하고, 매도 순액은 매도 수수료를 차감한 금액입니다.
                  </p>
                  {data.totalPages !== '1' && (
                    <Pages data={data} label="FIFO 매칭" change={setPage} />
                  )}
                </>
              )}
            </>
          )}
        </QueryContent>
      </section>
    </>
  );
}
