import { EmptyState, StatusBadge } from '@/components/common';
import {
  decimalText,
  moneySummary,
  moneyText,
  percentSummary,
  percentText,
  priceSummary,
  valueTone,
} from '@/lib/overview-format';
import type { Positions } from '@/types/overview-api';
import { Source, Time } from './api-components';

const priceSourceLabels = new Map<string | null, string>([
  ['MARKET_SNAPSHOT', '저장된 시장 가격'],
  ['COINGECKO', 'CoinGecko 가격'],
  ['UNAVAILABLE', '가격 확인 불가'],
  ['POLICY_EXCLUDED', '정책상 평가 제외'],
  [null, '출처 미기록'],
]);

export function StoredPositions({
  data,
  showObservation = true,
}: {
  data: Positions;
  showObservation?: boolean;
}) {
  return (
    <>
      {showObservation && <Source data={data} />}
      {!data.portfolio ? (
        <EmptyState title="계좌 snapshot이 없습니다" />
      ) : (
        <>
          {showObservation && (
            <p className="small text-muted">
              평가 기준 시각 · <Time value={data.portfolio.capturedAt} />
            </p>
          )}
          {data.items.length ? (
            <div className="table-scroll">
              <table className="data-table">
                <caption className="sr-only">API 보유 자산</caption>
                <thead>
                  <tr>
                    <th>자산 / 마켓</th>
                    <th>평가 상태 / 출처</th>
                    <th className="numeric">총 수량 / 사용 가능 / 잠금</th>
                    <th className="numeric">평가 기준 가격</th>
                    <th className="numeric">평가금액</th>
                    <th className="numeric">추정 원가</th>
                    <th className="numeric">평가손익</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((p) => (
                    <tr key={p.id}>
                      <td>
                        {p.currency}
                        <span className="table-subtext">{p.market ?? '거래쌍 미기록'}</span>
                      </td>
                      <td>
                        <StatusBadge status={p.valuationStatus} />
                        <span className="table-subtext">
                          {priceSourceLabels.get(p.priceSource) ?? '알 수 없는 가격 출처'}
                        </span>
                      </td>
                      <td className="numeric">
                        {decimalText(p.totalQuantity)}
                        <span className="table-subtext">
                          {decimalText(p.availableQuantity)} / {decimalText(p.lockedQuantity)}
                        </span>
                      </td>
                      <td className="numeric" title={moneyText(p.markPrice)}>
                        {priceSummary(p.markPrice, '원')}
                      </td>
                      <td className="numeric" title={moneyText(p.marketValueKrw)}>
                        {moneySummary(p.marketValueKrw)}
                      </td>
                      <td className="numeric" title={moneyText(p.estimatedCostBasisKrw)}>
                        {moneySummary(p.estimatedCostBasisKrw)}
                      </td>
                      <td className={'numeric ' + valueTone(p.unrealizedPnlKrw)}>
                        <span title={moneyText(p.unrealizedPnlKrw)}>
                          {moneySummary(p.unrealizedPnlKrw, true)}
                        </span>
                        <span
                          className="table-subtext"
                          title={percentText(p.unrealizedPnlPercentage)}
                        >
                          {percentSummary(p.unrealizedPnlPercentage)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="이 snapshot에 저장된 보유 자산이 없습니다" />
          )}
        </>
      )}
      <p className="small text-muted">
        평가 불가·명시적 제외 자산도 남겨 표시합니다. 누락된 가격이나 원가는 0으로 대체하지
        않습니다. 계좌 비중은 재계산하지 않습니다.
      </p>
    </>
  );
}
