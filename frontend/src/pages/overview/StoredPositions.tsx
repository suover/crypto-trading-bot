import { useId, useState } from 'react';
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

function StoredPositionRow({ position: p }: { position: Positions['items'][number] }) {
  const [expanded, setExpanded] = useState(false);
  const detailId = useId();

  return (
    <>
      <tr role="row" className="stored-position-row">
        <td role="cell">
          <strong>{p.currency}</strong>
          <span className="table-subtext">{p.market ?? '거래쌍 미기록'}</span>
          <button
            type="button"
            className="text-button stored-position-toggle"
            aria-label={`${p.currency} 자산 상세 ${expanded ? '닫기' : '보기'}`}
            aria-expanded={expanded}
            aria-controls={detailId}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? '상세 닫기' : '상세 보기'}
          </button>
        </td>
        <td role="cell">
          <StatusBadge status={p.valuationStatus} />
          <span className="table-subtext">
            {priceSourceLabels.get(p.priceSource) ?? '알 수 없는 가격 출처'}
          </span>
        </td>
        <td role="cell" className="numeric stored-position-wide">
          {decimalText(p.totalQuantity)}
          <span className="table-subtext">
            {decimalText(p.availableQuantity)} / {decimalText(p.lockedQuantity)}
          </span>
        </td>
        <td role="cell" className="numeric">
          <span className="stored-position-label" aria-hidden="true">
            평가 기준 가격
          </span>
          <span title={moneyText(p.markPrice)}>{priceSummary(p.markPrice, '원')}</span>
        </td>
        <td role="cell" className="numeric">
          <span className="stored-position-label" aria-hidden="true">
            평가금액
          </span>
          <span title={moneyText(p.marketValueKrw)}>{moneySummary(p.marketValueKrw)}</span>
        </td>
        <td
          role="cell"
          className="numeric stored-position-wide"
          title={moneyText(p.estimatedCostBasisKrw)}
        >
          {moneySummary(p.estimatedCostBasisKrw)}
        </td>
        <td role="cell" className={`numeric stored-position-wide ${valueTone(p.unrealizedPnlKrw)}`}>
          <span title={moneyText(p.unrealizedPnlKrw)}>
            {moneySummary(p.unrealizedPnlKrw, true)}
          </span>
          <span className="table-subtext" title={percentText(p.unrealizedPnlPercentage)}>
            {percentSummary(p.unrealizedPnlPercentage)}
          </span>
        </td>
      </tr>
      <tr role="row" className="stored-position-detail" id={detailId} hidden={!expanded}>
        <td role="cell" colSpan={7}>
          {expanded && (
            <dl>
              {[
                ['평가 기준 가격', moneyText(p.markPrice)],
                ['평가금액', moneyText(p.marketValueKrw)],
                ['평균 매수가', moneyText(p.avgBuyPrice)],
                ['추정 원가', moneyText(p.estimatedCostBasisKrw)],
                ['평가손익', moneyText(p.unrealizedPnlKrw)],
                ['평가손익률', percentText(p.unrealizedPnlPercentage)],
                ['총 수량', decimalText(p.totalQuantity)],
                ['사용 가능 수량', decimalText(p.availableQuantity)],
                ['잠금 수량', decimalText(p.lockedQuantity)],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </td>
      </tr>
    </>
  );
}

export function StoredPositions({
  data,
  showSource = true,
}: {
  data: Positions;
  showSource?: boolean;
}) {
  return (
    <>
      {showSource && <Source data={data} />}
      {!data.portfolio ? (
        <EmptyState title="계좌 snapshot이 없습니다" />
      ) : (
        <>
          <p className="small text-muted">
            마지막 저장 평가 · <Time value={data.portfolio.capturedAt} />
          </p>
          {data.items.length ? (
            <div className="stored-positions">
              <div className="table-scroll stored-positions-scroll">
                <table className="data-table stored-positions-table" role="table">
                  <caption className="sr-only">API 보유 자산</caption>
                  <thead role="rowgroup">
                    <tr role="row">
                      <th scope="col">자산 / 마켓</th>
                      <th scope="col">평가 상태 / 출처</th>
                      <th scope="col" className="numeric stored-position-wide">
                        총 수량 / 사용 가능 / 잠금
                      </th>
                      <th scope="col" className="numeric">
                        평가 기준 가격
                      </th>
                      <th scope="col" className="numeric">
                        평가금액
                      </th>
                      <th scope="col" className="numeric stored-position-wide">
                        추정 원가
                      </th>
                      <th scope="col" className="numeric stored-position-wide">
                        평가손익
                      </th>
                    </tr>
                  </thead>
                  <tbody role="rowgroup">
                    {data.items.map((p) => (
                      <StoredPositionRow key={p.id} position={p} />
                    ))}
                  </tbody>
                </table>
              </div>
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
