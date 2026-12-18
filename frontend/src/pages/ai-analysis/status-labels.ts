const labels = {
  recommendation: {
    CREATED: '추천 생성',
    HOLD: '관망',
    APPROVAL_PENDING: '승인 대기',
    APPROVED: '승인됨',
    REJECTED: '승인 거절',
    APPROVAL_EXPIRED: '승인 만료',
    APPROVAL_SUPERSEDED: '새 요청으로 대체됨',
    MOCK_EXECUTED: '모의 주문 체결',
    LIVE_EXECUTION_PENDING: '실거래 체결 대기',
    LIVE_EXECUTION_FAILED: '실거래 주문 실패',
    LIVE_EXECUTION_CANCELLED: '실거래 미체결 취소',
    LIVE_EXECUTION_UNKNOWN: '실거래 결과 미확정',
    LIVE_EXECUTED: '실거래 체결',
  },
  approval: {
    PENDING: '승인 대기',
    APPROVED: '승인됨',
    REJECTED: '승인 거절',
    EXPIRED: '승인 만료',
    SUPERSEDED: '새 요청으로 대체됨',
    NOT_REQUIRED: '승인 불필요',
  },
  attempt: {
    SUCCESS: '실행 성공',
    FAILED: '실행 실패',
    EXECUTED: '실행 완료',
    ALREADY_EXECUTED: '기존 실행 확인',
    RETRYABLE_FAILED: '실행 실패 · 재시도 가능',
    PERMANENT_FAILED: '실행 실패 · 재시도 불가',
    RETRY_EXHAUSTED: '실행 실패 · 재시도 한도 도달',
  },
  order: {
    MOCK_FILLED: '모의 주문 체결',
    LIVE_PLACED: '실거래 주문 접수',
    LIVE_WAIT: '실거래 체결 대기',
    LIVE_DONE: '실거래 체결 완료',
    LIVE_CANCELLED: '실거래 미체결 취소',
    LIVE_EXECUTED_CANCELLED: '실거래 체결 확인 (미체결 잔량 취소)',
    LIVE_FAILED: '실거래 주문 실패',
    LIVE_UNKNOWN: '실거래 결과 미확정',
    NOT_EXECUTED: '주문 기록 없음',
  },
} satisfies Record<string, Record<string, string>>;

export function analysisStatusLabel(stage: keyof typeof labels, status: string): string {
  const stageLabels: Readonly<Record<string, string>> = labels[stage];
  return Object.hasOwn(stageLabels, status) ? stageLabels[status]! : '알 수 없는 상태';
}
