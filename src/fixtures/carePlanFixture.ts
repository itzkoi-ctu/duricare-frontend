import type {
  CapabilitiesView,
  CareApiErrorInfo,
  CareExecutionRecord,
  CarePlanDetail,
  CarePlanHeadRow,
  CareRuleSummary,
  CareSurfaceStateId,
  CareTaskRow,
  CareZoneContext,
  PendingCareOperation,
  ReminderPreferenceView,
  TaskEligibility,
} from '../types/carePlan';

export interface CareFixtureScenario {
  stateId: CareSurfaceStateId;
  isDesignFixture: boolean;
  pageStatus:
    | 'ready'
    | 'loading'
    | 'feature_off'
    | 'forbidden'
    | 'load_error'
    | 'session_expired';
  activeSection:
    | 'calendar'
    | 'profile'
    | 'cycle'
    | 'manual'
    | 'fertilizer'
    | 'review'
    | 'accept'
    | 'daily'
    | 'actual'
    | 'correction'
    | 'history'
    | 'recovery'
    | 'reminders';
  capabilities: CapabilitiesView;
  context: CareZoneContext | null;
  plans: CarePlanHeadRow[];
  activePlanDetail: CarePlanDetail | null;
  tasks: CareTaskRow[];
  eligibilityByTaskId: Record<string, TaskEligibility>;
  rules: CareRuleSummary[];
  reminderPreference: ReminderPreferenceView | null;
  pendingOperation: PendingCareOperation | null;
  apiError: CareApiErrorInfo | null;
  selectedTaskId?: string;
  openModal?: 'supersede' | 'cancel' | 'reschedule' | 'skip' | null;
  initialProfileMixConflict?: boolean;
  initialProfileLocked?: boolean;
  initialProfileInvalid?: boolean;
  initialManualInvalid?: boolean;
  initialUnsavedExit?: boolean;
  initialCycleHistoryEpochMismatch?: boolean;
  initialCycleKnownZero?: boolean;
  initialReviewUnknown?: boolean;
  initialAcceptedConfirmation?: boolean;
  initialOverBudgetActual?: boolean;
  initialReportedNotValidated?: boolean;
  initialCorrectionOverbudget?: boolean;
  initialRuleWithdrawn?: boolean;
  initialValidation503?: boolean;
  initialRemindersUnlinked?: boolean;
  initialReminderUnknown?: boolean;
}

const PLAN_DRAFT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const PLAN_ACTIVE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const REV_1_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const PROFILE_ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
const CYCLE_ID = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
const RULE_DEMO_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1';
const TASK_1_ID = '11111111-1111-4111-8111-111111111101';
const TASK_2_ID = '11111111-1111-4111-8111-111111111102';
const TASK_FERT_ID = '11111111-1111-4111-8111-111111111103';
const TASK_HIST_ID = '11111111-1111-4111-8111-111111111104';
const EXEC_1_ID = '22222222-2222-4222-8222-222222222201';
const OP_PENDING_ID = '33333333-3333-4333-8333-333333333301';

const BASE_CAPABILITIES: CapabilitiesView = {
  enabled: true,
  remindersEnabled: true,
  maxRequestBytes: '262144',
  maxTasksPerPlan: '100',
  maxPreviewDays: '90',
  defaultPreviewDays: '30',
  numericRuleApprovalSeparate: true,
  reminderWorker: { status: 'IDLE' },
};

const BASE_PROFILE = {
  id: PROFILE_ID,
  zone_id: '12',
  revision: '3',
  tree_count: '10',
  snapshot: {
    treeCount: '10',
    variety: 'Ri6',
    plantingDate: '2024-12-07',
    growthStage: 'KIEN_THIET_CO_BAN',
    homogeneousConfirmed: true,
    evidenceRefs: ['Kiểm đếm thực địa 07/12/2026'],
  },
  snapshot_hash: '6f2a9c817b3e4201aa39f1e9c21055a2c7c0d2ab90425aa18932917a26bb0e01',
  created_by: '1',
  created_at: '2026-12-07T01:00:00Z',
};

const BASE_CYCLE = {
  id: CYCLE_ID,
  zone_id: '12',
  farm_id: '4',
  version: '4',
  start_date: '2026-12-07',
  end_date: '2027-12-07',
  profile_revision_id: PROFILE_ID,
  history_epoch: '2',
  reconciled_epoch: '2',
  state: 'OPEN' as const,
  document: {
    baselineTotal: { N: '0', P2O5: '0', K2O: '0' },
    baselineApplications: [],
    baselineHumanDeclared: true,
    ceilingTotal: { N: '500', P2O5: '500', K2O: '500' },
    completedTotal: { N: '0', P2O5: '0', K2O: '0' },
    reservedTotal: { N: '100', P2O5: '100', K2O: '100' },
    frozenProfile: BASE_PROFILE.snapshot,
  },
};

const DEMO_RULE: CareRuleSummary = {
  ruleRevisionId: RULE_DEMO_ID,
  ruleKey: 'R-DEMO',
  version: '1',
  reviewState: 'APPROVED',
  simulationOnly: true,
  reviewReference: 'DEMO-REVIEW-ONLY',
  validFrom: '2026-12-01',
  validUntil: '2027-12-31',
  sourceReferences: [
    {
      title: 'Bộ dữ liệu minh họa R-DEMO (chỉ dùng duyệt thiết kế)',
      citation: 'SYNTHETIC_TECHNICAL_ONLY',
    },
  ],
  ceilingPerTree: { N: '50', P2O5: '50', K2O: '50' },
  events: [
    {
      eventId: 'E1-DEMO',
      label: 'Đợt bón minh họa #1',
      windowStart: '2026-12-07',
      windowEnd: '2027-03-01',
      minimumSpacingDays: '21',
      minimumPerTree: { N: '5', P2O5: '5', K2O: '5' },
      maximumPerTree: { N: '25', P2O5: '25', K2O: '25' },
      products: [
        {
          productCode: 'DEMO 10-10-10',
          gramsPerTree: '100',
          fractions: { N: '0.1', P2O5: '0.1', K2O: '0.1' },
          labelEvidence: 'Nhãn minh họa DEMO 10-10-10 (không dùng ngoài vườn)',
        },
      ],
    },
  ],
};

const MANUAL_TASKS: CareTaskRow[] = [
  {
    id: TASK_1_ID,
    plan_id: PLAN_ACTIVE_ID,
    plan_revision_id: REV_1_ID,
    zone_id: '12',
    farm_id: '4',
    cycle_id: CYCLE_ID,
    version: '1',
    state: 'SCHEDULED',
    scheduled_date: '2026-12-07',
    schedule_generation: '1',
    approved_payload: {
      taskId: TASK_1_ID,
      kind: 'IRRIGATION_CHECK',
      title: 'Kiểm tra độ ẩm trước khi quyết định tưới',
      scheduledDate: '2026-12-07',
      ruleEventId: null,
      note: 'Đối chiếu thực địa khu vực trước khi mở van',
    },
    reservation: { N: '0', P2O5: '0', K2O: '0' },
  },
  {
    id: TASK_2_ID,
    plan_id: PLAN_ACTIVE_ID,
    plan_revision_id: REV_1_ID,
    zone_id: '12',
    farm_id: '4',
    cycle_id: CYCLE_ID,
    version: '1',
    state: 'SCHEDULED',
    scheduled_date: '2026-12-08',
    schedule_generation: '1',
    approved_payload: {
      taskId: TASK_2_ID,
      kind: 'INSPECT',
      title: 'Kiểm tra tán và tình trạng cây',
      scheduledDate: '2026-12-08',
      ruleEventId: null,
      note: null,
    },
    reservation: { N: '0', P2O5: '0', K2O: '0' },
  },
];

const FERT_TASK: CareTaskRow = {
  id: TASK_FERT_ID,
  plan_id: PLAN_DRAFT_ID,
  plan_revision_id: REV_1_ID,
  zone_id: '12',
  farm_id: '4',
  cycle_id: CYCLE_ID,
  version: '1',
  state: 'SCHEDULED',
  scheduled_date: '2026-12-10',
  schedule_generation: '1',
  approved_payload: {
    taskId: TASK_FERT_ID,
    kind: 'FERTILIZE',
    title: 'Kế hoạch minh họa một lần bón',
    scheduledDate: '2026-12-10',
    ruleEventId: 'E1-DEMO',
    note: 'Chỉ dùng kiểm thử thiết kế',
    simulationOnly: true,
    products: DEMO_RULE.events![0].products,
    perTreeNutrients: { N: '10', P2O5: '10', K2O: '10' },
    treeCount: '10',
    totalProductGrams: '1000',
    minimumSpacingDays: '21',
    ruleRevisionId: RULE_DEMO_ID,
  },
  reservation: { N: '100', P2O5: '100', K2O: '100' },
};

const HIST_EXECUTION: CareExecutionRecord = {
  id: EXEC_1_ID,
  taskId: TASK_HIST_ID,
  correctsExecutionId: null,
  performedAt: '2026-12-06T08:00:00Z',
  actualTreeCount: '10',
  actualProducts: DEMO_RULE.events![0].products,
  note: 'Đã bón theo lượng minh họa ban đầu',
  contribution: { N: '100', P2O5: '100', K2O: '100' },
  factualValidation: 'VALIDATED',
  careLogId: '9007199254740993',
  actorEmail: 'owner@test.invalid',
  overBudget: false,
  reviewState: 'RECORDED',
};

const COMPLETED_FERT_TASK: CareTaskRow = {
  ...FERT_TASK,
  id: TASK_HIST_ID,
  plan_id: PLAN_ACTIVE_ID,
  state: 'COMPLETED',
  scheduled_date: '2026-12-06',
  approved_payload: {
    ...FERT_TASK.approved_payload,
    taskId: TASK_HIST_ID,
    title: 'Đã thực hiện bón minh họa #1',
    scheduledDate: '2026-12-06',
  },
  executions: [HIST_EXECUTION],
};

function makeDraftPlanDetail(numeric: boolean): CarePlanDetail {
  const tasks = numeric ? [FERT_TASK] : [MANUAL_TASKS[0]];
  return {
    head: {
      id: PLAN_DRAFT_ID,
      zone_id: '12',
      farm_id: '4',
      cycle_id: CYCLE_ID,
      version: '1',
      state: 'DRAFT',
      current_revision_id: REV_1_ID,
    },
    revision: {
      id: REV_1_ID,
      plan_id: PLAN_DRAFT_ID,
      number: '1',
      profile_revision_id: PROFILE_ID,
      rule_revision_id: numeric ? RULE_DEMO_ID : null,
      context_history_epoch: '2',
      draft_hash: 'a91f4c7e09b28031d67ee0a2d901c8b39a00112233445566778899aabbccdd12',
      snapshot: {
        planId: PLAN_DRAFT_ID,
        title: numeric ? 'Kế hoạch minh họa một lần bón' : 'Lịch kiểm tra thủ công Khu A',
        farmId: '4',
        zoneId: '12',
        cycleId: CYCLE_ID,
        profileRevisionId: PROFILE_ID,
        contextHistoryEpoch: '2',
        profileHash: BASE_PROFILE.snapshot_hash,
        treesHash: '8812aa45198200ef55b1420acbb78231aa00ff112233445566778899aabbcc01',
        numeric,
        windowStart: '2026-12-07',
        windowEnd: '2027-01-05',
        profile: BASE_PROFILE.snapshot,
        tasks: tasks.map((t) => t.approved_payload),
        reservationTotal: numeric ? { N: '100', P2O5: '100', K2O: '100' } : { N: '0', P2O5: '0', K2O: '0' },
        ruleRevisionId: numeric ? RULE_DEMO_ID : null,
        ruleArtifactHash: numeric ? '4499ab12ef8811223344556677889900aabbccddeeff00112233445566778899' : null,
      },
    },
    tasks,
    prospectiveBudget: numeric
      ? {
          schemaVersion: 'CCP-BUDGET-PREVIEW-1',
          computedAt: '2026-12-07T01:30:00Z',
          status: 'READY',
          reason: null,
          operation: 'ACTIVATE',
          ceilingBasis: 'BOUND_CYCLE',
          scope: { actorId: '1', farmId: '4', zoneId: '12' },
          candidate: {
            kind: 'PLAN_DRAFT',
            id: PLAN_DRAFT_ID,
            version: '1',
            contextHash: null,
            resultHash: null,
            draftHash: 'a91f4c7e09b28031d67ee0a2d901c8b39a00112233445566778899aabbccdd12',
          },
          profile: {
            revisionId: PROFILE_ID,
            hash: BASE_PROFILE.snapshot_hash,
            treeCount: '10',
          },
          cycle: {
            id: CYCLE_ID,
            version: '4',
            historyEpoch: '2',
            reconciledEpoch: '2',
          },
          rule: {
            revisionId: RULE_DEMO_ID,
            version: '1',
            artifactHash: '4499ab12ef8811223344556677889900aabbccddeeff00112233445566778899',
            schemaVersion: 'CCP-RULE-1',
          },
          window: {
            start: '2026-12-07',
            end: '2027-01-05',
          },
          replacement: null,
          totals: {
            completedTotal: { N: '0', P2O5: '0', K2O: '0' },
            reservedTotalBeforeRelease: { N: '100', P2O5: '100', K2O: '100' },
            releasedByReplacedPlan: { N: '0', P2O5: '0', K2O: '0' },
            reservedTotalAfterRelease: { N: '100', P2O5: '100', K2O: '100' },
            candidateTotal: { N: '100', P2O5: '100', K2O: '100' },
            projectedTotal: { N: '200', P2O5: '200', K2O: '200' },
            ceilingTotal: { N: '500', P2O5: '500', K2O: '500' },
            boundCycleCeilingTotal: { N: '500', P2O5: '500', K2O: '500' },
          },
        }
      : {
          schemaVersion: 'CCP-BUDGET-PREVIEW-1',
          computedAt: '2026-12-07T01:30:00Z',
          status: 'NOT_APPLICABLE',
          reason: 'CPB_NOT_NUMERIC',
          operation: null,
          ceilingBasis: null,
          scope: { actorId: '1', farmId: '4', zoneId: '12' },
          candidate: {
            kind: 'PLAN_DRAFT',
            id: PLAN_DRAFT_ID,
            version: '1',
            contextHash: null,
            resultHash: null,
            draftHash: 'a91f4c7e09b28031d67ee0a2d901c8b39a00112233445566778899aabbccdd12',
          },
          profile: null,
          cycle: null,
          rule: null,
          window: null,
          replacement: null,
          totals: null,
        },
    prospectiveBudgetParseState: 'valid',
  };
}

export function buildCareFixtureScenario(stateId: CareSurfaceStateId): CareFixtureScenario {
  const baseContext: CareZoneContext = {
    farmId: '4',
    zoneId: '12',
    zoneCode: 'Khu A',
    representativeTreeIsNotCensus: true,
    profile: BASE_PROFILE,
    cycle: BASE_CYCLE,
    completedTotal: { N: '0', P2O5: '0', K2O: '0' },
    reservedTotal: { N: '100', P2O5: '100', K2O: '100' },
  };

  const defaultEligibility: Record<string, TaskEligibility> = {
    [TASK_1_ID]: {
      taskId: TASK_1_ID,
      asOf: '2026-12-07T01:30:00Z',
      expiresAt: '2026-12-07T01:45:00Z',
      state: 'REVIEW_REQUIRED',
      reason: 'CCP_FIELD_CONDITIONS_REQUIRE_REVIEW',
      providerFetchPerformed: false,
      modelInvoked: false,
    },
    [TASK_2_ID]: {
      taskId: TASK_2_ID,
      asOf: '2026-12-07T01:30:00Z',
      expiresAt: '2026-12-07T01:45:00Z',
      state: 'UNASSESSED',
      reason: 'CCP_NOT_DUE',
      providerFetchPerformed: false,
      modelInvoked: false,
    },
  };

  const scenario: CareFixtureScenario = {
    stateId,
    isDesignFixture: true,
    pageStatus: 'ready',
    activeSection: 'calendar',
    capabilities: BASE_CAPABILITIES,
    context: baseContext,
    plans: [makeDraftPlanDetail(false).head],
    activePlanDetail: makeDraftPlanDetail(true),
    tasks: MANUAL_TASKS,
    eligibilityByTaskId: defaultEligibility,
    rules: [],
    reminderPreference: {
      zoneId: '12',
      version: '1',
      careReminders: false,
      telegramLinked: true,
      deliveryGateEnabled: true,
    },
    pendingOperation: null,
    apiError: null,
  };

  switch (stateId) {
    case 'loading':
      scenario.pageStatus = 'loading';
      break;
    case 'feature-off':
      scenario.pageStatus = 'feature_off';
      scenario.capabilities = { ...BASE_CAPABILITIES, enabled: false };
      break;
    case 'forbidden':
      scenario.pageStatus = 'forbidden';
      scenario.apiError = {
        status: 403,
        code: 'forbidden',
        field: null,
        retryable: false,
        readbackRequired: false,
        message: 'Tài khoản EXPERT không có quyền vận hành Lịch chăm sóc.',
      };
      break;
    case 'load-error':
      scenario.pageStatus = 'load_error';
      scenario.apiError = {
        status: 503,
        code: 'CCP_STORE_UNAVAILABLE',
        field: null,
        retryable: true,
        readbackRequired: false,
        message: 'Không thể tải dữ liệu Lịch chăm sóc.',
      };
      break;
    case 'sessionexpired':
      scenario.pageStatus = 'session_expired';
      scenario.apiError = {
        status: 401,
        code: 'unauthorized',
        field: null,
        retryable: false,
        readbackRequired: false,
        message: 'Phiên đăng nhập đã hết hạn hoặc bị thu hồi.',
      };
      break;
    case 'empty':
      scenario.plans = [];
      scenario.tasks = [];
      scenario.context = { ...baseContext, profile: null, cycle: null };
      break;
    case 'profile':
      scenario.activeSection = 'profile';
      break;
    case 'profile-mixed':
      scenario.activeSection = 'profile';
      scenario.initialProfileMixConflict = true;
      break;
    case 'profile-invalid':
      scenario.activeSection = 'profile';
      scenario.initialProfileInvalid = true;
      break;
    case 'profile-locked':
      scenario.activeSection = 'profile';
      scenario.initialProfileLocked = true;
      break;
    case 'cycle':
      scenario.activeSection = 'cycle';
      break;
    case 'cycle-history':
      scenario.activeSection = 'cycle';
      scenario.initialCycleHistoryEpochMismatch = true;
      scenario.context = {
        ...baseContext,
        cycle: {
          ...BASE_CYCLE,
          history_epoch: '3',
          reconciled_epoch: '2',
          state: 'NEEDS_RECONCILIATION',
        },
      };
      break;
    case 'cycle-knownzero':
      scenario.activeSection = 'cycle';
      scenario.initialCycleKnownZero = true;
      break;
    case 'manual':
      scenario.activeSection = 'manual';
      break;
    case 'manual-invalid':
      scenario.activeSection = 'manual';
      scenario.initialManualInvalid = true;
      break;
    case 'unsaved':
      scenario.activeSection = 'manual';
      scenario.initialUnsavedExit = true;
      break;
    case 'fertilizer':
      scenario.activeSection = 'fertilizer';
      scenario.rules = [DEMO_RULE];
      break;
    case 'fertilizer-blocked':
      scenario.activeSection = 'fertilizer';
      scenario.rules = [];
      break;
    case 'review-manual':
      scenario.activeSection = 'review';
      scenario.activePlanDetail = makeDraftPlanDetail(false);
      break;
    case 'review':
      scenario.activeSection = 'review';
      scenario.activePlanDetail = makeDraftPlanDetail(true);
      scenario.rules = [DEMO_RULE];
      break;
    case 'review-unknown':
      scenario.activeSection = 'review';
      scenario.initialReviewUnknown = true;
      scenario.activePlanDetail = {
        ...makeDraftPlanDetail(true),
        revision: {
          ...makeDraftPlanDetail(true).revision,
          snapshot: {
            ...makeDraftPlanDetail(true).revision.snapshot,
            reservationTotal: { N: '0', P2O5: '0', K2O: '0' },
          },
        },
      };
      scenario.context = {
        ...baseContext,
        completedTotal: null,
        reservedTotal: null,
        cycle: {
          ...BASE_CYCLE,
          document: { baselineTotal: { N: '0', P2O5: '0', K2O: '0' }, baselineApplications: [] },
        },
      };
      break;
    case 'accept':
      scenario.activeSection = 'accept';
      scenario.activePlanDetail = makeDraftPlanDetail(true);
      scenario.rules = [DEMO_RULE];
      break;
    case 'accepted':
      scenario.activeSection = 'accept';
      scenario.initialAcceptedConfirmation = true;
      scenario.activePlanDetail = {
        ...makeDraftPlanDetail(true),
        head: { ...makeDraftPlanDetail(true).head, state: 'ACTIVE', version: '2' },
      };
      break;
    case 'supersede':
      scenario.activeSection = 'accept';
      scenario.openModal = 'supersede';
      break;
    case 'cancel':
      scenario.activeSection = 'accept';
      scenario.openModal = 'cancel';
      break;
    case 'calendar':
      scenario.activeSection = 'calendar';
      break;
    case 'history':
      scenario.activeSection = 'history';
      scenario.tasks = [COMPLETED_FERT_TASK];
      break;
    case 'withdrawn':
      scenario.activeSection = 'history';
      scenario.initialRuleWithdrawn = true;
      scenario.rules = [{ ...DEMO_RULE, reviewState: 'WITHDRAWN' }];
      scenario.tasks = [COMPLETED_FERT_TASK];
      break;
    case 'daily':
      scenario.activeSection = 'daily';
      scenario.selectedTaskId = TASK_1_ID;
      break;
    case 'daily-hold':
      scenario.activeSection = 'daily';
      scenario.selectedTaskId = TASK_1_ID;
      scenario.eligibilityByTaskId = {
        ...defaultEligibility,
        [TASK_1_ID]: {
          ...defaultEligibility[TASK_1_ID],
          state: 'HOLD',
          reason: 'CCP_HISTORY_UNRECONCILED',
        },
      };
      break;
    case 'reschedule':
      scenario.activeSection = 'daily';
      scenario.selectedTaskId = TASK_1_ID;
      scenario.openModal = 'reschedule';
      break;
    case 'skip':
      scenario.activeSection = 'daily';
      scenario.selectedTaskId = TASK_1_ID;
      scenario.openModal = 'skip';
      break;
    case 'historic':
      scenario.activeSection = 'daily';
      scenario.selectedTaskId = TASK_1_ID;
      scenario.tasks = [
        { ...MANUAL_TASKS[0], scheduled_date: '2026-12-06' },
      ];
      break;
    case 'actual':
      scenario.activeSection = 'actual';
      scenario.selectedTaskId = TASK_1_ID;
      break;
    case 'actual-fertilizer':
      scenario.activeSection = 'actual';
      scenario.selectedTaskId = TASK_FERT_ID;
      scenario.tasks = [FERT_TASK, ...MANUAL_TASKS];
      break;
    case 'actual-overbudget':
      scenario.activeSection = 'actual';
      scenario.selectedTaskId = TASK_FERT_ID;
      scenario.initialOverBudgetActual = true;
      scenario.tasks = [FERT_TASK];
      scenario.context = {
        ...baseContext,
        completedTotal: { N: '450', P2O5: '450', K2O: '450' },
      };
      break;
    case 'actual-reported':
      scenario.activeSection = 'actual';
      scenario.selectedTaskId = TASK_FERT_ID;
      scenario.initialReportedNotValidated = true;
      scenario.tasks = [FERT_TASK];
      break;
    case 'correction':
      scenario.activeSection = 'correction';
      scenario.selectedTaskId = TASK_HIST_ID;
      scenario.initialCorrectionOverbudget = true;
      scenario.tasks = [COMPLETED_FERT_TASK];
      break;
    case 'recovery':
      scenario.activeSection = 'recovery';
      scenario.pendingOperation = {
        operationId: OP_PENDING_ID,
        kind: 'ACTIVATE_PLAN',
        farmId: '4',
        zoneId: '12',
        canonicalCommandJson: '{"protocol":"CCP-1","operationId":"33333333-3333-4333-8333-333333333301"}',
        requestHash: '8a11223344556677889900aabbccddeeff00112233445566778899aabbccddee',
        createdAt: '2026-12-07T01:40:00Z',
        summary: 'Xác nhận kế hoạch minh họa một lần bón',
        status: 'UNKNOWN_TIMEOUT',
        lastErrorCode: 'ECONNABORTED',
        lastErrorMessage: 'Hết thời gian chờ phản hồi từ máy chủ.',
      };
      break;
    case 'recovery404':
      scenario.activeSection = 'recovery';
      scenario.pendingOperation = {
        operationId: OP_PENDING_ID,
        kind: 'COMPLETE_TASK',
        farmId: '4',
        zoneId: '12',
        canonicalCommandJson: '{"protocol":"CCP-1","operationId":"33333333-3333-4333-8333-333333333301"}',
        requestHash: '8a11223344556677889900aabbccddeeff00112233445566778899aabbccddee',
        createdAt: '2026-12-07T01:40:00Z',
        summary: 'Ghi nhận thực tế kiểm tra độ ẩm đất',
        status: 'READBACK_NOT_FOUND',
        lastErrorCode: 'not_found',
        lastErrorMessage: 'GET /operations trả 404: lệnh chưa được ghi nhận trên máy chủ.',
      };
      break;
    case 'validation503':
      scenario.activeSection = 'recovery';
      scenario.initialValidation503 = true;
      scenario.pendingOperation = {
        operationId: OP_PENDING_ID,
        kind: 'SAVE_DRAFT',
        farmId: '4',
        zoneId: '12',
        canonicalCommandJson: '{"protocol":"CCP-1","operationId":"33333333-3333-4333-8333-333333333301"}',
        requestHash: '8a11223344556677889900aabbccddeeff00112233445566778899aabbccddee',
        createdAt: '2026-12-07T01:40:00Z',
        summary: 'Lưu bản nháp Lịch chăm sóc',
        status: 'VALIDATION_UNAVAILABLE',
        lastErrorCode: 'CCP_STORE_UNAVAILABLE',
        lastErrorMessage: 'Dịch vụ thẩm định/lưu trữ tạm thời không khả dụng (503).',
      };
      break;
    case 'conflict':
      scenario.activeSection = 'recovery';
      scenario.pendingOperation = {
        operationId: OP_PENDING_ID,
        kind: 'ACTIVATE_PLAN',
        farmId: '4',
        zoneId: '12',
        canonicalCommandJson: '{"protocol":"CCP-1","operationId":"33333333-3333-4333-8333-333333333301"}',
        requestHash: '8a11223344556677889900aabbccddeeff00112233445566778899aabbccddee',
        createdAt: '2026-12-07T01:40:00Z',
        summary: 'Xác nhận kế hoạch',
        status: 'CONFLICT',
        lastErrorCode: 'CCP_STALE_VERSION',
        lastErrorMessage: 'Phiên bản kế hoạch trên máy chủ đã tăng trước khi bạn gửi lệnh.',
        clientVersionSent: '1',
        serverExpectedVersion: '2',
      };
      break;
    case 'reminders':
      scenario.activeSection = 'reminders';
      break;
    case 'reminders-unlinked':
      scenario.activeSection = 'reminders';
      scenario.initialRemindersUnlinked = true;
      scenario.reminderPreference = {
        zoneId: '12',
        version: '1',
        careReminders: false,
        telegramLinked: false,
        deliveryGateEnabled: true,
      };
      break;
    case 'reminder-unknown':
      scenario.activeSection = 'reminders';
      scenario.initialReminderUnknown = true;
      scenario.reminderPreference = null;
      break;
  }

  return scenario;
}
