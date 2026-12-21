import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';
import { DetailDrawer, EmptyState, Panel, SectionHeading, StatusBadge } from '@/components/common';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { accountReadOptions } from '@/hooks/use-overview-api';
import { linkedOrderPath } from '@/hooks/use-linked-order-navigation';
import { parseFailureAlertHistory, parseOperationalAlerts } from '@/lib/overview-api-parser';
import { validId } from '@/lib/research-api-parser';
import { Pages, QueryContent, Time } from '@/pages/overview/api-components';
import { OverviewApiError, readAccountApi } from '@/services/overview-api-client';
import type { Scope } from '@/types/overview-api';
import {
  AnalysisRunHistory,
  AnalysisRunRecords,
  RecommendationAnalysisRun,
  type AnalysisRunNavigation,
  type ExpandedAnalysisRuns,
} from './AnalysisRunHistory';
import './operations.css';

const alertTypes = {
  PIPELINE_FAILURE: 'AI 매매 분석 실패',
  STALE_LIVE_ORDER: 'LIVE 주문 상태 장기 미확정',
} as const;
const deliveryStatuses = { SENT: '전송 완료', PENDING: '전송 대기', FAILED: '전송 실패' } as const;
const pageSize = 20;

type AlertFilters = { from: string; to: string; type: keyof typeof alertTypes | '' };
type SelectedFailureAlert = { id: string; scope: Scope; messageOpen?: boolean };
const allAlerts: AlertFilters = { from: '', to: '', type: '' };

function failureSummary(message: string) {
  const lines = message.split(/\r?\n/);
  function readField(prefix: string) {
    const matches = lines.filter((line) => line.startsWith(prefix));
    return matches.length === 1 ? matches[0]?.slice(prefix.length).trim() : undefined;
  }
  const stage = readField('실패 단계:');
  const reason = readField('원인:');
  return stage && reason ? { stage, reason } : null;
}

function failureSummaryText(message: string) {
  const summary = failureSummary(message);
  if (!summary) return '실패 요약 미기록';
  const text = `${summary.stage} 실패 · ${summary.reason}`;
  return text.length > 160 ? `${text.slice(0, 159).trimEnd()}…` : text;
}

type OperationsHistoryState = {
  alertPage?: number;
  alertFilters?: AlertFilters;
  alert?: SelectedFailureAlert | null;
  expandedRuns?: ExpandedAnalysisRuns;
  runNavigation?: AnalysisRunNavigation;
  recommendationRunFromAnalysis?: boolean;
  recommendationRunScope?: Scope;
};

function FailureAlertDetail({
  selection: { id, scope, messageOpen = false },
  onMessageOpenChange,
}: {
  selection: SelectedFailureAlert;
  onMessageOpenChange: (open: boolean) => void;
}) {
  const detail = useQuery({
    ...accountReadOptions,
    queryKey: ['operations-alert-analysis-run-api', scope, id],
    queryFn: ({ signal }) =>
      readAccountApi(
        `/api/v1/operations/alerts/${id}/analysis-run`,
        (raw) => parseFailureAlertHistory(raw, id),
        signal,
      ),
  });
  if (detail.error instanceof OverviewApiError && detail.error.status === 404)
    return <EmptyState title="분석 실패 알림을 찾을 수 없습니다" />;
  return (
    <QueryContent query={detail} expectedScope={scope}>
      {({ items: [run], alert }) => (
        <>
          {run ? (
            <AnalysisRunRecords run={run} scope={scope} />
          ) : (
            <EmptyState title="연결된 분석 실행 기록이 없습니다" />
          )}
          <section className="analysis-failure-reasons" aria-label="실패 사유">
            <h3>실패 사유</h3>
            <p>{failureSummary(alert.message)?.reason ?? '실패 요약 미기록'}</p>
            <details className="operations-alert-original" open={messageOpen}>
              <summary
                onClick={(event) => {
                  event.preventDefault();
                  onMessageOpenChange(!messageOpen);
                }}
              >
                알림 메시지 전체 보기
              </summary>
              <p>{alert.message}</p>
            </details>
          </section>
        </>
      )}
    </QueryContent>
  );
}

export default function OperationsApiView() {
  const { pathname, search, hash, state } = useLocation();
  const navigate = useNavigate();
  const view = (state as OperationsHistoryState | null) ?? {};
  const params = new URLSearchParams(search);
  const recommendationId = params.get('recommendation');
  const page = view.alertPage ?? 0;
  const filters = view.alertFilters ?? allAlerts;
  const { from, to, type } = filters;
  const [draft, setDraft] = useState(filters);
  const [filterError, setFilterError] = useState('');
  const hasFilters = Boolean(from || to || type);
  const alertParams = new URLSearchParams({ page: String(page), size: String(pageSize) });
  if (from) alertParams.set('from', from);
  if (to) alertParams.set('to', to);
  if (type) alertParams.set('type', type);
  const alertQuery = alertParams.toString();

  function closeRecommendationRun() {
    if (view.recommendationRunFromAnalysis) {
      void navigate(-1);
      return;
    }
    params.delete('recommendation');
    void navigate(
      { pathname, search: params.toString(), hash },
      { replace: true, preventScrollReset: true },
    );
  }
  function updateView(next: OperationsHistoryState) {
    // Preserve the origin entry without adding a browser Back step for each disclosure.
    void navigate(
      { pathname, search, hash },
      {
        replace: true,
        preventScrollReset: true,
        state: { ...view, ...next },
      },
    );
  }
  const opener = useRef<HTMLButtonElement | null>(null);
  const alerts = useQuery({
    ...accountReadOptions,
    queryKey: ['operations-alerts-api', alertQuery],
    queryFn: ({ signal }) =>
      readAccountApi(
        `/api/v1/operations/alerts?${alertQuery}`,
        (raw) => {
          const data = parseOperationalAlerts(raw);
          if (data.page !== page || data.size !== pageSize) throw new OverviewApiError('data');
          return data;
        },
        signal,
      ),
  });
  const selected = recommendationId === null ? (view.alert ?? null) : null;
  return (
    <div className="page-stack">
      <SectionHeading
        title="운영 모니터링"
        description="내 계정의 AI 분석 실행 이력과 운영 알림을 확인합니다."
      />
      <AnalysisRunHistory
        expanded={view.expandedRuns}
        navigation={view.runNavigation}
        onExpandedChange={(expandedRuns, runNavigation) =>
          updateView({ expandedRuns, runNavigation })
        }
        onNavigate={(runNavigation) => updateView({ runNavigation })}
      />
      <Panel title="운영 알림" description="알림 전송 상태와 문제 해소 시각은 별도로 표시합니다.">
        <form
          role="search"
          aria-label="운영 알림 검색"
          className="panel-body operations-filters"
          onSubmit={(event) => {
            event.preventDefault();
            if (draft.from && draft.to && draft.from > draft.to) {
              setFilterError('시작일은 종료일보다 늦을 수 없습니다.');
              return;
            }
            setFilterError('');
            updateView({ alertFilters: draft, alertPage: 0, alert: null });
          }}
        >
          <label>
            발생일 시작 · KST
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
            발생일 종료 · KST
            <input
              className="field"
              type="date"
              min="0001-01-01"
              max="9999-12-31"
              value={draft.to}
              onChange={(event) => setDraft({ ...draft, to: event.target.value })}
            />
          </label>
          <label>
            알림 유형
            <select
              className="field"
              value={draft.type}
              onChange={(event) =>
                setDraft({ ...draft, type: event.target.value as AlertFilters['type'] })
              }
            >
              <option value="">전체 유형</option>
              {Object.entries(alertTypes).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <div className="pagination-actions">
            <Button type="submit" variant="outline">
              조건 적용
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setDraft(allAlerts);
                setFilterError('');
                updateView({ alertFilters: allAlerts, alertPage: 0, alert: null });
              }}
            >
              초기화
            </Button>
          </div>
          {filterError && <p role="alert">{filterError}</p>}
          {hasFilters && (
            <p className="operations-filter-summary small text-muted">
              적용한 조건 · {type ? alertTypes[type] : '전체 유형'}
              {(from || to) && ` · ${from || '시작일 제한 없음'} ~ ${to || '종료일 제한 없음'}`}
            </p>
          )}
        </form>
        <QueryContent query={alerts}>
          {(data) => (
            <>
              {data.items.length > 0 ? (
                <div
                  className="table-scroll operations-alert-list"
                  role="region"
                  aria-label="운영 알림 목록"
                  tabIndex={0}
                >
                  <table className="data-table operations-alert-table" role="table">
                    <caption className="sr-only">내 운영 알림</caption>
                    <thead role="rowgroup">
                      <tr role="row">
                        <th scope="col">발생 시각 · KST</th>
                        <th scope="col">유형</th>
                        <th scope="col">심각도</th>
                        <th scope="col">알림 내용</th>
                        <th scope="col">Telegram 전송</th>
                        <th scope="col">해소 시각 · KST</th>
                      </tr>
                    </thead>
                    <tbody role="rowgroup">
                      {data.items.map((alert) => (
                        <tr key={alert.id} role="row">
                          <td className="operations-alert-time" role="cell">
                            <Time value={alert.createdAt} />
                          </td>
                          <td className="operations-alert-type" role="cell">
                            {alertTypes[alert.alertType]}
                          </td>
                          <td className="operations-alert-severity" role="cell">
                            <StatusBadge status={alert.severity} />
                          </td>
                          <td className="operations-alert-message" role="cell">
                            <span>
                              {alert.alertType === 'PIPELINE_FAILURE'
                                ? failureSummaryText(alert.message)
                                : alert.message}
                            </span>
                            {alert.alertType === 'PIPELINE_FAILURE' && (
                              <div className="table-subtext">
                                <button
                                  type="button"
                                  className="text-button"
                                  ref={(button) => {
                                    if (button && selected?.id === alert.id)
                                      opener.current = button;
                                  }}
                                  onClick={(event) => {
                                    opener.current = event.currentTarget;
                                    updateView({ alert: { id: alert.id, scope: data.scope } });
                                  }}
                                >
                                  실행 상세 보기
                                </button>
                              </div>
                            )}
                            {alert.alertType === 'STALE_LIVE_ORDER' && (
                              <div className="table-subtext">
                                {alert.linkedOrderId ? (
                                  <Link
                                    className="text-button"
                                    to={linkedOrderPath(alert.linkedOrderId)}
                                    state={{ orderDetailFromOperations: true }}
                                  >
                                    주문 상세 보기
                                  </Link>
                                ) : (
                                  '연결된 주문 기록이 없습니다'
                                )}
                              </div>
                            )}
                          </td>
                          <td className="operations-alert-delivery" role="cell">
                            <span className="operations-alert-field-label" aria-hidden="true">
                              Telegram 전송
                            </span>
                            {deliveryStatuses[alert.deliveryStatus]}
                            {alert.sentAt && (
                              <div className="table-subtext">
                                <Time value={alert.sentAt} />
                              </div>
                            )}
                          </td>
                          <td className="operations-alert-resolved" role="cell">
                            <span className="operations-alert-field-label" aria-hidden="true">
                              해소 시각 · KST
                            </span>
                            {alert.alertType === 'PIPELINE_FAILURE' ? (
                              '해소 추적 대상 아님'
                            ) : (
                              <Time value={alert.resolvedAt} />
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState
                  title={
                    data.page > 0
                      ? '이 페이지에 운영 알림이 없습니다'
                      : hasFilters
                        ? '조건에 맞는 운영 알림이 없습니다'
                        : '내 계정에 기록된 운영 알림이 없습니다'
                  }
                />
              )}
              <Pages
                data={data}
                label="운영 알림"
                change={(alertPage) => updateView({ alertPage })}
              />
              <p className="panel-body small text-muted">
                응답 생성 <Time value={data.generatedAt} />
              </p>
            </>
          )}
        </QueryContent>
      </Panel>
      <Dialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) updateView({ alert: null });
        }}
      >
        <DialogContent
          placement="right"
          className="alert-analysis-run-drawer"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            (opener.current?.isConnected
              ? opener.current
              : document.querySelector<HTMLElement>('#main-content')
            )?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>분석 실행 상세</DialogTitle>
            <DialogDescription>실패 알림과 연결된 단계별 실행 기록을 확인합니다.</DialogDescription>
          </DialogHeader>
          <div className="drawer-body">
            {selected && (
              <FailureAlertDetail
                selection={selected}
                onMessageOpenChange={(messageOpen) =>
                  updateView({ alert: { ...selected, messageOpen } })
                }
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
      {recommendationId !== null && (
        <DetailDrawer
          open
          onOpenChange={(open) => {
            if (!open) closeRecommendationRun();
          }}
          title="분석 실행 상세"
          description="이 AI 추천이 만들어진 실행의 단계별 기록입니다."
          sourceLabel="API · READ ONLY"
        >
          {params.getAll('recommendation').length === 1 && validId(recommendationId) ? (
            <RecommendationAnalysisRun id={recommendationId} scope={view.recommendationRunScope} />
          ) : (
            <EmptyState title="추천 ID를 확인해 주세요" />
          )}
        </DetailDrawer>
      )}
    </div>
  );
}
