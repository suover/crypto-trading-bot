import { MarketOutcomes } from './MarketOutcomes';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { MobileRecordLabel } from '@/components/common';
import { Button } from '@/components/ui/button';
import { useAnalysisDetail, useAnalysisCandidates } from '@/hooks/use-analysis-api';
import { linkedOrderPath } from '@/hooks/use-linked-order-navigation';
import { useOverviewSource } from '@/hooks/use-overview-source';
import { Source, Time, Pages } from '@/pages/overview/api-components';
import { OrderFills } from '@/pages/portfolio/OrderFills';
import {
  decimalSummary,
  decimalText,
  moneySummary,
  moneyText,
  percentSummary,
  percentText,
  priceSummary,
  ratioSummary,
  ratioText,
} from '@/lib/overview-format';
import type { Detail, DetailReference, Candidate, Timeframe } from '@/types/analysis-api';
import { metrics } from '@/types/analysis-api';
import { AnalysisQuery } from './api-components';
import { analysisDetailLabel } from './status-labels';
const universeText = {
  NO_REFERENCE: '당시 시장 후보 참조가 미기록입니다. 후보 수를 확인할 수 없습니다.',
  INVALID_REFERENCE:
    '당시 시장 후보 연결 검증에 실패했습니다. 다른 분석의 후보로 대체하지 않습니다.',
  VERIFIED: '당시 시장 후보 연결 검증 완료',
};
const eligible = (value: boolean | null) => (value === null ? '미기록' : value ? '가능' : '불가');
const labels: Record<(typeof metrics)[number], string> = {
  latest_price: '분석 당시 저장 가격',
  sma_5: 'SMA 5',
  sma_20: 'SMA 20',
  ema_5: 'EMA 5',
  ema_20: 'EMA 20',
  rsi_14: 'RSI 14',
  recent_change_rate: '최근 변화율',
  volume_ratio: '거래량 비율',
  macd: 'MACD',
  macd_signal: 'MACD Signal',
  macd_histogram: 'MACD Histogram',
  atr_14: 'ATR 14',
  atr_percentage: '가격 대비 ATR',
  realized_volatility: '실현 변동성',
  max_drawdown: '최대 낙폭',
};
const percentageMetrics = new Set([
  'recent_change_rate',
  'volume_ratio',
  'atr_percentage',
  'realized_volatility',
  'max_drawdown',
]);

function Frame({ frame }: { frame: Timeframe }) {
  return (
    <section className="drawer-section">
      <h4>
        {frame.timeframe} · {frame.trendLabel ?? '추세 미기록'}
      </h4>
      <p>
        데이터 품질 {analysisDetailLabel('dataQuality', frame.dataQuality)} · 봉 수{' '}
        {frame.candleCount ?? '미기록'}
      </p>
      {frame.invalidFields.length > 0 && (
        <p role="status">읽기 불가 필드: {frame.invalidFields.join(', ')}</p>
      )}
      <dl className="detail-grid">
        {metrics.map((metric) => {
          const value = frame.indicators[metric] ?? null;
          const isPercent = percentageMetrics.has(metric);
          const display = isPercent
            ? percentSummary(value)
            : metric === 'rsi_14'
              ? decimalSummary(value)
              : priceSummary(value);
          return (
            <div key={metric}>
              <dt className="stat-label">{labels[metric]}</dt>
              <dd
                className="stat-value mono"
                title={isPercent ? percentText(value) : decimalText(value)}
              >
                {display}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
function CandidateFeatures({ candidate }: { candidate: Candidate }) {
  return (
    <div>
      <h3>{candidate.market} · 저장된 다중 시간봉</h3>
      <p>
        데이터 품질 {analysisDetailLabel('dataQuality', candidate.features.dataQuality)} · 읽기 상태{' '}
        {analysisDetailLabel('projection', candidate.features.projectionStatus)}
      </p>
      <p className="small text-muted">
        가격·이동평균·MACD·ATR 14는 {candidate.quoteAsset} 단위입니다. 저장된 지표를 표시합니다.
      </p>
      {candidate.features.timeframes.length ? (
        candidate.features.timeframes.map((f) => <Frame key={f.timeframe} frame={f} />)
      ) : (
        <p>저장된 시간봉 지표를 제공할 수 없습니다.</p>
      )}
    </div>
  );
}
function CandidateRow({ candidate: c, selected }: { candidate: Candidate; selected: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  return (
    <>
      <tr role="row">
        <td role="cell" className="record-primary">
          <span>{c.market}</span>
          {selected && <strong className="table-subtext">추천 대상</strong>}
          <div className="small mono">{c.id}</div>
        </td>
        <td role="cell">
          <MobileRecordLabel>선정 출처</MobileRecordLabel>
          <span>{analysisDetailLabel('candidateSource', c.selectionSource)}</span>
        </td>
        <td role="cell" className="record-priority">
          <MobileRecordLabel>순위 / 점수</MobileRecordLabel>
          {c.rank ?? '미기록'} / <span title={decimalText(c.score)}>{decimalSummary(c.score)}</span>
        </td>
        <td role="cell">
          <MobileRecordLabel>24시간 거래대금</MobileRecordLabel>
          {c.quoteAsset === 'KRW' ? (
            <span title={moneyText(c.quoteTradeValue24h)}>
              {moneySummary(c.quoteTradeValue24h)}
            </span>
          ) : c.quoteTradeValue24h === null ? (
            '미기록'
          ) : (
            <span title={decimalText(c.quoteTradeValue24h)}>
              {priceSummary(c.quoteTradeValue24h)} {c.quoteAsset}
            </span>
          )}
        </td>
        <td role="cell">
          <MobileRecordLabel>매수 / 매도</MobileRecordLabel>
          <span>
            {eligible(c.buyEligible)} / {eligible(c.sellEligible)}
          </span>
        </td>
        <td role="cell" className="record-action record-wide">
          <button
            type="button"
            className="text-button candidate-indicator-toggle"
            aria-expanded={expanded}
            aria-controls={expanded ? detailsId : undefined}
            onClick={() => setExpanded((open) => !open)}
          >
            {c.market} 지표 {expanded ? '닫기' : '보기'}
          </button>
        </td>
      </tr>
      {expanded && (
        <tr role="row" className="candidate-indicator-row" id={detailsId}>
          <td role="cell" colSpan={6} className="record-wide">
            <CandidateFeatures candidate={c} />
          </td>
        </tr>
      )}
    </>
  );
}

function CandidatesPanel({ detail }: { detail: Detail }) {
  const [page, setPage] = useState(0);
  const query = useAnalysisCandidates(detail, page);
  if (detail.universe.status !== 'VERIFIED') return <p>{universeText[detail.universe.status]}</p>;
  return (
    <details className="analysis-evidence">
      <summary>당시 후보 보기</summary>
      <p className="small text-muted">{universeText.VERIFIED}</p>
      <AnalysisQuery query={query}>
        {(data) => (
          <>
            <Source data={data} />
            <p className="small text-muted">
              후보의 매수·매도 가능 여부는 분석 당시 값입니다. 현재 주문 가능 여부가 아닙니다.
            </p>
            <div className="table-scroll record-table-scroll">
              <table
                className="data-table compact-table record-table analysis-candidates"
                aria-label="API 당시 후보"
                role="table"
              >
                <thead>
                  <tr>
                    <th scope="col">마켓</th>
                    <th scope="col">선정 출처</th>
                    <th scope="col">순위 / 점수</th>
                    <th scope="col">24시간 거래대금</th>
                    <th scope="col">매수 / 매도</th>
                    <th scope="col">지표</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {data.items.map((candidate) => (
                    <CandidateRow
                      key={candidate.id}
                      candidate={candidate}
                      selected={candidate.id === detail.universe.selectedCandidateId}
                    />
                  ))}
                </tbody>
              </table>
            </div>
            <Pages data={data} label="후보" change={setPage} />
          </>
        )}
      </AnalysisQuery>
    </details>
  );
}
function Execution({ detail: d }: { detail: Detail }) {
  const o = d.order;
  const { available: portfolioAvailable } = useOverviewSource();
  const [showFills, setShowFills] = useState(false);
  return (
    <section className="drawer-section">
      <h3>승인 · 주문 시도 · 체결 기록</h3>
      <p>추천 상태: {analysisDetailLabel('recommendation', d.recommendation.status)}</p>
      {d.recommendation.action === 'HOLD' && <p>관망 판단은 승인 요청이 필요하지 않습니다.</p>}
      <h4>승인 기록</h4>
      {d.approvals.length ? (
        <ul>
          {d.approvals.map((a) => (
            <li key={a.id}>
              승인 요청 {a.id} · {analysisDetailLabel('approval', a.status)} · 생성{' '}
              <Time value={a.createdAt} /> · 만료 <Time value={a.expiresAt} /> · 승인{' '}
              <Time value={a.approvedAt} /> · 거절 <Time value={a.rejectedAt} />
            </li>
          ))}
        </ul>
      ) : (
        <p>검증된 승인 기록 없음</p>
      )}
      <h4>실행 시도</h4>
      {d.executionAttempts.length ? (
        <ul>
          {d.executionAttempts.map((a) => (
            <li key={a.id}>
              시도 {a.id} · 승인 요청 {a.approvalRequestId} ·{' '}
              {analysisDetailLabel('executionMode', a.tradingMode)} · {a.attemptNumber}회 ·{' '}
              {analysisDetailLabel('attempt', a.status)} · {a.errorCode ?? '오류 코드 미기록'} ·{' '}
              <Time value={a.attemptedAt} /> · 다음 재시도 <Time value={a.nextRetryAt} />
            </li>
          ))}
        </ul>
      ) : (
        <p>검증된 실행 시도 없음</p>
      )}
      <h4>저장된 주문 · 체결 요약</h4>
      {o ? (
        <>
          <p>
            주문 {o.id} · {analysisDetailLabel('executionMode', o.tradingMode)} ·{' '}
            {analysisDetailLabel('orderSide', o.side)} ·{' '}
            {analysisDetailLabel('orderType', o.orderType)} ·{' '}
            <span>{analysisDetailLabel('order', o.status)}</span>{' '}
            {portfolioAvailable && (
              <Link
                className="text-button"
                to={linkedOrderPath(o.id)}
                state={{ orderDetailFromAnalysis: true, orderScope: d.scope }}
              >
                주문 상세 보기
              </Link>
            )}
          </p>
          {o.status === 'LIVE_UNKNOWN' && <p>최종 체결 결과는 아직 확인되지 않았습니다.</p>}
          <dl className="detail-grid">
            {[
              ['주문 기록 금액', moneyText(o.amountKrw)],
              ['주문 기록 수량', decimalText(o.quantity)],
              ['주문 기록 가격', decimalText(o.price)],
              ['실제 체결 수량', decimalText(o.executedQuantity)],
              ['실제 체결 금액 · 수수료 별도', moneyText(o.executedFundsKrw)],
              ['평균 체결가', decimalText(o.averageExecutionPrice)],
              ['지불 수수료 · 원본 기준 통화 단위', decimalText(o.paidFee)],
              ['미체결 잔량', decimalText(o.remainingQuantity)],
              ['체결 건수', String(o.tradesCount ?? '미기록')],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="stat-label">{label}</dt>
                <dd className="stat-value mono">{value}</dd>
              </div>
            ))}
          </dl>
          <p>
            체결 동기화 <Time value={o.executionSyncedAt} /> · 주문 갱신{' '}
            <Time value={o.updatedAt} />
          </p>
          <details onToggle={(event) => setShowFills(event.currentTarget.open)}>
            <summary>개별 체결 내역 보기</summary>
            {showFills && <OrderFills orderId={o.id} scope={d.scope} />}
          </details>
        </>
      ) : (
        <p>검증된 주문 기록 없음</p>
      )}
      <p className="small text-muted">
        빈 기록은 실제 주문이 없었다는 증명이 아닙니다. 추천·승인·체결 상태는 독립적이며, 현재
        시각으로 만료나 체결을 재판정하지 않습니다.
      </p>
    </section>
  );
}
export default function AnalysisApiDetail({ reference }: { reference: DetailReference }) {
  const query = useAnalysisDetail(reference);
  const { available: operationsAvailable } = useOverviewSource();
  return (
    <AnalysisQuery query={query}>
      {(d) => (
        <div className="stack analysis-api">
          <Source data={d} />
          <p>
            추천 {d.recommendation.id} · 분석 실행 {d.analysis.id} · {d.recommendation.market} ·{' '}
            {analysisDetailLabel('action', d.recommendation.action)}
          </p>
          <p>
            추천 시각 <Time value={d.recommendation.createdAt} /> · 모델{' '}
            {d.recommendation.aiModel ?? '미기록'}
          </p>
          <p className="break-all mono">
            파이프라인 ID {d.analysis.pipelineRunId?.trim() || '미기록'} ·{' '}
            {analysisDetailLabel('analysisType', d.analysis.runType)} ·{' '}
            {analysisDetailLabel('analysisMode', d.analysis.tradingMode)} ·{' '}
            {analysisDetailLabel('analysis', d.analysis.status)}
          </p>
          {operationsAvailable &&
            (d.analysis.runType === 'AI_RECOMMENDATION' && d.analysis.pipelineRunId?.trim() ? (
              <Link
                className="text-button"
                to={`/operations?recommendation=${encodeURIComponent(d.recommendation.id)}`}
                state={{ recommendationRunFromAnalysis: true, recommendationRunScope: d.scope }}
              >
                분석 실행 상세 보기
              </Link>
            ) : (
              <p className="small text-muted">연결된 분석 실행 기록이 없습니다</p>
            ))}
          <p>
            거래 비율{' '}
            <span title={ratioText(d.recommendation.tradeRatio)}>
              {ratioSummary(d.recommendation.tradeRatio)}
            </span>{' '}
            · 모델 신뢰도{' '}
            <span title={ratioText(d.recommendation.confidence)}>
              {ratioSummary(d.recommendation.confidence)}
            </span>
          </p>
          <p className="small text-muted">
            모델 신뢰도는 모델 보고값이며 검증된 성공 확률이 아닙니다.
          </p>
          <section>
            <h3>최종 판단 사유 · 애플리케이션 안전 규칙 반영</h3>
            <p className="reason-text">{d.finalDecisionReason}</p>
            <p>
              추천 금액{' '}
              {d.recommendation.action === 'HOLD' && d.recommendedAmountKrw === null
                ? '해당 없음'
                : moneyText(d.recommendedAmountKrw)}{' '}
              · 추천 수량{' '}
              {d.recommendation.action === 'HOLD' && d.recommendedQuantity === null
                ? '해당 없음'
                : decimalText(d.recommendedQuantity)}
            </p>
            <p className="small text-muted">추천 당시 산정값이며 실제 주문·체결값과 구분합니다.</p>
          </section>
          <Execution key={d.order?.id ?? 'no-order'} detail={d} />
          <MarketOutcomes detail={d} />
          {d.selectedCandidate && (
            <details key={d.selectedCandidate.id} className="analysis-evidence">
              <summary>추천 대상 {d.selectedCandidate.market} 시간봉 지표 보기</summary>
              <CandidateFeatures candidate={d.selectedCandidate} />
            </details>
          )}
          <CandidatesPanel key={d.universe.analysisRunId ?? 'none'} detail={d} />
          <Button
            variant="outline"
            onClick={() => {
              void query.refetch();
            }}
          >
            상세 새로고침
          </Button>
        </div>
      )}
    </AnalysisQuery>
  );
}
