import client from './client';
import type {
  ConfirmLinkRequest,
  DisconnectTelegramRequest,
  IntentState,
  LinkCreated,
  SubscriptionsPage,
  SubscriptionView,
  TelegramState,
  UpdateZoneSubscriptionRequest,
} from '../types/notification';
import {
  isCanonicalPositiveDecimal,
  isCanonicalVersion,
  isValidUuid,
  parseIntentState,
  parseLinkCreated,
  parseSubscriptionsPage,
  parseSubscriptionView,
  parseTelegramState,
} from '../utils/notificationValidation';

const SUBSCRIPTION_PAGE_LIMIT = 100;
const MAX_SUBSCRIPTION_DRAIN_PAGES = 200;

export async function getTelegramStatus(signal?: AbortSignal): Promise<TelegramState> {
  const response = await client.get<unknown>('/notifications/telegram', { signal });
  return parseTelegramState(response.data);
}

/** Exact {} body is required by backend NotificationInput.exact (zero extra keys allowed). */
export async function createTelegramLinkIntent(signal?: AbortSignal): Promise<LinkCreated> {
  const response = await client.post<unknown>('/notifications/telegram/link-intents', {}, { signal });
  return parseLinkCreated(response.data);
}

export async function getTelegramLinkIntent(
  intentId: string,
  signal?: AbortSignal
): Promise<IntentState> {
  if (!isValidUuid(intentId)) {
    throw new Error('Invalid intentId');
  }
  const response = await client.get<unknown>(
    `/notifications/telegram/link-intents/${encodeURIComponent(intentId)}`,
    { signal }
  );
  return parseIntentState(response.data);
}

export async function confirmTelegramLinkIntent(
  intentId: string,
  request: ConfirmLinkRequest,
  signal?: AbortSignal
): Promise<TelegramState> {
  if (!isValidUuid(intentId)) {
    throw new Error('Invalid intentId');
  }
  if (
    !isCanonicalVersion(request.expectedVersion) ||
    !isCanonicalVersion(request.expectedBindingVersion)
  ) {
    throw new Error('Invalid link confirmation version');
  }
  const response = await client.post<unknown>(
    `/notifications/telegram/link-intents/${encodeURIComponent(intentId)}/confirm`,
    {
      expectedVersion: request.expectedVersion,
      expectedBindingVersion: request.expectedBindingVersion,
    },
    { signal }
  );
  return parseTelegramState(response.data);
}

export async function disconnectTelegram(
  request: DisconnectTelegramRequest,
  signal?: AbortSignal
): Promise<TelegramState> {
  if (!isCanonicalVersion(request.expectedBindingVersion)) {
    throw new Error('Invalid expectedBindingVersion');
  }
  const response = await client.post<unknown>(
    '/notifications/telegram/disconnect',
    { expectedBindingVersion: request.expectedBindingVersion },
    { signal }
  );
  return parseTelegramState(response.data);
}

export async function getSubscriptionsPage(
  params: { farmId?: string | null; afterZoneId?: string; limit?: number },
  signal?: AbortSignal
): Promise<SubscriptionsPage> {
  const query: Record<string, string | number> = {
    afterZoneId: params.afterZoneId ?? '0',
    limit: params.limit ?? SUBSCRIPTION_PAGE_LIMIT,
  };
  if (params.farmId != null) {
    if (!isCanonicalPositiveDecimal(params.farmId)) {
      throw new Error('Invalid farmId');
    }
    query.farmId = params.farmId;
  }
  const response = await client.get<unknown>('/notifications/subscriptions', {
    params: query,
    signal,
  });
  return parseSubscriptionsPage(response.data);
}

/**
 * Drain every keyset page for the active scope before treating absent Zones as unsubscribed (version "0").
 * Stops and throws on incomplete/looping cursors so remaining zones are never mistakenly defaulted to saved=false.
 */
export async function drainAllSubscriptions(
  farmId?: string | null,
  signal?: AbortSignal
): Promise<Map<string, SubscriptionView>> {
  const byZoneId = new Map<string, SubscriptionView>();
  const seenCursors = new Set<string>(['0']);
  let afterZoneId = '0';
  let pageCount = 0;

  while (pageCount < MAX_SUBSCRIPTION_DRAIN_PAGES) {
    const page = await getSubscriptionsPage(
      { farmId, afterZoneId, limit: SUBSCRIPTION_PAGE_LIMIT },
      signal
    );
    for (const item of page.items) {
      byZoneId.set(item.zoneId, item);
    }
    pageCount += 1;
    if (!page.nextAfterZoneId) {
      return byZoneId;
    }
    if (seenCursors.has(page.nextAfterZoneId)) {
      throw new Error('Non-advancing subscription cursor');
    }
    seenCursors.add(page.nextAfterZoneId);
    afterZoneId = page.nextAfterZoneId;
  }

  throw new Error('Exceeded max subscription drain pages');
}

export async function putZoneSubscription(
  zoneId: string,
  request: UpdateZoneSubscriptionRequest,
  signal?: AbortSignal
): Promise<SubscriptionView> {
  if (!isCanonicalPositiveDecimal(zoneId)) {
    throw new Error('Invalid zoneId');
  }
  if (
    !isCanonicalVersion(request.expectedVersion) ||
    typeof request.hardAlerts !== 'boolean' ||
    typeof request.agenticAlerts !== 'boolean'
  ) {
    throw new Error('Invalid zone subscription payload');
  }
  const response = await client.put<unknown>(
    `/notifications/zones/${encodeURIComponent(zoneId)}/subscription`,
    {
      expectedVersion: request.expectedVersion,
      hardAlerts: request.hardAlerts,
      agenticAlerts: request.agenticAlerts,
    },
    { signal }
  );
  return parseSubscriptionView(response.data);
}
