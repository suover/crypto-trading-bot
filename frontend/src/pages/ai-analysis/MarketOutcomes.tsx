import { useAnalysisOutcomes } from '@/hooks/use-analysis-api';
import { decimalText, percentSummary, percentText, priceSummary } from '@/lib/overview-format';
import type { Detail } from '@/types/analysis-api';
import { AnalysisQuery } from './api-components';

const directions = {
  WIN: '추천 방향 일치',
  LOSS: '추천 방향 불일치',
  FLAT: '가격 변동 없음',
  NOT_APPLICABLE: '해당 없음',
};

export function MarketOutcomes({ detail }: { detail: Detail }) {
  const query = useAnalysisOutcomes(detail);
  return (
    <section>
      <h3>추천 이후 시장 변화</h3>
      <AnalysisQuery query={query}>
        {(items) => (
          <div className="table-scroll">
            <table className="data-table compact-table" aria-label="추천 이후 시장 변화">
              <thead>
                <tr>
                  {[
                    '추천 후',
                    '평가 상태',
                    `추천 기준 가격 (${detail.scope.quoteAsset})`,
                    `평가 시점 가격 (${detail.scope.quoteAsset})`,
                    '시장 변화율',
                    '추천 방향',
                  ].map((label) => (
                    <th key={label}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[60, 240, 1440].map((minutes) => {
                  const row = items.find((item) => item.horizonMinutes === minutes);
                  return (
                    <tr key={minutes}>
                      <th scope="row">{minutes / 60}시간</th>
                      {row ? (
                        <>
                          <td>
                            {row.evaluationStatus === 'COMPLETE' ? '평가 완료' : '데이터 부족'}
                          </td>
                          <td title={decimalText(row.referencePrice)}>
                            {priceSummary(row.referencePrice)}
                          </td>
                          <td title={decimalText(row.endPrice)}>{priceSummary(row.endPrice)}</td>
                          <td title={percentText(row.marketReturnPercentage)}>
                            {percentSummary(row.marketReturnPercentage)}
                          </td>
                          <td>
                            {detail.recommendation.action === 'HOLD'
                              ? '해당 없음'
                              : row.directionalResult
                                ? directions[row.directionalResult]
                                : '미기록'}
                          </td>
                        </>
                      ) : (
                        <td colSpan={5}>평가 기록 없음</td>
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
