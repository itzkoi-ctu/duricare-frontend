import type {
  CareLedgerSummary,
  CareRuleSummary,
  CareTaskKind,
  FertilizerProductInput,
  NutrientsDecimal,
  ProfileSnapshot,
} from './carePlan';
import {
  isCanonicalAmount,
  isCanonicalDecimalInt,
  isCanonicalNutrient,
  isCanonicalPositiveAmount,
  isCanonicalPositiveTreeCount,
  isValidIsoDate,
} from '../utils/carePlanDecimal';
import {
  parseProspectiveBudget,
  type ProspectiveBudgetParseState,
  type ProspectiveBudgetView,
} from '../utils/prospectiveBudget';

export type CareAiSurfaceFamily =
  | 'AI-UI01'
  | 'AI-UI02'
  | 'AI-UI03'
  | 'AI-UI04'
  | 'AI-UI05'
  | 'AI-UI06'
  | 'AI-UI07'
  | 'AI-UI08'
  | 'AI-UI09'
  | 'AI-UI10'
  | 'AI-UI11'
  | 'AI-UI12'
  | 'AI-UI13'
  | 'AI-UI14';

export type CareAiSurfaceStateId =
  | 'entry'
  | 'request'
  | 'request-invalid'
  | 'context-loading'
  | 'accepted'
  | 'capturing'
  | 'generating'
  | 'validating'
  | 'review'
  | 'review-checked'
  | 'review-inspection'
  | 'source'
  | 'needs-input'
  | 'blocked-rule'
  | 'blocked-evidence'
  | 'invalid-output'
  | 'provider-failed'
  | 'validation-failed'
  | 'create-unknown'
  | 'read404'
  | 'unknown'
  | 'adopt-unknown'
  | 'historic503'
  | 'cancel-confirm'
  | 'cancel-unknown'
  | 'cancelled'
  | 'adopt-confirm'
  | 'adopting'
  | 'adopted'
  | 'draft'
  | 'activate-confirm'
  | 'active'
  | 'off'
  | 'off-existing'
  | 'quota'
  | 'forbidden'
  | 'sessionexpired'
  | 'schema'
  | 'expired'
  | 'stale'
  | 'ledger-unknown'
  | 'history-chain';

export type CareAiProposalState =
  | 'ACCEPTED'
  | 'CAPTURING'
  | 'GENERATING'
  | 'VALIDATING'
  | 'VALIDATED_DRAFT'
  | 'ADOPTED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'NEEDS_INPUT'
  | 'BLOCKED_RULE'
  | 'BLOCKED_EVIDENCE'
  | 'INVALID_OUTPUT'
  | 'PROVIDER_FAILED'
  | 'VALIDATION_FAILED'
  | 'UNKNOWN';

export const CARE_AI_ACTIVE_STATES = new Set<CareAiProposalState>([
  'ACCEPTED',
  'CAPTURING',
  'GENERATING',
  'VALIDATING',
]);

export const CARE_AI_TASK_KINDS: readonly CareTaskKind[] = [
  'FERTILIZE',
  'IRRIGATION_CHECK',
  'INSPECT',
  'OTHER',
];

export interface CareAiAdmissionRequest {
  schemaVersion: 'CCP-AI-1';
  operationId: string;
  farmId: string;
  zoneId: string;
  windowStart: string;
  windowEnd: string;
  objective: string;
  requestedKinds: CareTaskKind[];
  expectedProfileHash: string;
  expectedCycleVersion: string;
}

export interface CareAiKnowledgeReference {
  kind?: string;
  publicationId?: string;
  indexRunId?: string;
  sourceId?: string;
  revisionId?: string;
  revisionNumber?: number;
  chunkId?: string;
  locator?: string;
  manifestHash?: string;
  contentHash?: string;
  tierPolicyVersion?: string;
  title?: string;
  author?: string;
  sourceName?: string;
  fixture?: string;
  [key: string]: unknown;
}

export interface CareAiEvidenceEntry {
  handle: string;
  content: string;
  selection: 'RANKED_RETRIEVAL' | 'REQUIRED_BY_ENVELOPE' | string | null;
  reference: CareAiKnowledgeReference | null;
}

export interface CareAiObservationBasis {
  handle: string;
  type: string;
  readingId: string;
  value: string;
  observedAt: string;
  unit: string | null;
  observedUnit: string | null;
  dataBasis: string;
  identityAssurance: string;
  freshness: string;
  numericAdjustmentEligible: boolean;
  sevenDays?: {
    points: string;
    minimum: string | null;
    maximum: string | null;
    mean: string | null;
    unitAssurance: string;
    semantics: string;
  } | null;
}

export interface CareAiHistoryBasis {
  handle: string;
  id?: string;
  action_type?: string;
  performed_at?: string;
  [key: string]: unknown;
}

export interface CareAiWeatherBasis {
  status?: string;
  coverage?: string;
  summary?: {
    knownAt?: string | null;
    freshness?: string | null;
    rainMm?: string | null;
    rainProbability?: string | null;
    description?: string | null;
    [key: string]: unknown;
  } | null;
  [key: string]: unknown;
}

export interface CareAiInputBasis {
  profile: ProfileSnapshot | null;
  ledger: CareLedgerSummary | null;
  observations: CareAiObservationBasis[];
  history: CareAiHistoryBasis[];
  weather: CareAiWeatherBasis | null;
  weatherAsOf: string | null;
  observationQuality: string | null;
}

export interface CareAiNormalizedTask {
  localId: string;
  kind: CareTaskKind;
  scheduledDate: string;
  title: string;
  note: string;
  ruleEventId: string | null;
  ruleRevisionId?: string | null;
  treeCount?: string | null;
  totalProductGrams?: string | null;
  minimumSpacingDays?: string | null;
  maximumEvents?: string | null;
  perTreeNutrients?: NutrientsDecimal | null;
  products?: FertilizerProductInput[] | null;
  reservation: NutrientsDecimal;
}

export interface CareAiNormalizedDraft {
  numeric: boolean;
  title: string;
  windowStart: string;
  windowEnd: string;
  tasks: CareAiNormalizedTask[];
  reservationTotal: NutrientsDecimal;
}

export interface CareAiCandidateTask {
  localId: string;
  kind: string;
  title: string;
  scheduledDate: string;
  reason: string;
  evidenceHandles: string[];
  preconditions: string[];
  envelopeId?: string | null;
  eventConstraintId?: string | null;
}

export interface CareAiCandidate {
  schemaVersion: string;
  disposition: string;
  summary: string;
  limitations: string[];
  missingInputs: string[];
  tasks: CareAiCandidateTask[];
}

export interface CareAiChecks {
  structural: string;
  semantics: string;
  humanReviewRequired: boolean;
  numeric: string;
}

export interface CareAiUsage {
  semantics: string;
  inputTokens: string | null;
  outputTokens: string | null;
}

export interface CareAiResultDocument {
  disposition: string;
  normalizedDraft: CareAiNormalizedDraft | null;
  candidate: CareAiCandidate | null;
  evidence: CareAiEvidenceEntry[];
  inputBasis: CareAiInputBasis | null;
  checks: CareAiChecks | null;
  modelUsed: string | null;
  missingInputs: string[];
  usage: CareAiUsage | null;
  redacted?: boolean;
}

export interface CareAiView {
  schemaVersion: 'CCP-AI-1';
  proposalId: string;
  farmId: string;
  zoneId: string;
  state: CareAiProposalState;
  version: string;
  createdAt: string;
  capturedAt: string | null;
  expiresAt: string | null;
  pollAfterSeconds: number;
  contextHash: string | null;
  resultHash: string | null;
  safeErrorCode: string | null;
  adoptionOperationId: string | null;
  result: CareAiResultDocument | null;
  prospectiveBudget?: ProspectiveBudgetView | null;
  prospectiveBudgetParseState?: ProspectiveBudgetParseState;
}

export interface CareAiExecutionChainEntry {
  executionId: string;
  taskId: string;
  correctsExecutionId: string | null;
  careLogId: string;
  factualValidation: 'VALIDATED' | 'REPORTED_NOT_VALIDATED' | string;
  performedAt: string;
  createdAt: string;
  contribution: NutrientsDecimal;
  actuals: {
    actualTreeCount: string;
    actualProducts?: FertilizerProductInput[];
    note?: string | null;
    reason?: string | null;
  };
}

export interface CareAiExecutionChainView {
  taskId: string;
  taskVersion: string;
  cycleVersion: string;
  observedAt: string;
  semantics: string;
  effectiveExecutionId: string | null;
  entries: CareAiExecutionChainEntry[];
}

export interface CareAiRuleDetailView extends CareRuleSummary {
  artifact?: Record<string, unknown> | null;
}

export type PendingAiKind = 'AI_ADMIT' | 'AI_CANCEL' | 'ADOPT_AI_PROPOSAL';

export type CareAiMutationKind =
  | 'AI_ADMIT'
  | 'ADOPT_AI_PROPOSAL'
  | 'AI_CANCEL'
  | 'AI_READBACK'
  | 'AI_REPLAY';

export interface CareAiActiveMutation {
  operationId: string;
  kind: CareAiMutationKind;
  proposalId: string | null;
}

export type PendingAiStatus =
  | 'IN_FLIGHT'
  | 'UNKNOWN_TIMEOUT'
  | 'READBACK_NOT_FOUND'
  | 'VALIDATION_UNAVAILABLE'
  | 'CONFLICT';

export interface PendingCareAiOperation {
  operationId: string;
  kind: PendingAiKind;
  farmId: string;
  zoneId: string;
  proposalId?: string;
  planId?: string;
  expectedVersion?: string;
  canonicalBodyJson?: string;
  requestHash?: string;
  createdAt: string;
  summary: string;
  status: PendingAiStatus;
  lastErrorCode?: string | null;
  lastErrorMessage?: string | null;
}

const UUID_LOWER_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA256_LOWER_RE = /^[0-9a-f]{64}$/;

const VALID_PROPOSAL_STATES = new Set<string>([
  'ACCEPTED',
  'CAPTURING',
  'GENERATING',
  'VALIDATING',
  'VALIDATED_DRAFT',
  'ADOPTED',
  'CANCELLED',
  'EXPIRED',
  'NEEDS_INPUT',
  'BLOCKED_RULE',
  'BLOCKED_EVIDENCE',
  'INVALID_OUTPUT',
  'PROVIDER_FAILED',
  'VALIDATION_FAILED',
  'UNKNOWN',
]);

function isRecord(val: unknown): val is Record<string, unknown> {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

function asNonEmptyStr(val: unknown): string | null {
  return typeof val === 'string' && val.length > 0 ? val : null;
}

function asStringArray(val: unknown, maxLen: number): string[] {
  if (!Array.isArray(val)) return [];
  const out: string[] = [];
  for (let i = 0; i < Math.min(val.length, maxLen); i += 1) {
    if (typeof val[i] === 'string') {
      out.push(val[i]);
    }
  }
  return out;
}

export function parseStrictNutrients(node: unknown): NutrientsDecimal | null {
  if (!isRecord(node)) return null;
  const n = node.N;
  const p = node.P2O5;
  const k = node.K2O;
  if (
    typeof n !== 'string' ||
    typeof p !== 'string' ||
    typeof k !== 'string' ||
    !isCanonicalNutrient(n) ||
    !isCanonicalNutrient(p) ||
    !isCanonicalNutrient(k)
  ) {
    return null;
  }
  return { N: n, P2O5: p, K2O: k };
}

export function parseCareLedgerSummary(node: unknown): CareLedgerSummary | null {
  if (!isRecord(node)) return null;
  if (typeof node.status !== 'string') return null;
  const cycleId = typeof node.cycleId === 'string' ? node.cycleId : '';
  const cycleVersion =
    typeof node.cycleVersion === 'string' && isCanonicalDecimalInt(node.cycleVersion, false)
      ? node.cycleVersion
      : '0';
  const completedTotal = node.completedTotal === null ? null : parseStrictNutrients(node.completedTotal);
  const reservedTotal = node.reservedTotal === null ? null : parseStrictNutrients(node.reservedTotal);
  const ceilingTotal = node.ceilingTotal === null ? null : parseStrictNutrients(node.ceilingTotal);
  let reservedByPlan: Record<string, NutrientsDecimal> | null = null;
  if (isRecord(node.reservedByPlan)) {
    reservedByPlan = {};
    for (const [k, v] of Object.entries(node.reservedByPlan)) {
      const parsed = parseStrictNutrients(v);
      if (parsed) reservedByPlan[k] = parsed;
    }
  }
  return {
    cycleId,
    cycleVersion,
    profileRevisionId: typeof node.profileRevisionId === 'string' ? node.profileRevisionId : '',
    historyEpoch: typeof node.historyEpoch === 'string' ? node.historyEpoch : '0',
    reconciledEpoch: typeof node.reconciledEpoch === 'string' ? node.reconciledEpoch : '0',
    capturedAt: typeof node.capturedAt === 'string' ? node.capturedAt : null,
    semantics: typeof node.semantics === 'string' ? node.semantics : undefined,
    profileHash: typeof node.profileHash === 'string' ? node.profileHash : undefined,
    status: node.status,
    reason: typeof node.reason === 'string' ? node.reason : null,
    completedTotal,
    reservedTotal,
    reservedByPlan,
    ceilingTotal,
  };
}

function parseProductsArray(raw: unknown): FertilizerProductInput[] | null {
  if (!Array.isArray(raw)) return null;
  const out: FertilizerProductInput[] = [];
  for (const item of raw) {
    if (!isRecord(item)) return null;
    const productCode = asNonEmptyStr(item.productCode);
    const gramsPerTree = asNonEmptyStr(item.gramsPerTree);
    const fractions = parseStrictNutrients(item.fractions);
    const labelEvidence = typeof item.labelEvidence === 'string' ? item.labelEvidence : '';
    if (!productCode || !gramsPerTree || !isCanonicalPositiveAmount(gramsPerTree) || !fractions) {
      return null;
    }
    out.push({ productCode, gramsPerTree, fractions, labelEvidence });
  }
  return out;
}

function parseNormalizedDraft(raw: unknown): CareAiNormalizedDraft | null {
  if (!isRecord(raw)) return null;
  const numeric = typeof raw.numeric === 'boolean' ? raw.numeric : null;
  const title = asNonEmptyStr(raw.title);
  const windowStart = asNonEmptyStr(raw.windowStart);
  const windowEnd = asNonEmptyStr(raw.windowEnd);
  const reservationTotal = parseStrictNutrients(raw.reservationTotal);
  if (
    numeric === null ||
    !title ||
    !windowStart ||
    !windowEnd ||
    !isValidIsoDate(windowStart) ||
    !isValidIsoDate(windowEnd) ||
    !reservationTotal ||
    !Array.isArray(raw.tasks)
  ) {
    return null;
  }
  const tasks: CareAiNormalizedTask[] = [];
  for (const item of raw.tasks) {
    if (!isRecord(item)) return null;
    const localId = asNonEmptyStr(item.localId);
    const kind = asNonEmptyStr(item.kind) as CareTaskKind | null;
    const scheduledDate = asNonEmptyStr(item.scheduledDate);
    const taskTitle = asNonEmptyStr(item.title);
    const note = typeof item.note === 'string' ? item.note : '';
    const reservation = parseStrictNutrients(item.reservation);
    if (
      !localId ||
      !kind ||
      !CARE_AI_TASK_KINDS.includes(kind) ||
      !scheduledDate ||
      !isValidIsoDate(scheduledDate) ||
      !taskTitle ||
      !reservation
    ) {
      return null;
    }
    const products = item.products ? parseProductsArray(item.products) : null;
    const treeCount =
      typeof item.treeCount === 'string' && isCanonicalPositiveTreeCount(item.treeCount)
        ? item.treeCount
        : null;
    const totalProductGrams =
      typeof item.totalProductGrams === 'string' && isCanonicalAmount(item.totalProductGrams)
        ? item.totalProductGrams
        : null;
    const perTreeNutrients =
      item.perTreeNutrients === undefined || item.perTreeNutrients === null
        ? null
        : parseStrictNutrients(item.perTreeNutrients);
    if (kind === 'FERTILIZE' && (!products || !treeCount || !totalProductGrams || !perTreeNutrients)) {
      return null;
    }
    tasks.push({
      localId,
      kind,
      scheduledDate,
      title: taskTitle,
      note,
      ruleEventId: typeof item.ruleEventId === 'string' ? item.ruleEventId : null,
      ruleRevisionId: typeof item.ruleRevisionId === 'string' ? item.ruleRevisionId : null,
      treeCount,
      totalProductGrams,
      minimumSpacingDays:
        typeof item.minimumSpacingDays === 'string' ? item.minimumSpacingDays : null,
      maximumEvents: typeof item.maximumEvents === 'string' ? item.maximumEvents : null,
      perTreeNutrients,
      products,
      reservation,
    });
  }
  return {
    numeric,
    title,
    windowStart,
    windowEnd,
    tasks,
    reservationTotal,
  };
}

function parseCandidate(raw: unknown): CareAiCandidate | null {
  if (!isRecord(raw)) return null;
  const tasksRaw = Array.isArray(raw.tasks) ? raw.tasks : [];
  const tasks: CareAiCandidateTask[] = [];
  for (const item of tasksRaw) {
    if (!isRecord(item)) continue;
    tasks.push({
      localId: typeof item.localId === 'string' ? item.localId : '',
      kind: typeof item.kind === 'string' ? item.kind : '',
      title: typeof item.title === 'string' ? item.title : '',
      scheduledDate: typeof item.scheduledDate === 'string' ? item.scheduledDate : '',
      reason: typeof item.reason === 'string' ? item.reason : '',
      evidenceHandles: asStringArray(item.evidenceHandles, 20),
      preconditions: asStringArray(item.preconditions, 20),
      envelopeId: typeof item.envelopeId === 'string' ? item.envelopeId : null,
      eventConstraintId: typeof item.eventConstraintId === 'string' ? item.eventConstraintId : null,
    });
  }
  return {
    schemaVersion: typeof raw.schemaVersion === 'string' ? raw.schemaVersion : 'CCP-AI-OUTPUT-1',
    disposition: typeof raw.disposition === 'string' ? raw.disposition : '',
    summary: typeof raw.summary === 'string' ? raw.summary : '',
    limitations: asStringArray(raw.limitations, 20),
    missingInputs: asStringArray(raw.missingInputs, 20),
    tasks,
  };
}

function parseEvidenceList(raw: unknown): CareAiEvidenceEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: CareAiEvidenceEntry[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const handle = typeof item.handle === 'string' ? item.handle : '';
    const content = typeof item.content === 'string' ? item.content : '';
    if (!handle) continue;
    out.push({
      handle,
      content,
      selection: typeof item.selection === 'string' ? item.selection : null,
      reference: isRecord(item.reference) ? (item.reference as CareAiKnowledgeReference) : null,
    });
  }
  return out;
}

function parseObservations(raw: unknown): CareAiObservationBasis[] {
  if (!Array.isArray(raw)) return [];
  const out: CareAiObservationBasis[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const seven = isRecord(item.sevenDays)
      ? {
          points: typeof item.sevenDays.points === 'string' ? item.sevenDays.points : '0',
          minimum: typeof item.sevenDays.minimum === 'string' ? item.sevenDays.minimum : null,
          maximum: typeof item.sevenDays.maximum === 'string' ? item.sevenDays.maximum : null,
          mean: typeof item.sevenDays.mean === 'string' ? item.sevenDays.mean : null,
          unitAssurance:
            typeof item.sevenDays.unitAssurance === 'string'
              ? item.sevenDays.unitAssurance
              : 'UNVERIFIED',
          semantics:
            typeof item.sevenDays.semantics === 'string'
              ? item.sevenDays.semantics
              : 'RAW_MIXED_SOURCE_DESCRIPTIVE_ONLY',
        }
      : null;
    out.push({
      handle: typeof item.handle === 'string' ? item.handle : '',
      type: typeof item.type === 'string' ? item.type : '',
      readingId: typeof item.readingId === 'string' ? item.readingId : '',
      value: typeof item.value === 'string' ? item.value : '',
      observedAt: typeof item.observedAt === 'string' ? item.observedAt : '',
      unit: typeof item.unit === 'string' ? item.unit : null,
      observedUnit: typeof item.observedUnit === 'string' ? item.observedUnit : null,
      dataBasis: typeof item.dataBasis === 'string' ? item.dataBasis : 'UNSPECIFIED',
      identityAssurance:
        typeof item.identityAssurance === 'string' ? item.identityAssurance : 'UNVERIFIED',
      freshness: typeof item.freshness === 'string' ? item.freshness : '',
      numericAdjustmentEligible: Boolean(item.numericAdjustmentEligible),
      sevenDays: seven,
    });
  }
  return out;
}

function parseInputBasis(raw: unknown): CareAiInputBasis | null {
  if (!isRecord(raw)) return null;
  const profile = isRecord(raw.profile)
    ? ({
        treeCount: typeof raw.profile.treeCount === 'string' ? raw.profile.treeCount : '',
        variety: typeof raw.profile.variety === 'string' ? raw.profile.variety : '',
        plantingDate: typeof raw.profile.plantingDate === 'string' ? raw.profile.plantingDate : '',
        growthStage: typeof raw.profile.growthStage === 'string' ? raw.profile.growthStage : '',
        homogeneousConfirmed: Boolean(raw.profile.homogeneousConfirmed),
        evidenceRefs: asStringArray(raw.profile.evidenceRefs, 20),
      } satisfies ProfileSnapshot)
    : null;
  return {
    profile,
    ledger: parseCareLedgerSummary(raw.ledger),
    observations: parseObservations(raw.observations),
    history: Array.isArray(raw.history)
      ? raw.history.filter(isRecord).map((h) => h as CareAiHistoryBasis)
      : [],
    weather: isRecord(raw.weather) ? (raw.weather as CareAiWeatherBasis) : null,
    weatherAsOf: typeof raw.weatherAsOf === 'string' ? raw.weatherAsOf : null,
    observationQuality:
      typeof raw.observationQuality === 'string' ? raw.observationQuality : null,
  };
}

export function validateAndParseCareAiResult(raw: unknown): CareAiResultDocument | null {
  if (raw === null || raw === undefined) return null;
  if (!isRecord(raw)) {
    throw new Error('INVALID_CARE_AI_RESULT_PAYLOAD');
  }
  const redacted = Boolean(raw.redacted);
  const normalizedDraft =
    raw.normalizedDraft === null || raw.normalizedDraft === undefined
      ? null
      : parseNormalizedDraft(raw.normalizedDraft);
  if (raw.normalizedDraft !== null && raw.normalizedDraft !== undefined && !normalizedDraft) {
    throw new Error('INVALID_NORMALIZED_DRAFT');
  }
  const checks = isRecord(raw.checks)
    ? {
        structural: typeof raw.checks.structural === 'string' ? raw.checks.structural : '',
        semantics: typeof raw.checks.semantics === 'string' ? raw.checks.semantics : '',
        humanReviewRequired: Boolean(raw.checks.humanReviewRequired),
        numeric: typeof raw.checks.numeric === 'string' ? raw.checks.numeric : '',
      }
    : null;
  const usage = isRecord(raw.usage)
    ? {
        semantics: typeof raw.usage.semantics === 'string' ? raw.usage.semantics : '',
        inputTokens: typeof raw.usage.inputTokens === 'string' ? raw.usage.inputTokens : null,
        outputTokens: typeof raw.usage.outputTokens === 'string' ? raw.usage.outputTokens : null,
      }
    : null;
  return {
    disposition: typeof raw.disposition === 'string' ? raw.disposition : '',
    normalizedDraft,
    candidate: parseCandidate(raw.candidate),
    evidence: parseEvidenceList(raw.evidence),
    inputBasis: parseInputBasis(raw.inputBasis),
    checks,
    modelUsed: typeof raw.modelUsed === 'string' ? raw.modelUsed : null,
    missingInputs: asStringArray(raw.missingInputs, 20),
    usage,
    redacted,
  };
}

export function validateAndParseCareAiView(raw: unknown): CareAiView {
  if (!isRecord(raw)) {
    throw new Error('INVALID_CARE_AI_VIEW');
  }
  if (raw.schemaVersion !== 'CCP-AI-1') {
    throw new Error('UNSUPPORTED_CARE_AI_SCHEMA');
  }
  const proposalId = asNonEmptyStr(raw.proposalId)?.toLowerCase() ?? '';
  if (!UUID_LOWER_RE.test(proposalId)) {
    throw new Error('INVALID_PROPOSAL_ID');
  }
  const farmId = asNonEmptyStr(raw.farmId) ?? '';
  const zoneId = asNonEmptyStr(raw.zoneId) ?? '';
  const version = asNonEmptyStr(raw.version) ?? '';
  if (
    !isCanonicalDecimalInt(farmId, false) ||
    !isCanonicalDecimalInt(zoneId, false) ||
    !isCanonicalDecimalInt(version, false)
  ) {
    throw new Error('INVALID_CARE_AI_IDENTIFIERS');
  }
  const state = asNonEmptyStr(raw.state) ?? '';
  if (!VALID_PROPOSAL_STATES.has(state)) {
    throw new Error('UNKNOWN_CARE_AI_STATE');
  }
  const contextHash =
    raw.contextHash === null || raw.contextHash === undefined
      ? null
      : typeof raw.contextHash === 'string' && SHA256_LOWER_RE.test(raw.contextHash)
      ? raw.contextHash
      : null;
  const resultHash =
    raw.resultHash === null || raw.resultHash === undefined
      ? null
      : typeof raw.resultHash === 'string' && SHA256_LOWER_RE.test(raw.resultHash)
      ? raw.resultHash
      : null;
  if (raw.contextHash !== null && raw.contextHash !== undefined && !contextHash) {
    throw new Error('INVALID_CONTEXT_HASH');
  }
  if (raw.resultHash !== null && raw.resultHash !== undefined && !resultHash) {
    throw new Error('INVALID_RESULT_HASH');
  }
  const adoptionOperationId =
    raw.adoptionOperationId === null || raw.adoptionOperationId === undefined
      ? null
      : typeof raw.adoptionOperationId === 'string' &&
        UUID_LOWER_RE.test(raw.adoptionOperationId.toLowerCase())
      ? raw.adoptionOperationId.toLowerCase()
      : null;
  const pollAfterSeconds =
    typeof raw.pollAfterSeconds === 'number' && Number.isFinite(raw.pollAfterSeconds)
      ? Math.max(0, Math.min(30, raw.pollAfterSeconds))
      : CARE_AI_ACTIVE_STATES.has(state as CareAiProposalState)
      ? 2
      : 0;

  const parsedPreview = parseProspectiveBudget(raw.prospectiveBudget);

  return {
    schemaVersion: 'CCP-AI-1',
    proposalId,
    farmId,
    zoneId,
    state: state as CareAiProposalState,
    version,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    capturedAt: typeof raw.capturedAt === 'string' ? raw.capturedAt : null,
    expiresAt: typeof raw.expiresAt === 'string' ? raw.expiresAt : null,
    pollAfterSeconds,
    contextHash,
    resultHash,
    safeErrorCode: typeof raw.safeErrorCode === 'string' ? raw.safeErrorCode : null,
    adoptionOperationId,
    result: validateAndParseCareAiResult(raw.result ?? null),
    prospectiveBudget: parsedPreview.preview,
    prospectiveBudgetParseState: parsedPreview.state,
  };
}

export function validateCareAiExecutionChainView(raw: unknown): CareAiExecutionChainView {
  if (!isRecord(raw) || typeof raw.taskId !== 'string' || !Array.isArray(raw.entries)) {
    throw new Error('INVALID_EXECUTION_CHAIN');
  }
  const entries: CareAiExecutionChainEntry[] = [];
  for (const item of raw.entries) {
    if (!isRecord(item) || !isRecord(item.actuals)) continue;
    const contribution = parseStrictNutrients(item.contribution);
    const actualTreeCount =
      typeof item.actuals.actualTreeCount === 'string' ? item.actuals.actualTreeCount : '';
    if (!contribution || !isCanonicalPositiveTreeCount(actualTreeCount)) {
      throw new Error('INVALID_EXECUTION_ENTRY');
    }
    const products = item.actuals.actualProducts
      ? parseProductsArray(item.actuals.actualProducts) ?? undefined
      : undefined;
    entries.push({
      executionId: typeof item.executionId === 'string' ? item.executionId : '',
      taskId: typeof item.taskId === 'string' ? item.taskId : raw.taskId,
      correctsExecutionId:
        typeof item.correctsExecutionId === 'string' ? item.correctsExecutionId : null,
      careLogId: typeof item.careLogId === 'string' ? item.careLogId : '',
      factualValidation:
        typeof item.factualValidation === 'string' ? item.factualValidation : 'UNKNOWN',
      performedAt: typeof item.performedAt === 'string' ? item.performedAt : '',
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : '',
      contribution,
      actuals: {
        actualTreeCount,
        actualProducts: products,
        note: typeof item.actuals.note === 'string' ? item.actuals.note : null,
        reason: typeof item.actuals.reason === 'string' ? item.actuals.reason : null,
      },
    });
  }
  return {
    taskId: raw.taskId,
    taskVersion: typeof raw.taskVersion === 'string' ? raw.taskVersion : '0',
    cycleVersion: typeof raw.cycleVersion === 'string' ? raw.cycleVersion : '0',
    observedAt: typeof raw.observedAt === 'string' ? raw.observedAt : '',
    semantics: typeof raw.semantics === 'string' ? raw.semantics : 'ROOT_TO_CURRENT_LEAF',
    effectiveExecutionId:
      typeof raw.effectiveExecutionId === 'string' ? raw.effectiveExecutionId : null,
    entries,
  };
}
