/** Backend wire contracts for FE-NOTIFICATION-ZONE-001 (PR #65 NotificationController) */

export type TelegramBindingStatus =
  | 'UNLINKED'
  | 'PENDING'
  | 'ACTIVE'
  | 'BLOCKED'
  | 'RELINK_REQUIRED';

export type LinkIntentStatus =
  | 'ISSUED'
  | 'CANDIDATE'
  | 'CONFIRMED'
  | 'EXPIRED'
  | 'REVOKED';

export interface TelegramState {
  status: TelegramBindingStatus;
  bindingVersion: string;
  maskedTelegramLabel: string | null;
}

export interface LinkCreated {
  intentId: string;
  version: string;
  expiresAt: string;
  deepLink: string;
}

export interface IntentState {
  intentId: string;
  status: LinkIntentStatus;
  version: string;
  expectedBindingVersion: string;
  expiresAt: string;
  maskedTelegramLabel: string | null;
}

export interface ConfirmLinkRequest {
  expectedVersion: string;
  expectedBindingVersion: string;
}

export interface DisconnectTelegramRequest {
  expectedBindingVersion: string;
}

export interface SubscriptionView {
  zoneId: string;
  zoneCode: string;
  farmId: string;
  hardAlerts: boolean;
  agenticAlerts: boolean;
  version: string;
}

export interface SubscriptionsPage {
  items: SubscriptionView[];
  nextAfterZoneId: string | null;
}

export interface UpdateZoneSubscriptionRequest {
  expectedVersion: string;
  hardAlerts: boolean;
  agenticAlerts: boolean;
}

export type NotificationErrorCode =
  | 'NF_VALIDATION'
  | 'NF_NOT_FOUND'
  | 'NF_VERSION_CONFLICT'
  | 'NF_LINK_CONFLICT'
  | 'NF_LINK_EXPIRED'
  | 'NF_LINK_REQUIRED'
  | 'NF_DISABLED'
  | 'NF_SCHEMA_NOT_READY'
  | 'NF_STORE_UNAVAILABLE';

export interface NotificationFieldError {
  field: string;
  code: string;
}

export interface NotificationErrorEnvelope {
  error: string;
  code: NotificationErrorCode;
  fieldErrors: NotificationFieldError[];
}

export type NotificationErrorKind =
  | 'unauthorized'
  | 'forbidden'
  | 'disabled'
  | 'not_ready'
  | 'gone'
  | 'version_conflict'
  | 'link_conflict'
  | 'link_expired'
  | 'link_required'
  | 'not_found'
  | 'validation'
  | 'unavailable'
  | 'timeout'
  | 'network'
  | 'canceled'
  | 'unknown';

export interface ClassifiedNotificationError {
  kind: NotificationErrorKind;
  status: number | null;
  code: NotificationErrorCode | null;
}

export type ZoneRowSyncStatus =
  | 'saved'
  | 'dirty'
  | 'saving'
  | 'conflict'
  | 'conflict-loaded'
  | 'save-error'
  | 'unknown';

export interface ZoneSubscriptionRowModel {
  zoneId: string;
  zoneCode: string;
  zoneName: string;
  growthStage: string | null;
  farmId: string;
  farmName: string | null;
  savedHardAlerts: boolean;
  savedAgenticAlerts: boolean;
  draftHardAlerts: boolean;
  draftAgenticAlerts: boolean;
  version: string;
  syncStatus: ZoneRowSyncStatus;
  /** Draft values captured before save for side-by-side conflict/unknown comparison */
  submittedDraft: { hardAlerts: boolean; agenticAlerts: boolean } | null;
  /** Baseline known prior to conflict, retained until fresh server readback completes */
  previousSaved: { hardAlerts: boolean; agenticAlerts: boolean } | null;
}

export type LinkFlowPhase =
  | 'idle'
  | 'creating'
  | 'link-unknown'
  | 'issued'
  | 'candidate'
  | 'confirming'
  | 'confirm-unknown'
  | 'lost-link'
  | 'expired'
  | 'link-conflict';

export type DisconnectPhase =
  | 'idle'
  | 'confirm-open'
  | 'disconnecting'
  | 'disconnect-unknown'
  | 'disconnected-notice';
