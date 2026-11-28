import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { EmptyState } from '@/components/common';
import { accountReadOptions } from '@/hooks/use-overview-api';
import { decimalText, moneyText } from '@/lib/overview-format';
import { Pages, QueryContent, Time } from '@/pages/overview/api-components';
import { portfolioApi } from '@/services/portfolio-api-client';
import type { Scope } from '@/types/overview-api';

export function OrderFills({ orderId, scope }: { orderId: string; scope: Scope }) {
  const [page, setPage] = useState(0);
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
            <div className="table-scroll">
              <table className="data-table">
                <caption className="sr-only">개별 체결 내역</caption>
                <thead>
                  <tr>
                    <th>원장 기록 시각 · KST</th>
                    <th className="numeric">체결 수량</th>
                    <th className="numeric">체결가 · {scope.quoteAsset}</th>
                    <th className="numeric">체결 금액</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((fill) => (
                    <tr key={fill.id}>
                      <td>
                        <Time value={fill.recordedAt} />
                      </td>
                      <td className="numeric">{decimalText(fill.quantity)}</td>
                      <td className="numeric">{decimalText(fill.price)}</td>
                      <td className="numeric">{moneyText(fill.fundsKrw)}</td>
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
