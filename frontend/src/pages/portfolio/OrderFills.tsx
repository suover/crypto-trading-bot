import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { EmptyState, MobileRecordLabel } from '@/components/common';
import { accountReadOptions } from '@/hooks/use-overview-api';
import { decimalText, moneyText } from '@/lib/overview-format';
import { Pages, QueryContent, Time } from '@/pages/overview/api-components';
import { portfolioApi } from '@/services/portfolio-api-client';
import type { Scope } from '@/types/overview-api';

export function OrderFills({ orderId, scope }: { orderId: string; scope: Scope }) {
  const [page, setPage] = useState(0);
  const priceLabel = `체결가 · ${scope.quoteAsset}`;
  const fills = useQuery({
    ...accountReadOptions,
    queryKey: ['portfolio-api', 'fills', scope, orderId, page],
    queryFn: ({ signal }) => portfolioApi.fills(orderId, scope, page, signal),
  });
  return (
    <QueryContent query={fills}>
      {(data) => (
        <>
          {data.items.length > 0 ? (
            <div className="table-scroll record-table-scroll">
              <table className="data-table record-table" role="table">
                <caption className="sr-only">개별 체결 내역</caption>
                <thead>
                  <tr>
                    <th scope="col">원장 기록 시각 · KST</th>
                    <th scope="col" className="numeric">
                      체결 수량
                    </th>
                    <th scope="col" className="numeric">
                      {priceLabel}
                    </th>
                    <th scope="col" className="numeric">
                      체결 금액
                    </th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {data.items.map((fill) => (
                    <tr key={fill.id} role="row">
                      <td role="cell">
                        <MobileRecordLabel>원장 기록 시각 · KST</MobileRecordLabel>
                        <Time value={fill.recordedAt} />
                      </td>
                      <td role="cell" className="numeric">
                        <MobileRecordLabel>체결 수량</MobileRecordLabel>
                        <span>{decimalText(fill.quantity)}</span>
                      </td>
                      <td role="cell" className="numeric record-primary">
                        <MobileRecordLabel>{priceLabel}</MobileRecordLabel>
                        <span>{decimalText(fill.price)}</span>
                      </td>
                      <td role="cell" className="numeric record-primary">
                        <MobileRecordLabel>체결 금액</MobileRecordLabel>
                        <span>{moneyText(fill.fundsKrw)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="저장된 개별 체결 기록이 없습니다"
              description="개별 기록이 없어도 주문 요약에는 누적 체결 수량이 남아 있을 수 있습니다."
            />
          )}
          <Pages data={data} label="체결" change={setPage} />
        </>
      )}
    </QueryContent>
  );
}
