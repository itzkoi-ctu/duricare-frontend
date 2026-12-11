import type { GrowthStage } from './zone';
import type { ProspectiveBudgetParseState, ProspectiveBudgetView } from '../utils/prospectiveBudget';

export type CareSurfaceFamily =
  | 'CC-UI01'
  | 'CC-UI02'
  | 'CC-UI03'
  | 'CC-UI04'
  | 'CC-UI05'
  | 'CC-UI06'
  | 'CC-UI07'
  | 'CC-UI08'
  | 'CC-UI09'
  | 'CC-UI10'
  | 'CC-UI11'
  | 'CC-UI12'
  | 'CC-UI13'
  | 'CC-UI14';

export type CareSurfaceStateId =
  | 'loading'
  | 'feature-off'
  | 'forbidden'
  | 'load-error'
  | 'sessionexpired'
  | 'empty'
  | 'profile'
  | 'profile-mixed'
  | 'profile-invalid'
  | 'profile-locked'
  | 'cycle'
  | 'cycle-history'
  | 'cycle-knownzero'
  | 'manual'
  | 'manual-invalid'
  | 'unsaved'
  | 'fertilizer'
  | 'fertilizer-blocked'
  | 'review-manual'
  | 'review'
  | 'review-unknown'
  | 'accept'
  | 'accepted'
  | 'supersede'
  | 'cancel'
  | 'calendar'
  | 'history'
  | 'withdrawn'
  | 'daily'
  | 'daily-hold'
  | 'reschedule'
  | 'skip'
  | 'historic'
  | 'actual'
  | 'actual-fertilizer'
  | 'actual-overbudget'
  | 'actual-reported'
  | 'correction'
  | 'recovery'
  | 'recovery404'
  | 'validation503'
  | 'conflict'
  | 'reminders'
  | 'reminders-unlinked'
  | 'reminder-unknown';

export type CareTaskKind = 'FERTILIZE' | 'IRRIGATION_CHECK' | 'INSPECT' | 'OTHER';
export type CareTaskState = 'SCHEDULED' | 'COMPLETED' | 'SKIPPED' | 'CANCELLED';
export type CarePlanState = 'DRAFT' | 'ACTIVE' | 'CANCELLED' | 'SUPERSEDED';
export type CareCycleState = 'OPEN' | 'NEEDS_RECONCILIATION' | 'CLOSED';
export type EligibilityState = 'UNASSESSED' | 'REVIEW_REQUIRED' | 'HOLD' | 'READY' | 'ELIGIBLE';
export type CareCommandKind =
  | 'SET_PROFILE'
  | 'RECONCILE_CYCLE'
  | 'SAVE_DRAFT'
  | 'ADOPT_AI_PROPOSAL'
  | 'ACTIVATE_PLAN'
  | 'SUPERSEDE_PLAN'
  | 'CANCEL_PLAN'
  | 'RESCHEDULE_TASK'
  | 'SKIP_TASK'
  | 'COMPLETE_TASK'
  | 'CORRECT_EXECUTION'
  | 'SET_REMINDER_PREFERENCE';

export interface NutrientsDecimal {
  N: string;
  P2O5: string;
  K2O: string;
}

export interface FertilizerProductInput {
  productCode: string;
  gramsPerTree: string;
  fractions: NutrientsDecimal;
  labelEvidence: string;
}

export interface ProfileSnapshot {
  treeCount: string;
  variety: string;
  plantingDate: string;
  growthStage: GrowthStage | string;
  homogeneousConfirmed: boolean;
  evidenceRefs: string[];
}

export interface ProfileRevisionRow {
  id: string;
  zone_id: string;
  revision: string;
  tree_count: string;
  snapshot: ProfileSnapshot;
  snapshot_hash: string;
  created_by: string;
  created_at: string;
}

export interface CycleBaselineApplication {
  applicationId: string;
  performedDate: string;
  treeCount: string;
  products: FertilizerProductInput[];
  evidenceReference: string;
}

export interface CycleDocument {
  baselineTotal?: NutrientsDecimal;
  baselineApplications?: CycleBaselineApplication[];
  baselineHumanDeclared?: boolean;
  ceilingTotal?: NutrientsDecimal;
  ruleRevisionId?: string;
  frozenProfile?: ProfileSnapshot;
  // Optional projections when backend provides ledger totals cleanly
  completedTotal?: NutrientsDecimal;
  reservedTotal?: NutrientsDecimal;
  reservedByPlan?: Record<string, NutrientsDecimal>;
  reservedExcludingPlan?: Record<string, NutrientsDecimal>;
}

export interface CycleRow {
  id: string;
  zone_id: string;
  farm_id: string;
  version: string;
  start_date: string;
  end_date: string;
  profile_revision_id: string;
  history_epoch: string;
  reconciled_epoch: string;
  state: CareCycleState;
  document: CycleDocument;
}

export interface CareRuleEvent {
  eventId: string;
  label?: string;
  windowStart: string;
  windowEnd: string;
  minimumSpacingDays: string;
  minimumPerTree: NutrientsDecimal;
  maximumPerTree: NutrientsDecimal;
  products: FertilizerProductInput[];
}

export interface CareRuleSummary {
  ruleRevisionId: string;
  ruleKey: string;
  version: string;
  reviewState: 'APPROVED' | 'NOT_APPROVED' | 'WITHDRAWN' | string;
  // Extended fields when returned or inspected in design/future API contract:
  simulationOnly?: boolean;
  reviewReference?: string;
  validFrom?: string;
  validUntil?: string;
  artifactHash?: string;
  sourceReferences?: Array<{
    title: string;
    citation?: string;
    documentId?: string;
  }>;
  ceilingPerTree?: NutrientsDecimal;
  events?: CareRuleEvent[];
}

export interface ProposedTaskInput {
  kind: CareTaskKind;
  title: string;
  scheduledDate: string;
  ruleEventId: string | null;
  note: string | null;
}

export interface ApprovedTaskPayload {
  taskId?: string;
  kind: CareTaskKind;
  title: string;
  scheduledDate: string;
  ruleEventId: string | null;
  note: string | null;
  simulationOnly?: boolean;
  products?: FertilizerProductInput[];
  perTreeNutrients?: NutrientsDecimal;
  treeCount?: string;
  totalProductGrams?: string;
  minimumSpacingDays?: string;
  ruleRevisionId?: string;
  reservation?: NutrientsDecimal;
}

export interface CarePlanSnapshot {
  planId: string;
  title: string;
  farmId: string;
  zoneId: string;
  cycleId: string;
  profileRevisionId: string;
  contextHistoryEpoch: string;
  profileHash: string;
  treesHash: string;
  numeric: boolean;
  windowStart: string;
  windowEnd: string;
  profile: ProfileSnapshot;
  tasks: ApprovedTaskPayload[];
  reservationTotal: NutrientsDecimal;
  ruleRevisionId: string | null;
  ruleArtifactHash?: string | null;
  aiProposalId?: string | null;
  aiResultHash?: string | null;
  aiContext?: Record<string, unknown> | null;
}

export interface CarePlanHeadRow {
  id: string;
  zone_id: string;
  farm_id: string;
  cycle_id: string;
  version: string;
  state: CarePlanState;
  current_revision_id: string;
}

export interface CarePlanRevisionRow {
  id: string;
  plan_id: string;
  number: string;
  profile_revision_id: string;
  rule_revision_id: string | null;
  context_history_epoch: string;
  snapshot: CarePlanSnapshot;
  draft_hash: string;
  zone_id?: string;
}

export interface CareExecutionRecord {
  id: string;
  taskId: string;
  correctsExecutionId: string | null;
  performedAt: string;
  actualTreeCount: string;
  actualProducts: FertilizerProductInput[];
  note: string | null;
  reason?: string | null;
  contribution: NutrientsDecimal;
  factualValidation: 'VALIDATED' | 'REPORTED_NOT_VALIDATED' | string;
  careLogId: string;
  actorEmail?: string | null;
  overBudget?: boolean;
  reviewState?: 'RECORDED' | 'NEEDS_REVIEW' | string;
  createdAt?: string;
}

export interface CareTaskRow {
  id: string;
  plan_id: string;
  plan_revision_id: string;
  zone_id: string;
  farm_id: string;
  cycle_id: string;
  version: string;
  state: CareTaskState;
  scheduled_date: string;
  schedule_generation: string;
  approved_payload: ApprovedTaskPayload;
  reservation: NutrientsDecimal;
  // Optional audit/execution fields attached by future/extended views or local post-execution state
  executions?: CareExecutionRecord[];
  reason?: string | null;
}

export interface CarePlanDetail {
  head: CarePlanHeadRow;
  revision: CarePlanRevisionRow;
  tasks: CareTaskRow[];
  prospectiveBudget?: ProspectiveBudgetView | null;
  prospectiveBudgetParseState?: ProspectiveBudgetParseState;
}

export interface TaskEligibility {
  taskId: string;
  asOf: string;
  expiresAt: string;
  state: EligibilityState;
  reason: string;
  providerFetchPerformed: boolean;
  modelInvoked: boolean;
}

export interface ReminderPreferenceView {
  zoneId: string;
  version: string;
  careReminders: boolean;
  telegramLinked?: boolean | null;
  deliveryGateEnabled?: boolean;
}

export interface AiCapabilitySummary {
  enabled: boolean;
  contractVersion?: string;
  workerState?: string;
  newAdmissionReady?: boolean;
  maxWindowDays?: string;
  maxTasks?: string;
  maxActorJobsPerUtcDay?: string;
  maxGlobalJobsPerUtcDay?: string;
  maxConcurrentJobs?: string;
  proposalTtlSeconds?: string;
  readbackWhenOff?: boolean;
}

export interface CapabilitiesView {
  enabled: boolean;
  remindersEnabled: boolean;
  maxRequestBytes: string;
  maxTasksPerPlan: string;
  maxPreviewDays: string;
  defaultPreviewDays: string;
  numericRuleApprovalSeparate: boolean;
  reminderWorker: {
    status?: string;
    lastRunAt?: string | null;
    lastSent?: number | string;
    [key: string]: unknown;
  };
  aiProposal?: AiCapabilitySummary;
}

export interface CareLedgerSummary {
  cycleId: string;
  cycleVersion: string;
  profileRevisionId: string;
  historyEpoch: string;
  reconciledEpoch: string;
  capturedAt?: string | null;
  semantics?: string;
  profileHash?: string;
  status: 'COMPLETE' | 'REVIEW_REQUIRED' | string;
  reason?: string | null;
  completedTotal: NutrientsDecimal | null;
  reservedTotal: NutrientsDecimal | null;
  reservedByPlan?: Record<string, NutrientsDecimal> | null;
  ceilingTotal: NutrientsDecimal | null;
}

export interface CareZoneContext {
  farmId: string;
  zoneId: string;
  zoneCode: string;
  representativeTreeIsNotCensus: boolean;
  profile: ProfileRevisionRow | null;
  cycle: CycleRow | null;
  ledger?: CareLedgerSummary | null;
  // Extended ledger summary if supplied by backend/fixture
  completedTotal?: NutrientsDecimal | null;
  reservedTotal?: NutrientsDecimal | null;
}

export interface CareCommandEnvelope {
  protocol: 'CCP-1';
  operationId: string;
  farmId: string;
  zoneId: string;
  kind: CareCommandKind;
  payload: Record<string, unknown>;
}

export interface OperationReceipt {
  operationId: string;
  kind: CareCommandKind;
  requestHash: string;
  appliedAt: string;
  resultSemantics: 'HISTORICAL_OPERATION' | string;
  appliedVersions: Record<string, string>;
  result: Record<string, unknown>;
}

export type PendingOperationStatus =
  | 'IN_FLIGHT'
  | 'UNKNOWN_TIMEOUT'
  | 'READBACK_NOT_FOUND'
  | 'VALIDATION_UNAVAILABLE'
  | 'CONFLICT';

export interface PendingCareOperation {
  operationId: string;
  kind: CareCommandKind;
  farmId: string;
  zoneId: string;
  canonicalCommandJson: string;
  requestHash: string;
  createdAt: string;
  summary: string;
  status: PendingOperationStatus;
  lastErrorCode?: string | null;
  lastErrorMessage?: string | null;
  serverExpectedVersion?: string | null;
  clientVersionSent?: string | null;
}

export interface CareApiErrorInfo {
  status: number | null;
  code: string;
  field: string | null;
  retryable: boolean;
  readbackRequired: boolean;
  message: string;
}
