import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router';
import { useAnalysisSource } from '@/hooks/use-analysis-source';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { EmptyState, MetricCard, Panel, SectionHeading, StatusBadge } from '@/components/common';
import {
  overviewApiKey,
  useOverviewSummary,
  useOverviewPositions,
  useOverviewPerformance,
  useOverviewRecommendations,
} from '@/hooks/use-overview-api';
import {
  moneyText,
  percentText,
  decimalText,
  decimalSummary,
  moneySummary,
  percentSummary,
  ratioSummary,
  ratioText,
  valueTone,
  kstInstant,
} from '@/lib/overview-format';
import { performanceQuery } from '@/services/overview-api-client';
import { analysisStatusLabel } from '@/pages/ai-analysis/status-labels';
import type {
  Summary,
  Scope,
  Performance,
  PerformanceFilter,
  RecommendationFilter,
} from '@/types/overview-api';
import { QueryContent, Source, Time, Pages } from './api-components';
import { PerformanceChart } from './PerformanceChart';
import { StoredPositions } from './StoredPositions';
import '@/styles/recommendation-list.css';

const performanceReasons = new Map([
  ['NO_PREVIOUS_SNAPSHOT', '첫 계좌 평가를 성과 기준점으로 설정했습니다'],
  ['REBASELINE_AFTER_PARTIAL_GAP', '성과를 계산할 수 없던 구간 이후 새 기준점을 설정했습니다'],
  ['REBASELINE_AFTER_VALUATION_POLICY_CHANGE', '자산 평가 기준이 바뀌어 새 기준점을 설정했습니다'],
  ['NAV_INCOMPLETE', '계좌 평가 자료가 불완전해 수익률을 계산하지 못했습니다'],
  ['INVALID_PERIOD', '성과 기간의 시작·종료 시각이 올바르지 않습니다'],
  ['CUMULATIVE_CHAIN_BROKEN', '이전 성과 기록과 이어지지 않아 누적 수익률을 계산하지 못했습니다'],
  ['ACCOUNT_ACTIVITY_COVERAGE_INCOMPLETE', '성과 기간의 입출금 이력이 충분하지 않습니다'],
  ['CASH_FLOW_COMPLETION_TIME_MISSING', '입출금 완료 시각을 확인할 수 없습니다'],
  ['CASH_FLOW_VALUATION_MISSING', '입출금의 원화 환산 기록이 없습니다'],
  [
    'CASH_FLOW_VALUATION_EVENT_TIME_STALE',
    '입출금 완료 시각과 원화 환산 기준 시각이 일치하지 않습니다',
  ],
  ['CASH_FLOW_VALUATION_INCOMPLETE', '입출금의 원화 환산 자료가 불완전합니다'],
  ['INVALID_DIETZ_DENOMINATOR', '수익률 계산에 필요한 기준 금액이 올바르지 않습니다'],
]);

function performanceReason(entry: Performance, completeLabel: string) {
  if (entry.safeReason === null) {
    return entry.performanceStatus === 'COMPLETE' ? completeLabel : '사유 미기록';
  }
  return performanceReasons.get(entry.safeReason) ?? '상세 사유 확인 불가';
}

function SummaryCards({ data }: { data: Summary }) {
  const { portfolio: p, performance: f, botPnl: b } = data;
  return (
    <>
      {!p && <p className="notice">계좌 snapshot이 없습니다. 0원 계좌를 의미하지 않습니다.</p>}
      <div className="grid-metrics overview-api-metrics">
        <MetricCard
          label="총 계좌 평가금액"
          value={moneySummary(p?.totalValueKrw ?? null)}
          detail={
            p ? (
              <>
                <span>
                  평가 기준 시각 · <Time value={p.capturedAt} />
                </span>
                <br />
                <StatusBadge status={p.valuationStatus} />
              </>
            ) : (
              'Snapshot 미기록'
            )
          }
        />
        <MetricCard
          label="계좌 누적 수익률"
          value={
            <span
              className={
                f?.performanceStatus === 'COMPLETE' ? valueTone(f.cumulativeReturnPercentage) : ''
              }
            >
              {percentSummary(f?.cumulativeReturnPercentage ?? null)}
            </span>
          }
          detail={
            f ? (
              <>
                <StatusBadge status={f.performanceStatus} /> ·{' '}
                {f.performanceStatus === 'BASELINE'
                  ? '새 기준점 · 검증된 성과 아님'
                  : f.performanceStatus === 'PARTIAL'
                    ? '성과 자료 불완전'
                    : f.returnMethod === 'MODIFIED_DIETZ'
                      ? '입출금 반영'
                      : '계좌 성과'}
              </>
            ) : (
              '현재 snapshot의 성과 미기록'
            )
          }
        />
        <MetricCard
          label="봇 실현손익"
          value={
            <span className={valueTone(b?.recognizedRealizedPnlKrw ?? null)}>
              {moneySummary(b?.recognizedRealizedPnlKrw ?? null, true)}
            </span>
          }
          detail={
            b ? (
              <>
                {b.accountingStatus === 'PARTIAL' && '일부 거래 반영 · '}
                원가를 확인한 체결만 반영
                <br />
                <Link className="text-link" to="/portfolio?tab=pnl">
                  봇 실현손익 내역
                </Link>
              </>
            ) : data.scope.quoteAsset !== 'KRW' ? (
              'KRW 외 quote에서는 미제공'
            ) : (
              '회계 요약 미기록'
            )
          }
        />
        <MetricCard
          label="보유 자산 수"
          value={p?.positionCount ?? '미기록'}
          detail={<>KRW 현금 · {moneySummary(p?.cashTotalKrw ?? null)}</>}
        />
      </div>
      {p && (
        <dl className="overview-provenance">
          {p.valuationStatus === 'PARTIAL' && (
            <div>
              <dt>평가가 가능한 자산과 현금의 합계</dt>
              <dd title={moneyText(p.knownTotalValueKrw)}>{moneySummary(p.knownTotalValueKrw)}</dd>
            </div>
          )}
          <div>
            <dt>평가 가능한 보유 자산 금액</dt>
            <dd title={moneyText(p.pricedPositionsValueKrw)}>
              {moneySummary(p.pricedPositionsValueKrw)}
            </dd>
          </div>
          <div>
            <dt>미실현 손익</dt>
            <dd className={valueTone(p.unrealizedPnlKrw)} title={moneyText(p.unrealizedPnlKrw)}>
              {moneySummary(p.unrealizedPnlKrw, true)}
            </dd>
          </div>
        </dl>
      )}
      <details className="panel-body">
        <summary>계좌 평가·성과 집계 상세</summary>
        <Source data={data} />
        {p && (
          <dl className="overview-provenance">
            <div>
              <dt>평가 기록 ID</dt>
              <dd>{p.snapshotId}</dd>
            </div>
            <div>
              <dt>총 계좌 평가금액</dt>
              <dd>{moneyText(p.totalValueKrw)}</dd>
            </div>
            {p.valuationStatus === 'PARTIAL' && (
              <div>
                <dt>평가가 가능한 자산과 현금의 합계</dt>
                <dd>{moneyText(p.knownTotalValueKrw)}</dd>
              </div>
            )}
            <div>
              <dt>현금</dt>
              <dd>{moneyText(p.cashTotalKrw)}</dd>
            </div>
            <div>
              <dt>평가 가능한 보유 자산 금액</dt>
              <dd>{moneyText(p.pricedPositionsValueKrw)}</dd>
            </div>
            <div>
              <dt>미실현 손익</dt>
              <dd>{moneyText(p.unrealizedPnlKrw)}</dd>
            </div>
            <div>
              <dt>평가 불가 자산</dt>
              <dd>{p.unpricedAssetCount}개</dd>
            </div>
            <div>
              <dt>원가 미확인 자산</dt>
              <dd>{p.missingCostBasisCount}개</dd>
            </div>
          </dl>
        )}
        {f && (
          <p className="small text-muted">
            누적 수익률 {percentText(f.cumulativeReturnPercentage)}
            {f.performanceStatus === 'BASELINE' && ' (기준점 값)'} · {f.returnMethod} · 성과 계산{' '}
            <Time value={f.calculatedAt} /> · 기간 종료 <Time value={f.periodEndAt} /> ·{' '}
            {performanceReason(f, '추가 사유 없음')}
          </p>
        )}
        {b && (
          <dl className="overview-provenance">
            <div>
              <dt>봇 인식 실현손익</dt>
              <dd>{moneyText(b.recognizedRealizedPnlKrw)}</dd>
            </div>
            <div>
              <dt>Bot PnL 범위</dt>
              <dd>
                User {b.scope.userId} · {b.scope.exchange} · {b.scope.amountCurrency} 회계 · quote별
                집계 아님
              </dd>
            </div>
            <div>
              <dt>회계 계산 / 원본 최종 갱신</dt>
              <dd>
                <Time value={b.calculatedAt} />
                <br />
                <Time value={b.sourceLastUpdatedAt} />
              </dd>
            </div>
            <div>
              <dt>인식 실현 수익률 / 수수료</dt>
              <dd>
                {percentText(b.recognizedRealizedReturnPercentage)} / {moneyText(b.totalFeesKrw)}
              </dd>
            </div>
            <div>
              <dt>처리 주문 / 완전·부분·미매칭 SELL / 불완전 주문</dt>
              <dd>
                {b.processedOrderCount} / {b.fullyMatchedSellCount} · {b.partiallyMatchedSellCount}{' '}
                · {b.unmatchedSellCount} / {b.incompleteOrderCount}
              </dd>
            </div>
          </dl>
        )}
        <p className="small text-muted">
          계좌 성과와 Bot PnL은 별개입니다. 각 관측·계산 시각은 다를 수 있고 서로 합산하지 않습니다.
        </p>
      </details>
    </>
  );
}
function PerformanceHistoryRow({ entry }: { entry: Performance }) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const baseline = entry.performanceStatus === 'BASELINE';
  const periodAmounts = [
    ['입금', entry.externalInflowKrw],
    ['출금', entry.externalOutflowKrw],
    ['순유입', entry.netExternalFlowKrw],
  ] as const;
  return (
    <>
      <tr role="row" className="overview-performance-row">
        <td role="cell">
          <Time value={entry.periodEndAt} />
          <span className="table-subtext mono">{entry.portfolioSnapshotId}</span>
          <button
            type="button"
            className="text-button overview-cash-flow-toggle"
            aria-expanded={expanded}
            aria-controls={expanded ? detailsId : undefined}
            onClick={() => setExpanded((open) => !open)}
          >
            입출금 반영 내역
            <ChevronDown size={13} aria-hidden="true" />
          </button>
        </td>
        <td role="cell">
          <StatusBadge status={entry.performanceStatus} />
          <span className="table-subtext overview-performance-reason">
            {performanceReason(entry, entry.returnMethod)}
          </span>
        </td>
        <td role="cell" className="numeric">
          <span className="overview-performance-field-label" aria-hidden="true">
            기간 수익률
          </span>
          <span title={percentText(entry.periodReturnPercentage)}>
            {percentSummary(entry.periodReturnPercentage)}
          </span>
        </td>
        <td role="cell" className="numeric">
          <span className="overview-performance-field-label" aria-hidden="true">
            누적 수익률
          </span>
          <span title={percentText(entry.cumulativeReturnPercentage)}>
            {percentSummary(entry.cumulativeReturnPercentage)}
          </span>
          {baseline && <span className="table-subtext">기준점 값</span>}
        </td>
        <td
          role="cell"
          className="numeric overview-performance-wide"
          title={decimalText(entry.performanceIndex)}
        >
          {decimalSummary(entry.performanceIndex)}
        </td>
        <td role="cell" className="numeric overview-performance-wide">
          <span title={percentText(entry.drawdownPercentage)}>
            {percentSummary(entry.drawdownPercentage)}
          </span>{' '}
          /{' '}
          <span title={percentText(entry.maxDrawdownPercentage)}>
            {percentSummary(entry.maxDrawdownPercentage)}
          </span>
        </td>
        <td role="cell" className="overview-performance-wide">
          <Time value={entry.calculatedAt} />
        </td>
      </tr>
      {expanded && (
        <tr id={detailsId} role="row" className="overview-performance-detail">
          <td role="cell" colSpan={7}>
            <section className="overview-cash-flow" aria-label="입출금 반영 내역">
              {baseline ? (
                <p>
                  <strong>기준점</strong> · <Time value={entry.periodEndAt} />
                  <span className="table-subtext">수익률을 계산한 기간이 없습니다.</span>
                </p>
              ) : (
                <>
                  <dl className="overview-cash-flow-period">
                    <div>
                      <dt>기간 시작</dt>
                      <dd>
                        <Time value={entry.periodStartAt} />
                      </dd>
                    </div>
                    <div>
                      <dt>기간 종료</dt>
                      <dd>
                        <Time value={entry.periodEndAt} />
                      </dd>
                    </div>
                  </dl>
                  <dl className="overview-cash-flow-amounts">
                    {periodAmounts.map(([label, amount]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd className="mono">
                          {entry.performanceStatus === 'PARTIAL' || amount === null
                            ? '확인 불가'
                            : moneyText(amount)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </>
              )}
            </section>
            <dl className="overview-performance-mobile-meta">
              <div>
                <dt>성과 지수</dt>
                <dd>{decimalText(entry.performanceIndex)}</dd>
              </div>
              <div>
                <dt>낙폭 / 최대 낙폭</dt>
                <dd>
                  {percentText(entry.drawdownPercentage)} /{' '}
                  {percentText(entry.maxDrawdownPercentage)}
                </dd>
              </div>
              <div>
                <dt>계산 시각 · KST</dt>
                <dd>
                  <Time value={entry.calculatedAt} />
                </dd>
              </div>
            </dl>
          </td>
        </tr>
      )}
    </>
  );
}

function PerformanceHistory({ expectedScope }: { expectedScope?: Scope }) {
  const [filter, setFilter] = useState<PerformanceFilter>({ from: '', to: '', page: 0, size: 90 });
  const [draft, setDraft] = useState({ from: '', to: '' });
  const [error, setError] = useState('');
  const query = useOverviewPerformance(filter);
  return (
    <Panel title="저장된 계좌 성과 이력" description="Modified Dietz · 조회한 페이지의 성과 index">
      <form
        className="overview-controls"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            const next = {
              ...filter,
              page: 0,
              from: kstInstant(draft.from),
              to: kstInstant(draft.to),
            };
            performanceQuery(next);
            setFilter(next);
            setError('');
          } catch {
            setError('기간을 확인하세요. 시작 시각은 종료 시각 이후일 수 없습니다.');
          }
        }}
      >
        <label>
          기간 시작 · KST
          <input
            className="field"
            aria-label="성과 기간 시작 · KST"
            type="datetime-local"
            value={draft.from}
            onChange={(e) => setDraft({ ...draft, from: e.target.value })}
          />
        </label>
        <label>
          기간 종료 · KST
          <input
            className="field"
            aria-label="성과 기간 종료 · KST"
            type="datetime-local"
            value={draft.to}
            onChange={(e) => setDraft({ ...draft, to: e.target.value })}
          />
        </label>
        <Button type="submit" variant="outline">
          기간 적용
        </Button>
        <label>
          페이지 크기
          <select
            className="field"
            aria-label="성과 페이지 크기"
            value={filter.size}
            onChange={(e) => setFilter({ ...filter, page: 0, size: Number(e.target.value) })}
          >
            {[30, 90, 200].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      </form>
      {error && <p role="alert">{error}</p>}
      <p className="small text-muted">
        적용 기간: {filter.from ? <Time value={filter.from} /> : '시작 제한 없음'} ~{' '}
        {filter.to ? <Time value={filter.to} /> : '종료 제한 없음'} · periodEndAt 양쪽 경계 포함
      </p>
      <QueryContent query={query} expectedScope={expectedScope}>
        {(data) => (
          <>
            <Source data={data} />
            <p className="notice">
              현재 페이지 {data.items.length}개 기록만 표시합니다. {data.size}개는 {data.size}일을
              뜻하지 않습니다. PARTIAL·새 BASELINE·연속성 미확인 구간은 연결하지 않습니다. 차트
              좌표는 근사값이며 표는 저장된 정확한 값입니다.
            </p>
            {data.items.length ? (
              <>
                <PerformanceChart items={data.items} />
                <div className="overview-performance-table">
                  <div className="table-scroll">
                    <table className="data-table" role="table">
                      <caption className="sr-only">API 성과 이력</caption>
                      <thead role="rowgroup">
                        <tr role="row">
                          <th scope="col">기간 종료 · KST / Snapshot</th>
                          <th scope="col">상태 / 사유</th>
                          <th scope="col" className="numeric">
                            기간 수익률
                          </th>
                          <th scope="col" className="numeric">
                            누적 수익률
                          </th>
                          <th scope="col" className="numeric overview-performance-wide">
                            Index
                          </th>
                          <th scope="col" className="numeric overview-performance-wide">
                            Drawdown / MDD
                          </th>
                          <th scope="col" className="overview-performance-wide">
                            계산 시각
                          </th>
                        </tr>
                      </thead>
                      <tbody role="rowgroup">
                        {data.items.map((p) => (
                          <PerformanceHistoryRow key={p.id} entry={p} />
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            ) : (
              <EmptyState
                title="해당 기간의 성과 기록이 없습니다"
                description="누락된 기간을 0%로 채우지 않습니다."
              />
            )}
            <Pages data={data} label="성과" change={(page) => setFilter({ ...filter, page })} />
          </>
        )}
      </QueryContent>
    </Panel>
  );
}
function Recommendations({ expectedScope }: { expectedScope?: Scope }) {
  const analysis = useAnalysisSource();
  const { key, pathname, search, hash, state } = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const savedFilter = (state as { overviewRecommendations?: RecommendationFilter } | null)
    ?.overviewRecommendations;
  const filter = savedFilter ?? { action: '', page: 0, size: 10 };
  const pendingFilter = useRef<RecommendationFilter>(undefined);
  const query = useOverviewRecommendations(filter);

  useLayoutEffect(() => {
    if (navigationType !== 'REPLACE' || !savedFilter) pendingFilter.current = undefined;
  }, [key, navigationType, savedFilter]);

  function updateFilter(patch: Partial<RecommendationFilter>) {
    // A second change can arrive before React Router renders the first replace.
    const next = { ...(pendingFilter.current ?? filter), ...patch };
    pendingFilter.current = next;
    void navigate(
      { pathname, search, hash },
      {
        replace: true,
        preventScrollReset: true,
        state: { ...state, overviewRecommendations: next },
      },
    );
  }

  return (
    <Panel
      title="최근 AI 추천"
      description="저장된 추천 상태 · 승인 요청·체결 이력과 구분"
      className="recommendation-list"
    >
      <div className="overview-controls">
        <label>
          판단
          <select
            className="field"
            aria-label="추천 action"
            value={filter.action}
            onChange={(e) =>
              updateFilter({
                page: 0,
                action: e.target.value as RecommendationFilter['action'],
              })
            }
          >
            <option value="">전체</option>
            {['BUY', 'SELL', 'HOLD'].map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
        <label>
          페이지 크기
          <select
            className="field"
            aria-label="추천 페이지 크기"
            value={filter.size}
            onChange={(e) => updateFilter({ page: 0, size: Number(e.target.value) })}
          >
            {[10, 20, 50].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      </div>
      <QueryContent query={query} expectedScope={expectedScope}>
        {(data) => (
          <>
            <Source data={data} />
            {data.items.length ? (
              <div className="table-scroll recommendation-list-scroll">
                <table className="data-table recommendation-list-table" role="table">
                  <caption className="sr-only">API 최근 추천</caption>
                  <thead>
                    <tr>
                      <th>생성 시각 · KST / 추천 ID</th>
                      <th>분석 ID / 마켓</th>
                      <th>판단</th>
                      <th className="numeric">모델 신뢰도</th>
                      <th className="numeric">Trade ratio</th>
                      <th>모델</th>
                      <th>추천 상태</th>
                    </tr>
                  </thead>
                  <tbody role="rowgroup">
                    {data.items.map((r) => (
                      <tr key={r.id} role="row">
                        <td role="cell" className="recommendation-list-time">
                          <span className="recommendation-list-label" aria-hidden="true">
                            생성 시각 · KST / 추천 ID
                          </span>
                          <Time value={r.createdAt} />
                          <span className="table-subtext mono">{r.id}</span>
                        </td>
                        <td role="cell" className="recommendation-list-primary">
                          <span>{r.market}</span>
                          <span className="table-subtext mono">{r.analysisRunId}</span>
                        </td>
                        <td role="cell" className="recommendation-list-primary">
                          <span className="recommendation-list-label" aria-hidden="true">
                            판단
                          </span>
                          <StatusBadge status={r.action} />
                        </td>
                        <td role="cell" className="numeric" title={ratioText(r.confidence)}>
                          <span className="recommendation-list-label" aria-hidden="true">
                            모델 신뢰도
                          </span>
                          {ratioSummary(r.confidence)}
                        </td>
                        <td role="cell" className="numeric" title={ratioText(r.tradeRatio)}>
                          <span className="recommendation-list-label" aria-hidden="true">
                            거래 비율
                          </span>
                          {ratioSummary(r.tradeRatio)}
                        </td>
                        <td role="cell">
                          <span className="recommendation-list-label" aria-hidden="true">
                            모델
                          </span>
                          {r.aiModel ?? '미기록'}
                        </td>
                        <td
                          role="cell"
                          className="recommendation-list-result recommendation-list-status-with-link"
                        >
                          <span>
                            <span className="recommendation-list-label" aria-hidden="true">
                              추천 상태
                            </span>
                            <span>{analysisStatusLabel('recommendation', r.status)}</span>
                          </span>
                          {analysis.available && (
                            <Link
                              className="text-button"
                              to={`/ai-analysis?recommendation=${r.id}`}
                              state={{
                                analysisDetailFromApp: true,
                                analysisReference: { id: r.id, scope: data.scope },
                              }}
                              aria-label={`${r.id} 실제 추천 상세`}
                            >
                              상세 조회
                            </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState title="조건에 맞는 추천이 없습니다" />
            )}
            <Pages data={data} label="추천" change={(page) => updateFilter({ page })} />
          </>
        )}
      </QueryContent>
      <p className="small text-muted">
        모델 신뢰도와 거래 비율은 모델이 제시한 값입니다. 승인과 체결은 각각의 기록으로 확인하세요.
      </p>
    </Panel>
  );
}
export default function OverviewApiView() {
  const client = useQueryClient();
  const summary = useOverviewSummary();
  const ready = summary.isSuccess && !summary.isFetching;
  const positions = useOverviewPositions(summary.data, ready);
  const refresh = () => {
    void client.invalidateQueries({ queryKey: overviewApiKey });
  };
  return (
    <div className="page-stack overview-api">
      <SectionHeading
        eyebrow="API · READ ONLY"
        title="저장된 계좌와 성과를 확인합니다."
        description="PostgreSQL에 기록된 관측값입니다. 실시간 잔고나 거래소 실시간 상태를 의미하지 않습니다."
        action={
          <Button variant="outline" onClick={refresh}>
            API 새로고침
          </Button>
        }
      />
      <Panel title="계좌 평가와 성과">
        <QueryContent query={summary}>{(data) => <SummaryCards data={data} />}</QueryContent>
      </Panel>
      <Panel title="보유 자산" description="계좌 요약과 같은 시점의 보유 자산">
        {!ready ? (
          <p role="status">계좌 요약 조회가 성공하면 동일 snapshot의 보유 자산을 확인합니다.</p>
        ) : (
          <QueryContent query={positions} expectedScope={summary.data.scope} retry={refresh}>
            {(data) => <StoredPositions data={data} showSource={false} />}
          </QueryContent>
        )}
      </Panel>
      <PerformanceHistory expectedScope={ready ? summary.data.scope : undefined} />
      <Recommendations expectedScope={ready ? summary.data.scope : undefined} />
      <Panel
        title="운영 기록"
        action={
          <Link className="text-button" to="/operations">
            운영 모니터링 보기
          </Link>
        }
      >
        <p>저장된 AI 분석 실행 이력과 운영 알림을 확인할 수 있습니다.</p>
      </Panel>
    </div>
  );
}
