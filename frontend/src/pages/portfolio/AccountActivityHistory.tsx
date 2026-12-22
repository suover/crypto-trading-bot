import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';
import { EmptyState, Panel } from '@/components/common';
import { linkedOrderPath } from '@/hooks/use-linked-order-navigation';
import { accountReadOptions } from '@/hooks/use-overview-api';
import type { ActivitySyncFailureReason } from '@/lib/analysis-api-parser';
import { decimalText, moneySummary, moneyText } from '@/lib/overview-format';
import { Pages, QueryContent, Time } from '@/pages/overview/api-components';
import { portfolioApi, type ActivityType } from '@/services/portfolio-api-client';
import type { Scope } from '@/types/overview-api';

const labels = { ORDER: '종료 주문', DEPOSIT: '입금', WITHDRAWAL: '출금' } as const;
const states: Record<string, string> = {
  done: '체결 완료',
  cancel: '취소',
  ACCEPTED: '입금 완료',
  DONE: '완료',
  PROCESSING: '처리 중',
};

function activityState(row: Awaited<ReturnType<typeof portfolioApi.activities>>['items'][number]) {
  if (row.activityType !== 'ORDER' || row.state !== 'cancel') return states[row.state] ?? row.state;
  if (row.executedQuantity === null) return '취소 · 체결 수량 미기록';
  if (decimalText(row.executedQuantity) === '0') return '미체결 취소';
  if (row.executedQuantity.startsWith('-')) return '취소 · 체결 수량 확인 필요';
  return '체결 확인 · 미체결 잔량 취소';
}

const syncSources = {
  ORDER: 'UPBIT_CLOSED_ORDER',
  DEPOSIT: 'UPBIT_DEPOSIT',
  WITHDRAWAL: 'UPBIT_WITHDRAWAL',
} as const;
const syncLabels = {
  COMPLETE: '동기화 성공',
  FAILED: '동기화 실패',
  OUT_OF_SCOPE: '업비트 조회 권한 부족',
  NEVER_SYNCED: '동기화 기록 없음',
} as const;
const syncFailureLabels: Record<ActivitySyncFailureReason, string> = {
  TIMEOUT: '업비트 응답 시간 초과',
  CONNECTION_FAILED: '업비트 연결 실패',
  INVALID_UPBIT_RESPONSE: '업비트 응답 형식을 확인할 수 없습니다.',
  INVALID_ACTIVITY_DATA: '가져온 기록에 누락되거나 올바르지 않은 값이 있습니다.',
  INCOMPLETE_COVERAGE: '조회 기간의 전체 기록을 확인하지 못했습니다.',
  UPBIT_HTTP_ERROR: '업비트 조회 오류',
};

function ActivitySyncStatus({
  type,
  expectedScope,
}: {
  type: ActivityType | '';
  expectedScope?: Scope;
}) {
  const sync = useQuery({
    ...accountReadOptions,
    queryKey: ['portfolio-api', 'activity-sync-status'],
    queryFn: ({ signal }) => portfolioApi.activitySyncStatus(signal),
  });
  const types = type ? [type] : (Object.keys(labels) as ActivityType[]);
  return (
    <section className="panel-body" aria-label="계좌 활동 동기화 상태">
      <h3>동기화 상태</h3>
      <QueryContent query={sync} expectedScope={expectedScope}>
        {(data) =>
          data.scope.exchange !== 'UPBIT' ? (
            <p>업비트 계좌에서 조회할 수 있습니다.</p>
          ) : (
            <div className="table-scroll">
              <table className="data-table compact-table activity-sync-table">
                <caption className="sr-only">유형별 마지막 동기화</caption>
                <thead>
                  <tr>
                    <th scope="col">활동 유형</th>
                    <th scope="col">최근 결과</th>
                    <th scope="col">마지막 시도 · KST</th>
                    <th scope="col">마지막 성공 · KST</th>
                  </tr>
                </thead>
                <tbody>
                  {types.map((kind) => {
                    const row = data.items.find((item) => item.sourceType === syncSources[kind]);
                    return (
                      <tr key={kind}>
                        <th scope="row">{labels[kind]}</th>
                        <td>
                          {syncLabels[row?.status ?? 'NEVER_SYNCED']}
                          {row?.failureReason && (
                            <span className="table-subtext">
                              {syncFailureLabels[row.failureReason]}
                            </span>
                          )}
                        </td>
                        <td>
                          <Time value={row?.lastAttemptAt ?? null} />
                        </td>
                        <td>
                          <Time value={row?.lastSuccessAt ?? null} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        }
      </QueryContent>
    </section>
  );
}

export function AccountActivityHistory({ expectedScope }: { expectedScope?: Scope }) {
  const { pathname, search, hash, state } = useLocation();
  const navigate = useNavigate();
  const { activityType: type = '', activityPage: page = 0 } = (state ?? {}) as {
    activityType?: ActivityType | '';
    activityPage?: number;
  };
  function updateActivityList(activityType: ActivityType | '', activityPage: number) {
    void navigate(
      { pathname, search, hash },
      { replace: true, preventScrollReset: true, state: { activityType, activityPage } },
    );
  }
  const query = useQuery({
    ...accountReadOptions,
    queryKey: ['portfolio-api', 'activities', type, page],
    queryFn: ({ signal }) => portfolioApi.activities(type, page, signal),
  });
  return (
    <Panel
      title="계좌 활동"
      description="업비트에 기록된 종료 주문과 입출금을 발생 시각순으로 표시합니다."
      className="portfolio-record-history"
    >
      <label>
        활동 유형{' '}
        <select
          value={type}
          onChange={(e) => updateActivityList(e.target.value as ActivityType | '', 0)}
        >
          <option value="">전체</option>
          {Object.entries(labels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <ActivitySyncStatus type={type} expectedScope={expectedScope ?? query.data?.scope} />
      <QueryContent query={query} expectedScope={expectedScope}>
        {(data) => (
          <>
            {data.items.length ? (
              <div
                className="table-scroll portfolio-record-scroll"
                role="region"
                aria-label="계좌 활동 목록"
                tabIndex={0}
              >
                <table className="data-table portfolio-record-table" role="table">
                  <caption className="sr-only">내 계좌 활동</caption>
                  <thead>
                    <tr>
                      <th scope="col">발생 시각 · KST</th>
                      <th scope="col">유형</th>
                      <th scope="col">마켓 / 자산</th>
                      <th scope="col" className="numeric">
                        체결 / 입출금 수량
                      </th>
                      <th scope="col">거래소 상태</th>
                      <th scope="col">입출금 완료 시각 · KST</th>
                    </tr>
                  </thead>
                  <tbody role="rowgroup">
                    {data.items.map((row) => (
                      <tr key={row.id} role="row">
                        <td role="cell">
                          <span className="portfolio-record-label" aria-hidden="true">
                            발생 시각 · KST
                          </span>
                          <Time value={row.occurredAt} />
                        </td>
                        <td role="cell" className="account-activity-kind">
                          {labels[row.activityType]}
                          {row.activityType === 'ORDER' && (
                            <span className="table-subtext">
                              {row.origin === 'BOT' ? '봇 주문' : '외부 주문'}
                            </span>
                          )}
                          {row.activityType === 'ORDER' && row.linkedOrderId && (
                            <div className="table-subtext">
                              <Link
                                className="text-button"
                                to={linkedOrderPath(row.linkedOrderId)}
                                state={{ orderDetailFromActivity: true, orderScope: data.scope }}
                                aria-label={`${row.market} 주문 ${row.linkedOrderId} 상세 보기`}
                              >
                                주문 상세 보기
                              </Link>
                            </div>
                          )}
                        </td>
                        <td role="cell" className="account-activity-asset">
                          {row.activityType === 'ORDER' ? (
                            <>
                              {row.market}
                              <span className="table-subtext">
                                {row.side === 'BUY' ? '매수' : '매도'}
                              </span>
                            </>
                          ) : (
                            row.currency
                          )}
                        </td>
                        <td role="cell" className="numeric account-activity-amount">
                          <span className="portfolio-record-label" aria-hidden="true">
                            {row.activityType === 'ORDER'
                              ? row.executedFundsKrw === null
                                ? '체결 수량'
                                : '체결 금액'
                              : row.currency === 'KRW'
                                ? '입출금 금액'
                                : '입출금 수량'}
                          </span>
                          {row.activityType === 'ORDER' ? (
                            <span className="account-activity-execution">
                              <span className="account-activity-executed-quantity">
                                {decimalText(row.executedQuantity)}
                                {row.executedQuantity !== null && ' ' + row.market.split('-')[1]}
                              </span>
                              {row.executedFundsKrw !== null && (
                                <span
                                  className="table-subtext account-activity-executed-funds"
                                  title={moneyText(row.executedFundsKrw)}
                                >
                                  {moneySummary(row.executedFundsKrw)}
                                </span>
                              )}
                            </span>
                          ) : row.currency === 'KRW' ? (
                            <span title={moneyText(row.transferAmount)}>
                              {moneySummary(row.transferAmount)}
                            </span>
                          ) : (
                            decimalText(row.transferAmount) + ' ' + row.currency
                          )}
                        </td>
                        <td role="cell" className="account-activity-state">
                          <span className="portfolio-record-label" aria-hidden="true">
                            거래소 상태
                          </span>
                          {activityState(row)}
                        </td>
                        <td
                          role="cell"
                          className={
                            row.activityType === 'ORDER' ? 'account-activity-order-completion' : ''
                          }
                        >
                          {row.activityType !== 'ORDER' && (
                            <span className="portfolio-record-label" aria-hidden="true">
                              입출금 완료 시각 · KST
                            </span>
                          )}
                          {row.activityType === 'ORDER' ? '—' : <Time value={row.completedAt} />}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState title={`저장된 ${type ? labels[type] : '계좌 활동'} 내역이 없습니다`} />
            )}
            <Pages
              data={data}
              label="계좌 활동"
              change={(next) => updateActivityList(type, next)}
            />
          </>
        )}
      </QueryContent>
    </Panel>
  );
}
