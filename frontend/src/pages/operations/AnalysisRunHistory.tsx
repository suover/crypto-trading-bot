import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { EmptyState, Panel } from '@/components/common';
import { useAnalysisSource } from '@/hooks/use-analysis-source';
import { accountReadOptions } from '@/hooks/use-overview-api';
import { analysisStages, parseAnalysisRunHistory } from '@/lib/overview-api-parser';
import { QueryContent, Time } from '@/pages/overview/api-components';
import { readAccountApi } from '@/services/overview-api-client';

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

export function AnalysisRunHistory() {
  const analysis = useAnalysisSource();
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
        {(data) =>
          data.items.length === 0 ? (
            <EmptyState title="기록된 AI 분석 실행이 없습니다" />
          ) : (
            <div className="panel-body">
              {data.items.map((run) => (
                <details className="analysis-run" key={run.pipelineRunId}>
                  <summary>
                    <Time value={run.firstStartedAt} />
                    <span className="analysis-run-count">
                      단계 기록 {new Set(run.records.map((r) => r.stage)).size}/4
                    </span>
                    {run.records.some((r) => r.status === 'FAILED') && (
                      <span> · 실패 기록 있음</span>
                    )}
                  </summary>
                  <p className="small text-muted analysis-run-id">
                    실행 ID <code>{run.pipelineRunId}</code>
                  </p>
                  <div className="table-scroll">
                    <table className="data-table compact-table">
                      <caption className="sr-only">분석 단계별 실행 기록</caption>
                      <thead>
                        <tr>
                          <th scope="col">분석 단계</th>
                          <th scope="col">기록 상태</th>
                          <th scope="col">시작 · KST</th>
                          <th scope="col">종료 · KST</th>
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
                              </tr>
                            );
                          return records.map((record) => (
                            <tr key={record.id}>
                              <th scope="row">{stageNames[stage]}</th>
                              <td>
                                {stageStatus(record.status)}
                                {stage === 'AI_RECOMMENDATION' &&
                                  (record.recommendations.length ? (
                                    record.recommendations.map((rec) => (
                                      <div key={rec.id}>
                                        {rec.market} · {rec.action}{' '}
                                        {analysis.available && (
                                          <Link
                                            className="text-button"
                                            to={`/ai-analysis?recommendation=${rec.id}`}
                                            state={{
                                              analysisDetailFromApp: true,
                                              analysisReference: { id: rec.id, scope: data.scope },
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
                            </tr>
                          ));
                        })}
                      </tbody>
                    </table>
                  </div>
                </details>
              ))}
            </div>
          )
        }
      </QueryContent>
    </Panel>
  );
}
