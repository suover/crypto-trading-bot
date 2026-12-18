import type { ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { dateTime } from '@/lib/format';
import { ResearchApiError } from '@/services/research-api-client';
import './research-provenance.css';

export function Time({ value }: { value: string | null }) {
  return value === null ? (
    <>미기록</>
  ) : (
    <time dateTime={value} title={value}>
      {dateTime(value)} KST
    </time>
  );
}
function ApiError({ error, retry }: { error: Error; retry: () => void }) {
  const status = error instanceof ResearchApiError ? error.status : undefined;
  const kind = error instanceof ResearchApiError ? error.kind : 'data';
  const message =
    status === 401
      ? '관리자 인증이 필요합니다'
      : status === 403
        ? '접근이 거부되었습니다. 관리자 권한 또는 설정된 사용자 범위를 확인하세요.'
        : status === 404
          ? '후보를 찾을 수 없습니다'
          : status === 400 || kind === 'input'
            ? '입력 조건을 확인해 주세요'
            : status !== undefined
              ? '서버 오류로 데이터를 조회하지 못했습니다'
              : kind === 'network'
                ? 'API 연결에 실패했습니다'
                : '잘못된 API 데이터입니다. 응답 계약을 확인해 주세요.';
  return (
    <div className="empty-state" role="alert">
      <h3>{message}</h3>
      <p>실패한 조회를 Mock 데이터나 0으로 대체하지 않습니다.</p>
      <Button variant="outline" onClick={retry}>
        다시 시도
      </Button>
    </div>
  );
}
export function QueryContent<T>({
  query,
  children,
}: {
  query: UseQueryResult<T, Error>;
  children: (value: T) => ReactNode;
}) {
  if (query.isFetching || query.isPending)
    return (
      <div role="status" className="empty-state">
        API 데이터 조회 중…
      </div>
    );
  if (query.isError)
    return (
      <ApiError
        error={query.error}
        retry={() => {
          void query.refetch();
        }}
      />
    );
  return <>{children(query.data)}</>;
}
export function Provenance({ entries }: { entries: [string, ReactNode][] }) {
  return (
    <dl className="research-provenance api-provenance">
      {entries.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value ?? '미기록'}</dd>
        </div>
      ))}
    </dl>
  );
}
