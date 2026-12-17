import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { EmptyState, Panel } from '@/components/common';
import { useAnalysisSource } from '@/hooks/use-analysis-source';
import { accountReadOptions } from '@/hooks/use-overview-api';
import { elapsedTime } from '@/lib/format';
import { analysisStages, parseAnalysisRunHistory, sameScope } from '@/lib/overview-api-parser';
import { QueryContent, Time } from '@/pages/overview/api-components';
import { OverviewApiError, readAccountApi } from '@/services/overview-api-client';
import type { Scope } from '@/types/overview-api';

type AnalysisRun = ReturnType<typeof parseAnalysisRunHistory>['items'][number];
export type ExpandedAnalysisRuns = { scope: Scope; ids: string[] };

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
  onExpandedChange,
}: {
  expanded?: ExpandedAnalysisRuns;
  onExpandedChange: (expanded: ExpandedAnalysisRuns) => void;
}) {
  const history = useQuery({
    ...accountReadOptions,
    queryKey: ['operations-analysis-runs-api'],
    queryFn: ({ signal }) =>
      readAccountApi('/api/v1/operations/analysis-runs', parseAnalysisRunHistory, signal),
  });
  return (
    <Panel
      title="최근 AI 분석 실행 이력"
      description="첫 단계 기록 시각 기준 최근 20회 · 한국 시간"
    >
      <QueryContent query={history}>
        {(data) => {
          if (data.items.length === 0) return <EmptyState title="기록된 AI 분석 실행이 없습니다" />;
          const openIds = expanded && sameScope(expanded.scope, data.scope) ? expanded.ids : [];
          return (
            <div className="panel-body">
              {data.items.map((run) => {
                const isOpen = openIds.includes(run.pipelineRunId);
                return (
                  <details className="analysis-run" key={run.pipelineRunId} open={isOpen}>
                    <summary
                      onClick={(event) => {
                        event.preventDefault();
                        const ids = isOpen
                          ? openIds.filter((id) => id !== run.pipelineRunId)
                          : [...openIds, run.pipelineRunId];
                        onExpandedChange({ scope: data.scope, ids });
                      }}
                    >
                      <Time value={run.firstStartedAt} />
                      <span className="analysis-run-count">
                        단계 기록 {new Set(run.records.map((r) => r.stage)).size}/4
                      </span>
                      {run.records.some((r) => r.status === 'FAILED') && (
                        <span> · 실패 기록 있음</span>
                      )}
                    </summary>
                    <AnalysisRunRecords run={run} scope={data.scope} />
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
      <div className="table-scroll" role="region" aria-label="분석 단계 기록" tabIndex={0}>
        <table className="data-table compact-table analysis-stage-table">
          <caption className="sr-only">분석 단계별 실행 기록</caption>
          <thead>
            <tr>
              <th scope="col">분석 단계</th>
              <th scope="col">기록 상태</th>
              <th scope="col">시작 · KST</th>
              <th scope="col">종료 · KST</th>
              <th scope="col" className="numeric">
                소요 시간
              </th>
            </tr>
          </thead>
          <tbody>
            {analysisStages.map((stage) => {
              const records = run.records.filter((r) => r.stage === stage);
              if (!records.length)
                return (
                  <tr key={stage}>
                    <th scope="row">{stageNames[stage]}</th>
                    <td>기록 없음</td>
                    <td>—</td>
                    <td>—</td>
                    <td className="numeric">미기록</td>
                  </tr>
                );
              return records.map((record, index) => (
                <tr
                  key={record.id}
                  className={record.id === attemptId ? 'analysis-source-attempt' : undefined}
                >
                  <th scope="row">
                    {stageNames[stage]}
                    {records.length > 1 && (
                      <span className="table-subtext">{index + 1}차 시도</span>
                    )}
                    {record.id === attemptId && (
                      <span className="table-subtext">이 추천을 만든 시도</span>
                    )}
                  </th>
                  <td>
                    {stageStatus(record.status)}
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
                  <td>
                    <Time value={record.startedAt} />
                  </td>
                  <td>
                    <Time value={record.finishedAt} />
                  </td>
                  <td className="numeric">{elapsedTime(record.startedAt, record.finishedAt)}</td>
                </tr>
              ));
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
