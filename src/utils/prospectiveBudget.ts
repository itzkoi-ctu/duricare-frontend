import type {
  CarePlanDetail,
  CarePlanHeadRow,
  CycleRow,
  NutrientsDecimal,
  ProfileRevisionRow,
} from '../types/carePlan';
import type { CareAiView } from '../types/careAiProposal';
import {
  addNutrients,
  compareDecimals,
  exceedsNutrients,
  isValidIsoDate,
  subtractNutrientsChecked,
  ZERO_NUTRIENTS,
} from './carePlanDecimal';

export const PROSPECTIVE_BUDGET_SCHEMA_VERSION = 'CCP-BUDGET-PREVIEW-1' as const;

export type ProspectiveBudgetStatus =
  | 'READY'
  | 'NOT_APPLICABLE'
  | 'BLOCKED'
  | 'UNAVAILABLE';

export type ProspectiveBudgetOperation = 'ADOPT_DRAFT' | 'ACTIVATE' | 'SUPERSEDE';

export type ProspectiveBudgetCeilingBasis = 'UNBOUND_RULE' | 'BOUND_CYCLE';

export type ProspectiveBudgetReason =
  | 'CPB_NOT_NUMERIC'
  | 'CPB_CANDIDATE_NOT_READY'
  | 'CPB_EXPIRED'
  | 'CPB_REDACTED'
  | 'CPB_STALE_CONTEXT'
  | 'CPB_PROFILE_MISMATCH'
  | 'CPB_HISTORY_UNRECONCILED'
  | 'CPB_LEDGER_INCOMPLETE'
  | 'CPB_RULE_UNAVAILABLE'
  | 'CPB_RULE_MISMATCH'
  | 'CPB_EVIDENCE_UNAVAILABLE'
  | 'CPB_DATE_NOT_APPLICABLE'
  | 'CPB_REPLACEMENT_REQUIRED'
  | 'CPB_REPLACEMENT_MISMATCH'
  | 'CPB_BUDGET_EXCEEDED'
  | 'CPB_RECIPE_INVALID'
  | 'CPB_READ_LIMIT'
  | 'CPB_READ_UNAVAILABLE'
  | 'CPB_UNSUPPORTED_CANDIDATE';

export type ProspectiveBudgetCandidateKind = 'AI_PROPOSAL' | 'PLAN_DRAFT';
export type ProspectiveBudgetRuleSchemaVersion = 'CCP-ENVELOPE-2' | 'CCP-RULE-1';

export interface ProspectiveBudgetScope {
  actorId: string;
  farmId: string;
  zoneId: string;
}

export interface ProspectiveBudgetCandidate {
  kind: ProspectiveBudgetCandidateKind;
  id: string;
  version: string;
  contextHash: string | null;
  resultHash: string | null;
  draftHash: string | null;
}

export interface ProspectiveBudgetProfile {
  revisionId: string;
  hash: string;
  treeCount: string;
}

export interface ProspectiveBudgetCycle {
  id: string;
  version: string;
  historyEpoch: string;
  reconciledEpoch: string;
}

export interface ProspectiveBudgetRule {
  revisionId: string;
  version: string;
  artifactHash: string;
  schemaVersion: ProspectiveBudgetRuleSchemaVersion;
}

export interface ProspectiveBudgetWindow {
  start: string;
  end: string;
}

export interface ProspectiveBudgetReplacement {
  planId: string;
  version: string;
  draftHash: string;
}

export interface ProspectiveBudgetTotals {
  completedTotal: NutrientsDecimal;
  reservedTotalBeforeRelease: NutrientsDecimal;
  releasedByReplacedPlan: NutrientsDecimal;
  reservedTotalAfterRelease: NutrientsDecimal;
  candidateTotal: NutrientsDecimal;
  projectedTotal: NutrientsDecimal;
  ceilingTotal: NutrientsDecimal;
  boundCycleCeilingTotal: NutrientsDecimal | null;
}

export interface ProspectiveBudgetView {
  schemaVersion: typeof PROSPECTIVE_BUDGET_SCHEMA_VERSION;
  computedAt: string;
  status: ProspectiveBudgetStatus;
  reason: ProspectiveBudgetReason | null;
  operation: ProspectiveBudgetOperation | null;
  ceilingBasis: ProspectiveBudgetCeilingBasis | null;
  scope: ProspectiveBudgetScope;
  candidate: ProspectiveBudgetCandidate;
  profile: ProspectiveBudgetProfile | null;
  cycle: ProspectiveBudgetCycle | null;
  rule: ProspectiveBudgetRule | null;
  window: ProspectiveBudgetWindow | null;
  replacement: ProspectiveBudgetReplacement | null;
  totals: ProspectiveBudgetTotals | null;
}

export type ProspectiveBudgetParseState = 'absent' | 'valid' | 'invalid';

export interface ProspectiveBudgetParseResult {
  state: ProspectiveBudgetParseState;
  preview: ProspectiveBudgetView | null;
  invalidReason?: string;
}

export type ProspectiveBudgetGateMode =
  | 'nonnumeric'
  | 'ready'
  | 'blocked'
  | 'unavailable'
  | 'missing_or_invalid'
  | 'binding_mismatch';

export type ProspectiveBudgetEvaluationReason =
  | ProspectiveBudgetReason
  | 'FE_PREVIEW_MISSING'
  | 'FE_PREVIEW_INVALID'
  | 'FE_BINDING_MISMATCH'
  | 'FE_READ_ERROR';

export interface ProspectiveBudgetEvaluation {
  isNumeric: boolean;
  parseState: ProspectiveBudgetParseState;
  gateMode: ProspectiveBudgetGateMode;
  canProceed: boolean;
  canRetryRead: boolean;
  reason: ProspectiveBudgetEvaluationReason | null;
  title: string;
  description: string;
  ceilingBasisLabel: string | null;
  preview: ProspectiveBudgetView | null;
  mismatchDetail?: string | null;
}

const SIGNED_INT64_MAX = 9223372036854775807n;
const MAX_TREE_COUNT = 100000n;

const UUID_LOWER_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA256_LOWER_RE = /^[0-9a-f]{64}$/;
const POSITIVE_DEC_RE = /^[1-9][0-9]{0,18}$/;
const NONNEG_DEC_RE = /^(0|[1-9][0-9]{0,18})$/;
const PREVIEW_NUTRIENT_RE = /^(0|[1-9][0-9]{0,18})(\.[0-9]{0,15}[1-9])?$/;
const UTC_RFC3339_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/;
const ISO_OFFSET_INSTANT_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;

export interface ProposalExpiryStatus {
  valid: boolean;
  expired: boolean;
  invalidOrMissing: boolean;
  expiresAtMs: number | null;
}

export function checkProposalExpiry(
  expiresAt: string | null | undefined,
  nowMs: number = Date.now()
): ProposalExpiryStatus {
  if (typeof expiresAt !== 'string') {
    return { valid: false, expired: true, invalidOrMissing: true, expiresAtMs: null };
  }
  const trimmed = expiresAt.trim();
  if (!ISO_OFFSET_INSTANT_RE.test(trimmed) || !isValidIsoDate(trimmed.slice(0, 10))) {
    return { valid: false, expired: true, invalidOrMissing: true, expiresAtMs: null };
  }
  const parsedMs = Date.parse(trimmed);
  if (!Number.isFinite(parsedMs) || !Number.isFinite(nowMs)) {
    return { valid: false, expired: true, invalidOrMissing: true, expiresAtMs: null };
  }
  return {
    valid: true,
    expired: nowMs >= parsedMs,
    invalidOrMissing: false,
    expiresAtMs: parsedMs,
  };
}

export function getRemainingProposalTtlMs(
  expiresAt: string | null | undefined,
  nowMs: number = Date.now()
): number | null {
  const status = checkProposalExpiry(expiresAt, nowMs);
  if (!status.valid || status.expiresAtMs === null) return null;
  return Math.max(0, status.expiresAtMs - nowMs);
}

const VALID_STATUSES = new Set<ProspectiveBudgetStatus>([
  'READY',
  'NOT_APPLICABLE',
  'BLOCKED',
  'UNAVAILABLE',
]);

const VALID_OPERATIONS = new Set<ProspectiveBudgetOperation>([
  'ADOPT_DRAFT',
  'ACTIVATE',
  'SUPERSEDE',
]);

const VALID_CEILING_BASES = new Set<ProspectiveBudgetCeilingBasis>([
  'UNBOUND_RULE',
  'BOUND_CYCLE',
]);

const BLOCKED_REASONS = new Set<ProspectiveBudgetReason>([
  'CPB_EXPIRED',
  'CPB_REDACTED',
  'CPB_STALE_CONTEXT',
  'CPB_PROFILE_MISMATCH',
  'CPB_HISTORY_UNRECONCILED',
  'CPB_LEDGER_INCOMPLETE',
  'CPB_RULE_UNAVAILABLE',
  'CPB_RULE_MISMATCH',
  'CPB_EVIDENCE_UNAVAILABLE',
  'CPB_DATE_NOT_APPLICABLE',
  'CPB_REPLACEMENT_REQUIRED',
  'CPB_REPLACEMENT_MISMATCH',
  'CPB_BUDGET_EXCEEDED',
  'CPB_RECIPE_INVALID',
  'CPB_UNSUPPORTED_CANDIDATE',
]);

const NOT_APPLICABLE_REASONS = new Set<ProspectiveBudgetReason>([
  'CPB_NOT_NUMERIC',
  'CPB_CANDIDATE_NOT_READY',
]);

const UNAVAILABLE_REASONS = new Set<ProspectiveBudgetReason>([
  'CPB_READ_LIMIT',
  'CPB_READ_UNAVAILABLE',
]);

const ALL_REASONS = new Set<ProspectiveBudgetReason>([
  ...BLOCKED_REASONS,
  ...NOT_APPLICABLE_REASONS,
  ...UNAVAILABLE_REASONS,
]);

const TOP_LEVEL_KEYS = [
  'schemaVersion',
  'computedAt',
  'status',
  'reason',
  'operation',
  'ceilingBasis',
  'scope',
  'candidate',
  'profile',
  'cycle',
  'rule',
  'window',
  'replacement',
  'totals',
] as const;

const TOTALS_KEYS = [
  'completedTotal',
  'reservedTotalBeforeRelease',
  'releasedByReplacedPlan',
  'reservedTotalAfterRelease',
  'candidateTotal',
  'projectedTotal',
  'ceilingTotal',
  'boundCycleCeilingTotal',
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasExactKeys(obj: Record<string, unknown>, expectedKeys: readonly string[]): boolean {
  const keys = Object.keys(obj);
  if (keys.length !== expectedKeys.length) return false;
  return expectedKeys.every((key) => Object.prototype.hasOwnProperty.call(obj, key));
}

function isPositiveSignedInt64(value: unknown): value is string {
  if (typeof value !== 'string' || !POSITIVE_DEC_RE.test(value)) return false;
  try {
    const parsed = BigInt(value);
    return parsed >= 1n && parsed <= SIGNED_INT64_MAX;
  } catch {
    return false;
  }
}

function isNonNegativeSignedInt64(value: unknown): value is string {
  if (typeof value !== 'string' || !NONNEG_DEC_RE.test(value)) return false;
  try {
    const parsed = BigInt(value);
    return parsed >= 0n && parsed <= SIGNED_INT64_MAX;
  } catch {
    return false;
  }
}

function isTreeCountBound(value: unknown): value is string {
  if (!isPositiveSignedInt64(value)) return false;
  try {
    const parsed = BigInt(value);
    return parsed >= 1n && parsed <= MAX_TREE_COUNT;
  } catch {
    return false;
  }
}

function isUuidLower(value: unknown): value is string {
  return typeof value === 'string' && UUID_LOWER_RE.test(value);
}

function isSha256Lower(value: unknown): value is string {
  return typeof value === 'string' && SHA256_LOWER_RE.test(value);
}

function isUtcRfc3339(value: unknown): value is string {
  if (typeof value !== 'string' || !UTC_RFC3339_RE.test(value)) return false;
  const isoDate = value.slice(0, 10);
  if (!isValidIsoDate(isoDate)) return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed);
}

function parseStrictPreviewNutrients(raw: unknown): NutrientsDecimal | null {
  if (!isRecord(raw) || !hasExactKeys(raw, ['N', 'P2O5', 'K2O'])) return null;
  const n = raw.N;
  const p = raw.P2O5;
  const k = raw.K2O;
  if (
    typeof n !== 'string' ||
    typeof p !== 'string' ||
    typeof k !== 'string' ||
    !PREVIEW_NUTRIENT_RE.test(n) ||
    !PREVIEW_NUTRIENT_RE.test(p) ||
    !PREVIEW_NUTRIENT_RE.test(k)
  ) {
    return null;
  }
  return { N: n, P2O5: p, K2O: k };
}

function nutrientsExactlyZero(val: NutrientsDecimal): boolean {
  return (
    compareDecimals(val.N, '0') === 0 &&
    compareDecimals(val.P2O5, '0') === 0 &&
    compareDecimals(val.K2O, '0') === 0
  );
}

export function nutrientsEqual(
  a: NutrientsDecimal | null | undefined,
  b: NutrientsDecimal | null | undefined
): boolean {
  if (!a || !b) return false;
  return (
    compareDecimals(a.N, b.N) === 0 &&
    compareDecimals(a.P2O5, b.P2O5) === 0 &&
    compareDecimals(a.K2O, b.K2O) === 0
  );
}

function parseScope(raw: unknown): ProspectiveBudgetScope | null {
  if (!isRecord(raw) || !hasExactKeys(raw, ['actorId', 'farmId', 'zoneId'])) return null;
  if (
    !isPositiveSignedInt64(raw.actorId) ||
    !isPositiveSignedInt64(raw.farmId) ||
    !isPositiveSignedInt64(raw.zoneId)
  ) {
    return null;
  }
  return {
    actorId: raw.actorId,
    farmId: raw.farmId,
    zoneId: raw.zoneId,
  };
}

function parseCandidate(raw: unknown): ProspectiveBudgetCandidate | null {
  if (
    !isRecord(raw) ||
    !hasExactKeys(raw, ['kind', 'id', 'version', 'contextHash', 'resultHash', 'draftHash'])
  ) {
    return null;
  }
  if (raw.kind !== 'AI_PROPOSAL' && raw.kind !== 'PLAN_DRAFT') return null;
  if (!isUuidLower(raw.id) || !isPositiveSignedInt64(raw.version)) return null;
  const contextHash =
    raw.contextHash === null ? null : isSha256Lower(raw.contextHash) ? raw.contextHash : undefined;
  const resultHash =
    raw.resultHash === null ? null : isSha256Lower(raw.resultHash) ? raw.resultHash : undefined;
  const draftHash =
    raw.draftHash === null ? null : isSha256Lower(raw.draftHash) ? raw.draftHash : undefined;
  if (contextHash === undefined || resultHash === undefined || draftHash === undefined) {
    return null;
  }
  return {
    kind: raw.kind,
    id: raw.id,
    version: raw.version,
    contextHash,
    resultHash,
    draftHash,
  };
}

function parseProfile(raw: unknown): ProspectiveBudgetProfile | null | undefined {
  if (raw === null) return null;
  if (!isRecord(raw) || !hasExactKeys(raw, ['revisionId', 'hash', 'treeCount'])) return undefined;
  if (!isUuidLower(raw.revisionId) || !isSha256Lower(raw.hash) || !isPositiveSignedInt64(raw.treeCount)) {
    return undefined;
  }
  return {
    revisionId: raw.revisionId,
    hash: raw.hash,
    treeCount: raw.treeCount,
  };
}

function parseCycle(raw: unknown): ProspectiveBudgetCycle | null | undefined {
  if (raw === null) return null;
  if (!isRecord(raw) || !hasExactKeys(raw, ['id', 'version', 'historyEpoch', 'reconciledEpoch'])) {
    return undefined;
  }
  if (
    !isUuidLower(raw.id) ||
    !isPositiveSignedInt64(raw.version) ||
    !isNonNegativeSignedInt64(raw.historyEpoch) ||
    !isNonNegativeSignedInt64(raw.reconciledEpoch)
  ) {
    return undefined;
  }
  return {
    id: raw.id,
    version: raw.version,
    historyEpoch: raw.historyEpoch,
    reconciledEpoch: raw.reconciledEpoch,
  };
}

function parseRule(raw: unknown): ProspectiveBudgetRule | null | undefined {
  if (raw === null) return null;
  if (
    !isRecord(raw) ||
    !hasExactKeys(raw, ['revisionId', 'version', 'artifactHash', 'schemaVersion'])
  ) {
    return undefined;
  }
  if (
    !isUuidLower(raw.revisionId) ||
    !isPositiveSignedInt64(raw.version) ||
    !isSha256Lower(raw.artifactHash) ||
    (raw.schemaVersion !== 'CCP-ENVELOPE-2' && raw.schemaVersion !== 'CCP-RULE-1')
  ) {
    return undefined;
  }
  return {
    revisionId: raw.revisionId,
    version: raw.version,
    artifactHash: raw.artifactHash,
    schemaVersion: raw.schemaVersion,
  };
}

function parseWindow(raw: unknown): ProspectiveBudgetWindow | null | undefined {
  if (raw === null) return null;
  if (!isRecord(raw) || !hasExactKeys(raw, ['start', 'end'])) return undefined;
  if (
    typeof raw.start !== 'string' ||
    typeof raw.end !== 'string' ||
    !isValidIsoDate(raw.start) ||
    !isValidIsoDate(raw.end)
  ) {
    return undefined;
  }
  return {
    start: raw.start,
    end: raw.end,
  };
}

function parseReplacement(raw: unknown): ProspectiveBudgetReplacement | null | undefined {
  if (raw === null) return null;
  if (!isRecord(raw) || !hasExactKeys(raw, ['planId', 'version', 'draftHash'])) return undefined;
  if (!isUuidLower(raw.planId) || !isPositiveSignedInt64(raw.version) || !isSha256Lower(raw.draftHash)) {
    return undefined;
  }
  return {
    planId: raw.planId,
    version: raw.version,
    draftHash: raw.draftHash,
  };
}

function parseTotals(raw: unknown): ProspectiveBudgetTotals | null | undefined {
  if (raw === null) return null;
  if (!isRecord(raw) || !hasExactKeys(raw, TOTALS_KEYS)) return undefined;
  const completedTotal = parseStrictPreviewNutrients(raw.completedTotal);
  const reservedTotalBeforeRelease = parseStrictPreviewNutrients(raw.reservedTotalBeforeRelease);
  const releasedByReplacedPlan = parseStrictPreviewNutrients(raw.releasedByReplacedPlan);
  const reservedTotalAfterRelease = parseStrictPreviewNutrients(raw.reservedTotalAfterRelease);
  const candidateTotal = parseStrictPreviewNutrients(raw.candidateTotal);
  const projectedTotal = parseStrictPreviewNutrients(raw.projectedTotal);
  const ceilingTotal = parseStrictPreviewNutrients(raw.ceilingTotal);
  const boundCycleCeilingTotal =
    raw.boundCycleCeilingTotal === null
      ? null
      : parseStrictPreviewNutrients(raw.boundCycleCeilingTotal) ?? undefined;

  if (
    !completedTotal ||
    !reservedTotalBeforeRelease ||
    !releasedByReplacedPlan ||
    !reservedTotalAfterRelease ||
    !candidateTotal ||
    !projectedTotal ||
    !ceilingTotal ||
    boundCycleCeilingTotal === undefined
  ) {
    return undefined;
  }

  return {
    completedTotal,
    reservedTotalBeforeRelease,
    releasedByReplacedPlan,
    reservedTotalAfterRelease,
    candidateTotal,
    projectedTotal,
    ceilingTotal,
    boundCycleCeilingTotal,
  };
}

export function parseProspectiveBudget(raw: unknown): ProspectiveBudgetParseResult {
  if (raw === undefined || raw === null) {
    return { state: 'absent', preview: null };
  }
  if (!isRecord(raw) || !hasExactKeys(raw, TOP_LEVEL_KEYS)) {
    return { state: 'invalid', preview: null, invalidReason: 'INVALID_SHAPE' };
  }
  if (raw.schemaVersion !== PROSPECTIVE_BUDGET_SCHEMA_VERSION) {
    return { state: 'invalid', preview: null, invalidReason: 'UNKNOWN_SCHEMA_VERSION' };
  }
  if (!isUtcRfc3339(raw.computedAt)) {
    return { state: 'invalid', preview: null, invalidReason: 'INVALID_COMPUTED_AT' };
  }
  if (typeof raw.status !== 'string' || !VALID_STATUSES.has(raw.status as ProspectiveBudgetStatus)) {
    return { state: 'invalid', preview: null, invalidReason: 'UNKNOWN_STATUS' };
  }
  const status = raw.status as ProspectiveBudgetStatus;

  let reason: ProspectiveBudgetReason | null = null;
  if (raw.reason !== null) {
    if (
      typeof raw.reason !== 'string' ||
      !ALL_REASONS.has(raw.reason as ProspectiveBudgetReason)
    ) {
      return { state: 'invalid', preview: null, invalidReason: 'UNKNOWN_REASON' };
    }
    reason = raw.reason as ProspectiveBudgetReason;
  }

  if (status === 'READY' && reason !== null) {
    return { state: 'invalid', preview: null, invalidReason: 'READY_MUST_NOT_HAVE_REASON' };
  }
  if (status !== 'READY' && reason === null) {
    return { state: 'invalid', preview: null, invalidReason: 'NON_READY_REQUIRES_REASON' };
  }
  if (status === 'BLOCKED' && (!reason || !BLOCKED_REASONS.has(reason))) {
    return { state: 'invalid', preview: null, invalidReason: 'INVALID_BLOCKED_REASON' };
  }
  if (status === 'NOT_APPLICABLE' && (!reason || !NOT_APPLICABLE_REASONS.has(reason))) {
    return { state: 'invalid', preview: null, invalidReason: 'INVALID_NOT_APPLICABLE_REASON' };
  }
  if (status === 'UNAVAILABLE' && (!reason || !UNAVAILABLE_REASONS.has(reason))) {
    return { state: 'invalid', preview: null, invalidReason: 'INVALID_UNAVAILABLE_REASON' };
  }

  let operation: ProspectiveBudgetOperation | null = null;
  if (raw.operation !== null) {
    if (
      typeof raw.operation !== 'string' ||
      !VALID_OPERATIONS.has(raw.operation as ProspectiveBudgetOperation)
    ) {
      return { state: 'invalid', preview: null, invalidReason: 'UNKNOWN_OPERATION' };
    }
    operation = raw.operation as ProspectiveBudgetOperation;
  }

  let ceilingBasis: ProspectiveBudgetCeilingBasis | null = null;
  if (raw.ceilingBasis !== null) {
    if (
      typeof raw.ceilingBasis !== 'string' ||
      !VALID_CEILING_BASES.has(raw.ceilingBasis as ProspectiveBudgetCeilingBasis)
    ) {
      return { state: 'invalid', preview: null, invalidReason: 'UNKNOWN_CEILING_BASIS' };
    }
    ceilingBasis = raw.ceilingBasis as ProspectiveBudgetCeilingBasis;
  }

  const scope = parseScope(raw.scope);
  const candidate = parseCandidate(raw.candidate);
  const profile = parseProfile(raw.profile);
  const cycle = parseCycle(raw.cycle);
  const rule = parseRule(raw.rule);
  const windowObj = parseWindow(raw.window);
  const replacement = parseReplacement(raw.replacement);
  const totals = parseTotals(raw.totals);

  if (
    !scope ||
    !candidate ||
    profile === undefined ||
    cycle === undefined ||
    rule === undefined ||
    windowObj === undefined ||
    replacement === undefined ||
    totals === undefined
  ) {
    return { state: 'invalid', preview: null, invalidReason: 'INVALID_SUB_OBJECT' };
  }

  if (status === 'NOT_APPLICABLE' && operation !== null) {
    return { state: 'invalid', preview: null, invalidReason: 'NOT_APPLICABLE_OPERATION' };
  }
  if (status !== 'READY') {
    if (totals !== null || ceilingBasis !== null) {
      return { state: 'invalid', preview: null, invalidReason: 'NON_READY_TOTALS_OR_BASIS' };
    }
  } else {
    if (!operation || !ceilingBasis || !profile || !cycle || !rule || !windowObj || !totals) {
      return { state: 'invalid', preview: null, invalidReason: 'READY_MISSING_REQUIRED_OBJECTS' };
    }
    if (!isTreeCountBound(profile.treeCount)) {
      return { state: 'invalid', preview: null, invalidReason: 'READY_TREE_COUNT_OUT_OF_RANGE' };
    }
    if (windowObj.start > windowObj.end) {
      return { state: 'invalid', preview: null, invalidReason: 'READY_INVALID_WINDOW' };
    }
    if (cycle.historyEpoch !== cycle.reconciledEpoch) {
      return { state: 'invalid', preview: null, invalidReason: 'READY_UNRECONCILED_EPOCH' };
    }
    if (candidate.kind === 'AI_PROPOSAL') {
      if (
        operation !== 'ADOPT_DRAFT' ||
        candidate.contextHash === null ||
        candidate.resultHash === null ||
        candidate.draftHash !== null
      ) {
        return { state: 'invalid', preview: null, invalidReason: 'READY_AI_PROPOSAL_CONTRACT' };
      }
    } else {
      if (
        (operation !== 'ACTIVATE' && operation !== 'SUPERSEDE') ||
        candidate.contextHash !== null ||
        candidate.resultHash !== null ||
        candidate.draftHash === null
      ) {
        return { state: 'invalid', preview: null, invalidReason: 'READY_PLAN_DRAFT_CONTRACT' };
      }
    }

    if (operation === 'SUPERSEDE') {
      if (!replacement || replacement.planId === candidate.id) {
        return { state: 'invalid', preview: null, invalidReason: 'READY_SUPERSEDE_REPLACEMENT' };
      }
    } else if (replacement !== null) {
      return { state: 'invalid', preview: null, invalidReason: 'READY_UNEXPECTED_REPLACEMENT' };
    }

    if (ceilingBasis === 'UNBOUND_RULE') {
      if (totals.boundCycleCeilingTotal !== null) {
        return { state: 'invalid', preview: null, invalidReason: 'UNBOUND_MUST_HAVE_NULL_BOUND_CAP' };
      }
    } else {
      if (!totals.boundCycleCeilingTotal || !nutrientsEqual(totals.boundCycleCeilingTotal, totals.ceilingTotal)) {
        return { state: 'invalid', preview: null, invalidReason: 'BOUND_CYCLE_CAP_MISMATCH' };
      }
    }

    // Arithmetic consistency (BigInt exact via carePlanDecimal)
    if (operation !== 'SUPERSEDE' && !nutrientsExactlyZero(totals.releasedByReplacedPlan)) {
      return { state: 'invalid', preview: null, invalidReason: 'UNEXPECTED_RELEASE_AMOUNT' };
    }
    const reservedDiff = subtractNutrientsChecked(
      totals.reservedTotalBeforeRelease,
      totals.releasedByReplacedPlan
    );
    if (!reservedDiff || !nutrientsEqual(reservedDiff, totals.reservedTotalAfterRelease)) {
      return { state: 'invalid', preview: null, invalidReason: 'ARITHMETIC_RESERVED_MISMATCH' };
    }
    const expectedProjected = addNutrients(
      addNutrients(totals.completedTotal, totals.reservedTotalAfterRelease),
      totals.candidateTotal
    );
    if (!nutrientsEqual(expectedProjected, totals.projectedTotal)) {
      return { state: 'invalid', preview: null, invalidReason: 'ARITHMETIC_PROJECTED_MISMATCH' };
    }
    if (exceedsNutrients(totals.projectedTotal, totals.ceilingTotal)) {
      return { state: 'invalid', preview: null, invalidReason: 'READY_EXCEEDS_CEILING' };
    }
  }

  return {
    state: 'valid',
    preview: {
      schemaVersion: PROSPECTIVE_BUDGET_SCHEMA_VERSION,
      computedAt: raw.computedAt,
      status,
      reason,
      operation,
      ceilingBasis,
      scope,
      candidate,
      profile,
      cycle,
      rule,
      window: windowObj,
      replacement,
      totals,
    },
  };
}

export function getProspectiveBudgetReasonCopy(
  reason: ProspectiveBudgetEvaluationReason | null
): { title: string; description: string } {
  switch (reason) {
    case 'CPB_EXPIRED':
      return {
        title: 'Đề xuất AI đã hết hạn',
        description:
          'Không thể dùng kết quả đã hết hạn để chuyển sang nháp. Hãy chuẩn bị yêu cầu mới từ ngữ cảnh hiện tại.',
      };
    case 'CPB_REDACTED':
      return {
        title: 'Nội dung chi tiết đã hết thời gian lưu giữ',
        description:
          'Hệ thống chỉ còn giữ mã kiểm chứng; không thể đọc lại đầy đủ công thức hoặc liều để tiếp nhận.',
      };
    case 'CPB_STALE_CONTEXT':
      return {
        title: 'Ngữ cảnh khu vực hoặc bản ghi đã thay đổi',
        description:
          'Hồ sơ, chu kỳ, quy tắc hoặc phiên bản đã cập nhật so với lúc lập đề xuất. Không dùng bản cũ để kích hoạt.',
      };
    case 'CPB_PROFILE_MISMATCH':
      return {
        title: 'Hồ sơ nhóm cây không còn khớp hoặc chưa xác nhận đồng nhất',
        description:
          'Cần kiểm tra lại hồ sơ khu vực (số cây, giống, giai đoạn và xác nhận đồng nhất) trước khi tiếp tục.',
      };
    case 'CPB_HISTORY_UNRECONCILED':
      return {
        title: 'Lịch sử thực hiện chu kỳ chưa đối soát xong',
        description:
          'Chu kỳ hiện tại có mốc lịch sử chưa đối soát (historyEpoch ≠ reconciledEpoch). Hãy đối soát chu kỳ trước.',
      };
    case 'CPB_LEDGER_INCOMPLETE':
      return {
        title: 'Chưa đủ tổng dinh dưỡng chu kỳ đầy đủ từ máy chủ',
        description:
          'Máy chủ chưa đọc được đầy đủ phần đã dùng, đang giữ chỗ hoặc phần giải phóng. Không thay dữ liệu thiếu bằng 0.',
      };
    case 'CPB_RULE_UNAVAILABLE':
      return {
        title: 'Không còn khung liều phù hợp cho đề xuất hoặc bản nháp',
        description:
          'Quy tắc/khung liều đã tham chiếu không còn hiệu lực, đã thu hồi hoặc không áp dụng cho giai đoạn này.',
      };
    case 'CPB_RULE_MISMATCH':
      return {
        title: 'Khung liều hoặc trần đã gắn chu kỳ không khớp',
        description:
          'Quy tắc đang áp dụng cho chu kỳ hoặc phép tính trần hiện tại không khớp với đề xuất/bản nháp này.',
      };
    case 'CPB_EVIDENCE_UNAVAILABLE':
      return {
        title: 'Nguồn tri thức hoặc biên nhận nguồn không còn hợp lệ',
        description:
          'Tài liệu tham chiếu hoặc phiên bản chỉ mục nguồn đã rút lại hoặc chưa xác minh được trên máy chủ.',
      };
    case 'CPB_DATE_NOT_APPLICABLE':
      return {
        title: 'Cửa sổ hoặc ngày công việc nằm ngoài hiệu lực áp dụng',
        description:
          'Ngày thực hiện nằm ngoài phạm vi chu kỳ hoặc hiệu lực khung liều hiện tại.',
      };
    case 'CPB_REPLACEMENT_REQUIRED':
      return {
        title: 'Cần chọn kế hoạch đang hiệu lực để thay thế',
        description:
          'Chu kỳ này đang có kế hoạch hiệu lực khác. Hãy chọn rõ kế hoạch cần thay thế để máy chủ tính phần ngân sách giải phóng.',
      };
    case 'CPB_REPLACEMENT_MISMATCH':
      return {
        title: 'Kế hoạch chọn thay thế không còn khớp trạng thái hiệu lực',
        description:
          'Kế hoạch thay thế đã đổi phiên bản, không còn ở trạng thái ACTIVE hoặc không cùng chu kỳ/khu vực.',
      };
    case 'CPB_BUDGET_EXCEEDED':
      return {
        title: 'Tổng dinh dưỡng dự kiến vượt ngưỡng trần áp dụng',
        description:
          'Tổng đã dùng + giữ chỗ sau giải phóng + đề xuất vượt mức trần dinh dưỡng (g N / P₂O₅ / K₂O cho toàn nhóm cây).',
      };
    case 'CPB_RECIPE_INVALID':
      return {
        title: 'Công thức sản phẩm hoặc quy đổi dinh dưỡng không đạt kiểm tra lại',
        description:
          'Liều mỗi cây, số lần bón hoặc khoảng cách ngày không còn đáp ứng ràng buộc kỹ thuật của khung.',
      };
    case 'CPB_READ_LIMIT':
      return {
        title: 'Dữ liệu lịch hoặc lần bón vượt giới hạn đọc an toàn',
        description:
          'Không tự suy tổng từ một trang danh sách. Vui lòng thử đọc lại sau hoặc kiểm tra đối soát chu kỳ.',
      };
    case 'CPB_READ_UNAVAILABLE':
    case 'FE_READ_ERROR':
      return {
        title: 'Chưa đọc được dữ liệu ngân sách dự kiến từ máy chủ',
        description:
          'Phản hồi đọc từ máy chủ bị gián đoạn hoặc chưa xác minh được ngân sách dự kiến. Không sử dụng kết quả cũ đã lưu tạm.',
      };
    case 'CPB_UNSUPPORTED_CANDIDATE':
    case 'CPB_CANDIDATE_NOT_READY':
      return {
        title: 'Trạng thái hiện tại chưa sẵn sàng để dự kiến kích hoạt',
        description:
          'Chỉ đề xuất đã kiểm tra (VALIDATED_DRAFT) hoặc bản nháp (DRAFT) phù hợp mới có thể dùng ngân sách dự kiến.',
      };
    case 'CPB_NOT_NUMERIC':
      return {
        title: 'Kế hoạch kiểm tra không phân bổ liều dinh dưỡng',
        description:
          'Kế hoạch này chỉ gồm công việc kiểm tra hoặc tưới; áp dụng theo điều kiện rà soát hiện có.',
      };
    case 'FE_PREVIEW_MISSING':
      return {
        title: 'Chưa có dữ liệu ngân sách dự kiến từ máy chủ',
        description:
          'Phản hồi máy chủ chưa cung cấp phép chiếu ngân sách dự kiến (prospectiveBudget). Tạm khóa tiếp nhận/kích hoạt bón phân định lượng.',
      };
    case 'FE_PREVIEW_INVALID':
      return {
        title: 'Dữ liệu ngân sách dự kiến không đạt kiểm tra hợp lệ',
        description:
          'Định dạng số học, mã phiên bản hoặc đối chiếu bất biến của ngân sách dự kiến không hợp lệ. Tạm khóa tiếp tục.',
      };
    case 'FE_BINDING_MISMATCH':
      return {
        title: 'Đối chiếu ngân sách dự kiến không khớp với ngữ cảnh hiện tại',
        description:
          'Mã khu vực, ứng viên, hồ sơ, chu kỳ, quy tắc hoặc kế hoạch thay thế đã chọn không khớp với phép chiếu trả về. Tạm khóa tiếp tục.',
      };
    default:
      return {
        title: 'Chưa đủ điều kiện ngân sách dự kiến',
        description: 'Vui lòng thử tải lại dữ liệu hoặc kiểm tra lại chu kỳ chăm sóc.',
      };
  }
}

function makeFailedEvaluation(
  isNumeric: boolean,
  parseState: ProspectiveBudgetParseState,
  gateMode: ProspectiveBudgetGateMode,
  reason: ProspectiveBudgetEvaluationReason,
  preview: ProspectiveBudgetView | null,
  mismatchDetail?: string | null
): ProspectiveBudgetEvaluation {
  const copy = getProspectiveBudgetReasonCopy(reason);
  return {
    isNumeric,
    parseState,
    gateMode,
    canProceed: false,
    canRetryRead:
      gateMode === 'unavailable' ||
      gateMode === 'missing_or_invalid' ||
      gateMode === 'binding_mismatch',
    reason,
    title: copy.title,
    description: copy.description,
    ceilingBasisLabel:
      preview?.ceilingBasis === 'UNBOUND_RULE'
        ? 'Trần dự kiến theo khung đã thẩm định'
        : preview?.ceilingBasis === 'BOUND_CYCLE'
        ? 'Trần đã gắn chu kỳ'
        : null,
    preview,
    mismatchDetail: mismatchDetail ?? null,
  };
}

export function evaluateProspectiveBudgetForProposal({
  proposal,
  actorId,
  farmId,
  zoneId,
  profile,
  cycle,
  readError,
  nowMs = Date.now(),
}: {
  proposal: CareAiView;
  actorId: number | string | null | undefined;
  farmId: string | null;
  zoneId: string | null;
  profile: ProfileRevisionRow | null;
  cycle: CycleRow | null;
  readError?: boolean;
  nowMs?: number;
}): ProspectiveBudgetEvaluation {
  const draft = proposal.result?.normalizedDraft ?? null;
  const isNumeric = Boolean(draft?.numeric);
  const parseState: ProspectiveBudgetParseState = proposal.prospectiveBudgetParseState ?? 'absent';
  const preview = parseState === 'valid' ? proposal.prospectiveBudget ?? null : null;
  const expiry = checkProposalExpiry(proposal.expiresAt, nowMs);

  if (!isNumeric) {
    if (preview && preview.status === 'BLOCKED') {
      return makeFailedEvaluation(
        false,
        parseState,
        'blocked',
        preview.reason ?? 'CPB_CANDIDATE_NOT_READY',
        preview
      );
    }
    if (proposal.state === 'VALIDATED_DRAFT' && expiry.valid && expiry.expired) {
      return {
        isNumeric: false,
        parseState,
        gateMode: 'blocked',
        canProceed: false,
        canRetryRead: true,
        reason: 'CPB_EXPIRED',
        title: 'Đề xuất AI đã hết hạn',
        description:
          'Không thể dùng kết quả đã hết hạn để chuyển sang nháp. Hãy chuẩn bị yêu cầu mới từ ngữ cảnh hiện tại.',
        ceilingBasisLabel: null,
        preview: null,
        mismatchDetail: 'CLIENT_TTL_EXPIRED',
      };
    }
    return {
      isNumeric: false,
      parseState,
      gateMode: 'nonnumeric',
      canProceed: true,
      canRetryRead: false,
      reason: preview?.reason ?? 'CPB_NOT_NUMERIC',
      title: 'Kế hoạch kiểm tra không phân bổ liều dinh dưỡng',
      description: 'Áp dụng rà soát và xác nhận như luồng kiểm tra hiện tại.',
      ceilingBasisLabel: null,
      preview,
    };
  }

  if (readError) {
    return makeFailedEvaluation(true, parseState, 'unavailable', 'FE_READ_ERROR', null);
  }
  if (proposal.state === 'VALIDATED_DRAFT' && expiry.invalidOrMissing) {
    return {
      isNumeric: true,
      parseState,
      gateMode: 'blocked',
      canProceed: false,
      canRetryRead: true,
      reason: 'CPB_EXPIRED',
      title: 'Thiếu hoặc sai định dạng thời hạn đề xuất',
      description:
        'Đề xuất bón phân định lượng thiếu mốc hết hạn (expiresAt) hợp lệ; tạm khóa tiếp nhận và bạn có thể tải lại trạng thái.',
      ceilingBasisLabel: null,
      preview: null,
      mismatchDetail: 'MISSING_OR_INVALID_EXPIRES_AT',
    };
  }
  if (proposal.state === 'VALIDATED_DRAFT' && expiry.expired) {
    return {
      ...makeFailedEvaluation(true, parseState, 'blocked', 'CPB_EXPIRED', null, 'CLIENT_TTL_EXPIRED'),
      canRetryRead: true,
    };
  }
  if (parseState === 'absent') {
    return makeFailedEvaluation(true, parseState, 'missing_or_invalid', 'FE_PREVIEW_MISSING', null);
  }
  if (parseState === 'invalid' || !preview) {
    return makeFailedEvaluation(true, parseState, 'missing_or_invalid', 'FE_PREVIEW_INVALID', null);
  }

  if (preview.status === 'UNAVAILABLE') {
    return makeFailedEvaluation(
      true,
      parseState,
      'unavailable',
      preview.reason ?? 'CPB_READ_UNAVAILABLE',
      preview
    );
  }
  if (preview.status === 'BLOCKED') {
    return makeFailedEvaluation(
      true,
      parseState,
      'blocked',
      preview.reason ?? 'CPB_CANDIDATE_NOT_READY',
      preview
    );
  }
  if (preview.status !== 'READY') {
    return makeFailedEvaluation(
      true,
      parseState,
      'binding_mismatch',
      'FE_BINDING_MISMATCH',
      preview,
      'NON_READY_FOR_NUMERIC'
    );
  }

  // Binding verification for READY AI_PROPOSAL
  const mismatchReasons: string[] = [];
  if (farmId && preview.scope.farmId !== String(farmId)) mismatchReasons.push('farmId');
  if (zoneId && preview.scope.zoneId !== String(zoneId)) mismatchReasons.push('zoneId');
  if (actorId !== null && actorId !== undefined && POSITIVE_DEC_RE.test(String(actorId))) {
    if (preview.scope.actorId !== String(actorId)) mismatchReasons.push('actorId');
  }
  if (
    preview.candidate.kind !== 'AI_PROPOSAL' ||
    preview.candidate.id !== proposal.proposalId.toLowerCase() ||
    preview.candidate.version !== proposal.version ||
    preview.candidate.contextHash !== proposal.contextHash ||
    preview.candidate.resultHash !== proposal.resultHash ||
    preview.candidate.draftHash !== null
  ) {
    mismatchReasons.push('candidate');
  }
  if (preview.operation !== 'ADOPT_DRAFT' || preview.replacement !== null) {
    mismatchReasons.push('operation');
  }
  if (profile) {
    if (
      preview.profile?.revisionId !== profile.id.toLowerCase() ||
      preview.profile?.hash !== profile.snapshot_hash ||
      preview.profile?.treeCount !== profile.tree_count
    ) {
      mismatchReasons.push('profile');
    }
    if (!profile.snapshot?.homogeneousConfirmed) {
      mismatchReasons.push('homogeneous');
    }
  }
  if (proposal.result?.inputBasis?.profile) {
    const basisProf = proposal.result.inputBasis.profile;
    if (!basisProf.homogeneousConfirmed) {
      mismatchReasons.push('basis_homogeneous');
    }
    if (preview.profile?.treeCount !== basisProf.treeCount) {
      mismatchReasons.push('basis_treeCount');
    }
  }
  if (cycle) {
    if (
      preview.cycle?.id !== cycle.id.toLowerCase() ||
      preview.cycle?.version !== cycle.version
    ) {
      mismatchReasons.push('cycle');
    }
    const boundCeiling = cycle.document?.ceilingTotal ?? null;
    if (boundCeiling) {
      if (
        preview.ceilingBasis !== 'BOUND_CYCLE' ||
        !nutrientsEqual(preview.totals?.boundCycleCeilingTotal, boundCeiling)
      ) {
        mismatchReasons.push('ceilingBasis_bound');
      }
    } else if (preview.ceilingBasis !== 'UNBOUND_RULE') {
      mismatchReasons.push('ceilingBasis_unbound');
    }
  }
  if (draft) {
    if (
      preview.window?.start !== draft.windowStart ||
      preview.window?.end !== draft.windowEnd
    ) {
      mismatchReasons.push('window');
    }
    if (
      preview.totals &&
      !nutrientsEqual(preview.totals.candidateTotal, draft.reservationTotal ?? ZERO_NUTRIENTS)
    ) {
      mismatchReasons.push('candidateTotal');
    }
  }

  if (mismatchReasons.length > 0) {
    return makeFailedEvaluation(
      true,
      parseState,
      'binding_mismatch',
      'FE_BINDING_MISMATCH',
      preview,
      mismatchReasons.join(',')
    );
  }

  const ceilingBasisLabel =
    preview.ceilingBasis === 'UNBOUND_RULE'
      ? 'Trần dự kiến theo khung đã thẩm định'
      : 'Trần đã gắn chu kỳ';

  return {
    isNumeric: true,
    parseState,
    gateMode: 'ready',
    canProceed: true,
    canRetryRead: false,
    reason: null,
    title:
      preview.ceilingBasis === 'UNBOUND_RULE'
        ? 'Đủ điều kiện chuyển sang bản nháp theo khung đã thẩm định'
        : 'Đủ điều kiện chuyển sang bản nháp theo trần chu kỳ',
    description:
      preview.ceilingBasis === 'UNBOUND_RULE'
        ? 'Chu kỳ chưa gắn trần cố định; máy chủ đã đối chiếu trần dự kiến theo khung liều và xác nhận còn dư hạn mức.'
        : 'Máy chủ đã đối chiếu ngân sách dự kiến với trần đã gắn chu kỳ hiện tại.',
    ceilingBasisLabel,
    preview,
    mismatchDetail: null,
  };
}

export function evaluateProspectiveBudgetForDraft({
  planDetail,
  actorId,
  farmId,
  zoneId,
  profile,
  cycle,
  activePlansOnCycle,
  selectedReplacingPlanId,
  replacedPlanDetail,
  readError,
}: {
  planDetail: CarePlanDetail;
  actorId: number | string | null | undefined;
  farmId: string | null;
  zoneId: string | null;
  profile: ProfileRevisionRow | null;
  cycle: CycleRow | null;
  activePlansOnCycle: CarePlanHeadRow[];
  selectedReplacingPlanId: string | null;
  replacedPlanDetail: CarePlanDetail | null;
  readError?: boolean;
}): ProspectiveBudgetEvaluation {
  const { head, revision } = planDetail;
  const snap = revision.snapshot;
  const isNumeric = Boolean(snap.numeric);
  const parseState: ProspectiveBudgetParseState = planDetail.prospectiveBudgetParseState ?? 'absent';
  const preview = parseState === 'valid' ? planDetail.prospectiveBudget ?? null : null;

  if (!isNumeric) {
    if (preview && preview.status === 'BLOCKED') {
      return makeFailedEvaluation(
        false,
        parseState,
        'blocked',
        preview.reason ?? 'CPB_CANDIDATE_NOT_READY',
        preview
      );
    }
    return {
      isNumeric: false,
      parseState,
      gateMode: 'nonnumeric',
      canProceed: true,
      canRetryRead: false,
      reason: preview?.reason ?? 'CPB_NOT_NUMERIC',
      title: 'Bản nháp kiểm tra không phân bổ liều dinh dưỡng',
      description: 'Kế hoạch kiểm tra thủ công kích hoạt độc lập với hạn mức dinh dưỡng.',
      ceilingBasisLabel: null,
      preview,
    };
  }

  // Non-DRAFT plans (e.g. ACTIVE/CANCELLED) are viewed historically and are not activated/superseded
  if (head.state !== 'DRAFT') {
    return {
      isNumeric: true,
      parseState,
      gateMode: preview?.status === 'READY' ? 'ready' : 'nonnumeric',
      canProceed: false,
      canRetryRead: false,
      reason: preview?.reason ?? 'CPB_CANDIDATE_NOT_READY',
      title:
        head.state === 'ACTIVE'
          ? 'Kế hoạch đang hiệu lực'
          : 'Kế hoạch không còn ở trạng thái bản nháp',
      description:
        head.state === 'ACTIVE'
          ? 'Ngân sách của kế hoạch này đã được giữ chỗ trong chu kỳ hiện tại.'
          : 'Bản ghi lịch sử này không thể kích hoạt mới.',
      ceilingBasisLabel:
        preview?.ceilingBasis === 'UNBOUND_RULE'
          ? 'Trần dự kiến theo khung đã thẩm định'
          : preview?.ceilingBasis === 'BOUND_CYCLE' || cycle?.document?.ceilingTotal
          ? 'Trần đã gắn chu kỳ'
          : null,
      preview,
    };
  }

  if (readError) {
    return makeFailedEvaluation(true, parseState, 'unavailable', 'FE_READ_ERROR', null);
  }
  if (parseState === 'absent') {
    return makeFailedEvaluation(true, parseState, 'missing_or_invalid', 'FE_PREVIEW_MISSING', null);
  }
  if (parseState === 'invalid' || !preview) {
    return makeFailedEvaluation(true, parseState, 'missing_or_invalid', 'FE_PREVIEW_INVALID', null);
  }
  if (preview.status === 'UNAVAILABLE') {
    return makeFailedEvaluation(
      true,
      parseState,
      'unavailable',
      preview.reason ?? 'CPB_READ_UNAVAILABLE',
      preview
    );
  }
  if (preview.status === 'BLOCKED') {
    return makeFailedEvaluation(
      true,
      parseState,
      'blocked',
      preview.reason ?? 'CPB_CANDIDATE_NOT_READY',
      preview
    );
  }
  if (preview.status !== 'READY') {
    return makeFailedEvaluation(
      true,
      parseState,
      'binding_mismatch',
      'FE_BINDING_MISMATCH',
      preview,
      'NON_READY_FOR_NUMERIC_DRAFT'
    );
  }

  const mismatchReasons: string[] = [];
  if (farmId && preview.scope.farmId !== String(farmId)) mismatchReasons.push('farmId');
  if (zoneId && preview.scope.zoneId !== String(zoneId)) mismatchReasons.push('zoneId');
  if (actorId !== null && actorId !== undefined && POSITIVE_DEC_RE.test(String(actorId))) {
    if (preview.scope.actorId !== String(actorId)) mismatchReasons.push('actorId');
  }
  if (
    preview.candidate.kind !== 'PLAN_DRAFT' ||
    preview.candidate.id !== head.id.toLowerCase() ||
    preview.candidate.version !== head.version ||
    preview.candidate.draftHash !== revision.draft_hash ||
    preview.candidate.contextHash !== null ||
    preview.candidate.resultHash !== null
  ) {
    mismatchReasons.push('candidate');
  }
  if (profile) {
    if (
      preview.profile?.revisionId !== profile.id.toLowerCase() ||
      preview.profile?.hash !== profile.snapshot_hash ||
      preview.profile?.treeCount !== profile.tree_count
    ) {
      mismatchReasons.push('profile');
    }
    if (!profile.snapshot?.homogeneousConfirmed) {
      mismatchReasons.push('profile_homogeneous');
    }
  }
  if (!snap.profile?.homogeneousConfirmed || preview.profile?.hash !== snap.profileHash) {
    mismatchReasons.push('snapshot_profile');
  }
  if (cycle) {
    if (
      preview.cycle?.id !== cycle.id.toLowerCase() ||
      preview.cycle?.version !== cycle.version
    ) {
      mismatchReasons.push('cycle');
    }
    const boundCeiling = cycle.document?.ceilingTotal ?? null;
    if (boundCeiling) {
      if (
        preview.ceilingBasis !== 'BOUND_CYCLE' ||
        !nutrientsEqual(preview.totals?.boundCycleCeilingTotal, boundCeiling)
      ) {
        mismatchReasons.push('ceilingBasis_bound');
      }
    } else if (preview.ceilingBasis !== 'UNBOUND_RULE') {
      mismatchReasons.push('ceilingBasis_unbound');
    }
  } else if (preview.cycle?.id !== head.cycle_id.toLowerCase()) {
    mismatchReasons.push('cycle_head');
  }
  if (snap.ruleRevisionId && preview.rule?.revisionId !== snap.ruleRevisionId.toLowerCase()) {
    mismatchReasons.push('rule');
  }
  if (
    preview.window?.start !== snap.windowStart ||
    preview.window?.end !== snap.windowEnd
  ) {
    mismatchReasons.push('window');
  }
  if (
    preview.totals &&
    !nutrientsEqual(preview.totals.candidateTotal, snap.reservationTotal ?? ZERO_NUTRIENTS)
  ) {
    mismatchReasons.push('candidateTotal');
  }

  const otherActivePlans = activePlansOnCycle.filter(
    (p) => p.state === 'ACTIVE' && p.cycle_id === head.cycle_id && p.id !== head.id
  );
  if (selectedReplacingPlanId) {
    const normalizedSel = selectedReplacingPlanId.toLowerCase();
    const targetActive = otherActivePlans.find((p) => p.id.toLowerCase() === normalizedSel);
    if (!targetActive) {
      mismatchReasons.push('replacement_not_active_in_list');
    } else if (
      preview.operation !== 'SUPERSEDE' ||
      !preview.replacement ||
      preview.replacement.planId !== normalizedSel ||
      preview.replacement.version !== targetActive.version
    ) {
      mismatchReasons.push('replacement_preview_mismatch');
    } else if (
      replacedPlanDetail &&
      replacedPlanDetail.head.id.toLowerCase() === normalizedSel &&
      preview.replacement.draftHash !== replacedPlanDetail.revision.draft_hash
    ) {
      mismatchReasons.push('replacement_hash_mismatch');
    }
  } else {
    if (otherActivePlans.length > 0) {
      mismatchReasons.push('replacement_required');
    } else if (preview.operation !== 'ACTIVATE' || preview.replacement !== null) {
      mismatchReasons.push('activate_operation_mismatch');
    }
  }

  if (mismatchReasons.length > 0) {
    const specificReason: ProspectiveBudgetEvaluationReason =
      mismatchReasons.length === 1 && mismatchReasons[0] === 'replacement_required'
        ? 'CPB_REPLACEMENT_REQUIRED'
        : 'FE_BINDING_MISMATCH';
    return makeFailedEvaluation(
      true,
      parseState,
      specificReason === 'CPB_REPLACEMENT_REQUIRED' ? 'blocked' : 'binding_mismatch',
      specificReason,
      preview,
      mismatchReasons.join(',')
    );
  }

  const ceilingBasisLabel =
    preview.ceilingBasis === 'UNBOUND_RULE'
      ? 'Trần dự kiến theo khung đã thẩm định'
      : 'Trần đã gắn chu kỳ';

  return {
    isNumeric: true,
    parseState,
    gateMode: 'ready',
    canProceed: true,
    canRetryRead: false,
    reason: null,
    title:
      preview.operation === 'SUPERSEDE'
        ? 'Đủ điều kiện thay thế kế hoạch đang hiệu lực'
        : preview.ceilingBasis === 'UNBOUND_RULE'
        ? 'Đủ điều kiện kích hoạt theo khung liều đã thẩm định'
        : 'Đủ điều kiện kích hoạt theo trần chu kỳ',
    description:
      preview.ceilingBasis === 'UNBOUND_RULE'
        ? 'Lần kích hoạt đầu tiên này sẽ gắn trần chu kỳ từ khung liều đã thẩm định sau khi bạn xác nhận.'
        : 'Ngân sách dự kiến khớp trần đã gắn của chu kỳ hiện tại.',
    ceilingBasisLabel,
    preview,
    mismatchDetail: null,
  };
}
