import type { Zone } from '../types/zone';

/**
 * Parses a positive safe integer farm ID from route params or entity fields.
 * Rejects malformed, negative, zero, or float values.
 */
export function parsePositiveFarmId(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Builds `/zones/:zoneCode` route preserving positive `farmId` query scope when present.
 */
export function buildZoneDetailPath(
  zoneCode: string,
  farmId?: string | number | null
): string {
  const base = `/zones/${encodeURIComponent(zoneCode)}`;
  const validFarmId = parsePositiveFarmId(farmId);
  return validFarmId !== null ? `${base}?farmId=${validFarmId}` : base;
}

/**
 * Builds `/alerts` route preserving zone filter and positive `farmId` query scope.
 */
export function buildAlertsPath(options?: {
  zoneCode?: string | null;
  farmId?: string | number | null;
  zoneParamKey?: 'zone' | 'zoneCode';
}): string {
  const params = new URLSearchParams();
  if (options?.zoneCode) {
    params.set(options.zoneParamKey ?? 'zoneCode', options.zoneCode);
  }
  const validFarmId = parsePositiveFarmId(options?.farmId);
  if (validFarmId !== null) {
    params.set('farmId', String(validFarmId));
  }
  const qs = params.toString();
  return qs ? `/alerts?${qs}` : '/alerts';
}

/**
 * Builds `/agent` route preserving `zoneCode`, positive `farmId`, and optional `conversationId`.
 */
export function buildAgentPath(options?: {
  zoneCode?: string | null;
  farmId?: string | number | null;
  conversationId?: string | null;
}): string {
  const params = new URLSearchParams();
  if (options?.zoneCode) {
    params.set('zoneCode', options.zoneCode);
  }
  const validFarmId = parsePositiveFarmId(options?.farmId);
  if (validFarmId !== null) {
    params.set('farmId', String(validFarmId));
  }
  if (options?.conversationId) {
    params.set('conversationId', options.conversationId);
  }
  const qs = params.toString();
  return qs ? `/agent?${qs}` : '/agent';
}

export type ZoneResolution =
  | { kind: 'OK'; zone: Zone }
  | { kind: 'FARM_MISMATCH'; zone: Zone; requestedFarmId: number; actualFarmId: number | null }
  | { kind: 'NOT_FOUND' };

/**
 * Resolves a zone by code and strictly validates an explicitly requested `farmId` when present.
 * Never silently discards a conflicting URL `farmId`.
 */
export function resolveZoneByCodeAndFarm(
  zones: Zone[],
  zoneCode: string,
  requestedFarmId: number | null
): ZoneResolution {
  const matches = zones.filter(z => z.code === zoneCode);
  if (matches.length === 0) {
    return { kind: 'NOT_FOUND' };
  }
  if (requestedFarmId === null) {
    return { kind: 'OK', zone: matches[0] };
  }
  const exact = matches.find(z => parsePositiveFarmId(z.farmId) === requestedFarmId);
  if (exact) {
    return { kind: 'OK', zone: exact };
  }
  const first = matches[0];
  return {
    kind: 'FARM_MISMATCH',
    zone: first,
    requestedFarmId,
    actualFarmId: parsePositiveFarmId(first.farmId),
  };
}
