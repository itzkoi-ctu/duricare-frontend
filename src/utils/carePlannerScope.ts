import { isAxiosError } from 'axios';
import type { Farm } from '../types/farm';
import type { Zone } from '../types/zone';
import { parsePositiveFarmId } from './zoneRoutes';

export type CareScopeErrorKind =
  | 'unauthorized'
  | 'forbidden'
  | 'timeout'
  | 'malformed'
  | 'server';

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

/** Only ADMIN and OWNER may load care planning scopes inside the inline planner. */
export function isCarePlannerRole(role: unknown): role is 'ADMIN' | 'OWNER' {
  return role === 'ADMIN' || role === 'OWNER';
}

/** Resolves a validated positive farm ID from an authenticated OWNER session. */
export function resolveOwnerFarmId(
  user: { role?: unknown; farmId?: unknown } | null | undefined
): string | null {
  if (!user || user.role !== 'OWNER') return null;
  const parsed = parsePositiveFarmId(user.farmId as string | number | null | undefined);
  return parsed !== null ? String(parsed) : null;
}

/**
 * Primitive identity key capturing actor, role, and owner farm ID so token/session
 * refreshes that emit a new user object reference with unchanged scope do not
 * trigger reload/reset loops.
 */
export function buildCarePlannerActorScopeKey(
  user: { id?: unknown; role?: unknown; farmId?: unknown } | null | undefined
): string | null {
  if (!user || (typeof user.id !== 'string' && typeof user.id !== 'number')) return null;
  const rawId = String(user.id).trim();
  if (!rawId || !isCarePlannerRole(user.role)) return null;
  const ownerScope = user.role === 'OWNER' ? resolveOwnerFarmId(user) ?? 'invalid' : '';
  return `${rawId}:${user.role}:${ownerScope}`;
}

/** Validates GET /api/farms response structure; returns null for non-arrays or malformed items. */
export function parseCarePlannerFarmList(raw: unknown): Farm[] | null {
  if (!Array.isArray(raw)) return null;
  for (const item of raw) {
    if (!isRecord(item)) return null;
    if (parsePositiveFarmId(item.id as string | number | null | undefined) === null) return null;
    if (typeof item.name !== 'string') return null;
  }
  return raw as Farm[];
}

/** Validates GET /api/zones response structure; returns null for non-arrays or malformed items. */
export function parseCarePlannerZoneList(raw: unknown): Zone[] | null {
  if (!Array.isArray(raw)) return null;
  for (const item of raw) {
    if (!isRecord(item)) return null;
    if (parsePositiveFarmId(item.id as string | number | null | undefined) === null) return null;
    if (typeof item.code !== 'string' || item.code.trim().length === 0) return null;
    if (
      item.farmId !== null &&
      item.farmId !== undefined &&
      parsePositiveFarmId(item.farmId as string | number | null | undefined) === null
    ) {
      return null;
    }
  }
  return raw as Zone[];
}

/** Filters zones strictly to those belonging to the authorized farmId. */
export function filterZonesForFarm(zones: Zone[], farmId: string | null): Zone[] {
  const expectedFarmId = parsePositiveFarmId(farmId);
  if (expectedFarmId === null) return [];
  return zones.filter((zone) => parsePositiveFarmId(zone.farmId) === expectedFarmId);
}

/** Maps scope-load errors cleanly while preserving 401, 403, timeout, and generic server causes. */
export function classifyCareScopeFetchError(
  err: unknown,
  isOwner: boolean
): { kind: CareScopeErrorKind; messageKey: string } {
  const axiosErr = isAxiosError(err) ? err : null;
  const status =
    axiosErr?.response?.status ??
    (isRecord(err) && isRecord(err.response) && typeof err.response.status === 'number'
      ? err.response.status
      : null);
  const code =
    axiosErr?.code ?? (isRecord(err) && typeof err.code === 'string' ? err.code : null);

  if (status === 401) {
    return {
      kind: 'unauthorized',
      messageKey:
        'Phiên đăng nhập đã hết hạn hoặc không hợp lệ (401). Vui lòng đăng nhập lại trước khi mở lập lịch.',
    };
  }
  if (status === 403) {
    return {
      kind: 'forbidden',
      messageKey:
        'Tài khoản hiện tại không có quyền đọc danh sách phạm vi cần thiết (403).',
    };
  }
  if (
    code === 'ECONNABORTED' ||
    code === 'ERR_NETWORK' ||
    (axiosErr !== null && !axiosErr.response)
  ) {
    return {
      kind: 'timeout',
      messageKey:
        'Kết nối bị gián đoạn hoặc quá thời gian khi tải danh sách phạm vi.',
    };
  }
  return {
    kind: 'server',
    messageKey: isOwner
      ? 'Không thể tải danh sách khu vực của nông trại hiện hành.'
      : 'Không thể tải danh sách nông trại và khu vực hiện hành.',
  };
}
