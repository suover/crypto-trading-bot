import type { ReactNode } from 'react';
import { DetailDrawer, StatusBadge } from '@/components/common';
import { decimalText, moneyText } from '@/lib/overview-format';
import { Time } from '@/pages/overview/api-components';
import { OrderFills } from './OrderFills';
import type { Scope } from '@/types/overview-api';
import type { Order } from '@/types/analysis-api';

export function OrderDetailDrawer({
  order,
  scope,
  onClose,
  children,
}: {
  order: Order;
  scope: Scope;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <DetailDrawer
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={`주문 ${order.id} 체결 상세`}
      description="주문 원장에 저장된 체결 요약과 개별 기록입니다."
      sourceLabel="API · READ ONLY"
    >
      {children}
      <OrderDetail key={order.id} order={order} scope={scope} />
    </DetailDrawer>
  );
}

function OrderDetail({ order, scope }: { order: Order; scope: Scope }) {
  return (
    <div className="stack">
      <p>
        {order.market} · {order.side} · {order.tradingMode} · <StatusBadge status={order.status} />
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
      <OrderFills orderId={order.id} scope={scope} />
    </div>
  );
}
