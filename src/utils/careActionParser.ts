import type { CareAction } from '../types/agent';

const VALID_SCHEMA_VERSION = 'CHAT-CARE-1';
const VALID_KIND = 'OPEN_CARE_PLANNER';
const REQUIRED_KEYS = ['schemaVersion', 'kind', 'windowDays'] as const;

export function parseSingleCareAction(raw: unknown): CareAction | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const keys = Object.keys(obj);
  if (keys.length !== REQUIRED_KEYS.length) {
    return null;
  }
  for (const key of REQUIRED_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) {
      return null;
    }
  }
  if (obj.schemaVersion !== VALID_SCHEMA_VERSION) {
    return null;
  }
  if (obj.kind !== VALID_KIND) {
    return null;
  }
  const { windowDays } = obj;
  if (
    windowDays !== null &&
    (typeof windowDays !== 'number' ||
      !Number.isInteger(windowDays) ||
      windowDays < 1 ||
      windowDays > 30)
  ) {
    return null;
  }
  return {
    schemaVersion: VALID_SCHEMA_VERSION,
    kind: VALID_KIND,
    windowDays,
  };
}

/**
 * Validates optional additive `careActions` payloads from `/agent/ask` and history reads.
 * Missing field on older backends, malformed structures, unknown versions/kinds, extra keys,
 * or >1 items degrade cleanly to `[]` without affecting normal answer/citations rendering.
 */
export function parseCareActions(raw: unknown): CareAction[] {
  if (!Array.isArray(raw) || raw.length !== 1) {
    return [];
  }
  const valid = parseSingleCareAction(raw[0]);
  return valid ? [valid] : [];
}
