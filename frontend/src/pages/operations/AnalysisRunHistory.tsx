import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { EmptyState, Panel } from '@/components/common';
import { Button } from '@/components/ui/button';
import { useAnalysisSource } from '@/hooks/use-analysis-source';
import { accountReadOptions } from '@/hooks/use-overview-api';
import { elapsedTime } from '@/lib/format';
import {
  analysisStages,
  parseAnalysisRunHistory,
  parseAnalysisRunsPage,
  sameScope,
} from '@/lib/overview-api-parser';
import { QueryContent, Time } from '@/pages/overview/api-components';
import { ReplayWeightsButton } from '@/pages/research/ReplayWeightsButton';
import { OverviewApiError, readAccountApi } from '@/services/overview-api-client';
import type { Scope } from '@/types/overview-api';

type AnalysisRun = ReturnType<typeof parseAnalysisRunHistory>['items'][number];
type RunCursor = NonNullable<ReturnType<typeof parseAnalysisRunsPage>['nextCursor']>;
export type ExpandedAnalysisRuns = { scope: Scope; ids: string[] };
export type AnalysisRunNavigation = { from: string; to: string; pages: (RunCursor | null)[] };
const latestRuns: AnalysisRunNavigation = { from: '', to: '', pages: [null] };

const stageNames: Record<(typeof analysisStages)[number], string> = {
  ACCOUNT_SNAPSHOT: '계좌 잔고 수집',
  MARKET_UNIVERSE: '시장 후보 선정',
  PORTFOLIO_VALUATION: '포트폴리오 평가',
  AI_RECOMMENDATION: 'AI 추천 생성',
};

function stageStatus(status: string) {
  switch (status) {
    case 'STARTED':
      return '시작 기록 · 종료 미확인';
    case 'SUCCESS':
      return '성공';
    case 'FAILED':
      return '실패';
    default:
      return '상태 미확인';
  }
}

export function AnalysisRunHistory({
  expanded,
  navigation = latestRuns,
  onExpandedChange,
  onNavigate,
}: {
  expanded?: ExpandedAnalysisRuns;
  navigation?: AnalysisRunNavigation;
  onExpandedChange: (expanded: ExpandedAnalysisRuns, navigation: AnalysisRunNavigation) => void;
  onNavigate: (navigation: AnalysisRunNavigation) => void;
}) {
  const { from, to, pages } = navigation;
  const cursor = pages.at(-1);
  const [draft, setDraft] = useState({ from, to });
  const [error, setError] = useState('');
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  if (cursor) {
    params.set('startAt', cursor.firstStartedAt);
    params.set('startRunId', cursor.pipelineRunId);
  }
  const search = params.toString();
  const history = useQuery({
    ...accountReadOptions,
    queryKey: ['operations-analysis-runs-api', search],
    queryFn: ({ signal }) =>
      readAccountApi(
        search ? `/api/v1/operations/analysis-runs?${search}` : '/api/v1/operations/analysis-runs',
        parseAnalysisRunsPage,
        signal,
      ),
  });
  return (
    <Panel title="AI 분석 실행 이력" description="첫 단계 시작일 기준 · 한 번에 20회 · 한국 시간">
      <form
        className="panel-body operations-filters"
        onSubmit={(event) => {
          event.preventDefault();
          if (draft.from && draft.to && draft.from > draft.to) {
            setError('시작일은 종료일보다 늦을 수 없습니다.');
            return;
          }
          setError('');
          onNavigate({ ...draft, pages: [null] });
        }}
      >
        <label>
          시작일 · KST
          <input
            className="field"
            type="date"
            min="0001-01-01"
            max="9999-12-31"
            value={draft.from}
            onChange={(event) => setDraft({ ...draft, from: event.target.value })}
          />
        </label>
        <label>
          종료일 · KST
          <input
            className="field"
            type="date"
            min="0001-01-01"
            max="9999-12-31"
            value={draft.to}
            onChange={(event) => setDraft({ ...draft, to: event.target.value })}
          />
        </label>
        <div className="pagination-actions">
          <Button type="submit" variant="outline">
            기간 적용
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setDraft({ from: '', to: '' });
              setError('');
              onNavigate(latestRuns);
            }}
          >
            초기화
          </Button>
        </div>
        {error && <p role="alert">{error}</p>}
        {(from || to) && (
          <p className="operations-filter-summary small text-muted">
            조회 기간 {from || '시작일 제한 없음'} ~ {to || '종료일 제한 없음'}
          </p>
        )}
      </form>
      <QueryContent query={history}>
        {(data) => {
          const first = data.items.at(0);
          // Keep the first displayed run as the page start when the list is restored.
          const anchoredPages =
            cursor || !first
              ? pages
              : [
                  {
                    firstStartedAt: first.firstStartedAt,
                    pipelineRunId: first.pipelineRunId,
                  },
                ];
          const older = data.nextCursor;
          const openIds = expanded && sameScope(expanded.scope, data.scope) ? expanded.ids : [];
          return (
            <div className="panel-body">
              {!first && (
                <EmptyState
                  title={
                    from || to
                      ? '해당 기간에 기록된 AI 분석 실행이 없습니다'
                      : '기록된 AI 분석 실행이 없습니다'
                  }
                />
              )}
              {(pages.length > 1 || older) && (
                <nav
                  className="pagination analysis-run-pagination"
                  aria-label="분석 실행 페이지 이동"
                >
                  <span>{pages.length} 페이지</span>
                  <div className="pagination-actions">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={pages.length === 1}
                      onClick={() => onNavigate({ ...navigation, pages: pages.slice(0, -1) })}
                    >
                      더 최근 실행
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!older}
                      onClick={() =>
                        older && onNavigate({ ...navigation, pages: [...anchoredPages, older] })
                      }
                    >
                      이전 실행
                    </Button>
                  </div>
                </nav>
              )}
              {data.items.map((run) => {
                const isOpen = openIds.includes(run.pipelineRunId);
                const hasFailure = run.records.some((record) => record.status === 'FAILED');
                return (
                  <details className="analysis-run" key={run.pipelineRunId} open={isOpen}>
                    <summary
                      onClick={(event) => {
                        event.preventDefault();
                        const ids = isOpen
                          ? openIds.filter((id) => id !== run.pipelineRunId)
                          : [...openIds, run.pipelineRunId];
                        onExpandedChange(
                          { scope: data.scope, ids },
                          { ...navigation, pages: anchoredPages },
                        );
                      }}
                    >
                      <Time value={run.firstStartedAt} />
                      <span className="analysis-run-count">
                        단계 기록 {new Set(run.records.map((r) => r.stage)).size}/4
                      </span>
                      {hasFailure && <span> · 실패 기록 있음</span>}
                    </summary>
                    <AnalysisRunRecords run={run} scope={data.scope} />
                    {hasFailure && (
                      <section className="analysis-failure-reasons" aria-label="실패 사유">
                        <h3>실패 사유</h3>
                        {run.failureAlerts.length ? (
                          <ul>
                            {run.failureAlerts.map((alert) => (
                              <li key={alert.id}>
                                <span className="small text-muted">
                                  알림 기록 · <Time value={alert.createdAt} />
                                </span>
                                <p>{alert.message}</p>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="small text-muted">연결된 실패 알림 기록 없음</p>
                        )}
                      </section>
                    )}
                  </details>
                );
              })}
            </div>
          );
        }}
      </QueryContent>
    </Panel>
  );
}

export function AlertAnalysisRun({ id, scope }: { id: string; scope: Scope }) {
  const detail = useQuery({
    ...accountReadOptions,
    queryKey: ['operations-alert-analysis-run-api', scope, id],
    queryFn: ({ signal }) =>
      readAccountApi(
        `/api/v1/operations/alerts/${id}/analysis-run`,
        (raw) => {
          const history = parseAnalysisRunHistory(raw);
          if (history.items.length > 1) throw new OverviewApiError('data');
          return history;
        },
        signal,
      ),
  });
  if (detail.error instanceof OverviewApiError && detail.error.status === 404)
    return <EmptyState title="분석 실패 알림을 찾을 수 없습니다" />;
  return (
    <QueryContent query={detail} expectedScope={scope}>
      {({ items: [run] }) =>
        run ? (
          <AnalysisRunRecords run={run} scope={scope} />
        ) : (
          <EmptyState title="연결된 분석 실행 기록이 없습니다" />
        )
      }
    </QueryContent>
  );
}

export function RecommendationAnalysisRun({ id, scope }: { id: string; scope?: Scope }) {
  const detail = useQuery({
    ...accountReadOptions,
    queryKey: ['operations-recommendation-analysis-run-api', scope, id],
    queryFn: ({ signal }) =>
      readAccountApi(
        `/api/v1/operations/recommendations/${id}/analysis-run`,
        (raw) => {
          const { items, ...envelope } = parseAnalysisRunHistory(raw);
          const run = items.at(0);
          const attempts = run?.records.filter(
            (record) =>
              record.stage === 'AI_RECOMMENDATION' &&
              record.recommendations.some((rec) => rec.id === id),
          );
          if (items.length > 1 || (run && attempts?.length !== 1))
            throw new OverviewApiError('consistency');
          return { ...envelope, run, attemptId: attempts?.[0]?.id };
        },
        signal,
      ),
  });
  if (detail.error instanceof OverviewApiError && detail.error.status === 404)
    return <EmptyState title="추천을 찾을 수 없습니다" />;
  return (
    <QueryContent query={detail} expectedScope={scope}>
      {(data) =>
        data.run ? (
          <AnalysisRunRecords
            run={data.run}
            scope={data.scope}
            attemptId={data.attemptId}
            recommendationId={id}
          />
        ) : (
          <EmptyState title="연결된 분석 실행 기록이 없습니다" />
        )
      }
    </QueryContent>
  );
}

function MarketRankingPolicy({ record }: { record: AnalysisRun['records'][number] }) {
  const policy = record.rankingPolicy;
  let description = '순위 정책 미기록';
  if (policy?.universeMode === 'STATIC') {
    description = '정적 후보 선정 · 순위 가중치 미적용';
  } else if (policy?.mode) {
    const label =
      record.status === 'SUCCESS' && policy.universeMode === 'DYNAMIC'
        ? '당시 순위 정책'
        : '선택한 순위 정책';
    description = label + (policy.mode === 'BASELINE' ? ' · 기본 정책' : ' · 승격 정책');
  }
  return (
    <div className="table-subtext analysis-ranking-policy">
      <div>{description}</div>
      {policy?.replaySnapshotId && <ReplayWeightsButton id={policy.replaySnapshotId} />}
    </div>
  );
}

function AnalysisStageTiming({
  startedAt = null,
  finishedAt = null,
}: {
  startedAt?: string | null;
  finishedAt?: string | null;
}) {
  return (
    <>
      <td role="cell">
        <span className="analysis-stage-field-label" aria-hidden="true">
          시작 · KST
        </span>
        {startedAt === null ? '—' : <Time value={startedAt} />}
      </td>
      <td role="cell">
        <span className="analysis-stage-field-label" aria-hidden="true">
          종료 · KST
        </span>
        {startedAt === null ? '—' : <Time value={finishedAt} />}
      </td>
      <td className="numeric analysis-stage-duration" role="cell">
        <span className="analysis-stage-field-label" aria-hidden="true">
          소요 시간
        </span>
        <span>{startedAt === null ? '미기록' : elapsedTime(startedAt, finishedAt)}</span>
      </td>
    </>
  );
}

function AnalysisRunRecords({
  run,
  scope,
  attemptId,
  recommendationId,
}: {
  run: AnalysisRun;
  scope: Scope;
  attemptId?: string;
  recommendationId?: string;
}) {
  const analysis = useAnalysisSource();
  return (
    <>
      <p className="small text-muted analysis-run-id">
        실행 ID <code>{run.pipelineRunId}</code>
      </p>
      <div
        className="table-scroll analysis-stage-records"
        role="region"
        aria-label="분석 단계 기록"
        tabIndex={0}
      >
        <table className="data-table compact-table analysis-stage-table" role="table">
          <caption className="sr-only">분석 단계별 실행 기록</caption>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col">분석 단계</th>
              <th scope="col">기록 상태</th>
              <th scope="col">시작 · KST</th>
              <th scope="col">종료 · KST</th>
              <th scope="col" className="numeric">
                소요 시간
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {analysisStages.map((stage) => {
              const records = run.records.filter((r) => r.stage === stage);
              if (!records.length)
                return (
                  <tr key={stage} role="row">
                    <th scope="row" role="rowheader">
                      {stageNames[stage]}
                    </th>
                    <td className="analysis-stage-status" role="cell">
                      기록 없음
                    </td>
                    <AnalysisStageTiming />
                  </tr>
                );
              return records.map((record, index) => (
                <tr
                  key={record.id}
                  role="row"
                  className={record.id === attemptId ? 'analysis-source-attempt' : undefined}
                >
                  <th scope="row" role="rowheader">
                    {stageNames[stage]}
                    {records.length > 1 && (
                      <span className="table-subtext">{index + 1}차 시도</span>
                    )}
                    {record.id === attemptId && (
                      <span className="table-subtext">이 추천을 만든 시도</span>
                    )}
                  </th>
                  <td className="analysis-stage-status" role="cell">
                    {stageStatus(record.status)}
                    {stage === 'MARKET_UNIVERSE' && <MarketRankingPolicy record={record} />}
                    {stage === 'AI_RECOMMENDATION' &&
                      (record.recommendations.length ? (
                        record.recommendations.map((rec) => (
                          <div key={rec.id}>
                            {rec.market} · {rec.action}{' '}
                            {rec.id === recommendationId
                              ? `· 추천 ${rec.id}`
                              : analysis.available && (
                                  <Link
                                    className="text-button"
                                    to={`/ai-analysis?recommendation=${rec.id}`}
                                    state={{
                                      analysisDetailFromApp: true,
                                      analysisReference: { id: rec.id, scope },
                                    }}
                                    aria-label={`${rec.market} ${rec.action} 추천 ${rec.id} 상세 보기`}
                                  >
                                    추천 상세 보기
                                  </Link>
                                )}
                          </div>
                        ))
                      ) : (
                        <div className="small text-muted">연결된 추천 없음</div>
                      ))}
                  </td>
                  <AnalysisStageTiming
                    startedAt={record.startedAt}
                    finishedAt={record.finishedAt}
                  />
                </tr>
              ));
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
