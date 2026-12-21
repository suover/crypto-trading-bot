const orderSides = { BUY: '매수', SELL: '매도' };
const executionModes = { LIVE: '실거래(LIVE)', MOCK: '모의 거래(MOCK)' };

const labels = {
  action: { ...orderSides, HOLD: '관망' },
  analysisType: { AI_RECOMMENDATION: 'AI 추천 분석', RECOMMENDATION: '규칙 기반 추천' },
  analysisMode: { AI_APPROVAL: '사람 승인 모드', ...executionModes },
  analysis: {
    STARTED: '시작 기록 · 종료 미확인',
    SUCCESS: '분석 성공',
    FAILED: '분석 실패',
  },
  executionMode: executionModes,
  orderSide: orderSides,
  orderType: { MARKET: '시장가' },
  candidateSource: {
    RANKED: '순위로 선정',
    HELD: '보유 자산으로 포함',
    STATIC: '고정 목록에서 선정',
  },
  dataQuality: {
    SUFFICIENT: '충분',
    PARTIAL: '일부 구간만 충분',
    INSUFFICIENT: '부족',
    UNAVAILABLE: '사용 불가',
  },
  projection: {
    COMPLETE: '저장 지표 읽기 정상',
    PARTIAL: '일부 항목 읽기 불가',
    UNAVAILABLE: '저장 지표 읽기 불가',
  },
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

export function analysisStatusLabel(group: keyof typeof labels, status: string): string {
  const groupLabels: Readonly<Record<string, string>> = labels[group];
  return Object.hasOwn(groupLabels, status) ? groupLabels[status]! : '알 수 없는 상태';
}

export function analysisDetailLabel(group: keyof typeof labels, value: string | null): string {
  return value?.trim() ? analysisStatusLabel(group, value) : '미기록';
}
