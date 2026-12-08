import type { CareCommandEnvelope, CareCommandKind, CareTaskKind } from '../types/carePlan';
import type { CareAiAdmissionRequest } from '../types/careAiProposal';
import {
  daysBetweenIsoDates,
  isCanonicalDecimalInt,
  isValidIsoDate,
  todayHoChiMinhDate,
} from './carePlanDecimal';

export const MAX_COMMAND_BYTES = 262144;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA256_LOWER_REGEX = /^[0-9a-f]{64}$/;
const ALLOWED_AI_KINDS = new Set<CareTaskKind>([
  'FERTILIZE',
  'IRRIGATION_CHECK',
  'INSPECT',
  'OTHER',
]);

export function compareUnicodeScalars(a: string, b: string): number {
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const ca = a.codePointAt(i) ?? 0;
    const cb = b.codePointAt(j) ?? 0;
    if (ca !== cb) return ca < cb ? -1 : 1;
    i += ca > 0xffff ? 2 : 1;
    j += cb > 0xffff ? 2 : 1;
  }
  if (i < a.length) return 1;
  if (j < b.length) return -1;
  return 0;
}

export function countUnicodeScalars(value: string): number {
  let count = 0;
  for (let i = 0; i < value.length; ) {
    const cp = value.codePointAt(i);
    if (cp === undefined) break;
    count += 1;
    i += cp > 0xffff ? 2 : 1;
  }
  return count;
}

const COMMAND_PAYLOAD_KEYS: Record<CareCommandKind, readonly string[]> = {
  SET_PROFILE: [
    'expectedVersion',
    'treeCount',
    'variety',
    'plantingDate',
    'growthStage',
    'homogeneousConfirmed',
    'evidenceRefs',
  ],
  RECONCILE_CYCLE: [
    'expectedCycleVersion',
    'profileRevisionId',
    'startDate',
    'endDate',
    'effectiveApplications',
    'knownNoApplications',
    'reviewedHistoryEpoch',
  ],
  SAVE_DRAFT: [
    'planId',
    'expectedPlanVersion',
    'expectedCycleVersion',
    'profileRevisionId',
    'ruleRevisionId',
    'title',
    'windowStart',
    'windowEnd',
    'proposedTasks',
  ],
  ADOPT_AI_PROPOSAL: [
    'proposalId',
    'expectedProposalVersion',
    'resultHash',
    'contextHash',
    'expectedCycleVersion',
    'planId',
    'expectedPlanVersion',
  ],
  ACTIVATE_PLAN: [
    'planId',
    'expectedPlanVersion',
    'expectedCycleVersion',
    'draftHash',
    'reviewed',
  ],
  SUPERSEDE_PLAN: [
    'oldPlanId',
    'newDraftPlanId',
    'expectedOldVersion',
    'expectedNewVersion',
    'expectedCycleVersion',
    'draftHash',
    'reviewed',
  ],
  CANCEL_PLAN: ['planId', 'expectedPlanVersion', 'expectedCycleVersion', 'reason'],
  RESCHEDULE_TASK: [
    'taskId',
    'expectedTaskVersion',
    'expectedCycleVersion',
    'newScheduledDate',
    'reason',
  ],
  SKIP_TASK: ['taskId', 'expectedTaskVersion', 'expectedCycleVersion', 'reason'],
  COMPLETE_TASK: [
    'taskId',
    'expectedTaskVersion',
    'expectedCycleVersion',
    'performedAt',
    'actualTreeCount',
    'actualProducts',
    'note',
  ],
  CORRECT_EXECUTION: [
    'executionId',
    'expectedCycleVersion',
    'performedAt',
    'actualTreeCount',
    'actualProducts',
    'note',
    'reason',
  ],
  SET_REMINDER_PREFERENCE: ['expectedVersion', 'careReminders'],
};

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

export function createUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().toLowerCase();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function normalizeCareText(raw: string): string {
  return raw.trim().normalize('NFC');
}

export function validateCareText(value: unknown, field: string, maxLen: number): string {
  if (typeof value !== 'string') {
    throw new Error(`Invalid string for ${field}`);
  }
  if (
    value.length === 0 ||
    value.trim().length === 0 ||
    value !== value.trim() ||
    value.length > maxLen ||
    value !== value.normalize('NFC')
  ) {
    throw new Error(`Invalid NFC/trimmed text for ${field}`);
  }
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    const isIsoControl = code <= 0x1f || (code >= 0x7f && code <= 0x9f);
    if (isIsoControl || (code >= 0xdc00 && code <= 0xdfff)) {
      throw new Error(`Invalid control or unpaired surrogate in ${field}`);
    }
    if (code >= 0xd800 && code <= 0xdbff) {
      i += 1;
      if (i >= value.length) {
        throw new Error(`Unpaired high surrogate in ${field}`);
      }
      const next = value.charCodeAt(i);
      if (next < 0xdc00 || next > 0xdfff) {
        throw new Error(`Unpaired high surrogate in ${field}`);
      }
    }
  }
  return value;
}

export function assertExactKeys(obj: unknown, allowedKeys: readonly string[], label: string): void {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new Error(`Expected object for ${label}`);
  }
  const record = obj as Record<string, unknown>;
  const actualKeys = Object.keys(record);
  if (actualKeys.length !== allowedKeys.length) {
    throw new Error(`Exact keys mismatch for ${label}`);
  }
  for (const key of allowedKeys) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) {
      throw new Error(`Missing key ${key} in ${label}`);
    }
  }
}

export function assertValidScalars(node: unknown, depth = 0): void {
  if (depth > 24) {
    throw new Error('Maximum command depth exceeded');
  }
  if (node === null || typeof node === 'boolean') {
    return;
  }
  if (typeof node === 'string') {
    if (node.length > 2000) {
      throw new Error('String scalar exceeds 2000 characters');
    }
    return;
  }
  if (typeof node === 'number' || typeof node === 'bigint' || typeof node === 'undefined') {
    throw new Error('Numeric/undefined scalars are prohibited in CCP-1 commands; use decimal strings');
  }
  if (Array.isArray(node)) {
    if (node.length > 100) {
      throw new Error('Array exceeds 100 elements');
    }
    for (const item of node) {
      assertValidScalars(item, depth + 1);
    }
    return;
  }
  if (typeof node === 'object') {
    const entries = Object.entries(node as Record<string, unknown>);
    if (entries.length > 160) {
      throw new Error('Object exceeds 160 keys');
    }
    for (const [, val] of entries) {
      assertValidScalars(val, depth + 1);
    }
    return;
  }
  throw new Error('Unsupported value in CCP-1 command');
}

export function canonicalJson(node: unknown): string {
  if (node === null || typeof node === 'boolean' || typeof node === 'string') {
    return JSON.stringify(node);
  }
  if (Array.isArray(node)) {
    return `[${node.map((item) => canonicalJson(item)).join(',')}]`;
  }
  if (typeof node === 'object') {
    const record = node as Record<string, unknown>;
    const sortedKeys = Object.keys(record).sort(compareUnicodeScalars);
    const pairs = sortedKeys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`);
    return `{${pairs.join(',')}}`;
  }
  throw new Error('Unsupported type in canonicalJson');
}

export function canonicalCommandUtf8(command: CareCommandEnvelope): string {
  return `CCP-CANON-1\n${canonicalJson(command)}`;
}

export function canonicalAiRequestUtf8(request: CareAiAdmissionRequest): string {
  return `CCP-AI-REQUEST-1\n${canonicalJson(request)}`;
}

export function isValidSha256Hex(value: string): boolean {
  return SHA256_LOWER_REGEX.test(value);
}

// Pure-JS SHA-256 fallback only when crypto.subtle is unavailable (e.g. non-secure test origin)
function sha256HexFallback(bytes: Uint8Array): string {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }
  return Array.from(H, (v) => v.toString(16).padStart(8, '0')).join('');
}

export async function sha256HexUtf8(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      return sha256HexFallback(bytes);
    }
  }
  return sha256HexFallback(bytes);
}

export async function buildSignedCommand(
  kind: CareCommandKind,
  farmId: string,
  zoneId: string,
  payload: Record<string, unknown>,
  existingOperationId?: string
): Promise<{
  envelope: CareCommandEnvelope;
  canonicalUtf8: string;
  requestHash: string;
  bodyJson: string;
}> {
  if (!isCanonicalDecimalInt(farmId, false) || !isCanonicalDecimalInt(zoneId, false)) {
    throw new Error('Invalid farmId or zoneId decimal string');
  }
  const operationId = (existingOperationId ?? createUuidV4()).toLowerCase();
  if (!isValidUuid(operationId)) {
    throw new Error('Invalid operationId UUID');
  }
  assertExactKeys(payload, COMMAND_PAYLOAD_KEYS[kind], `${kind}.payload`);

  const envelope: CareCommandEnvelope = {
    protocol: 'CCP-1',
    operationId,
    farmId,
    zoneId,
    kind,
    payload,
  };
  assertValidScalars(envelope);
  const bodyJson = JSON.stringify(envelope);
  if (new TextEncoder().encode(bodyJson).length > MAX_COMMAND_BYTES) {
    throw new Error('Command payload exceeds MAX_COMMAND_BYTES');
  }
  const canonicalUtf8 = canonicalCommandUtf8(envelope);
  const requestHash = await sha256HexUtf8(canonicalUtf8);
  return { envelope, canonicalUtf8, requestHash, bodyJson };
}

export async function buildSignedAiAdmissionRequest(params: {
  farmId: string;
  zoneId: string;
  windowStart: string;
  windowEnd: string;
  objective: string;
  requestedKinds: CareTaskKind[];
  expectedProfileHash: string;
  expectedCycleVersion: string;
  todayIso?: string;
  existingOperationId?: string;
}): Promise<{
  request: CareAiAdmissionRequest;
  canonicalUtf8: string;
  requestHash: string;
  bodyJson: string;
}> {
  const {
    farmId,
    zoneId,
    windowStart,
    windowEnd,
    objective,
    requestedKinds,
    expectedProfileHash,
    expectedCycleVersion,
    todayIso = todayHoChiMinhDate(),
    existingOperationId,
  } = params;

  if (!isCanonicalDecimalInt(farmId, false) || !isCanonicalDecimalInt(zoneId, false)) {
    throw new Error('Invalid farmId or zoneId decimal string');
  }
  if (!isCanonicalDecimalInt(expectedCycleVersion, false)) {
    throw new Error('Invalid expectedCycleVersion decimal string');
  }
  if (!isValidSha256Hex(expectedProfileHash)) {
    throw new Error('Invalid expectedProfileHash');
  }
  const operationId = (existingOperationId ?? createUuidV4()).toLowerCase();
  if (!isValidUuid(operationId)) {
    throw new Error('Invalid operationId UUID');
  }
  if (!isValidIsoDate(windowStart) || !isValidIsoDate(windowEnd)) {
    throw new Error('Invalid windowStart or windowEnd');
  }
  if (windowStart < todayIso) {
    throw new Error('windowStart cannot be in the past');
  }
  const spanDays = daysBetweenIsoDates(windowStart, windowEnd);
  if (!Number.isInteger(spanDays) || spanDays < 0 || spanDays >= 30) {
    throw new Error('Date window must be 1 to 30 days inclusive');
  }

  const normalizedObjective = normalizeCareText(objective);
  // Check ISO controls/unpaired surrogates using validateCareText, allowing up to UTF-16 ceiling first then exact scalar count <= 1000
  validateCareText(normalizedObjective, 'objective', 2000);
  const scalarCount = countUnicodeScalars(normalizedObjective);
  if (scalarCount === 0 || scalarCount > 1000) {
    throw new Error('Objective must be 1 to 1000 Unicode scalar values');
  }

  if (!Array.isArray(requestedKinds) || requestedKinds.length === 0 || requestedKinds.length > 4) {
    throw new Error('requestedKinds must contain 1 to 4 entries');
  }
  const seenKinds = new Set<CareTaskKind>();
  const orderedKinds: CareTaskKind[] = [];
  for (const k of requestedKinds) {
    if (!ALLOWED_AI_KINDS.has(k) || seenKinds.has(k)) {
      throw new Error('requestedKinds must contain unique valid task kinds');
    }
    seenKinds.add(k);
    orderedKinds.push(k);
  }

  const request: CareAiAdmissionRequest = {
    schemaVersion: 'CCP-AI-1',
    operationId,
    farmId,
    zoneId,
    windowStart,
    windowEnd,
    objective: normalizedObjective,
    requestedKinds: orderedKinds,
    expectedProfileHash,
    expectedCycleVersion,
  };
  assertExactKeys(
    request,
    [
      'schemaVersion',
      'operationId',
      'farmId',
      'zoneId',
      'windowStart',
      'windowEnd',
      'objective',
      'requestedKinds',
      'expectedProfileHash',
      'expectedCycleVersion',
    ],
    'CCP-AI-1.request'
  );
  assertValidScalars(request);
  const bodyJson = JSON.stringify(request);
  if (new TextEncoder().encode(bodyJson).length > MAX_COMMAND_BYTES) {
    throw new Error('AI admission payload exceeds MAX_COMMAND_BYTES');
  }
  const canonicalUtf8 = canonicalAiRequestUtf8(request);
  const requestHash = await sha256HexUtf8(canonicalUtf8);
  return { request, canonicalUtf8, requestHash, bodyJson };
}
