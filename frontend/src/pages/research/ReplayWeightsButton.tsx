import { EmptyState } from '@/components/common';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useResearchSnapshotWeights } from '@/hooks/use-research-api';
import { ratioText } from '@/lib/overview-format';
import { ResearchApiError } from '@/services/research-api-client';
import { snapshotWeightLabels, type Snapshot } from '@/types/research-api';
import { Provenance, QueryContent, Time } from './research-api-components';

type SnapshotMetadata = Pick<Snapshot, 'id' | 'createdAt' | 'policySignature'>;

function ReplayWeights({ id, snapshot }: { id: string; snapshot?: SnapshotMetadata }) {
  const query = useResearchSnapshotWeights(id);
  if (query.error instanceof ResearchApiError && query.error.status === 404)
    return <EmptyState title="Replay 스냅샷을 찾을 수 없습니다" />;
  return (
    <QueryContent query={query}>
      {(data) => (
        <div className="page-stack">
          <Provenance
            entries={[
              ['스냅샷 ID', data.id],
              ['관측 시각 · KST', <Time value={data.capturedAt} />],
            ]}
          />
          {data.status === 'AVAILABLE' ? (
            <>
              <h3>당시 순위 정책 · {data.policyName}</h3>
              <Provenance
                entries={(
                  Object.keys(snapshotWeightLabels) as (keyof typeof snapshotWeightLabels)[]
                ).map((key) => [
                  snapshotWeightLabels[key],
                  <span title={data.componentWeights[key]}>
                    {ratioText(data.componentWeights[key])}
                  </span>,
                ])}
              />
            </>
          ) : (
            <p>
              {data.status === 'NOT_APPLIED'
                ? '정적 후보 선정 · 순위 가중치 미적용'
                : '저장된 가중치 확인 불가'}
            </p>
          )}
          {snapshot && (
            <Provenance
              entries={[
                ['저장 시각 · KST', <Time value={snapshot.createdAt} />],
                ['정책 서명 원문', <code>{snapshot.policySignature}</code>],
              ]}
            />
          )}
        </div>
      )}
    </QueryContent>
  );
}
export function ReplayWeightsButton(
  props: { id: string; reference?: boolean } | { snapshot: SnapshotMetadata },
) {
  const snapshot = 'snapshot' in props ? props.snapshot : undefined;
  const id = 'id' in props ? props.id : props.snapshot.id;
  const reference = 'reference' in props && props.reference;
  const text = reference ? `기준 스냅샷 ${id} 열기` : snapshot ? '상세 보기' : '가중치 보기';
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="text-button"
          aria-label={
            reference ? text : `스냅샷 ${id} ${snapshot ? '상세 보기' : '순위 가중치 보기'}`
          }
        >
          {text}
        </button>
      </DialogTrigger>
      <DialogContent placement="right">
        <DialogHeader>
          <DialogTitle>Replay 스냅샷 가중치</DialogTitle>
          <DialogDescription>이 스냅샷에서 기록한 후보 순위 정책입니다.</DialogDescription>
        </DialogHeader>
        <div className="drawer-body">
          <ReplayWeights id={id} snapshot={snapshot} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
