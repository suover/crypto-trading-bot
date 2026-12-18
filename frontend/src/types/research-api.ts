/** API read models; never a partial or fabricated DashboardData. */
export type LongString = string & { readonly __long: unique symbol };
export type DecimalString = string & { readonly __decimal: unique symbol };
export interface Scope {
  userId: LongString;
  exchange: string;
  quoteAsset: string;
}
export interface Summary {
  scope: Scope;
  candidateCount: LongString;
  shadowEnrollmentCount: LongString;
  snapshotCount: LongString;
  latestSnapshotId: LongString | null;
  latestSnapshotCapturedAt: string | null;
  generatedAt: string;
}
export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  totalElements: LongString;
  totalPages: LongString;
  generatedAt: string;
}
interface CandidateIdentity {
  id: LongString;
  policyName: string;
  registeredAt: string;
  exchange: string;
  quoteAsset: string;
  effectiveTopN: number;
  shadowEnrolled: boolean;
}
export interface Candidate extends CandidateIdentity {
  gateStatus: GateEvidence['status'] | null;
  gateEvaluatedAt: string | null;
}
export interface CandidateDetail extends CandidateIdentity {
  referenceSnapshotId: LongString;
  componentWeights: Record<string, DecimalString>;
  registrationContext: {
    datasetSchemaVersion: string;
    baselinePolicySignature: string;
    snapshotIdWatermark: LongString;
    capturedAtWatermark: string;
    referenceSnapshotCapturedAt: string;
  };
  enrollment: {
    id: LongString;
    shadowEnrolledAt: string;
    storedGateStatus: string;
    storedGateEvaluatedAt: string;
  } | null;
  gateEvidence: GateEvidence | null;
  generatedAt: string;
}
export interface GateCheck {
  checkId: string;
  status: 'PASS' | 'FAIL' | 'INSUFFICIENT' | 'INVALID';
  horizonMinutes: number | null;
  observedValue: string | null;
  comparator: string | null;
  thresholdValue: string | null;
}
export interface GateEvidence {
  source: 'LATEST_EVALUATION' | 'SHADOW_ENROLLMENT';
  status: 'ELIGIBLE_FOR_REVIEW' | 'NOT_ELIGIBLE' | 'INSUFFICIENT_DATA' | 'INVALID_PROMOTION_DATA';
  evaluatedAt: string;
  policyVersion: string;
  forwardSnapshotIdCeiling: LongString;
  checks: GateCheck[];
}
export interface Snapshot {
  id: LongString;
  capturedAt: string;
  createdAt: string;
  policySignature: string;
  researchCandidateCount: number;
  prefilterCandidateCount: number;
  rankedCandidateCount: number;
  finalCandidateCount: number;
}
export const snapshotWeightLabels = {
  liquidity: '유동성',
  trend_alignment: '추세 일치',
  momentum: '모멘텀',
  volume_confirmation: '거래량 확인',
  spread: '스프레드',
  volatility: '변동성',
  drawdown: '낙폭',
} as const;
export type SnapshotWeights = Pick<Snapshot, 'id' | 'capturedAt'> &
  (
    | {
        status: 'AVAILABLE';
        policyName: string;
        componentWeights: Record<keyof typeof snapshotWeightLabels, string>;
      }
    | { status: 'NOT_APPLIED' | 'UNAVAILABLE' }
  );
export interface AutomationState {
  scope: Scope;
  datasetSchemaVersion: string;
  baselinePolicySignature: string;
  effectiveTopN: number;
  lastObservedSnapshotId: LongString;
  reviewedSnapshotId: LongString;
  reviewStatus: string;
  lastStatus: string | null;
  lastAttemptAt: string | null;
  lastReferenceSnapshotId: LongString | null;
  lastRegistrationStatus: string | null;
  lastRegisteredSnapshotId: LongString | null;
  lastRegisteredAt: string | null;
}
export interface AutomationStatus {
  scope: Scope;
  observed: boolean;
  states: AutomationState[];
  generatedAt: string;
}
export interface ApiErrorDto {
  code: string;
  message: string;
  generatedAt: string;
}
export type CandidateSort = `${'registeredAt' | 'id' | 'policyName'},${'asc' | 'desc'}`;
export interface CandidateFilters {
  keyword: string;
  registeredFrom: string;
  registeredTo: string;
  shadowEnrolled: '' | 'true' | 'false';
  page: number;
  size: number;
  sort: CandidateSort;
}
export const defaultFilters: CandidateFilters = {
  keyword: '',
  registeredFrom: '',
  registeredTo: '',
  shadowEnrolled: '',
  page: 0,
  size: 20,
  sort: 'registeredAt,desc',
};
