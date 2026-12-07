import type { PendingCareOperation } from '../types/carePlan';

const STORAGE_PREFIX = 'duricare_ccp_v1';

interface ScopedCareStorageData {
  pendingOperation: PendingCareOperation | null;
  unsavedDraftTitle?: string;
  updatedAt: string;
}

function buildScopeKey(actorId: number | string, farmId: string, zoneId: string): string {
  return `${STORAGE_PREFIX}:a:${String(actorId)}:f:${farmId}:z:${zoneId}`;
}

export function loadPendingCareOperation(
  actorId: number | string | null | undefined,
  farmId: string | null | undefined,
  zoneId: string | null | undefined
): PendingCareOperation | null {
  if (!actorId || !farmId || !zoneId) return null;
  try {
    const raw = window.localStorage.getItem(buildScopeKey(actorId, farmId, zoneId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ScopedCareStorageData>;
    if (!parsed || typeof parsed !== 'object' || !parsed.pendingOperation) return null;
    const op = parsed.pendingOperation;
    if (
      String(op.farmId) !== String(farmId) ||
      String(op.zoneId) !== String(zoneId) ||
      typeof op.operationId !== 'string' ||
      typeof op.canonicalCommandJson !== 'string'
    ) {
      return null;
    }
    return op;
  } catch {
    return null;
  }
}

export function savePendingCareOperation(
  actorId: number | string | null | undefined,
  operation: PendingCareOperation
): void {
  if (!actorId) return;
  try {
    const key = buildScopeKey(actorId, operation.farmId, operation.zoneId);
    const payload: ScopedCareStorageData = {
      pendingOperation: operation,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // Storage quota or private browsing errors fail safe without touching auth state
  }
}

export function clearPendingCareOperation(
  actorId: number | string | null | undefined,
  farmId: string | null | undefined,
  zoneId: string | null | undefined
): void {
  if (!actorId || !farmId || !zoneId) return;
  try {
    window.localStorage.removeItem(buildScopeKey(actorId, farmId, zoneId));
  } catch {
    // ignore storage access errors
  }
}

export function clearCarePlanStorageForActor(actorId?: number | string | null): void {
  try {
    const prefix = actorId ? `${STORAGE_PREFIX}:a:${String(actorId)}:` : `${STORAGE_PREFIX}:`;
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
    // ignore storage access errors
  }
}
