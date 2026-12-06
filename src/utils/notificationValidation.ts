import axios from 'axios';
import type {
  ClassifiedNotificationError,
  IntentState,
  LinkCreated,
  NotificationErrorCode,
  NotificationErrorEnvelope,
  SubscriptionsPage,
  SubscriptionView,
  TelegramBindingStatus,
  TelegramState,
  LinkIntentStatus,
} from '../types/notification';

export const PUBLIC_TELEGRAM_BOT_URL = 'https://t.me/duricare_notify_bot';

const POSITIVE_DECIMAL_RE = /^[1-9][0-9]{0,18}$/;
const VERSION_DECIMAL_RE = /^(0|[1-9][0-9]{0,18})$/;
const MAX_SIGNED_BIGINT = 9223372036854775807n;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const INTENT_STORAGE_PREFIX = 'duricare_nf_intent_v1_';

const TELEGRAM_STATUSES = new Set<TelegramBindingStatus>([
  'UNLINKED',
  'PENDING',
  'ACTIVE',
  'BLOCKED',
  'RELINK_REQUIRED',
]);

const INTENT_STATUSES = new Set<LinkIntentStatus>([
  'ISSUED',
  'CANDIDATE',
  'CONFIRMED',
  'EXPIRED',
  'REVOKED',
]);

const NOTIFICATION_CODES = new Set<NotificationErrorCode>([
  'NF_VALIDATION',
  'NF_NOT_FOUND',
  'NF_VERSION_CONFLICT',
  'NF_LINK_CONFLICT',
  'NF_LINK_EXPIRED',
  'NF_LINK_REQUIRED',
  'NF_DISABLED',
  'NF_SCHEMA_NOT_READY',
  'NF_STORE_UNAVAILABLE',
]);

export function isCanonicalPositiveDecimal(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    POSITIVE_DECIMAL_RE.test(value) &&
    BigInt(value) <= MAX_SIGNED_BIGINT
  );
}

export function isCanonicalVersion(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    VERSION_DECIMAL_RE.test(value) &&
    BigInt(value) <= MAX_SIGNED_BIGINT
  );
}

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

/** Fail closed for unsafe integers (> MAX_SAFE_INTEGER) before converting Zone/Farm IDs to decimal strings. */
export function toSafePositiveDecimalId(value: unknown): string | null {
  if (typeof value === 'string') {
    return isCanonicalPositiveDecimal(value) ? value : null;
  }
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value <= 0) {
      return null;
    }
    const text = String(value);
    return isCanonicalPositiveDecimal(text) ? text : null;
  }
  return null;
}

export function isSafeTelegramDeepLink(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string' || !rawUrl.startsWith('https://t.me/')) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname === 't.me' && parsed.pathname.length > 1;
  } catch {
    return false;
  }
}

export function parseTelegramState(raw: unknown): TelegramState {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid TelegramState response');
  }
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.status !== 'string' ||
    !TELEGRAM_STATUSES.has(obj.status as TelegramBindingStatus) ||
    !isCanonicalVersion(obj.bindingVersion)
  ) {
    throw new Error('Invalid TelegramState payload');
  }
  const maskedTelegramLabel =
    obj.maskedTelegramLabel === null || typeof obj.maskedTelegramLabel === 'string'
      ? obj.maskedTelegramLabel
      : null;
  return {
    status: obj.status as TelegramBindingStatus,
    bindingVersion: obj.bindingVersion,
    maskedTelegramLabel,
  };
}

export function parseLinkCreated(raw: unknown): LinkCreated {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid LinkCreated response');
  }
  const obj = raw as Record<string, unknown>;
  if (
    !isValidUuid(obj.intentId) ||
    !isCanonicalVersion(obj.version) ||
    typeof obj.expiresAt !== 'string' ||
    !isSafeTelegramDeepLink(obj.deepLink)
  ) {
    throw new Error('Invalid LinkCreated payload');
  }
  return {
    intentId: obj.intentId,
    version: obj.version,
    expiresAt: obj.expiresAt,
    deepLink: obj.deepLink,
  };
}

export function parseIntentState(raw: unknown): IntentState {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid IntentState response');
  }
  const obj = raw as Record<string, unknown>;
  if (
    !isValidUuid(obj.intentId) ||
    typeof obj.status !== 'string' ||
    !INTENT_STATUSES.has(obj.status as LinkIntentStatus) ||
    !isCanonicalVersion(obj.version) ||
    !isCanonicalVersion(obj.expectedBindingVersion) ||
    typeof obj.expiresAt !== 'string'
  ) {
    throw new Error('Invalid IntentState payload');
  }
  const maskedTelegramLabel =
    obj.maskedTelegramLabel === null || typeof obj.maskedTelegramLabel === 'string'
      ? obj.maskedTelegramLabel
      : null;
  return {
    intentId: obj.intentId,
    status: obj.status as LinkIntentStatus,
    version: obj.version,
    expectedBindingVersion: obj.expectedBindingVersion,
    expiresAt: obj.expiresAt,
    maskedTelegramLabel,
  };
}

export function parseSubscriptionView(raw: unknown): SubscriptionView {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid SubscriptionView response');
  }
  const obj = raw as Record<string, unknown>;
  if (
    !isCanonicalPositiveDecimal(obj.zoneId) ||
    typeof obj.zoneCode !== 'string' ||
    !isCanonicalPositiveDecimal(obj.farmId) ||
    typeof obj.hardAlerts !== 'boolean' ||
    typeof obj.agenticAlerts !== 'boolean' ||
    !isCanonicalVersion(obj.version)
  ) {
    throw new Error('Invalid SubscriptionView payload');
  }
  return {
    zoneId: obj.zoneId,
    zoneCode: obj.zoneCode,
    farmId: obj.farmId,
    hardAlerts: obj.hardAlerts,
    agenticAlerts: obj.agenticAlerts,
    version: obj.version,
  };
}

export function parseSubscriptionsPage(raw: unknown): SubscriptionsPage {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid SubscriptionsPage response');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.items)) {
    throw new Error('Invalid SubscriptionsPage items');
  }
  const nextAfterZoneId =
    obj.nextAfterZoneId === null || obj.nextAfterZoneId === undefined
      ? null
      : isCanonicalPositiveDecimal(obj.nextAfterZoneId)
        ? obj.nextAfterZoneId
        : (() => {
            throw new Error('Invalid SubscriptionsPage nextAfterZoneId');
          })();

  return {
    items: obj.items.map(parseSubscriptionView),
    nextAfterZoneId,
  };
}

export function isCanceledError(error: unknown): boolean {
  if (axios.isCancel(error)) return true;
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return (error as { code?: unknown }).code === 'ERR_CANCELED';
  }
  return false;
}

export function classifyNotificationError(error: unknown): ClassifiedNotificationError {
  if (isCanceledError(error)) {
    return { kind: 'canceled', status: null, code: null };
  }

  if (axios.isAxiosError(error)) {
    const status = typeof error.response?.status === 'number' ? error.response.status : null;
    const data = error.response?.data as Partial<NotificationErrorEnvelope> | undefined;
    const rawCode = data && typeof data.code === 'string' && NOTIFICATION_CODES.has(data.code as NotificationErrorCode)
      ? (data.code as NotificationErrorCode)
      : null;

    if (status === 401) return { kind: 'unauthorized', status, code: rawCode };
    if (status === 403) return { kind: 'forbidden', status, code: rawCode };

    if (rawCode === 'NF_DISABLED') return { kind: 'disabled', status, code: rawCode };
    if (rawCode === 'NF_SCHEMA_NOT_READY') return { kind: 'not_ready', status, code: rawCode };
    if (rawCode === 'NF_VERSION_CONFLICT') return { kind: 'version_conflict', status, code: rawCode };
    if (rawCode === 'NF_LINK_CONFLICT') return { kind: 'link_conflict', status, code: rawCode };
    if (rawCode === 'NF_LINK_EXPIRED') return { kind: 'link_expired', status, code: rawCode };
    if (rawCode === 'NF_LINK_REQUIRED') return { kind: 'link_required', status, code: rawCode };
    if (rawCode === 'NF_NOT_FOUND') return { kind: 'not_found', status, code: rawCode };
    if (rawCode === 'NF_VALIDATION') return { kind: 'validation', status, code: rawCode };
    if (rawCode === 'NF_STORE_UNAVAILABLE') return { kind: 'unavailable', status, code: rawCode };

    if (status === 410) return { kind: 'gone', status, code: rawCode };
    if (status === 409) return { kind: 'version_conflict', status, code: rawCode };
    if (status === 404) return { kind: 'not_found', status, code: rawCode };
    if (status === 400 || status === 422) return { kind: 'validation', status, code: rawCode };

    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT' || status === 408 || status === 504) {
      return { kind: 'timeout', status, code: rawCode };
    }
    if (status !== null && status >= 500) {
      return { kind: 'unavailable', status, code: rawCode };
    }
    if (!error.response) {
      return { kind: 'network', status: null, code: null };
    }
    return { kind: 'unknown', status, code: rawCode };
  }

  return { kind: 'unknown', status: null, code: null };
}

/** Transient session recovery stores ONLY actor-scoped intentId UUID; NEVER store deepLink or tokens. */
export function savePendingIntentId(actorId: number | string | null | undefined, intentId: string): void {
  const safeActor = toSafePositiveDecimalId(actorId);
  if (!safeActor || !isValidUuid(intentId)) return;
  try {
    sessionStorage.setItem(`${INTENT_STORAGE_PREFIX}${safeActor}`, intentId);
  } catch {
    /* ignore storage quota/privacy mode errors */
  }
}

export function loadPendingIntentId(actorId: number | string | null | undefined): string | null {
  const safeActor = toSafePositiveDecimalId(actorId);
  if (!safeActor) return null;
  try {
    const raw = sessionStorage.getItem(`${INTENT_STORAGE_PREFIX}${safeActor}`);
    return isValidUuid(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function clearNotificationIntentStorageForActor(actorId?: number | string | null): void {
  try {
    if (actorId !== undefined && actorId !== null) {
      const safeActor = toSafePositiveDecimalId(actorId);
      if (safeActor) {
        sessionStorage.removeItem(`${INTENT_STORAGE_PREFIX}${safeActor}`);
      }
      return;
    }
    const toRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i);
      if (key && key.startsWith(INTENT_STORAGE_PREFIX)) {
        toRemove.push(key);
      }
    }
    for (const key of toRemove) {
      sessionStorage.removeItem(key);
    }
  } catch {
    /* ignore storage errors */
  }
}

/** Format ISO timestamp into local HH:MM string for non-technical users. */
export function formatIntentExpiryTime(expiresAtIso: string, locale: string): string {
  const ms = Date.parse(expiresAtIso);
  if (!Number.isFinite(ms)) return '--:--';
  try {
    return new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(ms));
  } catch {
    const d = new Date(ms);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
}
