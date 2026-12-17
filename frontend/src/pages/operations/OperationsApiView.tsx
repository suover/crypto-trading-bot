import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { EmptyState, Panel, SectionHeading, StatusBadge } from '@/components/common';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { accountReadOptions } from '@/hooks/use-overview-api';
import { linkedOrderPath } from '@/hooks/use-linked-order-navigation';
import { parseOperationalAlerts } from '@/lib/overview-api-parser';
import { Pages, QueryContent, Time } from '@/pages/overview/api-components';
import { OverviewApiError, readAccountApi } from '@/services/overview-api-client';
import type { Scope } from '@/types/overview-api';
import { AlertAnalysisRun, AnalysisRunHistory } from './AnalysisRunHistory';
import './operations.css';

const alertTypes = {
  PIPELINE_FAILURE: 'AI 매매 분석 실패',
  STALE_LIVE_ORDER: 'LIVE 주문 상태 장기 미확정',
} as const;
const deliveryStatuses = { SENT: '전송 완료', PENDING: '전송 대기', FAILED: '전송 실패' } as const;
const pageSize = 20;

export default function OperationsApiView() {
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<{ id: string; scope: Scope } | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const alerts = useQuery({
    ...accountReadOptions,
    queryKey: ['operations-alerts-api', page],
    queryFn: ({ signal }) =>
      readAccountApi(
        `/api/v1/operations/alerts?page=${page}&size=${pageSize}`,
        (raw) => {
          const data = parseOperationalAlerts(raw);
          if (data.page !== page || data.size !== pageSize) throw new OverviewApiError('data');
          return data;
        },
        signal,
      ),
  });
  return (
    <div className="page-stack">
      <SectionHeading
        title="운영 모니터링"
        description="내 계정의 AI 분석 실행 이력과 운영 알림을 확인합니다."
      />
      <AnalysisRunHistory />
      <Panel title="운영 알림" description="알림 전송 상태와 문제 해소 시각은 별도로 표시합니다.">
        <QueryContent query={alerts}>
          {(data) => (
            <>
              {data.items.length > 0 ? (
                <div
                  className="table-scroll"
                  role="region"
                  aria-label="운영 알림 목록"
                  tabIndex={0}
                >
                  <table className="data-table">
                    <caption className="sr-only">내 운영 알림</caption>
                    <thead>
                      <tr>
                        <th scope="col">발생 시각 · KST</th>
                        <th scope="col">유형</th>
                        <th scope="col">심각도</th>
                        <th scope="col">알림 내용</th>
                        <th scope="col">Telegram 전송</th>
                        <th scope="col">해소 시각 · KST</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((alert) => (
                        <tr key={alert.id}>
                          <td>
                            <Time value={alert.createdAt} />
                          </td>
                          <td>{alertTypes[alert.alertType]}</td>
                          <td>
                            <StatusBadge status={alert.severity} />
                          </td>
                          <td className="operations-alert-message">
                            {alert.message}
                            {alert.alertType === 'PIPELINE_FAILURE' && (
                              <div className="table-subtext">
                                <button
                                  type="button"
                                  className="text-button"
                                  onClick={(event) => {
                                    opener.current = event.currentTarget;
                                    setSelected({ id: alert.id, scope: data.scope });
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
                          <td>
                            {deliveryStatuses[alert.deliveryStatus]}
                            {alert.sentAt && (
                              <div className="table-subtext">
                                <Time value={alert.sentAt} />
                              </div>
                            )}
                          </td>
                          <td>
                            <Time value={alert.resolvedAt} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState
                  title={
                    data.page === 0
                      ? '내 계정에 기록된 운영 알림이 없습니다'
                      : '이 페이지에 운영 알림이 없습니다'
                  }
                />
              )}
              <Pages data={data} label="운영 알림" change={setPage} />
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
          if (!open) setSelected(null);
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
            <DialogDescription>실패 알림에 연결된 단계별 실행 기록입니다.</DialogDescription>
          </DialogHeader>
          <div className="drawer-body">
            {selected !== null && <AlertAnalysisRun id={selected.id} scope={selected.scope} />}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
