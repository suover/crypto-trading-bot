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
import { snapshotWeightLabels } from '@/types/research-api';
import { Provenance, QueryContent, Time } from './research-api-components';

function ReplayWeights({ id }: { id: string }) {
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
        </div>
      )}
    </QueryContent>
  );
}
export function ReplayWeightsButton({
  id,
  reference = false,
}: {
  id: string;
  reference?: boolean;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="text-button"
          aria-label={reference ? `기준 스냅샷 ${id} 열기` : `스냅샷 ${id} 순위 가중치 보기`}
        >
          {reference ? `기준 스냅샷 ${id} 열기` : '가중치 보기'}
        </button>
      </DialogTrigger>
      <DialogContent placement="right">
        <DialogHeader>
          <DialogTitle>Replay 스냅샷 가중치</DialogTitle>
          <DialogDescription>이 스냅샷에서 기록한 후보 순위 정책입니다.</DialogDescription>
        </DialogHeader>
        <div className="drawer-body">
          <ReplayWeights id={id} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
