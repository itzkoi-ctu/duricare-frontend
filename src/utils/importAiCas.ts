/**
 * KIA-EDITOR-CAS-1: Same-Origin IndexedDB Compare-And-Swap Protocol & Pending Operation Store
 *
 * Rules per EDITOR-CAS-PROTOCOL.md:
 * - Database `duricare_kia_editor_cas_v1` (schema v2: actor-level `editorScopes` keyPath `actorId`,
 *   per-preview `editorBuffers` keyPath `bufferKey`, immutable ledger `editorMutations` keyPath `mutationKey`)
 * - UUIDv4 `scopeEpoch` + `writable` boolean fence on actor scope row; UUIDv4 `bufferInstance` on buffer row
 * - Only `tx.oncomplete` may ever resolve durable `COMMITTED` or `REPLAY_CURRENT`; `tx.onabort` MUST NEVER report commit success
 * - Immutable canonical `requestHash` checked on every known `mutationId` replay (same UUID / different hash -> CONFLICT)
 * - Aggregate buffer + retained immutable ledger + scope overhead <= 2 MiB/preview, <= 3 active previews/actor (zero silent ledger eviction)
 * - ZERO network calls or WebCrypto awaits inside any IndexedDB readwrite transaction
 */

import type {
  AiApplyMode,
  CasConflictInfo,
  CasMutationKind,
  EditorBufferPayload,
  EditorBufferRecord,
  EditorMutationRecord,
  EditorScopeRecord,
  PendingOperationRecord,
} from '../types/importAi';
import {
  isValidUuidV4,
  kiaDomainSha256,
  utf8ByteLength,
} from './importAiCanon';

export const KIA_CAS_DB_NAME = 'duricare_kia_editor_cas_v1';
export const KIA_CAS_DB_VERSION = 2;
export const KIA_CAS_MAX_PREVIEW_BYTES = 2 * 1024 * 1024; // 2 MiB
export const KIA_CAS_MAX_PREVIEWS_PER_ACTOR = 3;

const PENDING_OP_STORAGE_PREFIX = 'duricare_kia_pending_op_v1_';
const STORAGE_OPT_IN_PREFIX = 'duricare_kia_storage_optin_v1_';
const SCOPE_FENCE_PREFIX = 'duricare_kia_scope_fence_v1_';
const CLEANUP_WARNING_KEY = 'duricare_kia_cleanup_warning_v1';

export function getActorScopeFenceKey(actorId: string): string {
  return `${SCOPE_FENCE_PREFIX}${actorId}`;
}

export function getActorScopeFence(actorId: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(getActorScopeFenceKey(actorId));
  } catch {
    return null;
  }
}

export function rotateActorScopeFence(actorId?: string | null): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    if (actorId) {
      const next = generateCasUuid();
      localStorage.setItem(getActorScopeFenceKey(actorId), next);
      return next;
    }
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(SCOPE_FENCE_PREFIX)) {
        localStorage.setItem(k, generateCasUuid());
      }
    }
    return null;
  } catch {
    return null;
  }
}

const SENSITIVE_KEYS = new Set([
  'password',
  'initialPassword',
  'retryPassword',
  'accessToken',
  'refreshToken',
  'token',
  'secret',
  'credential',
  'configRef',
  'authorization',
  'jti',
]);

export function stripSensitiveCasFields<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(item => stripSensitiveCasFields(item)) as unknown as T;
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.has(k)) continue;
    clean[k] = stripSensitiveCasFields(v);
  }
  return clean as T;
}

export function generateCasUuid(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID().toLowerCase();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function buildBufferKey(actorId: string, importId: string, blockMapHash: string): string {
  return `${actorId}:${importId}:${blockMapHash}`;
}

export function buildMutationKey(bufferKey: string, scopeEpoch: string, mutationId: string): string {
  return `${bufferKey}#${scopeEpoch}:${mutationId}`;
}

function getIdbFactory(override?: IDBFactory | null): IDBFactory | null {
  if (override !== undefined) return override;
  if (typeof globalThis !== 'undefined' && 'indexedDB' in globalThis && globalThis.indexedDB) {
    return globalThis.indexedDB;
  }
  return null;
}

export async function openCasDatabase(idbOverride?: IDBFactory | null): Promise<IDBDatabase> {
  const factory = getIdbFactory(idbOverride);
  if (!factory) {
    throw new Error('STORAGE_UNAVAILABLE');
  }

  return new Promise<IDBDatabase>((resolve, reject) => {
    let settled = false;
    try {
      const req = factory.open(KIA_CAS_DB_NAME, KIA_CAS_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (db.objectStoreNames.contains('editorScopes')) {
          db.deleteObjectStore('editorScopes');
        }
        if (db.objectStoreNames.contains('editorBuffers')) {
          db.deleteObjectStore('editorBuffers');
        }
        if (db.objectStoreNames.contains('editorMutations')) {
          db.deleteObjectStore('editorMutations');
        }
        db.createObjectStore('editorScopes', { keyPath: 'actorId' });
        const buffers = db.createObjectStore('editorBuffers', { keyPath: 'bufferKey' });
        buffers.createIndex('byActor', 'actorId', { unique: false });
        const mutations = db.createObjectStore('editorMutations', { keyPath: 'mutationKey' });
        mutations.createIndex('byBufferKey', 'bufferKey', { unique: false });
        mutations.createIndex('byActor', 'actorId', { unique: false });
      };
      req.onsuccess = () => {
        if (settled) return;
        settled = true;
        resolve(req.result);
      };
      req.onerror = () => {
        if (settled) return;
        settled = true;
        reject(req.error || new Error('STORAGE_OPEN_FAILED'));
      };
      req.onblocked = () => {
        if (settled) return;
        settled = true;
        reject(new Error('STORAGE_BLOCKED'));
      };
    } catch (err) {
      reject(err);
    }
  });
}

function idbReqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IDB_REQUEST_FAILED'));
  });
}

export async function computeEditorBufferHash(payload: EditorBufferPayload): Promise<string> {
  const sanitized = stripSensitiveCasFields(payload);
  return kiaDomainSha256('BUFFER', sanitized);
}

export async function computeCasMutationRequestHash(input: {
  actorId: string;
  importId: string;
  blockMapHash: string;
  scopeEpoch: string;
  kind: CasMutationKind;
  mode: AiApplyMode | null;
  targetKeys: string[];
  operationId: string | null;
  resultHash: string | null;
  expectedVersion: number;
  expectedBufferHash: string | null;
  afterHash: string;
}): Promise<string> {
  return kiaDomainSha256('APPLY', {
    actorId: input.actorId,
    importId: input.importId,
    blockMapHash: input.blockMapHash,
    scopeEpoch: input.scopeEpoch,
    kind: input.kind,
    mode: input.mode,
    targetKeys: [...input.targetKeys],
    operationId: input.operationId,
    resultHash: input.resultHash,
    expectedVersion: input.expectedVersion,
    expectedBufferHash: input.expectedBufferHash,
    afterHash: input.afterHash,
  });
}

export interface ReadCasStateResult {
  available: boolean;
  actorScope: EditorScopeRecord | null;
  buffer: EditorBufferRecord | null;
  mutations: EditorMutationRecord[];
  expired: boolean;
  scopeClosed: boolean;
  cleanupPendingWarning: boolean;
  errorCode?: string;
}

export function getCasCleanupWarning(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(CLEANUP_WARNING_KEY);
  } catch {
    return null;
  }
}

export function clearCasCleanupWarning(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(CLEANUP_WARNING_KEY);
    }
  } catch {
    // ignore
  }
}

function setCasCleanupWarning(msg: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CLEANUP_WARNING_KEY, msg);
    }
  } catch {
    // ignore
  }
}

/**
 * Read current persisted actor scope, preview buffer, and journal for the given actor/import/map.
 * Refuses to return buffer contents if cleanup warning is active or actor scope is closed (`writable === false`).
 */
export async function readEditorCasState(
  actorId: string,
  importId: string,
  blockMapHash: string,
  idbOverride?: IDBFactory | null
): Promise<ReadCasStateResult> {
  const cleanupPendingWarning = Boolean(getCasCleanupWarning());
  let db: IDBDatabase | null = null;
  try {
    db = await openCasDatabase(idbOverride);
    const bufferKey = buildBufferKey(actorId, importId, blockMapHash);
    const tx = db.transaction(['editorScopes', 'editorBuffers', 'editorMutations'], 'readonly');
    const scopesStore = tx.objectStore('editorScopes');
    const buffersStore = tx.objectStore('editorBuffers');
    const mutationsStore = tx.objectStore('editorMutations');

    const actorScope = ((await idbReqPromise(scopesStore.get(actorId))) as EditorScopeRecord | undefined) || null;
    if (!actorScope || !actorScope.writable || cleanupPendingWarning) {
      return {
        available: true,
        actorScope,
        buffer: null,
        mutations: [],
        expired: false,
        scopeClosed: Boolean(actorScope && !actorScope.writable),
        cleanupPendingWarning,
      };
    }

    const buffer = ((await idbReqPromise(buffersStore.get(bufferKey))) as EditorBufferRecord | undefined) || null;
    if (buffer && buffer.scopeEpoch !== actorScope.scopeEpoch) {
      return {
        available: true,
        actorScope,
        buffer: null,
        mutations: [],
        expired: false,
        scopeClosed: true,
        cleanupPendingWarning,
      };
    }

    const mutations = ((await idbReqPromise(
      mutationsStore.index('byBufferKey').getAll(IDBKeyRange.only(bufferKey))
    )) as EditorMutationRecord[]) || [];

    const nowMs = Date.now();
    const expired = Boolean(buffer?.expiresAt && Date.parse(buffer.expiresAt) <= nowMs);

    return {
      available: true,
      actorScope,
      buffer: expired ? null : buffer,
      mutations: expired ? [] : mutations.filter(m => m.scopeEpoch === actorScope.scopeEpoch),
      expired,
      scopeClosed: false,
      cleanupPendingWarning,
    };
  } catch (err) {
    return {
      available: false,
      actorScope: null,
      buffer: null,
      mutations: [],
      expired: false,
      scopeClosed: false,
      cleanupPendingWarning,
      errorCode: err instanceof Error ? err.message : 'STORAGE_UNAVAILABLE',
    };
  } finally {
    db?.close();
  }
}

export interface ReopenScopePrecondition {
  expectedScopeExists: boolean;
  expectedScopeEpoch: string | null;
  expectedWritable: boolean;
  expectedFenceToken: string | null;
}

/**
 * Explicitly open or reopen an authenticated actor's `writable=true` scope with a new UUIDv4 `scopeEpoch`
 * ONLY after fresh authentication and owned READY preview verification (never from conflict reload or background tab).
 * When `precondition` is supplied, atomically rejects if a concurrent logout or scope rotation changed persisted scope state.
 */
export async function reopenAuthenticatedActorScope(
  actorId: string,
  idbOverride?: IDBFactory | null,
  precondition?: ReopenScopePrecondition
): Promise<
  | { ok: true; scope: EditorScopeRecord; fenceToken: string | null }
  | { ok: false; code?: 'CONCURRENT_STATE_CHANGE' | 'STORAGE_ERROR'; message: string }
> {
  if (!actorId) {
    return { ok: false, code: 'STORAGE_ERROR', message: 'Thiếu thông tin tài khoản để mở lưu cục bộ.' };
  }
  if (precondition && getActorScopeFence(actorId) !== precondition.expectedFenceToken) {
    return {
      ok: false,
      code: 'CONCURRENT_STATE_CHANGE',
      message: 'Phiên đăng nhập hoặc trạng thái lưu cục bộ đã thay đổi. Vui lòng xác thực lại trước khi lưu.',
    };
  }
  let db: IDBDatabase | null = null;
  try {
    db = await openCasDatabase(idbOverride);
    return await new Promise((resolve) => {
      const tx = db!.transaction(['editorScopes', 'editorBuffers', 'editorMutations'], 'readwrite');
      let completedScope: EditorScopeRecord | null = null;
      let abortedForConcurrency = false;

      tx.oncomplete = () => {
        if (abortedForConcurrency || (precondition && getActorScopeFence(actorId) !== precondition.expectedFenceToken)) {
          resolve({
            ok: false,
            code: 'CONCURRENT_STATE_CHANGE',
            message: 'Phiên đăng nhập hoặc trạng thái lưu cục bộ đã thay đổi trong lúc xác thực. Đã giữ nguyên phạm vi đóng.',
          });
          return;
        }
        if (completedScope) {
          clearCasCleanupWarning();
          resolve({ ok: true, scope: completedScope, fenceToken: getActorScopeFence(actorId) });
        } else {
          resolve({ ok: false, code: 'STORAGE_ERROR', message: 'Không thể mở phiên lưu cục bộ.' });
        }
      };
      tx.onabort = () => {
        if (abortedForConcurrency) {
          resolve({
            ok: false,
            code: 'CONCURRENT_STATE_CHANGE',
            message: 'Phiên đăng nhập hoặc trạng thái lưu cục bộ đã thay đổi trong lúc xác thực. Đã giữ nguyên phạm vi đóng.',
          });
          return;
        }
        resolve({ ok: false, code: 'STORAGE_ERROR', message: 'Giao dịch mở lưu cục bộ bị hủy.' });
      };
      tx.onerror = () => {
        resolve({ ok: false, code: 'STORAGE_ERROR', message: 'Lỗi khi mở lưu cục bộ trình duyệt.' });
      };

      const scopesStore = tx.objectStore('editorScopes');
      const buffersStore = tx.objectStore('editorBuffers');
      const mutationsStore = tx.objectStore('editorMutations');

      const getReq = scopesStore.get(actorId);
      getReq.onsuccess = () => {
        const existing = getReq.result as EditorScopeRecord | undefined;

        if (precondition) {
          const fenceChanged = getActorScopeFence(actorId) !== precondition.expectedFenceToken;
          const matchesExpected = precondition.expectedScopeExists
            ? Boolean(
                existing &&
                  existing.scopeEpoch === precondition.expectedScopeEpoch &&
                  existing.writable === precondition.expectedWritable
              )
            : existing === undefined;

          if (fenceChanged || !matchesExpected) {
            abortedForConcurrency = true;
            try {
              tx.abort();
            } catch {
              // ignore abort error
            }
            return;
          }
        }

        if (existing && existing.writable && isValidUuidV4(existing.scopeEpoch)) {
          completedScope = existing;
          return;
        }
        // When reopening from closed/absent state, purge any lingering prior-epoch rows for this actor atomically
        const bReq = buffersStore.index('byActor').getAllKeys(IDBKeyRange.only(actorId));
        bReq.onsuccess = () => {
          for (const k of bReq.result || []) buffersStore.delete(k);
        };
        const mReq = mutationsStore.index('byActor').getAllKeys(IDBKeyRange.only(actorId));
        mReq.onsuccess = () => {
          for (const k of mReq.result || []) mutationsStore.delete(k);
        };

        const freshScope: EditorScopeRecord = {
          actorId,
          scopeEpoch: generateCasUuid(),
          writable: true,
          updatedAt: new Date().toISOString(),
        };
        scopesStore.put(freshScope);
        completedScope = freshScope;
      };
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'STORAGE_BLOCKED') {
      return {
        ok: false,
        code: 'STORAGE_ERROR',
        message: 'Kho lưu trữ đang bị chặn nâng cấp bởi tab khác. Vui lòng tải lại hoặc đóng tab cũ.',
      };
    }
    return { ok: false, code: 'STORAGE_ERROR', message: 'Kho lưu trữ trình duyệt không khả dụng.' };
  } finally {
    db?.close();
  }
}

export interface CasCommitParams {
  actorId: string;
  importId: string;
  blockMapHash: string;
  expiresAt: string;
  mutationId: string;
  kind: CasMutationKind;
  expectedScopeEpoch: string;
  expectedFenceToken?: string | null;
  expectedBufferInstance: string | null;
  expectedVersion: number;
  expectedBufferHash: string | null;
  nextPayload: EditorBufferPayload;
  mode?: AiApplyMode;
  targetKeys?: string[];
  operationId?: string | null;
  resultHash?: string | null;
  addedChunkKeys?: string[];
  undoSnapshotBefore?: EditorBufferPayload | null;
  allowInitializeBufferIfAbsent?: boolean;
  idbOverride?: IDBFactory | null;
}

export type CasCommitOutcome =
  | {
      status: 'COMMITTED';
      scope: EditorScopeRecord;
      buffer: EditorBufferRecord;
      mutation: EditorMutationRecord;
    }
  | {
      status: 'REPLAY_CURRENT';
      scope: EditorScopeRecord;
      buffer: EditorBufferRecord | null;
      mutation: EditorMutationRecord;
    }
  | {
      status: 'CONFLICT';
      conflict: CasConflictInfo;
    }
  | {
      status: 'REJECTED';
      reason:
        | 'STORAGE_UNAVAILABLE'
        | 'QUOTA_EXCEEDED'
        | 'SIZE_LIMIT_2MIB'
        | 'PREVIEW_LIMIT_3'
        | 'INVALID_INPUT'
        | 'EXPIRED'
        | 'SCOPE_CLOSED'
        | 'TX_ABORTED';
      message: string;
    };

/**
 * Atomic single-transaction compare-and-swap commit (`KIA-EDITOR-CAS-1`).
 * Only `tx.oncomplete` can resolve `COMMITTED` or `REPLAY_CURRENT`. Any unexpected `tx.onabort` resolves `TX_ABORTED`.
 */
export async function commitEditorBufferCas(params: CasCommitParams): Promise<CasCommitOutcome> {
  if (
    !params.actorId ||
    !params.importId ||
    !params.blockMapHash ||
    !isValidUuidV4(params.mutationId) ||
    !isValidUuidV4(params.expectedScopeEpoch)
  ) {
    return { status: 'REJECTED', reason: 'INVALID_INPUT', message: 'Thông số CAS hoặc scopeEpoch không hợp lệ.' };
  }
  if (getCasCleanupWarning()) {
    return {
      status: 'REJECTED',
      reason: 'SCOPE_CLOSED',
      message: 'Cần dọn dẹp bộ nhớ phiên cũ trước khi lưu cục bộ tiếp.',
    };
  }
  if (Date.parse(params.expiresAt) <= Date.now()) {
    return { status: 'REJECTED', reason: 'EXPIRED', message: 'Phiên xem trước đã hết hạn, không thể lưu bền vững.' };
  }

  // Prepare sanitized payload, bufferHash, and immutable requestHash OUTSIDE IndexedDB transaction
  const sanitizedPayload = stripSensitiveCasFields(params.nextPayload);
  const afterHash = await computeEditorBufferHash(sanitizedPayload);
  const sanitizedUndo = params.undoSnapshotBefore ? stripSensitiveCasFields(params.undoSnapshotBefore) : null;
  const requestHash = await computeCasMutationRequestHash({
    actorId: params.actorId,
    importId: params.importId,
    blockMapHash: params.blockMapHash,
    scopeEpoch: params.expectedScopeEpoch,
    kind: params.kind,
    mode: params.mode ?? null,
    targetKeys: params.targetKeys ?? [],
    operationId: params.operationId ?? null,
    resultHash: params.resultHash ?? null,
    expectedVersion: params.expectedVersion,
    expectedBufferHash: params.expectedBufferHash ?? null,
    afterHash,
  });

  // Pre-check candidate buffer payload lower bound before opening transaction
  const quickPayloadBytes = utf8ByteLength(JSON.stringify(sanitizedPayload));
  if (quickPayloadBytes > KIA_CAS_MAX_PREVIEW_BYTES) {
    return {
      status: 'REJECTED',
      reason: 'SIZE_LIMIT_2MIB',
      message: 'Kích thước bản nháp cục bộ vượt quá giới hạn tối đa 2 MiB cho mỗi tài liệu.',
    };
  }

  let db: IDBDatabase | null = null;
  try {
    db = await openCasDatabase(params.idbOverride);
    const bufferKey = buildBufferKey(params.actorId, params.importId, params.blockMapHash);

    return await new Promise<CasCommitOutcome>((resolve) => {
      // Strictly separated outcomes: commitOutcome ONLY checked in oncomplete; abortOutcome ONLY checked in onabort
      let pendingCommitOutcome: Extract<CasCommitOutcome, { status: 'COMMITTED' | 'REPLAY_CURRENT' }> | null = null;
      let explicitAbortOutcome: Extract<CasCommitOutcome, { status: 'CONFLICT' | 'REJECTED' }> | null = null;
      let settled = false;

      const finish = (res: CasCommitOutcome) => {
        if (settled) return;
        settled = true;
        resolve(res);
      };

      const tx = db!.transaction(['editorScopes', 'editorBuffers', 'editorMutations'], 'readwrite');
      const scopesStore = tx.objectStore('editorScopes');
      const buffersStore = tx.objectStore('editorBuffers');
      const mutationsStore = tx.objectStore('editorMutations');

      tx.oncomplete = () => {
        if (pendingCommitOutcome) {
          finish(pendingCommitOutcome);
        } else {
          finish({
            status: 'REJECTED',
            reason: 'STORAGE_UNAVAILABLE',
            message: 'Giao dịch lưu không có kết quả xác nhận.',
          });
        }
      };

      tx.onabort = () => {
        // NEVER treat tx.onabort as COMMITTED or REPLAY_CURRENT even if puts were queued before abort
        if (explicitAbortOutcome) {
          finish(explicitAbortOutcome);
          return;
        }
        const errName = tx.error?.name || '';
        if (errName === 'QuotaExceededError') {
          finish({
            status: 'REJECTED',
            reason: 'QUOTA_EXCEEDED',
            message: 'Bộ nhớ cục bộ trình duyệt đã đầy (QuotaExceededError). Thay đổi vẫn giữ trong bộ nhớ tạm.',
          });
        } else {
          finish({
            status: 'REJECTED',
            reason: 'TX_ABORTED',
            message: 'Giao dịch lưu cục bộ bị hủy bỏ và đã hoàn nguyên; thay đổi vẫn được giữ trong bộ nhớ.',
          });
        }
      };

      tx.onerror = () => {
        const errName = tx.error?.name || '';
        if (errName === 'QuotaExceededError') {
          explicitAbortOutcome = {
            status: 'REJECTED',
            reason: 'QUOTA_EXCEEDED',
            message: 'Bộ nhớ trình duyệt đã đầy (QuotaExceededError).',
          };
        }
      };

      const failAbort = (res: Extract<CasCommitOutcome, { status: 'CONFLICT' | 'REJECTED' }>) => {
        explicitAbortOutcome = res;
        pendingCommitOutcome = null;
        try {
          tx.abort();
        } catch {
          finish(res);
        }
      };

      const scopeReq = scopesStore.get(params.actorId);
      const bufReq = buffersStore.get(bufferKey);
      const actorBufsReq = buffersStore.index('byActor').getAll(IDBKeyRange.only(params.actorId));
      const mutationKey = buildMutationKey(bufferKey, params.expectedScopeEpoch, params.mutationId);
      const mutReq = mutationsStore.get(mutationKey);
      const priorMutsReq = mutationsStore.index('byBufferKey').getAll(IDBKeyRange.only(bufferKey));

      let doneCount = 0;
      let existingScope: EditorScopeRecord | undefined;
      let existingBuffer: EditorBufferRecord | undefined;
      let actorBuffers: EditorBufferRecord[] = [];
      let existingMutation: EditorMutationRecord | undefined;
      let priorMuts: EditorMutationRecord[] = [];

      const onPart = () => {
        doneCount += 1;
        if (doneCount < 5) return;

        // 1. Actor scope writable, cross-tab synchronous fence, & UUID epoch gate MUST precede everything
        if (
          (params.expectedFenceToken !== undefined &&
            getActorScopeFence(params.actorId) !== params.expectedFenceToken) ||
          !existingScope ||
          !existingScope.writable
        ) {
          failAbort({
            status: 'REJECTED',
            reason: 'SCOPE_CLOSED',
            message: 'Phiên lưu cục bộ đã bị đóng (đăng xuất hoặc chưa kích hoạt). Vui lòng xác thực lại để lưu.',
          });
          return;
        }
        if (existingScope.scopeEpoch !== params.expectedScopeEpoch) {
          failAbort({
            status: 'CONFLICT',
            conflict: {
              bufferKey,
              expectedScopeEpoch: params.expectedScopeEpoch,
              expectedVersion: params.expectedVersion,
              expectedBufferHash: params.expectedBufferHash,
              persistedBuffer: null,
              persistedScope: existingScope,
              unsavedLocalPayload: sanitizedPayload,
              scopeClosed: true,
            },
          });
          return;
        }

        // 2. Preview TTL gate inside transaction
        const nowMs = Date.now();
        if (Date.parse(params.expiresAt) <= nowMs || (existingBuffer && Date.parse(existingBuffer.expiresAt) <= nowMs)) {
          failAbort({
            status: 'REJECTED',
            reason: 'EXPIRED',
            message: 'Bản xem trước đã hết hạn, không thể lưu bền vững.',
          });
          return;
        }

        // 3. Mutation replay vs same-UUID conflict check (requires BOTH scopeEpoch & canonical requestHash match!)
        if (existingMutation) {
          if (
            existingMutation.scopeEpoch === existingScope.scopeEpoch &&
            existingMutation.requestHash === requestHash
          ) {
            pendingCommitOutcome = {
              status: 'REPLAY_CURRENT',
              scope: existingScope,
              buffer: existingBuffer || null,
              mutation: existingMutation,
            };
            return; // Zero writes; resolved cleanly ONLY on tx.oncomplete
          }

          failAbort({
            status: 'CONFLICT',
            conflict: {
              bufferKey,
              expectedScopeEpoch: params.expectedScopeEpoch,
              expectedVersion: params.expectedVersion,
              expectedBufferHash: params.expectedBufferHash,
              persistedBuffer: existingBuffer || null,
              persistedScope: existingScope,
              unsavedLocalPayload: sanitizedPayload,
              mutationConflict: true,
            },
          });
          return;
        }

        // 4. Prune naturally expired OTHER previews before checking 3-previews-per-actor cap
        let activeOtherPreviews = 0;
        for (const b of actorBuffers) {
          if (b.bufferKey === bufferKey) continue;
          if (Date.parse(b.expiresAt) <= nowMs || b.scopeEpoch !== existingScope.scopeEpoch) {
            buffersStore.delete(b.bufferKey);
          } else {
            activeOtherPreviews += 1;
          }
        }
        if (!existingBuffer && activeOtherPreviews >= KIA_CAS_MAX_PREVIEWS_PER_ACTOR) {
          failAbort({
            status: 'REJECTED',
            reason: 'PREVIEW_LIMIT_3',
            message: 'Đã đạt giới hạn lưu cục bộ tối đa 3 bản xem trước còn hạn cho tài khoản này. Có thể chuyển sang chế độ chỉ dùng trong bộ nhớ.',
          });
          return;
        }

        // 5. Compare-and-swap buffer version / instance / bufferHash check
        if (existingBuffer) {
          const scopeMatches = existingBuffer.scopeEpoch === existingScope.scopeEpoch;
          const versionMatches = existingBuffer.persistedVersion === params.expectedVersion;
          const hashMatches = existingBuffer.bufferHash === params.expectedBufferHash;
          const instanceMatches =
            params.expectedBufferInstance === null ||
            existingBuffer.bufferInstance === params.expectedBufferInstance;

          if (!scopeMatches || !versionMatches || !hashMatches || !instanceMatches) {
            failAbort({
              status: 'CONFLICT',
              conflict: {
                bufferKey,
                expectedScopeEpoch: params.expectedScopeEpoch,
                expectedVersion: params.expectedVersion,
                expectedBufferHash: params.expectedBufferHash,
                persistedBuffer: existingBuffer,
                persistedScope: existingScope,
                unsavedLocalPayload: sanitizedPayload,
              },
            });
            return;
          }
        } else if (params.expectedVersion !== 0 || !params.allowInitializeBufferIfAbsent) {
          failAbort({
            status: 'CONFLICT',
            conflict: {
              bufferKey,
              expectedScopeEpoch: params.expectedScopeEpoch,
              expectedVersion: params.expectedVersion,
              expectedBufferHash: params.expectedBufferHash,
              persistedBuffer: null,
              persistedScope: existingScope,
              unsavedLocalPayload: sanitizedPayload,
            },
          });
          return;
        }

        // 6. Prepare next records and check exact aggregate <= 2 MiB budget WITHOUT evicting prior ledger rows
        const nowIso = new Date().toISOString();
        const nextVersion = existingBuffer ? existingBuffer.persistedVersion + 1 : 1;
        if (!Number.isSafeInteger(nextVersion)) {
          failAbort({
            status: 'REJECTED',
            reason: 'INVALID_INPUT',
            message: 'Số phiên bản bản nháp vượt giới hạn an toàn.',
          });
          return;
        }

        const nextBufferInstance = existingBuffer ? existingBuffer.bufferInstance : generateCasUuid();

        const nextScope: EditorScopeRecord = {
          actorId: params.actorId,
          scopeEpoch: existingScope.scopeEpoch,
          writable: true,
          updatedAt: nowIso,
        };

        const nextMutation: EditorMutationRecord = {
          mutationKey,
          bufferKey,
          actorId: params.actorId,
          importId: params.importId,
          blockMapHash: params.blockMapHash,
          scopeEpoch: existingScope.scopeEpoch,
          bufferInstance: nextBufferInstance,
          mutationId: params.mutationId,
          requestHash,
          kind: params.kind,
          mode: params.mode,
          targetKeys: params.targetKeys,
          operationId: params.operationId ?? null,
          resultHash: params.resultHash ?? null,
          expectedVersion: existingBuffer ? existingBuffer.persistedVersion : 0,
          resultingVersion: nextVersion,
          beforeHash: existingBuffer?.bufferHash ?? null,
          afterHash,
          addedChunkKeys: params.addedChunkKeys ?? [],
          undoSnapshotBefore: sanitizedUndo,
          createdAt: nowIso,
        };

        const bufferSkeleton: EditorBufferRecord = {
          bufferKey,
          actorId: params.actorId,
          importId: params.importId,
          blockMapHash: params.blockMapHash,
          scopeEpoch: existingScope.scopeEpoch,
          bufferInstance: nextBufferInstance,
          persistedVersion: nextVersion,
          bufferHash: afterHash,
          payload: sanitizedPayload,
          byteSize: 0,
          expiresAt: params.expiresAt,
          updatedAt: nowIso,
        };
        const tentativeBufBytes = utf8ByteLength(JSON.stringify(bufferSkeleton));
        const nextBuffer: EditorBufferRecord = {
          ...bufferSkeleton,
          byteSize: tentativeBufBytes + String(tentativeBufBytes).length,
        };
        const nextBufferBytes = utf8ByteLength(JSON.stringify(nextBuffer));
        const nextMutationBytes = utf8ByteLength(JSON.stringify(nextMutation));
        const nextScopeBytes = utf8ByteLength(JSON.stringify(nextScope));

        const retainedLedgerBytes = priorMuts.reduce(
          (sum, m) => sum + utf8ByteLength(JSON.stringify(m)),
          0
        );

        const totalProjectedBytes =
          nextBufferBytes + retainedLedgerBytes + nextMutationBytes + nextScopeBytes;

        if (totalProjectedBytes > KIA_CAS_MAX_PREVIEW_BYTES) {
          failAbort({
            status: 'REJECTED',
            reason: 'SIZE_LIMIT_2MIB',
            message: 'Tổng dung lượng bản nháp và nhật ký thao tác vượt quá giới hạn tối đa 2 MiB cho mỗi tài liệu.',
          });
          return;
        }

        // 7. Enqueue atomic puts; durable COMMITTED is only resolved inside tx.oncomplete!
        scopesStore.put(nextScope);
        buffersStore.put(nextBuffer);
        mutationsStore.put(nextMutation);

        pendingCommitOutcome = {
          status: 'COMMITTED',
          scope: nextScope,
          buffer: nextBuffer,
          mutation: nextMutation,
        };
      };

      scopeReq.onsuccess = () => {
        existingScope = scopeReq.result as EditorScopeRecord | undefined;
        onPart();
      };
      bufReq.onsuccess = () => {
        existingBuffer = bufReq.result as EditorBufferRecord | undefined;
        onPart();
      };
      actorBufsReq.onsuccess = () => {
        actorBuffers = (actorBufsReq.result as EditorBufferRecord[]) || [];
        onPart();
      };
      mutReq.onsuccess = () => {
        existingMutation = mutReq.result as EditorMutationRecord | undefined;
        onPart();
      };
      priorMutsReq.onsuccess = () => {
        priorMuts = (priorMutsReq.result as EditorMutationRecord[]) || [];
        onPart();
      };
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('QuotaExceeded')) {
      return {
        status: 'REJECTED',
        reason: 'QUOTA_EXCEEDED',
        message: 'Bộ nhớ cục bộ trình duyệt đã đầy.',
      };
    }
    return {
      status: 'REJECTED',
      reason: 'STORAGE_UNAVAILABLE',
      message: 'Không thể mở kho lưu trữ trình duyệt (IndexedDB). Đang dùng chế độ chỉ trong bộ nhớ.',
    };
  } finally {
    db?.close();
  }
}

/**
 * Rotate UUID `scopeEpoch`, set `writable = false`, and purge actor persisted buffers/mutations and pending operations
 * on logout, auth invalidation, or actor switch. Returns cleanup outcome; sets visible cleanup warning on failure.
 */
export async function clearImportAiStorageForActor(
  actorId?: string | number | null,
  idbOverride?: IDBFactory | null
): Promise<{ ok: boolean; error?: string }> {
  const actorStr = actorId != null ? String(actorId) : null;
  // Synchronously rotate cross-tab localStorage scope fence BEFORE async IDB open so in-flight opt-in/apply checks abort immediately
  rotateActorScopeFence(actorStr);

  try {
    if (typeof sessionStorage !== 'undefined') {
      const toRemove: string[] = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (!k) continue;
        if (k.startsWith(PENDING_OP_STORAGE_PREFIX)) {
          if (!actorStr || k.startsWith(`${PENDING_OP_STORAGE_PREFIX}${actorStr}_`)) {
            toRemove.push(k);
          }
        } else if (k.startsWith(STORAGE_OPT_IN_PREFIX)) {
          if (!actorStr || k === `${STORAGE_OPT_IN_PREFIX}${actorStr}`) {
            toRemove.push(k);
          }
        }
      }
      toRemove.forEach(k => sessionStorage.removeItem(k));
    }
  } catch {
    // ignore sessionStorage exceptions
  }

  let db: IDBDatabase | null = null;
  try {
    db = await openCasDatabase(idbOverride);
    return await new Promise<{ ok: boolean; error?: string }>((resolve) => {
      let settled = false;
      const finish = (ok: boolean, error?: string) => {
        if (settled) return;
        settled = true;
        if (!ok) {
          setCasCleanupWarning(
            error || 'Không thể xóa hoàn toàn dữ liệu bản nháp cục bộ khi đăng xuất.'
          );
        } else {
          clearCasCleanupWarning();
        }
        resolve(ok ? { ok: true } : { ok: false, error });
      };

      const tx = db!.transaction(['editorScopes', 'editorBuffers', 'editorMutations'], 'readwrite');
      tx.oncomplete = () => finish(true);
      tx.onabort = () => finish(false, tx.error?.message || 'CLEANUP_ABORTED');
      tx.onerror = () => finish(false, tx.error?.message || 'CLEANUP_ERROR');

      const scopesStore = tx.objectStore('editorScopes');
      const buffersStore = tx.objectStore('editorBuffers');
      const mutationsStore = tx.objectStore('editorMutations');

      if (!actorStr) {
        const allScopesReq = scopesStore.getAll();
        allScopesReq.onsuccess = () => {
          const all = (allScopesReq.result as EditorScopeRecord[]) || [];
          for (const s of all) {
            scopesStore.put({
              actorId: s.actorId,
              scopeEpoch: generateCasUuid(),
              writable: false,
              updatedAt: new Date().toISOString(),
            });
          }
        };
        buffersStore.clear();
        mutationsStore.clear();
        return;
      }

      // Write closed tombstone on actor row so stale tabs holding old scopeEpoch cannot resurrect writes
      const closedScope: EditorScopeRecord = {
        actorId: actorStr,
        scopeEpoch: generateCasUuid(),
        writable: false,
        updatedAt: new Date().toISOString(),
      };
      scopesStore.put(closedScope);

      const bufReq = buffersStore.index('byActor').getAllKeys(IDBKeyRange.only(actorStr));
      bufReq.onsuccess = () => {
        for (const k of bufReq.result || []) buffersStore.delete(k);
      };

      const mutReq = mutationsStore.index('byActor').getAllKeys(IDBKeyRange.only(actorStr));
      mutReq.onsuccess = () => {
        for (const k of mutReq.result || []) mutationsStore.delete(k);
      };
    });
  } catch (err) {
    const error = err instanceof Error ? err.message : 'CLEANUP_FAILED';
    setCasCleanupWarning(
      'Không thể xóa dữ liệu bản nháp cục bộ khỏi trình duyệt khi đăng xuất; đã tạm khóa khôi phục tự động.'
    );
    return { ok: false, error };
  } finally {
    db?.close();
  }
}

export async function clearSinglePreviewBuffer(
  actorId: string,
  importId: string,
  blockMapHash: string,
  idbOverride?: IDBFactory | null
): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openCasDatabase(idbOverride);
    const bufferKey = buildBufferKey(actorId, importId, blockMapHash);
    await new Promise<void>((resolve) => {
      const tx = db!.transaction(['editorBuffers', 'editorMutations'], 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
      const buffersStore = tx.objectStore('editorBuffers');
      const mutationsStore = tx.objectStore('editorMutations');

      buffersStore.delete(bufferKey);
      const mReq = mutationsStore.index('byBufferKey').getAllKeys(IDBKeyRange.only(bufferKey));
      mReq.onsuccess = () => {
        for (const k of mReq.result || []) {
          mutationsStore.delete(k);
        }
      };
    });
  } catch {
    // ignore
  } finally {
    db?.close();
  }
}

export function savePendingOperationRecord(record: PendingOperationRecord): boolean {
  try {
    if (typeof sessionStorage === 'undefined') return false;
    const key = `${PENDING_OP_STORAGE_PREFIX}${record.actorId}_${record.importId}`;
    sessionStorage.setItem(key, JSON.stringify(stripSensitiveCasFields(record)));
    return true;
  } catch {
    return false;
  }
}

export function loadPendingOperationRecord(
  actorId: string,
  importId: string
): PendingOperationRecord | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const key = `${PENDING_OP_STORAGE_PREFIX}${actorId}_${importId}`;
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingOperationRecord;
    if (
      !parsed ||
      parsed.actorId !== actorId ||
      parsed.importId !== importId ||
      !isValidUuidV4(parsed.operationId) ||
      Date.parse(parsed.expiresAt) <= Date.now()
    ) {
      sessionStorage.removeItem(key);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingOperationRecord(actorId: string, importId: string): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.removeItem(`${PENDING_OP_STORAGE_PREFIX}${actorId}_${importId}`);
  } catch {
    // ignore
  }
}

export function getActorStoragePreference(actorId: string): 'PERSISTED' | 'MEMORY_ONLY' | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const val = sessionStorage.getItem(`${STORAGE_OPT_IN_PREFIX}${actorId}`);
    return val === 'PERSISTED' || val === 'MEMORY_ONLY' ? val : null;
  } catch {
    return null;
  }
}

export function setActorStoragePreference(
  actorId: string,
  mode: 'PERSISTED' | 'MEMORY_ONLY'
): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.setItem(`${STORAGE_OPT_IN_PREFIX}${actorId}`, mode);
  } catch {
    // ignore
  }
}
