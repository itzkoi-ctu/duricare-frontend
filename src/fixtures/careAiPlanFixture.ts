import type {
  CapabilitiesView,
  CareApiErrorInfo,
  CareLedgerSummary,
  CarePlanDetail,
  CareRuleSummary,
  CareZoneContext,
  OperationReceipt,
} from '../types/carePlan';
import type {
  CareAiExecutionChainView,
  CareAiProposalState,
  CareAiSurfaceStateId,
  CareAiView,
  PendingCareAiOperation,
} from '../types/careAiProposal';

export interface CareAiFixtureScenario {
  stateId: CareAiSurfaceStateId;
  pageStatus:
    | 'ready'
    | 'loading'
    | 'feature_off'
    | 'forbidden'
    | 'load_error'
    | 'session_expired';
  viewKind:
    | 'entry'
    | 'request'
    | 'proposal'
    | 'recovery'
    | 'draft'
    | 'history-chain';
  capabilities: CapabilitiesView;
  context: CareZoneContext | null;
  ledger: CareLedgerSummary | null;
  rules: CareRuleSummary[];
  proposal: CareAiView | null;
  pendingOp: PendingCareAiOperation | null;
  historicalReceipt: OperationReceipt | null;
  draftPlanDetail: CarePlanDetail | null;
  draftReadError: CareApiErrorInfo | null;
  executionChain: CareAiExecutionChainView | null;
  aiError: CareApiErrorInfo | null;
  initialInvalidRequest?: boolean;
  initialContextLoading?: boolean;
  initialReviewChecked?: boolean;
  initialLedgerUnknown?: boolean;
  initialReviewModal?: 'cancel-confirm' | 'adopt-confirm' | 'adopting' | null;
  initialDraftModal?: 'activate-confirm' | null;
  initialActivatedBanner?: boolean;
  initialSelectedEvidenceIndex?: number | null;
  initialUnknownProviderAttempt?: boolean;
}

const FIXTURE_PROPOSAL_ID = '11111111-1111-4111-8111-111111111111';
const FIXTURE_ADOPT_OP_ID = '22222222-2222-4222-8222-222222222222';
const FIXTURE_PLAN_ID = '33333333-3333-4333-8333-333333333333';
const FIXTURE_RULE_ID = '44444444-4444-4444-8444-444444444444';
const FIXTURE_PROFILE_ID = '55555555-5555-4555-8555-555555555555';
const FIXTURE_CYCLE_ID = '66666666-6666-4666-8666-666666666666';
const FIXTURE_HASH_A = 'a'.repeat(64);
const FIXTURE_HASH_B = 'b'.repeat(64);
const FIXTURE_HASH_C = 'c'.repeat(64);

function baseLedger(complete = true): CareLedgerSummary {
  return {
    cycleId: FIXTURE_CYCLE_ID,
    cycleVersion: '1',
    profileRevisionId: FIXTURE_PROFILE_ID,
    historyEpoch: '1',
    reconciledEpoch: '1',
    capturedAt: '2026-12-07T03:10:00Z',
    semantics: 'BASELINE_PLUS_EFFECTIVE_LEAVES_AND_SCHEDULED_RESERVATIONS',
    profileHash: FIXTURE_HASH_A,
    status: complete ? 'COMPLETE' : 'REVIEW_REQUIRED',
    reason: complete ? null : 'CCP_HISTORY_UNRECONCILED',
    completedTotal: complete ? { N: '10', P2O5: '0', K2O: '0' } : null,
    reservedTotal: complete ? { N: '5', P2O5: '0', K2O: '0' } : null,
    reservedByPlan: complete ? {} : null,
    ceilingTotal: complete ? { N: '60', P2O5: '60', K2O: '60' } : { N: '60', P2O5: '60', K2O: '60' },
  };
}

function baseContext(ledger: CareLedgerSummary | null): CareZoneContext {
  return {
    farmId: '4',
    zoneId: '12',
    zoneCode: 'Khu minh họa',
    representativeTreeIsNotCensus: true,
    profile: {
      id: FIXTURE_PROFILE_ID,
      zone_id: '12',
      revision: '1',
      tree_count: '2',
      snapshot: {
        treeCount: '2',
        variety: 'TEST',
        plantingDate: '2024-06-01',
        growthStage: 'KIEN_THIET_CO_BAN',
        homogeneousConfirmed: true,
        evidenceRefs: ['Sổ vườn khu A'],
      },
      snapshot_hash: FIXTURE_HASH_A,
      created_by: '1',
      created_at: '2026-12-07T01:00:00Z',
    },
    cycle: {
      id: FIXTURE_CYCLE_ID,
      zone_id: '12',
      farm_id: '4',
      version: '1',
      start_date: '2026-12-01',
      end_date: '2027-11-30',
      profile_revision_id: FIXTURE_PROFILE_ID,
      history_epoch: '1',
      reconciled_epoch: '1',
      state: 'OPEN',
      document: {
        ceilingTotal: { N: '60', P2O5: '60', K2O: '60' },
        completedTotal: ledger?.completedTotal ?? undefined,
        reservedTotal: ledger?.reservedTotal ?? undefined,
      },
    },
    ledger,
  };
}

function baseProposal(state: CareAiProposalState, inspectOnly = false): CareAiView {
  const numeric = !inspectOnly;
  const tasks = [
    ...(numeric
      ? [
          {
            localId: 't-1',
            kind: 'FERTILIZE' as const,
            scheduledDate: '2026-12-07',
            title: 'Bón phân theo đề xuất đã kiểm tra',
            note: 'AI đề xuất; cần kiểm tra hiện trường và xác nhận trước khi thực hiện.',
            ruleEventId: 'ev-1',
            ruleRevisionId: FIXTURE_RULE_ID,
            treeCount: '2',
            totalProductGrams: '200',
            minimumSpacingDays: '7',
            maximumEvents: '4',
            perTreeNutrients: { N: '10', P2O5: '5', K2O: '10' },
            products: [
              {
                productCode: 'Sản phẩm kiểm thử A',
                gramsPerTree: '100',
                fractions: { N: '0.1', P2O5: '0.05', K2O: '0.1' },
                labelEvidence: 'Thiết kế minh họa',
              },
            ],
            reservation: { N: '20', P2O5: '10', K2O: '20' },
          },
        ]
      : []),
    {
      localId: 't-2',
      kind: 'IRRIGATION_CHECK' as const,
      scheduledDate: '2026-12-10',
      title: 'Kiểm tra độ ẩm trước khi quyết định tưới',
      note: 'AI đề xuất; cần kiểm tra hiện trường và xác nhận trước khi thực hiện.',
      ruleEventId: null,
      reservation: { N: '0', P2O5: '0', K2O: '0' },
    },
  ];

  const isActive = ['ACCEPTED', 'CAPTURING', 'GENERATING', 'VALIDATING'].includes(state);
  return {
    schemaVersion: 'CCP-AI-1',
    proposalId: FIXTURE_PROPOSAL_ID,
    farmId: '4',
    zoneId: '12',
    state,
    version: state === 'ADOPTED' || state === 'CANCELLED' ? '2' : '1',
    createdAt: '2026-12-07T03:09:00Z',
    capturedAt: state === 'ACCEPTED' ? null : '2026-12-07T03:10:00Z',
    expiresAt: isActive ? null : '2026-12-07T03:40:00Z',
    pollAfterSeconds: isActive ? 2 : 0,
    contextHash: state === 'ACCEPTED' ? null : FIXTURE_HASH_A,
    resultHash: isActive ? null : FIXTURE_HASH_B,
    safeErrorCode: null,
    adoptionOperationId: state === 'ADOPTED' ? FIXTURE_ADOPT_OP_ID : null,
    prospectiveBudget:
      state === 'VALIDATED_DRAFT' && numeric
        ? {
            schemaVersion: 'CCP-BUDGET-PREVIEW-1',
            computedAt: '2026-12-07T03:10:00Z',
            status: 'READY',
            reason: null,
            operation: 'ADOPT_DRAFT',
            ceilingBasis: 'BOUND_CYCLE',
            scope: { actorId: '1', farmId: '4', zoneId: '12' },
            candidate: {
              kind: 'AI_PROPOSAL',
              id: FIXTURE_PROPOSAL_ID,
              version: '1',
              contextHash: FIXTURE_HASH_A,
              resultHash: FIXTURE_HASH_B,
              draftHash: null,
            },
            profile: {
              revisionId: FIXTURE_PROFILE_ID,
              hash: FIXTURE_HASH_A,
              treeCount: '2',
            },
            cycle: {
              id: FIXTURE_CYCLE_ID,
              version: '1',
              historyEpoch: '1',
              reconciledEpoch: '1',
            },
            rule: {
              revisionId: FIXTURE_RULE_ID,
              version: '1',
              artifactHash: FIXTURE_HASH_B,
              schemaVersion: 'CCP-ENVELOPE-2',
            },
            window: {
              start: '2026-12-07',
              end: '2026-12-20',
            },
            replacement: null,
            totals: {
              completedTotal: { N: '10', P2O5: '0', K2O: '0' },
              reservedTotalBeforeRelease: { N: '5', P2O5: '0', K2O: '0' },
              releasedByReplacedPlan: { N: '0', P2O5: '0', K2O: '0' },
              reservedTotalAfterRelease: { N: '5', P2O5: '0', K2O: '0' },
              candidateTotal: { N: '20', P2O5: '10', K2O: '20' },
              projectedTotal: { N: '35', P2O5: '10', K2O: '20' },
              ceilingTotal: { N: '60', P2O5: '60', K2O: '60' },
              boundCycleCeilingTotal: { N: '60', P2O5: '60', K2O: '60' },
            },
          }
        : null,
    prospectiveBudgetParseState: state === 'VALIDATED_DRAFT' && numeric ? 'valid' : 'absent',
    result:
      isActive || state === 'EXPIRED' || state === 'CANCELLED'
        ? null
        : {
            disposition: state === 'VALIDATED_DRAFT' ? 'VALIDATED_DRAFT' : state,
            normalizedDraft:
              state === 'VALIDATED_DRAFT' || state === 'ADOPTED'
                ? {
                    numeric,
                    title: 'Kế hoạch chăm sóc do AI đề xuất',
                    windowStart: '2026-12-07',
                    windowEnd: '2026-12-20',
                    tasks,
                    reservationTotal: numeric
                      ? { N: '20', P2O5: '10', K2O: '20' }
                      : { N: '0', P2O5: '0', K2O: '0' },
                  }
                : null,
            candidate: {
              schemaVersion: 'CCP-AI-OUTPUT-1',
              disposition: 'PROPOSED',
              summary: 'Đề xuất chăm sóc mẫu kiểm thử.',
              limitations: ['Chưa đánh giá hiệu quả thực địa.'],
              missingInputs: state === 'NEEDS_INPUT' ? ['SOIL_NPK_LAB_CALIBRATED'] : [],
              tasks: tasks.map((tItem) => ({
                localId: tItem.localId,
                kind: tItem.kind,
                title: tItem.title,
                scheduledDate: tItem.scheduledDate,
                reason:
                  tItem.kind === 'FERTILIZE'
                    ? 'Ví dụ: xếp lịch trong khoảng được phép và đối chiếu ngân sách còn lại. Cần kiểm tra điều kiện thực địa; cảm biến NPK mô phỏng không xác nhận thiếu dinh dưỡng.'
                    : 'Kiểm tra ẩm độ đất bằng quan sát thực tế trước khi mở tưới.',
                evidenceHandles: ['source-1'],
                preconditions: [],
              })),
            },
            evidence: [
              {
                handle: 'source-1',
                selection: 'RANKED_RETRIEVAL',
                content:
                  'Đây là đoạn kiểm thử giao diện, không phải trích dẫn nông học. Các giá trị liều lượng trên bản thiết kế chỉ phục vụ đối chiếu phần mềm.',
                reference: {
                  kind: 'GOVERNED',
                  publicationId: '77777777-7777-4777-8777-777777777771',
                  revisionId: '77777777-7777-4777-8777-777777777772',
                  chunkId: '77777777-7777-4777-8777-777777777773',
                  locator: 'Trang 4 · Đoạn 2',
                  manifestHash: FIXTURE_HASH_C,
                  contentHash: FIXTURE_HASH_B,
                  tierPolicyVersion: 'DURI-1B-v1',
                },
              },
              {
                handle: 'source-2',
                selection: 'REQUIRED_BY_ENVELOPE',
                content:
                  'Đoạn nguồn bắt buộc theo khung liều kiểm thử. Nội dung chỉ minh họa nguồn đối chiếu do hệ thống khóa hash.',
                reference: {
                  kind: 'GOVERNED',
                  publicationId: '88888888-8888-4888-8888-888888888881',
                  revisionId: '88888888-8888-4888-8888-888888888882',
                  chunkId: '88888888-8888-4888-8888-888888888883',
                  locator: 'Khung liều #1',
                  manifestHash: FIXTURE_HASH_C,
                  contentHash: FIXTURE_HASH_B,
                  tierPolicyVersion: 'DURI-1B-v1',
                },
              },
            ],
            inputBasis: {
              profile: {
                treeCount: '2',
                variety: 'TEST',
                plantingDate: '2024-06-01',
                growthStage: 'KIEN_THIET_CO_BAN',
                homogeneousConfirmed: true,
                evidenceRefs: ['Sổ vườn khu A'],
              },
              ledger: baseLedger(true),
              observations: [
                {
                  handle: 'observation-1',
                  type: 'SOIL_N',
                  readingId: '991001',
                  value: '90',
                  observedAt: '2026-12-07T03:10:00Z',
                  unit: 'mg/kg',
                  observedUnit: 'mg/kg',
                  dataBasis: 'SYNTHETIC',
                  identityAssurance: 'ROUTING_ONLY',
                  freshness: 'RECENT_UNVERIFIED',
                  numericAdjustmentEligible: false,
                  sevenDays: null,
                },
              ],
              history: [],
              weather: {
                status: 'INCOMPLETE',
                coverage: '48h',
                summary: {
                  description: 'Dự báo đã lưu · 48 giờ · Dữ liệu chưa đầy đủ',
                },
              },
              weatherAsOf: '2026-12-07T03:10:00Z',
              observationQuality: 'DESCRIPTIVE_ONLY_NOT_CALIBRATED_FIELD_FACTS',
            },
            checks: {
              structural: 'PASS',
              semantics: 'NOT_ASSESSED',
              humanReviewRequired: true,
              numeric: numeric ? 'REVIEWED_BOUNDS_PASS' : 'NOT_APPLICABLE',
            },
            modelUsed: 'DeepSeek · placeholder',
            missingInputs: [],
            usage: {
              semantics: 'PROVIDER_REPORTED_OR_UNKNOWN',
              inputTokens: null,
              outputTokens: null,
            },
          },
  };
}

function baseDraftPlan(): CarePlanDetail {
  return {
    head: {
      id: FIXTURE_PLAN_ID,
      farm_id: '4',
      zone_id: '12',
      cycle_id: FIXTURE_CYCLE_ID,
      version: '1',
      state: 'DRAFT',
      current_revision_id: '99999999-9999-4999-8999-999999999991',
    },
    revision: {
      id: '99999999-9999-4999-8999-999999999991',
      plan_id: FIXTURE_PLAN_ID,
      number: '1',
      profile_revision_id: FIXTURE_PROFILE_ID,
      rule_revision_id: FIXTURE_RULE_ID,
      context_history_epoch: '1',
      draft_hash: FIXTURE_HASH_C,
      snapshot: {
        planId: FIXTURE_PLAN_ID,
        title: 'Kế hoạch chăm sóc do AI đề xuất',
        farmId: '4',
        zoneId: '12',
        cycleId: FIXTURE_CYCLE_ID,
        profileRevisionId: FIXTURE_PROFILE_ID,
        contextHistoryEpoch: '1',
        profileHash: FIXTURE_HASH_A,
        treesHash: FIXTURE_HASH_B,
        numeric: true,
        windowStart: '2026-12-07',
        windowEnd: '2026-12-20',
        profile: {
          treeCount: '2',
          variety: 'TEST',
          plantingDate: '2024-06-01',
          growthStage: 'KIEN_THIET_CO_BAN',
          homogeneousConfirmed: true,
          evidenceRefs: ['Sổ vườn khu A'],
        },
        tasks: [
          {
            kind: 'FERTILIZE',
            title: 'Bón phân theo đề xuất đã kiểm tra',
            scheduledDate: '2026-12-07',
            ruleEventId: 'ev-1',
            note: 'AI đề xuất; cần kiểm tra hiện trường và xác nhận trước khi thực hiện.',
            treeCount: '2',
            totalProductGrams: '200',
            perTreeNutrients: { N: '10', P2O5: '5', K2O: '10' },
            products: [
              {
                productCode: 'Sản phẩm kiểm thử A',
                gramsPerTree: '100',
                fractions: { N: '0.1', P2O5: '0.05', K2O: '0.1' },
                labelEvidence: 'Thiết kế minh họa',
              },
            ],
            reservation: { N: '20', P2O5: '10', K2O: '20' },
          },
          {
            kind: 'IRRIGATION_CHECK',
            title: 'Kiểm tra độ ẩm trước khi quyết định tưới',
            scheduledDate: '2026-12-10',
            ruleEventId: null,
            note: 'Không có lượng nước hoặc thời gian chạy bơm được chỉ định.',
            reservation: { N: '0', P2O5: '0', K2O: '0' },
          },
        ],
        reservationTotal: { N: '20', P2O5: '10', K2O: '20' },
        ruleRevisionId: FIXTURE_RULE_ID,
        ruleArtifactHash: FIXTURE_HASH_B,
        aiProposalId: FIXTURE_PROPOSAL_ID,
        aiResultHash: FIXTURE_HASH_B,
      },
    },
    tasks: [],
    prospectiveBudget: {
      schemaVersion: 'CCP-BUDGET-PREVIEW-1',
      computedAt: '2026-12-07T03:15:00Z',
      status: 'READY',
      reason: null,
      operation: 'ACTIVATE',
      ceilingBasis: 'BOUND_CYCLE',
      scope: { actorId: '1', farmId: '4', zoneId: '12' },
      candidate: {
        kind: 'PLAN_DRAFT',
        id: FIXTURE_PLAN_ID,
        version: '1',
        contextHash: null,
        resultHash: null,
        draftHash: FIXTURE_HASH_C,
      },
      profile: {
        revisionId: FIXTURE_PROFILE_ID,
        hash: FIXTURE_HASH_A,
        treeCount: '2',
      },
      cycle: {
        id: FIXTURE_CYCLE_ID,
        version: '1',
        historyEpoch: '1',
        reconciledEpoch: '1',
      },
      rule: {
        revisionId: FIXTURE_RULE_ID,
        version: '1',
        artifactHash: FIXTURE_HASH_B,
        schemaVersion: 'CCP-ENVELOPE-2',
      },
      window: {
        start: '2026-12-07',
        end: '2026-12-20',
      },
      replacement: null,
      totals: {
        completedTotal: { N: '10', P2O5: '0', K2O: '0' },
        reservedTotalBeforeRelease: { N: '5', P2O5: '0', K2O: '0' },
        releasedByReplacedPlan: { N: '0', P2O5: '0', K2O: '0' },
        reservedTotalAfterRelease: { N: '5', P2O5: '0', K2O: '0' },
        candidateTotal: { N: '20', P2O5: '10', K2O: '20' },
        projectedTotal: { N: '35', P2O5: '10', K2O: '20' },
        ceilingTotal: { N: '60', P2O5: '60', K2O: '60' },
        boundCycleCeilingTotal: { N: '60', P2O5: '60', K2O: '60' },
      },
    },
    prospectiveBudgetParseState: 'valid',
  };
}

export function buildCareAiFixtureScenario(stateId: CareAiSurfaceStateId): CareAiFixtureScenario {
  const completeLedger = baseLedger(true);
  const incompleteLedger = baseLedger(false);
  const rules: CareRuleSummary[] = [
    {
      ruleRevisionId: FIXTURE_RULE_ID,
      ruleKey: 'Khung TEST',
      version: '1',
      reviewState: 'APPROVED',
      validFrom: '2026-01-01',
      validUntil: '2026-12-31',
    },
  ];
  const baseCaps: CapabilitiesView = {
    enabled: true,
    remindersEnabled: true,
    maxRequestBytes: '262144',
    maxTasksPerPlan: '100',
    maxPreviewDays: '90',
    defaultPreviewDays: '30',
    numericRuleApprovalSeparate: true,
    reminderWorker: { status: 'OK' },
    aiProposal: {
      enabled: stateId !== 'off' && stateId !== 'off-existing',
      contractVersion: 'CCP-AI-1',
      workerState: 'RUNNING',
      newAdmissionReady: stateId !== 'off' && stateId !== 'off-existing',
      maxWindowDays: '30',
      maxTasks: '20',
      maxActorJobsPerUtcDay: '5',
      maxGlobalJobsPerUtcDay: '50',
      maxConcurrentJobs: '1',
      proposalTtlSeconds: '1800',
      readbackWhenOff: true,
    },
  };

  const receipt: OperationReceipt = {
    operationId: FIXTURE_ADOPT_OP_ID,
    kind: 'ADOPT_AI_PROPOSAL',
    requestHash: FIXTURE_HASH_A,
    appliedAt: '2026-12-07T03:15:00Z',
    resultSemantics: 'HISTORICAL_OPERATION',
    appliedVersions: { proposalVersion: '2', cycleVersion: '1', version: '1' },
    result: { planId: FIXTURE_PLAN_ID, state: 'DRAFT' },
  };

  const base: CareAiFixtureScenario = {
    stateId,
    pageStatus: 'ready',
    viewKind: 'proposal',
    capabilities: baseCaps,
    context: baseContext(completeLedger),
    ledger: completeLedger,
    rules,
    proposal: baseProposal('VALIDATED_DRAFT'),
    pendingOp: null,
    historicalReceipt: null,
    draftPlanDetail: null,
    draftReadError: null,
    executionChain: null,
    aiError: null,
  };

  switch (stateId) {
    case 'entry':
      return { ...base, viewKind: 'entry', proposal: null };
    case 'active':
      return { ...base, viewKind: 'entry', proposal: null, initialActivatedBanner: true };
    case 'request':
      return { ...base, viewKind: 'request', proposal: null };
    case 'request-invalid':
      return { ...base, viewKind: 'request', proposal: null, initialInvalidRequest: true };
    case 'context-loading':
      return { ...base, viewKind: 'request', proposal: null, initialContextLoading: true };
    case 'off':
      return { ...base, viewKind: 'request', proposal: null };
    case 'off-existing':
      return { ...base, viewKind: 'proposal', proposal: baseProposal('VALIDATED_DRAFT') };
    case 'forbidden':
      return {
        ...base,
        pageStatus: 'forbidden',
        context: null,
        proposal: null,
        aiError: {
          status: 403,
          code: 'forbidden',
          field: null,
          retryable: false,
          readbackRequired: false,
          message: 'Chỉ ADMIN hoặc OWNER đúng phạm vi mới sử dụng chức năng này.',
        },
      };
    case 'sessionexpired':
      return {
        ...base,
        pageStatus: 'session_expired',
        context: null,
        proposal: null,
        aiError: {
          status: 401,
          code: 'unauthorized',
          field: null,
          retryable: false,
          readbackRequired: false,
          message: 'Cần đăng nhập lại.',
        },
      };
    case 'accepted':
      return { ...base, proposal: baseProposal('ACCEPTED') };
    case 'capturing':
      return { ...base, proposal: baseProposal('CAPTURING') };
    case 'generating':
      return { ...base, proposal: baseProposal('GENERATING') };
    case 'validating':
      return { ...base, proposal: baseProposal('VALIDATING') };
    case 'cancel-confirm':
      return { ...base, proposal: baseProposal('GENERATING'), initialReviewModal: 'cancel-confirm' };
    case 'review':
      return { ...base, proposal: baseProposal('VALIDATED_DRAFT') };
    case 'review-checked':
      return { ...base, proposal: baseProposal('VALIDATED_DRAFT'), initialReviewChecked: true };
    case 'review-inspection':
      return { ...base, proposal: baseProposal('VALIDATED_DRAFT', true) };
    case 'source':
      return { ...base, proposal: baseProposal('VALIDATED_DRAFT'), initialSelectedEvidenceIndex: 0 };
    case 'adopt-confirm':
      return {
        ...base,
        proposal: baseProposal('VALIDATED_DRAFT'),
        initialReviewChecked: true,
        initialReviewModal: 'adopt-confirm',
      };
    case 'adopting':
      return { ...base, proposal: baseProposal('VALIDATED_DRAFT'), initialReviewModal: 'adopting' };
    case 'adopted':
      return { ...base, proposal: baseProposal('ADOPTED'), historicalReceipt: receipt };
    case 'draft':
      return { ...base, viewKind: 'draft', draftPlanDetail: baseDraftPlan(), proposal: null };
    case 'activate-confirm':
      return {
        ...base,
        viewKind: 'draft',
        draftPlanDetail: baseDraftPlan(),
        proposal: null,
        initialDraftModal: 'activate-confirm',
      };
    case 'needs-input':
      return { ...base, proposal: baseProposal('NEEDS_INPUT') };
    case 'blocked-rule':
      return { ...base, proposal: baseProposal('BLOCKED_RULE') };
    case 'blocked-evidence':
      return { ...base, proposal: baseProposal('BLOCKED_EVIDENCE') };
    case 'invalid-output':
      return { ...base, proposal: baseProposal('INVALID_OUTPUT') };
    case 'provider-failed':
      return { ...base, proposal: baseProposal('PROVIDER_FAILED') };
    case 'validation-failed':
      return { ...base, proposal: baseProposal('VALIDATION_FAILED') };
    case 'expired':
      return { ...base, proposal: baseProposal('EXPIRED') };
    case 'cancelled':
      return { ...base, proposal: baseProposal('CANCELLED') };
    case 'stale':
      return {
        ...base,
        proposal: baseProposal('VALIDATED_DRAFT'),
        aiError: {
          status: 409,
          code: 'CCPA_STALE_CONTEXT',
          field: null,
          retryable: false,
          readbackRequired: false,
          message: 'Dữ liệu đã thay đổi so với đề xuất.',
        },
      };
    case 'quota':
      return {
        ...base,
        proposal: baseProposal('VALIDATED_DRAFT'),
        aiError: {
          status: 409,
          code: 'CCPA_BUDGET_EXHAUSTED',
          field: null,
          retryable: false,
          readbackRequired: false,
          message: 'Đã đạt giới hạn lượt yêu cầu mới.',
        },
      };
    case 'schema':
      return {
        ...base,
        viewKind: 'recovery',
        pendingOp: {
          operationId: FIXTURE_PROPOSAL_ID,
          kind: 'AI_ADMIT',
          farmId: '4',
          zoneId: '12',
          proposalId: FIXTURE_PROPOSAL_ID,
          canonicalBodyJson: '{}',
          requestHash: FIXTURE_HASH_A,
          createdAt: '2026-12-07T03:09:00Z',
          summary: 'AI đề xuất',
          status: 'VALIDATION_UNAVAILABLE',
          lastErrorCode: 'CCPA_SCHEMA_NOT_READY',
          lastErrorMessage: 'Dịch vụ đề xuất chưa sẵn sàng (503).',
        },
      };
    case 'create-unknown':
      return {
        ...base,
        viewKind: 'recovery',
        pendingOp: {
          operationId: FIXTURE_PROPOSAL_ID,
          kind: 'AI_ADMIT',
          farmId: '4',
          zoneId: '12',
          proposalId: FIXTURE_PROPOSAL_ID,
          canonicalBodyJson: '{}',
          requestHash: FIXTURE_HASH_A,
          createdAt: '2026-12-07T03:09:00Z',
          summary: 'AI đề xuất',
          status: 'UNKNOWN_TIMEOUT',
        },
      };
    case 'read404':
      return {
        ...base,
        viewKind: 'recovery',
        pendingOp: {
          operationId: FIXTURE_PROPOSAL_ID,
          kind: 'AI_ADMIT',
          farmId: '4',
          zoneId: '12',
          proposalId: FIXTURE_PROPOSAL_ID,
          canonicalBodyJson: '{}',
          requestHash: FIXTURE_HASH_A,
          createdAt: '2026-12-07T03:09:00Z',
          summary: 'AI đề xuất',
          status: 'READBACK_NOT_FOUND',
        },
      };
    case 'unknown':
      return {
        ...base,
        viewKind: 'recovery',
        pendingOp: null,
        proposal: baseProposal('UNKNOWN'),
        initialUnknownProviderAttempt: true,
      };
    case 'adopt-unknown':
      return {
        ...base,
        viewKind: 'recovery',
        pendingOp: {
          operationId: FIXTURE_ADOPT_OP_ID,
          kind: 'ADOPT_AI_PROPOSAL',
          farmId: '4',
          zoneId: '12',
          proposalId: FIXTURE_PROPOSAL_ID,
          planId: FIXTURE_PLAN_ID,
          canonicalBodyJson: '{}',
          requestHash: FIXTURE_HASH_A,
          createdAt: '2026-12-07T03:15:00Z',
          summary: 'Tạo bản nháp từ đề xuất AI',
          status: 'UNKNOWN_TIMEOUT',
        },
      };
    case 'cancel-unknown':
      return {
        ...base,
        viewKind: 'recovery',
        pendingOp: {
          operationId: FIXTURE_ADOPT_OP_ID,
          kind: 'AI_CANCEL',
          farmId: '4',
          zoneId: '12',
          proposalId: FIXTURE_PROPOSAL_ID,
          expectedVersion: '1',
          createdAt: '2026-12-07T03:15:00Z',
          summary: 'Hủy đề xuất AI',
          status: 'UNKNOWN_TIMEOUT',
        },
      };
    case 'historic503':
      return {
        ...base,
        viewKind: 'recovery',
        pendingOp: null,
        historicalReceipt: receipt,
        draftReadError: {
          status: 503,
          code: 'CCP_STORE_UNAVAILABLE',
          field: null,
          retryable: true,
          readbackRequired: true,
          message: 'Dịch vụ lưu trữ tạm thời không khả dụng (503).',
        },
      };
    case 'ledger-unknown':
      return {
        ...base,
        ledger: incompleteLedger,
        context: baseContext(incompleteLedger),
        initialLedgerUnknown: true,
      };
    case 'history-chain':
      return {
        ...base,
        viewKind: 'history-chain',
        executionChain: {
          taskId: FIXTURE_PLAN_ID,
          taskVersion: '1',
          cycleVersion: '1',
          observedAt: '2026-12-07T03:10:00Z',
          semantics: 'ROOT_TO_CURRENT_LEAF',
          effectiveExecutionId: 'exec-2',
          entries: [
            {
              executionId: 'exec-1',
              taskId: FIXTURE_PLAN_ID,
              correctsExecutionId: null,
              careLogId: '9001',
              factualValidation: 'REPORTED_NOT_VALIDATED',
              performedAt: '2026-12-01T02:00:00Z',
              createdAt: '2026-12-01T02:05:00Z',
              contribution: { N: '20', P2O5: '10', K2O: '20' },
              actuals: {
                actualTreeCount: '2',
                actualProducts: [
                  {
                    productCode: 'TEST',
                    gramsPerTree: '100',
                    fractions: { N: '0.1', P2O5: '0.05', K2O: '0.1' },
                    labelEvidence: 'Ghi nhận gốc',
                  },
                ],
              },
            },
            {
              executionId: 'exec-2',
              taskId: FIXTURE_PLAN_ID,
              correctsExecutionId: 'exec-1',
              careLogId: '9001',
              factualValidation: 'REPORTED_NOT_VALIDATED',
              performedAt: '2026-12-01T02:00:00Z',
              createdAt: '2026-12-01T03:00:00Z',
              contribution: { N: '30', P2O5: '15', K2O: '30' },
              actuals: {
                actualTreeCount: '2',
                actualProducts: [
                  {
                    productCode: 'TEST',
                    gramsPerTree: '150',
                    fractions: { N: '0.1', P2O5: '0.05', K2O: '0.1' },
                    labelEvidence: 'Hiệu chỉnh',
                  },
                ],
              },
            },
          ],
        },
      };
  }
}
