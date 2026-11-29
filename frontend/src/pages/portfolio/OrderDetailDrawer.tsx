import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { DetailDrawer, StatusBadge } from '@/components/common';
import { useAnalysisSource } from '@/hooks/use-analysis-source';
import { accountReadOptions } from '@/hooks/use-overview-api';
import { sameScope } from '@/lib/overview-api-parser';
import { decimalText, moneyText } from '@/lib/overview-format';
import { QueryContent, Time } from '@/pages/overview/api-components';
import { OverviewApiError } from '@/services/overview-api-client';
import {
  portfolioApi,
  type OrderHistorySource,
  type RealizedSell,
} from '@/services/portfolio-api-client';
import { OrderFills } from './OrderFills';
import type { Scope } from '@/types/overview-api';
import type { Order } from '@/types/analysis-api';

export function OrderDetailDrawer({
  orderId,
  source,
  pageItem,
  scope,
  selectedScope,
  onClose,
}: {
  orderId: string;
  source: OrderHistorySource;
  pageItem?: Order | RealizedSell;
  scope: Scope;
  selectedScope?: Scope;
  onClose: () => void;
}) {
  const scopeChanged = selectedScope !== undefined && !sameScope(scope, selectedScope);
  return (
    <DetailDrawer
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={scopeChanged ? '주문 체결 상세' : `주문 ${orderId} 체결 상세`}
      description="주문 원장에 저장된 체결 요약과 개별 기록입니다."
      sourceLabel="API · READ ONLY"
    >
      {scopeChanged ? (
        <p role="alert">현재 계정에서 이 주문을 조회할 수 없습니다.</p>
      ) : pageItem ? (
        <OrderDetail item={pageItem} scope={scope} />
      ) : (
        <RestoredOrder source={source} orderId={orderId} scope={scope} />
      )}
    </DetailDrawer>
  );
}

function RestoredOrder({
  source,
  orderId,
  scope,
}: {
  source: OrderHistorySource;
  orderId: string;
  scope: Scope;
}) {
  const query = useQuery({
    ...accountReadOptions,
    queryKey: ['portfolio-api', source, 'detail', scope, orderId],
    queryFn: ({ signal }) => portfolioApi.orderById(source, orderId, scope, signal),
  });
  if (query.error instanceof OverviewApiError && query.error.status === 404)
    return <p role="alert">현재 계정에서 이 주문을 찾을 수 없습니다.</p>;
  return (
    <QueryContent query={query} expectedScope={scope}>
      {(data) => <OrderDetail item={data.item} scope={data.scope} />}
    </QueryContent>
  );
}

function OrderDetail({ item, scope }: { item: Order | RealizedSell; scope: Scope }) {
  const analysis = useAnalysisSource();
  const order = 'order' in item ? item.order : item;
  return (
    <>
      {analysis.available && (
        <Link
          className="text-button"
          to={`/ai-analysis?recommendation=${order.recommendationId}`}
          state={{
            analysisReference: { id: order.recommendationId, scope },
            analysisDetailFromApp: true,
          }}
        >
          이 주문의 AI 추천 보기
        </Link>
      )}
      {'order' in item && (
        <section className="stack" aria-label="FIFO 매칭분 손익">
          <h3>FIFO 매칭분 손익</h3>
          <dl className="detail-grid">
            {[
              ['인식 매도 순액', item.recognizedNetProceedsKrw],
              ['인식 매도 수수료', item.recognizedSellFeeKrw],
              ['인식 매수 원가', item.recognizedCostBasisKrw],
              ['인식 실현손익', item.recognizedRealizedPnlKrw],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="stat-label">{label}</dt>
                <dd className="stat-value mono">{value === null ? '미확인' : moneyText(value)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <div className="stack">
        <p>
          {order.market} · {order.side} · {order.tradingMode} ·{' '}
          <StatusBadge status={order.status} />
        </p>
        <dl className="detail-grid">
          {[
            ['주문 기록 금액', moneyText(order.amountKrw)],
            ['주문 기록 수량', decimalText(order.quantity)],
            ['체결 수량', decimalText(order.executedQuantity)],
            ['체결 금액', moneyText(order.executedFundsKrw)],
            [`평균 체결가 · ${scope.quoteAsset}`, decimalText(order.averageExecutionPrice)],
            [`지불 수수료 · ${scope.quoteAsset}`, decimalText(order.paidFee)],
            ['미체결 잔량', decimalText(order.remainingQuantity)],
            ['체결 건수', order.tradesCount ?? '미기록'],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="stat-label">{label}</dt>
              <dd className="stat-value mono">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="small text-muted">
          체결 동기화 시각 · <Time value={order.executionSyncedAt} />
        </p>
        <h3>개별 체결 내역</h3>
        <OrderFills key={order.id} orderId={order.id} scope={scope} />
      </div>
    </>
  );
}
