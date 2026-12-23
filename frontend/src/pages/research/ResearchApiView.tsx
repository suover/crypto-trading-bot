import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  EmptyState,
  MetricCard,
  MobileRecordLabel,
  Panel,
  SectionHeading,
} from '@/components/common';
import {
  researchApiKey,
  useResearchSummary,
  useResearchCandidates,
  useResearchCandidateDetail,
  useResearchSnapshots,
  useResearchAutomationStatus,
} from '@/hooks/use-research-api';
import { candidateQuery } from '@/services/research-api-client';
import {
  defaultFilters,
  type CandidateFilters,
  type CandidateSort,
  type LongString,
  type Page,
} from '@/types/research-api';
import { CandidateGateEvidence, GateOutcome } from './CandidateGateEvidence';
import { ReplayWeightsButton } from './ReplayWeightsButton';
import { Provenance, QueryContent, Time } from './research-api-components';

const count = (value: LongString) => BigInt(value).toLocaleString('ko-KR');
function Pages({
  data,
  label,
  change,
}: {
  data: Pick<Page<unknown>, 'page' | 'totalPages' | 'totalElements'>;
  label: string;
  change: (page: number) => void;
}) {
  return (
    <nav className="pagination" aria-label={label + ' 페이지 이동'}>
      <span>
        총 {count(data.totalElements)}건 · {data.totalPages === '0' ? '0' : data.page + 1} /{' '}
        {count(data.totalPages)} 페이지
      </span>
      <div className="research-source-switch">
        <Button
          variant="outline"
          disabled={data.page === 0}
          aria-label={'이전 ' + label + ' 페이지'}
          onClick={() => change(data.page - 1)}
        >
          이전
        </Button>
        <Button
          variant="outline"
          disabled={BigInt(data.page) + 1n >= BigInt(data.totalPages) || data.page >= 2147483647}
          aria-label={'다음 ' + label + ' 페이지'}
          onClick={() => change(data.page + 1)}
        >
          다음
        </Button>
      </div>
    </nav>
  );
}
function Detail({ id }: { id: LongString }) {
  const query = useResearchCandidateDetail(id);
  return (
    <QueryContent query={query}>
      {(data) => (
        <div className="page-stack">
          <h3>{data.policyName}</h3>
          <CandidateGateEvidence evidence={data.gateEvidence} />
          <Provenance
            entries={[
              ['Candidate ID', data.id],
              ['등록 시각', <Time value={data.registeredAt} />],
              ['거래소 / 기준통화', data.exchange + ' / ' + data.quoteAsset],
              ['Effective Top N', data.effectiveTopN],
              [
                'Reference Snapshot',
                <ReplayWeightsButton id={data.referenceSnapshotId} reference />,
              ],
              ['Dataset Schema', data.registrationContext.datasetSchemaVersion],
              [
                'Baseline Policy Signature',
                <code>{data.registrationContext.baselinePolicySignature}</code>,
              ],
              ['Snapshot Watermark', data.registrationContext.snapshotIdWatermark],
              ['Captured Watermark', <Time value={data.registrationContext.capturedAtWatermark} />],
              [
                'Reference 관측 시각',
                <Time value={data.registrationContext.referenceSnapshotCapturedAt} />,
              ],
            ]}
          />
          <h3>Component Weights · 원본 소수</h3>
          <Provenance
            entries={Object.entries(data.componentWeights).map(([key, value]) => [
              key,
              <code>{value}</code>,
            ])}
          />
          <h3>Shadow 등록 당시 기록</h3>
          {data.enrollment ? (
            <Provenance
              entries={[
                ['Enrollment ID', data.enrollment.id],
                ['Shadow 등록 시각', <Time value={data.enrollment.shadowEnrolledAt} />],
                ['저장된 당시 Gate Status', data.enrollment.storedGateStatus],
                ['당시 Gate 평가 시각', <Time value={data.enrollment.storedGateEvaluatedAt} />],
              ]}
            />
          ) : (
            <p>Shadow 미등록</p>
          )}
          <p className="research-context-note">
            과거 등록 기록이며 현재 Gate 판정, 사람 승인 또는 Full LIVE 활성화 상태를 의미하지
            않습니다.
          </p>
          <p className="text-muted small">
            응답 생성 시각 <Time value={data.generatedAt} />
          </p>
        </div>
      )}
    </QueryContent>
  );
}
function Candidates() {
  const [filters, setFilters] = useState<CandidateFilters>(defaultFilters);
  const [draft, setDraft] = useState({ keyword: '', from: '', to: '' });
  const [formError, setFormError] = useState('');
  const [selected, setSelected] = useState<LongString | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const query = useResearchCandidates(filters);
  function showCandidate(id: LongString, button: HTMLButtonElement) {
    opener.current = button;
    setSelected(id);
  }
  function update(patch: Partial<CandidateFilters>) {
    setFilters((previous) => ({ ...previous, ...patch, page: 0 }));
  }
  function search(event: React.FormEvent) {
    event.preventDefault();
    try {
      const next = {
        ...filters,
        page: 0,
        keyword: draft.keyword,
        registeredFrom: draft.from ? new Date(draft.from + '+09:00').toISOString() : '',
        registeredTo: draft.to ? new Date(draft.to + '+09:00').toISOString() : '',
      };
      candidateQuery(next);
      setFilters(next);
      setFormError('');
    } catch {
      setFormError('등록 기간의 순서와 검색 조건을 확인하세요.');
    }
  }
  return (
    <Panel
      title="Research Candidate Registry"
      description="정책명 검색 · 서버 정렬 및 페이지네이션"
    >
      <form className="api-filters panel-body" onSubmit={search}>
        <label>
          정책명 검색
          <input
            className="field"
            maxLength={80}
            placeholder="정책명에 포함된 단어"
            value={draft.keyword}
            onChange={(e) => setDraft({ ...draft, keyword: e.target.value })}
          />
        </label>
        <label>
          등록 시작 · KST
          <input
            className="field"
            type="datetime-local"
            value={draft.from}
            onChange={(e) => setDraft({ ...draft, from: e.target.value })}
          />
        </label>
        <label>
          등록 종료 · KST
          <input
            className="field"
            type="datetime-local"
            value={draft.to}
            onChange={(e) => setDraft({ ...draft, to: e.target.value })}
          />
        </label>
        <Button type="submit" variant="outline">
          검색 적용
        </Button>
        <label>
          Shadow 등록 여부
          <select
            className="field"
            value={filters.shadowEnrolled}
            onChange={(e) =>
              update({ shadowEnrolled: e.target.value as CandidateFilters['shadowEnrolled'] })
            }
          >
            <option value="">전체</option>
            <option value="true">등록됨</option>
            <option value="false">미등록</option>
          </select>
        </label>
        <label>
          후보 정렬
          <select
            className="field"
            value={filters.sort}
            onChange={(e) => update({ sort: e.target.value as CandidateSort })}
          >
            <option value="registeredAt,desc">등록 최신순</option>
            <option value="registeredAt,asc">등록 오래된순</option>
            <option value="policyName,asc">정책명 오름차순</option>
            <option value="policyName,desc">정책명 내림차순</option>
            <option value="id,asc">ID 오름차순</option>
            <option value="id,desc">ID 내림차순</option>
          </select>
        </label>
        <label>
          후보 페이지 크기
          <select
            className="field"
            value={filters.size}
            onChange={(e) => update({ size: Number(e.target.value) })}
          >
            {[10, 20, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n}개
              </option>
            ))}
          </select>
        </label>
        {formError && <p role="alert">{formError}</p>}
      </form>
      <QueryContent query={query}>
        {(data) => (
          <>
            {data.items.length === 0 ? (
              <EmptyState title="조회된 후보가 없습니다" />
            ) : (
              <div className="table-scroll record-table-scroll">
                <table className="data-table record-table research-candidate-list" role="table">
                  <caption className="sr-only">API 연구 후보 목록</caption>
                  <thead>
                    <tr>
                      {[
                        '정책명',
                        'Candidate ID',
                        '등록 시각 · KST',
                        '거래소',
                        '기준통화',
                        'Top N',
                        '검증 결과',
                        'Shadow',
                        '상세',
                      ].map((h) => (
                        <th key={h} scope="col">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody role="rowgroup">
                    {data.items.map((c) => (
                      <tr key={c.id} role="row">
                        <th scope="row" role="rowheader" className="record-primary record-wide">
                          <button
                            type="button"
                            className="text-button research-candidate-policy"
                            onClick={(e) => showCandidate(c.id, e.currentTarget)}
                          >
                            {c.policyName}
                          </button>
                        </th>
                        <td role="cell">
                          <MobileRecordLabel>후보 ID</MobileRecordLabel>
                          <span>{c.id}</span>
                        </td>
                        <td role="cell" className="research-candidate-time">
                          <MobileRecordLabel>등록 시각 · KST</MobileRecordLabel>
                          <Time value={c.registeredAt} />
                        </td>
                        <td role="cell">
                          <MobileRecordLabel>거래소</MobileRecordLabel>
                          <span>{c.exchange}</span>
                        </td>
                        <td role="cell">
                          <MobileRecordLabel>기준통화</MobileRecordLabel>
                          <span>{c.quoteAsset}</span>
                        </td>
                        <td role="cell">
                          <MobileRecordLabel>Top N</MobileRecordLabel>
                          <span>{c.effectiveTopN}</span>
                        </td>
                        <td role="cell" className="record-priority research-candidate-gate">
                          <MobileRecordLabel>검증 결과</MobileRecordLabel>
                          {c.gateStatus && c.gateEvaluatedAt ? (
                            <>
                              <GateOutcome status={c.gateStatus} />
                              <div className="text-muted">
                                {c.shadowEnrolled ? 'Shadow 등록 당시 · ' : ''}
                                <Time value={c.gateEvaluatedAt} />
                              </div>
                            </>
                          ) : (
                            <span className="text-muted">평가 기록 없음</span>
                          )}
                        </td>
                        <td role="cell" className="record-priority">
                          <MobileRecordLabel>Shadow 등록 상태</MobileRecordLabel>
                          <span>{c.shadowEnrolled ? '등록됨' : '미등록'}</span>
                        </td>
                        <td role="cell" className="record-action record-wide">
                          <Button
                            variant="ghost"
                            aria-label={c.policyName + ' API 상세보기'}
                            onClick={(e) => showCandidate(c.id, e.currentTarget)}
                          >
                            상세보기
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pages data={data} label="후보" change={(page) => setFilters({ ...filters, page })} />
            <p className="panel-body text-muted small">
              응답 생성 시각 <Time value={data.generatedAt} />
            </p>
          </>
        )}
      </QueryContent>
      <Dialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <DialogContent
          placement="right"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            (opener.current?.isConnected
              ? opener.current
              : document.querySelector<HTMLElement>('#main-content')
            )?.focus();
          }}
        >
          <DialogHeader>
            <span className="eyebrow">API · READ ONLY</span>
            <DialogTitle>연구 후보 상세</DialogTitle>
            <DialogDescription>저장된 검증 근거와 후보 등록 정보를 조회합니다.</DialogDescription>
          </DialogHeader>
          <div className="drawer-body">
            {selected !== null && <Detail key={selected} id={selected} />}
          </div>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
function Snapshots() {
  const [page, setPage] = useState(0),
    [size, setSize] = useState(20);
  const query = useResearchSnapshots(page, size);
  return (
    <Panel
      title="Replay 스냅샷 이력"
      description="관측 시각 내림차순 · 동일 시각은 ID 내림차순"
      action={
        <label>
          스냅샷 페이지 크기
          <select
            className="field"
            value={size}
            onChange={(e) => {
              setSize(Number(e.target.value));
              setPage(0);
            }}
          >
            {[10, 20, 50, 100].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      }
    >
      <QueryContent query={query}>
        {(data) => (
          <>
            {data.items.length === 0 ? (
              <EmptyState title="저장된 스냅샷이 없습니다" />
            ) : (
              <div className="table-scroll record-table-scroll">
                <table className="data-table record-table" role="table">
                  <caption className="sr-only">Replay 스냅샷 목록</caption>
                  <thead>
                    <tr>
                      {[
                        '스냅샷 ID',
                        '관측 시각 · KST',
                        '전체 후보',
                        '유동성 선별',
                        '순위 산정',
                        '최종 선정',
                      ].map((h) => (
                        <th key={h} scope="col">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody role="rowgroup">
                    {data.items.map((s) => (
                      <tr key={s.id} role="row">
                        <th scope="row" role="rowheader" className="record-primary">
                          <MobileRecordLabel>스냅샷 ID</MobileRecordLabel>
                          {s.id}
                          <div>
                            <ReplayWeightsButton snapshot={s} />
                          </div>
                        </th>
                        <td role="cell" className="record-wide">
                          <MobileRecordLabel>관측 시각 · KST</MobileRecordLabel>
                          <Time value={s.capturedAt} />
                        </td>
                        <td role="cell">
                          <MobileRecordLabel>전체 후보</MobileRecordLabel>
                          <span>{s.researchCandidateCount}</span>
                        </td>
                        <td role="cell">
                          <MobileRecordLabel>유동성 선별</MobileRecordLabel>
                          <span>{s.prefilterCandidateCount}</span>
                        </td>
                        <td role="cell">
                          <MobileRecordLabel>순위 산정</MobileRecordLabel>
                          <span>{s.rankedCandidateCount}</span>
                        </td>
                        <td role="cell" className="record-priority">
                          <MobileRecordLabel>최종 선정</MobileRecordLabel>
                          <span>{s.finalCandidateCount}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pages data={data} label="스냅샷" change={setPage} />
            <p className="panel-body text-muted small">
              응답 생성 시각 <Time value={data.generatedAt} />
            </p>
          </>
        )}
      </QueryContent>
    </Panel>
  );
}
const automationStatusLabels = new Map([
  ['OBSERVED', '스냅샷 관측'],
  ['BOOTSTRAPPED', '연구 기준점 설정'],
  ['INSUFFICIENT_RESEARCH_DATA', '검증 데이터 부족'],
  ['NO_NOVEL_CANDIDATES', '새 후보 없음'],
  ['NO_PASS_CANDIDATES', '통과한 후보 없음'],
  ['PREVIEW_READY', '등록 검토 준비 완료'],
  ['REGISTERED', '후보 등록 완료'],
  ['REGISTRATION_CAP_EXCEEDED', '등록 한도 초과로 보류'],
  ['RUNTIME_CONTEXT_MISMATCH', '실행 기준 불일치'],
  ['INVALID_RESEARCH_DATA', '연구 데이터 검증 실패'],
  ['EXECUTION_ERROR', '자동화 실행 오류'],
  ['STALE_REFERENCE', '기준 스냅샷 변경'],
  ['STALE_REGISTRATION_PLAN', '등록 계획 갱신 필요'],
  ['STALE_REGISTRATION_STATE', '등록 상태 변경'],
  ['REGISTRATION_CONFLICT', '후보 등록 충돌'],
]);

function automationStatusLabel(status: string | null) {
  return status === null ? '미기록' : (automationStatusLabels.get(status) ?? '상태 미확인');
}

function Automation() {
  const query = useResearchAutomationStatus();
  return (
    <Panel
      title="연구 자동화 상태"
      description="연구 기준별로 저장된 결과입니다. 워커의 현재 실행 여부는 운영 로그에서 확인합니다."
    >
      <QueryContent query={query}>
        {(data) => (
          <div className="panel-body page-stack">
            {!data.observed ? (
              <EmptyState title="저장된 자동화 상태가 없습니다" />
            ) : (
              data.states.map((s) => (
                <article
                  className="research-automation-checkpoint"
                  key={JSON.stringify([
                    s.scope.userId,
                    s.scope.exchange,
                    s.scope.quoteAsset,
                    s.datasetSchemaVersion,
                    s.baselinePolicySignature,
                    s.effectiveTopN,
                  ])}
                >
                  <h3>상위 {s.effectiveTopN}개 후보 기준</h3>
                  <Provenance
                    entries={[
                      ['최근 저장된 결과', automationStatusLabel(s.lastStatus)],
                      ['결과 기록 시각 · KST', <Time value={s.lastAttemptAt} />],
                      ['최근 자동 등록 결과', automationStatusLabel(s.lastRegistrationStatus)],
                    ]}
                  />
                  <details>
                    <summary>상세 보기</summary>
                    <Provenance
                      entries={[
                        [
                          '사용자 / 거래소 / 기준통화',
                          `${s.scope.userId} / ${s.scope.exchange} / ${s.scope.quoteAsset}`,
                        ],
                        ['데이터셋 버전', s.datasetSchemaVersion],
                        ['기준 정책 식별자', <code>{s.baselinePolicySignature}</code>],
                        ['최근 관측 스냅샷 ID', s.lastObservedSnapshotId],
                        ['최근 검토한 스냅샷 ID', s.reviewedSnapshotId],
                        ['최근 검토 결과', automationStatusLabel(s.reviewStatus)],
                        [
                          '최근 결과의 기준 스냅샷 ID',
                          s.lastReferenceSnapshotId === null ? null : (
                            <>
                              {s.lastReferenceSnapshotId}{' '}
                              <ReplayWeightsButton id={s.lastReferenceSnapshotId} />
                            </>
                          ),
                        ],
                        ['최근 등록의 기준 스냅샷 ID', s.lastRegisteredSnapshotId],
                        ['최근 등록 시각 · KST', <Time value={s.lastRegisteredAt} />],
                        ['응답 생성 시각 · KST', <Time value={data.generatedAt} />],
                      ]}
                    />
                  </details>
                </article>
              ))
            )}
          </div>
        )}
      </QueryContent>
    </Panel>
  );
}
export default function ResearchApiView() {
  const summary = useResearchSummary(),
    client = useQueryClient();
  return (
    <div className="page-stack research-api-view">
      <SectionHeading
        eyebrow="RESEARCH API · READ ONLY"
        title="저장된 연구 데이터를 조회합니다."
        description="Spring Boot Research API · 주문·승인·정책 변경 없음"
        action={
          <Button
            variant="outline"
            onClick={() => {
              void client.refetchQueries({ queryKey: researchApiKey, type: 'active' });
            }}
          >
            API 새로고침
          </Button>
        }
      />
      <p className="research-context-note">
        후보 상세에서 저장된 검증 근거를 확인할 수 있습니다. 새 평가가 저장되면 미등록 후보의 검증
        근거가 갱신됩니다.
      </p>
      <QueryContent query={summary}>
        {(data) => (
          <>
            <div className="grid-metrics">
              <MetricCard
                label="등록 후보"
                value={count(data.candidateCount)}
                detail="Research Registry"
              />
              <MetricCard
                label="Shadow 등록"
                value={count(data.shadowEnrollmentCount)}
                detail="저장된 enrollment"
              />
              <MetricCard
                label="Replay Snapshot"
                value={count(data.snapshotCount)}
                detail="저장된 snapshot"
              />
              <MetricCard
                label="최근 Snapshot ID"
                value={data.latestSnapshotId ?? '미기록'}
                detail={<Time value={data.latestSnapshotCapturedAt} />}
              />
            </div>
            <div className="research-context-note">
              범위: 사용자 {data.scope.userId} · {data.scope.exchange} / {data.scope.quoteAsset}
              <br />
              최근 데이터 관측 시각: <Time value={data.latestSnapshotCapturedAt} />
              <br />
              응답 생성 시각: <Time value={data.generatedAt} />
            </div>
          </>
        )}
      </QueryContent>
      <Automation />
      <Candidates />
      <Snapshots />
    </div>
  );
}
