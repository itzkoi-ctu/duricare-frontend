import type { PendingCareAiOperation } from '../types/careAiProposal';
import { isValidUuid } from './carePlanCanonical';
import { isCanonicalDecimalInt } from './carePlanDecimal';

const AI_STORAGE_PREFIX = 'duricare_ccpa_v1';

interface ScopedAiStorageRecord {
  pendingOp: PendingCareAiOperation | null;
  activeProposalId: string | null;
  activeDraftPlanId: string | null;
  updatedAt: string;
}

export type SaveAiStorageResult =
  | { ok: true }
  | { ok: false; reason: string };

const ALLOWED_KINDS = new Set(['AI_ADMIT', 'AI_CANCEL', 'ADOPT_AI_PROPOSAL']);
const ALLOWED_STATUSES = new Set([
  'IN_FLIGHT',
  'UNKNOWN_TIMEOUT',
  'READBACK_NOT_FOUND',
  'VALIDATION_UNAVAILABLE',
  'CONFLICT',
]);

function buildScopeKey(actorId: number | string, farmId: string, zoneId: string): string {
  return `${AI_STORAGE_PREFIX}:a:${String(actorId)}:f:${farmId}:z:${zoneId}`;
}

function sanitizePendingOp(
  raw: unknown,
  farmId: string,
  zoneId: string
): PendingCareAiOperation | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (
    typeof r.operationId !== 'string' ||
    !isValidUuid(r.operationId.toLowerCase()) ||
    typeof r.kind !== 'string' ||
    !ALLOWED_KINDS.has(r.kind) ||
    String(r.farmId ?? '') !== String(farmId) ||
    String(r.zoneId ?? '') !== String(zoneId) ||
    typeof r.status !== 'string' ||
    !ALLOWED_STATUSES.has(r.status) ||
    typeof r.createdAt !== 'string' ||
    typeof r.summary !== 'string'
  ) {
    return null;
  }
  if (r.kind === 'AI_ADMIT' || r.kind === 'ADOPT_AI_PROPOSAL') {
    if (
      typeof r.canonicalBodyJson !== 'string' ||
      r.canonicalBodyJson.length === 0 ||
      typeof r.requestHash !== 'string' ||
      !/^[0-9a-f]{64}$/.test(r.requestHash)
    ) {
      return null;
    }
  }
  if (r.kind === 'AI_CANCEL') {
    if (
      typeof r.proposalId !== 'string' ||
      !isValidUuid(r.proposalId.toLowerCase()) ||
      typeof r.expectedVersion !== 'string' ||
      !isCanonicalDecimalInt(r.expectedVersion, false)
    ) {
      return null;
    }
  }

  // Strictly reconstruct ONLY minimal fields — never retain context, sources, telemetry, or credentials
  return {
    operationId: r.operationId.toLowerCase(),
    kind: r.kind as PendingCareAiOperation['kind'],
    farmId: String(r.farmId),
    zoneId: String(r.zoneId),
    proposalId:
      typeof r.proposalId === 'string' && isValidUuid(r.proposalId.toLowerCase())
        ? r.proposalId.toLowerCase()
        : undefined,
    planId:
      typeof r.planId === 'string' && isValidUuid(r.planId.toLowerCase())
        ? r.planId.toLowerCase()
        : undefined,
    expectedVersion:
      typeof r.expectedVersion === 'string' && isCanonicalDecimalInt(r.expectedVersion, false)
        ? r.expectedVersion
        : undefined,
    canonicalBodyJson: typeof r.canonicalBodyJson === 'string' ? r.canonicalBodyJson : undefined,
    requestHash: typeof r.requestHash === 'string' ? r.requestHash : undefined,
    createdAt: r.createdAt,
    summary: r.summary,
    status: r.status as PendingCareAiOperation['status'],
    lastErrorCode: typeof r.lastErrorCode === 'string' ? r.lastErrorCode : null,
    lastErrorMessage: typeof r.lastErrorMessage === 'string' ? r.lastErrorMessage : null,
  };
}

export function loadScopedAiState(
  actorId: number | string | null | undefined,
  farmId: string | null | undefined,
  zoneId: string | null | undefined
): {
  pendingOp: PendingCareAiOperation | null;
  activeProposalId: string | null;
  activeDraftPlanId: string | null;
} {
  if (!actorId || !farmId || !zoneId) {
    return { pendingOp: null, activeProposalId: null, activeDraftPlanId: null };
  }
  try {
    const raw = window.localStorage.getItem(buildScopeKey(actorId, farmId, zoneId));
    if (!raw) return { pendingOp: null, activeProposalId: null, activeDraftPlanId: null };
    const parsed = JSON.parse(raw) as Partial<ScopedAiStorageRecord>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { pendingOp: null, activeProposalId: null, activeDraftPlanId: null };
    }
    const pendingOp = sanitizePendingOp(parsed.pendingOp, farmId, zoneId);
    const activeProposalId =
      typeof parsed.activeProposalId === 'string' &&
      isValidUuid(parsed.activeProposalId.toLowerCase())
        ? parsed.activeProposalId.toLowerCase()
        : null;
    const activeDraftPlanId =
      typeof parsed.activeDraftPlanId === 'string' &&
      isValidUuid(parsed.activeDraftPlanId.toLowerCase())
        ? parsed.activeDraftPlanId.toLowerCase()
        : null;
    return { pendingOp, activeProposalId, activeDraftPlanId };
  } catch {
    return { pendingOp: null, activeProposalId: null, activeDraftPlanId: null };
  }
}

export function savePendingCareAiOperation(
  actorId: number | string | null | undefined,
  operation: PendingCareAiOperation,
  activeProposalId?: string | null,
  activeDraftPlanId?: string | null
): SaveAiStorageResult {
  if (!actorId) {
    return { ok: false, reason: 'missing_actor_scope' };
  }
  const minimalOp = sanitizePendingOp(operation, operation.farmId, operation.zoneId);
  if (!minimalOp) {
    return { ok: false, reason: 'invalid_operation_record' };
  }
  const key = buildScopeKey(actorId, minimalOp.farmId, minimalOp.zoneId);
  const existing = loadScopedAiState(actorId, minimalOp.farmId, minimalOp.zoneId);
  const nextProposalId =
    activeProposalId !== undefined
      ? activeProposalId && isValidUuid(activeProposalId.toLowerCase())
        ? activeProposalId.toLowerCase()
        : null
      : minimalOp.proposalId ?? existing.activeProposalId;
  const nextDraftId =
    activeDraftPlanId !== undefined
      ? activeDraftPlanId && isValidUuid(activeDraftPlanId.toLowerCase())
        ? activeDraftPlanId.toLowerCase()
        : null
      : minimalOp.planId ?? existing.activeDraftPlanId;
  try {
    const payload: ScopedAiStorageRecord = {
      pendingOp: minimalOp,
      activeProposalId: nextProposalId,
      activeDraftPlanId: nextDraftId,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(key, JSON.stringify(payload));
    const readback = loadScopedAiState(actorId, minimalOp.farmId, minimalOp.zoneId);
    if (
      !readback.pendingOp ||
      readback.pendingOp.operationId !== minimalOp.operationId ||
      readback.pendingOp.kind !== minimalOp.kind ||
      readback.pendingOp.requestHash !== minimalOp.requestHash ||
      readback.pendingOp.canonicalBodyJson !== minimalOp.canonicalBodyJson
    ) {
      return { ok: false, reason: 'readback_verification_failed' };
    }
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, reason: err instanceof Error ? err.message : 'storage_write_failed' };
  }
}

export function saveActiveAiReferences(
  actorId: number | string | null | undefined,
  farmId: string | null | undefined,
  zoneId: string | null | undefined,
  refs: { activeProposalId?: string | null; activeDraftPlanId?: string | null }
): void {
  if (!actorId || !farmId || !zoneId) return;
  try {
    const existing = loadScopedAiState(actorId, farmId, zoneId);
    const activeProposalId =
      refs.activeProposalId !== undefined
        ? refs.activeProposalId && isValidUuid(refs.activeProposalId.toLowerCase())
          ? refs.activeProposalId.toLowerCase()
          : null
        : existing.activeProposalId;
    const activeDraftPlanId =
      refs.activeDraftPlanId !== undefined
        ? refs.activeDraftPlanId && isValidUuid(refs.activeDraftPlanId.toLowerCase())
          ? refs.activeDraftPlanId.toLowerCase()
          : null
        : existing.activeDraftPlanId;
    const key = buildScopeKey(actorId, farmId, zoneId);
    if (!existing.pendingOp && !activeProposalId && !activeDraftPlanId) {
      window.localStorage.removeItem(key);
      return;
    }
    const payload: ScopedAiStorageRecord = {
      pendingOp: existing.pendingOp,
      activeProposalId,
      activeDraftPlanId,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // Non-blocking for passive reference updates
  }
}

export function clearPendingCareAiOperation(
  actorId: number | string | null | undefined,
  farmId: string | null | undefined,
  zoneId: string | null | undefined,
  preserveRefs?: { activeProposalId?: string | null; activeDraftPlanId?: string | null }
): void {
  if (!actorId || !farmId || !zoneId) return;
  try {
    const existing = loadScopedAiState(actorId, farmId, zoneId);
    const key = buildScopeKey(actorId, farmId, zoneId);
    const activeProposalId =
      preserveRefs?.activeProposalId !== undefined
        ? preserveRefs.activeProposalId
        : existing.activeProposalId;
    const activeDraftPlanId =
      preserveRefs?.activeDraftPlanId !== undefined
        ? preserveRefs.activeDraftPlanId
        : existing.activeDraftPlanId;
    if (!activeProposalId && !activeDraftPlanId) {
      window.localStorage.removeItem(key);
      return;
    }
    const payload: ScopedAiStorageRecord = {
      pendingOp: null,
      activeProposalId,
      activeDraftPlanId,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

export function clearPendingCareAiOperationIfMatching(
  actorId: number | string | null | undefined,
  farmId: string | null | undefined,
  zoneId: string | null | undefined,
  expectedOperationId: string,
  preserveRefs?: { activeProposalId?: string | null; activeDraftPlanId?: string | null }
): boolean {
  if (!actorId || !farmId || !zoneId) return false;
  try {
    const existing = loadScopedAiState(actorId, farmId, zoneId);
    if (
      existing.pendingOp &&
      existing.pendingOp.operationId.toLowerCase() !== expectedOperationId.toLowerCase()
    ) {
      return false;
    }
    clearPendingCareAiOperation(actorId, farmId, zoneId, preserveRefs);
    return true;
  } catch {
    return false;
  }
}

export function updatePendingCareAiOperationIfMatching(
  actorId: number | string | null | undefined,
  farmId: string | null | undefined,
  zoneId: string | null | undefined,
  expectedOperationId: string,
  updater: (current: PendingCareAiOperation) => PendingCareAiOperation
): PendingCareAiOperation | null {
  if (!actorId || !farmId || !zoneId) return null;
  try {
    const existingState = loadScopedAiState(actorId, farmId, zoneId);
    const existing = existingState.pendingOp;
    if (!existing || existing.operationId.toLowerCase() !== expectedOperationId.toLowerCase()) {
      return null;
    }
    const nextOp = updater(existing);
    const saveRes = savePendingCareAiOperation(
      actorId,
      nextOp,
      existingState.activeProposalId,
      existingState.activeDraftPlanId
    );
    return saveRes.ok ? nextOp : null;
  } catch {
    return null;
  }
}

export function clearCareAiStorageForActor(actorId?: number | string | null): void {
  try {
    const prefix = actorId ? `${AI_STORAGE_PREFIX}:a:${String(actorId)}:` : `${AI_STORAGE_PREFIX}:`;
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(prefix)) {
        toRemove.push(key);
      }
    }
    for (const key of toRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}
