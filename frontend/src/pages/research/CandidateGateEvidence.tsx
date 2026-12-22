import { dateTime } from '@/lib/format';
import { decimalText, percentSummary, ratioSummary, ratioText } from '@/lib/overview-format';
import type { GateCheck, GateEvidence } from '@/types/research-api';

const outcomes: Record<GateEvidence['status'], string> = {
  ELIGIBLE_FOR_REVIEW: 'Shadow 검토 기준 충족',
  NOT_ELIGIBLE: '전략 후보 기준 미달',
  INSUFFICIENT_DATA: '검증 표본 부족',
  INVALID_PROMOTION_DATA: '검증 데이터 오류',
};

const verdicts: Record<GateCheck['status'], string> = {
  PASS: '충족',
  FAIL: '기준 미충족',
  INSUFFICIENT: '표본 또는 데이터 부족',
  INVALID: '검증 데이터 불일치 또는 누락',
};

const checks: Record<string, [string, string?]> = {
  CANDIDATE_METADATA_ALIGNMENT: ['후보 정보 일치 여부'],
  UPSTREAM_EVIDENCE_INTEGRITY: ['원본 연구 데이터 정합성'],
  HISTORICAL_REGISTRATION_PROVENANCE: ['등록 시점 기준 과거 데이터 범위'],
  HISTORICAL_FORWARD_DISJOINTNESS: ['과거·등록 후 표본의 분리'],
  COST_ASSUMPTIONS_ALIGNMENT: ['거래비용 가정 일치 여부'],
  REQUIRED_HORIZONS_ALIGNMENT: ['필수 평가 구간 일치 여부'],
  HISTORICAL_HORIZON_ALIGNMENT: ['과거 평가 구간 일치 여부'],
  HISTORICAL_STABILITY_STATISTICS: ['과거 성과 통계 정합성'],
  HISTORICAL_EVIDENCE_AVAILABLE: ['과거 검증 데이터 존재 여부'],
  FORWARD_EVIDENCE_AVAILABLE: ['등록 후 검증 데이터 존재 여부'],
  HISTORICAL_GROSS_FOLD_COUNT: ['과거 비용 차감 전 평가 표본', '개'],
  HISTORICAL_COST_FOLD_COUNT: ['과거 비용 반영 평가 표본', '개'],
  HISTORICAL_COST_COVERAGE: ['과거 비용 반영 가능 비율', '%'],
  HISTORICAL_SUPPORTIVE_HORIZONS: ['과거 성과 기준 충족 구간', '개'],
  HISTORICAL_CATASTROPHIC_DEGRADATION: ['과거 최저 구간 평균 수익률 차이', '%p'],
  FORWARD_GROSS_SAMPLE_COUNT: ['등록 후 비용 차감 전 평가 표본', '개'],
  FORWARD_COST_SAMPLE_COUNT: ['등록 후 비용 반영 평가 표본', '개'],
  FORWARD_COST_COVERAGE: ['등록 후 비용 반영 가능 비율', '%'],
  FORWARD_GROSS_MEAN_DELTA: ['등록 후 비용 차감 전 평균 수익률 차이', '%p'],
  FORWARD_COST_MEAN_DELTA: ['등록 후 비용 반영 평균 수익률 차이', '%p'],
  FORWARD_COST_MEDIAN_DELTA: ['등록 후 비용 반영 수익률 차이 중앙값', '%p'],
  FORWARD_COST_WIN_RATE: ['등록 후 비용 반영 기준 전략 초과 비율', '%'],
  FORWARD_TURNOVER_TRANSITION_COUNT: ['등록 후 후보 교체율 평가 전환', '건'],
  FORWARD_OBSERVATION_SPAN: ['등록 후 관측 기간', '시간'],
  FORWARD_CONTINUITY: ['등록 후 관측 연속성 단절', '건'],
};

const signs: Record<string, string> = { '>=': '≥', '<=': '≤', '==': '=' };
const formatValue = (value: string | null, unit = '') =>
  value === null ? '—' : unit === '%' ? ratioText(value) : decimalText(value) + unit;

function summarizeValue(value: string, unit: string) {
  return unit === '%' ? ratioSummary(value) : percentSummary(value).replace('%', '%p');
}

function GateObservedValue({ check, unit = '' }: { check: GateCheck; unit?: string }) {
  const { observedValue, comparator, thresholdValue } = check;
  const exact = formatValue(observedValue, unit);
  if (observedValue === null || (unit !== '%' && unit !== '%p')) return exact;

  const summary = summarizeValue(observedValue, unit);
  // Keep full precision when rounding would put both values in the same displayed range.
  if (
    summary === exact ||
    (comparator !== null &&
      thresholdValue !== null &&
      summarizeValue(thresholdValue, unit) === summary)
  ) {
    return exact;
  }

  return (
    <>
      {/미만\)?$/.test(summary) ? summary : '약 ' + summary}
      <details className="gate-observed-value">
        <summary>원본 보기</summary>
        <div>{exact}</div>
      </details>
    </>
  );
}

export function GateOutcome({ status }: { status: GateEvidence['status'] }) {
  return <strong>{outcomes[status]}</strong>;
}

function GateCheckTable({ items, label }: { items: GateCheck[]; label: string }) {
  return (
    <div className="table-scroll gate-check-scroll" role="region" aria-label={label} tabIndex={0}>
      <table className="data-table gate-check-table" aria-label={label} role="table">
        <thead>
          <tr>
            <th scope="col">검증 항목</th>
            <th scope="col">구간</th>
            <th scope="col">관측값</th>
            <th scope="col">통과 기준</th>
            <th scope="col">결과</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {items.map((check, index) => {
            const [name, unit] = Object.hasOwn(checks, check.checkId)
              ? checks[check.checkId]
              : [check.checkId];
            const horizon = check.horizonMinutes;
            return (
              <tr key={index} role="row">
                <th scope="row" role="rowheader" className="gate-check-name">
                  {name}
                </th>
                <td role="cell" className="gate-check-horizon">
                  <span className="gate-check-label" aria-hidden="true">
                    구간
                  </span>
                  <span>
                    {horizon === null
                      ? '전체'
                      : horizon % 60 === 0
                        ? horizon / 60 + '시간'
                        : horizon + '분'}
                  </span>
                </td>
                <td role="cell" className="gate-check-observed">
                  <span className="gate-check-label" aria-hidden="true">
                    관측값
                  </span>
                  <div>
                    <GateObservedValue check={check} unit={unit} />
                  </div>
                </td>
                <td role="cell" className="gate-check-threshold">
                  <span className="gate-check-label" aria-hidden="true">
                    통과 기준
                  </span>
                  <span>
                    {check.comparator && check.thresholdValue !== null
                      ? (signs[check.comparator] ?? check.comparator) +
                        ' ' +
                        formatValue(check.thresholdValue, unit)
                      : '—'}
                  </span>
                </td>
                <td role="cell" className="gate-check-verdict">
                  {verdicts[check.status]}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function GateChecks({ items }: { items: GateCheck[] }) {
  const counts: Record<GateCheck['status'], number> = {
    FAIL: 0,
    INSUFFICIENT: 0,
    INVALID: 0,
    PASS: 0,
  };
  const issues: GateCheck[] = [];
  const passed: GateCheck[] = [];
  for (const check of items) {
    counts[check.status]++;
    (check.status === 'PASS' ? passed : issues).push(check);
  }
  const summary = [
    ['기준 미충족', counts.FAIL],
    ['표본 또는 데이터 부족', counts.INSUFFICIENT],
    ['검증 데이터 오류', counts.INVALID],
    ['충족', counts.PASS],
  ]
    .filter(([, count]) => count !== 0)
    .map(([label, count]) => `${label} ${count}개`)
    .join(' · ');

  return (
    <>
      <p>{summary}</p>
      {issues.length > 0 && <GateCheckTable items={issues} label="확인이 필요한 검증 항목" />}
      {passed.length > 0 && (
        <details className="candidate-gate-passed">
          <summary>충족 항목 {passed.length}개 보기</summary>
          <GateCheckTable items={passed} label="충족 검증 항목" />
        </details>
      )}
    </>
  );
}

export function CandidateGateEvidence({ evidence }: { evidence: GateEvidence | null }) {
  return (
    <section className="page-stack" aria-labelledby="candidate-gate-heading">
      <h3 id="candidate-gate-heading">후보 검증 근거</h3>
      {evidence === null ? (
        <p className="text-muted">저장된 검증 근거가 없습니다.</p>
      ) : (
        <>
          <p>
            <GateOutcome status={evidence.status} />
            {' · '}
            {evidence.source === 'SHADOW_ENROLLMENT' ? 'Shadow 등록 당시 평가' : '마지막 저장 평가'}
            {' · '}
            <time className="gate-check-time" dateTime={evidence.evaluatedAt}>
              {dateTime(evidence.evaluatedAt)} KST
            </time>
          </p>
          {evidence.checks.length === 0 ? (
            <p className="text-muted">저장된 검증 항목이 없습니다.</p>
          ) : (
            <GateChecks items={evidence.checks} />
          )}
        </>
      )}
    </section>
  );
}
