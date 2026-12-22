import { useAnalysisOutcomes } from '@/hooks/use-analysis-api';
import { decimalText, percentSummary, percentText, priceSummary } from '@/lib/overview-format';
import { Time } from '@/pages/overview/api-components';
import { outcomeHorizons, type Detail, type OutcomeReasonCode } from '@/types/analysis-api';
import { AnalysisQuery } from './api-components';

const directions = {
  WIN: '추천 방향 일치',
  LOSS: '추천 방향 불일치',
  FLAT: '가격 변동 없음',
  NOT_APPLICABLE: '해당 없음',
};

const reasons: Record<OutcomeReasonCode, string> = {
  UNSUPPORTED_EXCHANGE: '지원하지 않는 거래소',
  EXACT_CANDIDATE_UNAVAILABLE: '추천 당시 후보 기록을 확인할 수 없습니다',
  SELECTED_CANDIDATE_MISMATCH: '추천과 당시 후보 기록이 일치하지 않습니다',
  REFERENCE_PRICE_UNAVAILABLE: '추천 기준 가격을 확인할 수 없습니다',
  HISTORICAL_PRICE_UNAVAILABLE: '평가 시점 가격을 확인할 수 없습니다',
  UNSUPPORTED_ACTION: '지원하지 않는 추천 유형',
};

export function MarketOutcomes({ detail }: { detail: Detail }) {
  const query = useAnalysisOutcomes(detail);
  const referencePriceLabel = `추천 기준 가격 (${detail.scope.quoteAsset})`;
  const endPriceLabel = `평가 시점 가격 (${detail.scope.quoteAsset})`;
  return (
    <section className="market-outcome-section">
      <h3>추천 이후 시장 변화</h3>
      <AnalysisQuery query={query}>
        {({ items, pendingHorizons }) => (
          <div className="table-scroll" role="region" aria-label="시장 변화 표" tabIndex={0}>
            <table
              className="data-table compact-table market-outcomes"
              aria-label="추천 이후 시장 변화"
              role="table"
            >
              <thead>
                <tr>
                  {[
                    '추천 후',
                    '평가 상태',
                    referencePriceLabel,
                    endPriceLabel,
                    '시장 변화율',
                    '추천 방향',
                  ].map((label) => (
                    <th key={label} scope="col">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody role="rowgroup">
                {outcomeHorizons.map((minutes) => {
                  const row = items.find((item) => item.horizonMinutes === minutes);
                  const pending = pendingHorizons.find((item) => item.horizonMinutes === minutes);
                  return (
                    <tr key={minutes} role="row">
                      <th scope="row" role="rowheader" className="market-outcome-horizon">
                        {minutes / 60}시간
                      </th>
                      {row ? (
                        <>
                          <td role="cell" className="market-outcome-status">
                            {row.evaluationStatus === 'COMPLETE' ? (
                              '평가 완료'
                            ) : (
                              <>
                                <span>평가 불가</span>
                                <span className="table-subtext">
                                  {row.reasonCode ? reasons[row.reasonCode] : '사유 미기록'}
                                </span>
                              </>
                            )}
                          </td>
                          <td role="cell" title={decimalText(row.referencePrice)}>
                            <span className="market-outcome-label" aria-hidden="true">
                              {referencePriceLabel}
                            </span>
                            <span>{priceSummary(row.referencePrice)}</span>
                          </td>
                          <td role="cell" title={decimalText(row.endPrice)}>
                            <span className="market-outcome-label" aria-hidden="true">
                              {endPriceLabel}
                            </span>
                            <span>{priceSummary(row.endPrice)}</span>
                          </td>
                          <td
                            role="cell"
                            className="market-outcome-return"
                            title={percentText(row.marketReturnPercentage)}
                          >
                            <span className="market-outcome-label" aria-hidden="true">
                              시장 변화율
                            </span>
                            <span>{percentSummary(row.marketReturnPercentage)}</span>
                          </td>
                          <td role="cell" className="market-outcome-direction">
                            <span className="market-outcome-label" aria-hidden="true">
                              추천 방향
                            </span>
                            <span>
                              {detail.recommendation.action === 'HOLD'
                                ? '해당 없음'
                                : row.directionalResult
                                  ? directions[row.directionalResult]
                                  : '미기록'}
                            </span>
                          </td>
                        </>
                      ) : (
                        <td role="cell" colSpan={5} className="market-outcome-status">
                          {pending ? (
                            <>
                              평가 기준 시각 전
                              <span className="table-subtext">
                                <Time value={pending.targetAt} />
                              </span>
                            </>
                          ) : (
                            '평가 미기록'
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </AnalysisQuery>
    </section>
  );
}
