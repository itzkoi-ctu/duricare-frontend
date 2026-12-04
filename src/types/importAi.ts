/**
 * KNOWLEDGE-IMPORT-AI-001 (KIA-1 / C0-v3) Domain Types
 * Aligned with backend AiController, AiProtocol, AiBlocks, AiOutput, AiSuggestionService, AiStore, AiAdvice
 */

import type { GrowthStage, Topic } from './governance';
import type { LocatorStatus, Span } from './import';

export const KIA_CONTRACT_VERSION = 'KIA-1' as const;
export const KIA_PROMPT_VERSION = 'KIA-PROMPT-1' as const;
export const KIA_OUTPUT_SCHEMA_VERSION = 'KIA-OUTPUT-1' as const;
export const KIA_BLOCK_MAP_VERSION = 'KIA-BLOCK-1' as const;
export const KIA_BUDGET_POLICY_VERSION = 'KIA-BUDGET-1' as const;
export const KIA_SCOPE_CONSENT_VERSION = 'KIA-CONSENT-1' as const;

export type AiReadiness = 'READY' | 'UNAVAILABLE' | 'DISABLED';

export interface AiCapabilitiesLimits {
  selectionUtf16: number;
  selectionBlocks: number;
  messageUtf8: number;
  maxSuggestions: number;
  maxAttempts: number;
  outputTokens: number;
  jobWallSeconds: number;
  remainingPreviewJobs: number;
  remainingActorDayJobs: number;
}

export interface AiCapabilities {
  contractVersion: typeof KIA_CONTRACT_VERSION;
  enabled: boolean;
  provider: 'DEEPSEEK';
  model: string;
  promptVersion: typeof KIA_PROMPT_VERSION;
  outputSchemaVersion: typeof KIA_OUTPUT_SCHEMA_VERSION;
  blockMapVersion: typeof KIA_BLOCK_MAP_VERSION;
  budgetPolicyVersion: typeof KIA_BUDGET_POLICY_VERSION;
  externalProcessing: boolean;
  manualAvailable: boolean;
  limits: AiCapabilitiesLimits;
  sessionExpiresAt: string;
  observedAt: string;
  readiness: AiReadiness;
}

export type AiBlockFlag = 'EXTRACTION_REVIEW' | 'TABLE_REVIEW';

export interface AiBlock {
  id: string;
  ordinal: number;
  segmentId: number;
  start: number;
  end: number;
  textSha256: string;
  selectable: boolean;
  flags: AiBlockFlag[];
}

export interface AiGap {
  start: number;
  end: number;
  textSha256: string;
}

export interface AiSourceMap {
  extractionIdentityHash: string;
  textSha256: string;
  normalization: string;
  blockMapVersion: typeof KIA_BLOCK_MAP_VERSION;
  blockMapHash: string;
  blocks: AiBlock[];
  gaps: AiGap[];
  expiresAt: string;
}

export interface AiSelectionRange {
  firstBlockId: string;
  lastBlockId: string;
}

export interface AiCreateRequest {
  contractVersion: typeof KIA_CONTRACT_VERSION;
  operationId: string;
  importVersion: number;
  extractionIdentityHash: string;
  blockMapHash: string;
  selection: AiSelectionRange;
  selectionHash: string;
  promptVersion: typeof KIA_PROMPT_VERSION;
  outputSchemaVersion: typeof KIA_OUTPUT_SCHEMA_VERSION;
  budgetPolicyVersion: typeof KIA_BUDGET_POLICY_VERSION;
  scopeConsentVersion: typeof KIA_SCOPE_CONSENT_VERSION;
  externalProcessingConfirmed: true;
}

export interface AiCancelRequest {
  cancelOperationId: string;
  expectedJobVersion: number;
}

export type AiSuggestionReviewFlag =
  | 'CONDITIONS_REVIEW'
  | 'UNITS_REVIEW'
  | 'TABLE_REVIEW'
  | 'EXTRACTION_REVIEW'
  | 'STAGE_UNCERTAIN'
  | 'TOPIC_UNCERTAIN'
  | 'CONTINUATION_REVIEW'
  | 'HEADER_FOOTER_REVIEW';

export interface AiSuggestion {
  suggestionId: string;
  clientChunkKey: string;
  title: string;
  topic: Topic | null;
  stage: GrowthStage | null;
  originalExcerpt: string;
  content: string;
  locator: string;
  selectedSpans: Span[];
  locatorStatus: 'EXACT_SPAN';
  rationale: string;
  reviewFlags: AiSuggestionReviewFlag[];
}

export interface AiResultCoverage {
  selectedFirstBlockId: string;
  selectedLastBlockId: string;
  selectedUtf16: number;
  consideredBlocks: number;
  suggestedBlocks: number;
  unselectedDocumentUtf16: number;
}

export interface AiResult {
  suggestions: AiSuggestion[];
  coverage: AiResultCoverage;
  warnings: string[];
}

export type AiJobState =
  | 'QUEUED'
  | 'RUNNING'
  | 'RETRY_WAIT'
  | 'SUCCEEDED'
  | 'NO_SUGGESTIONS'
  | 'FAILED'
  | 'CANCEL_REQUESTED'
  | 'CANCELLED_BEFORE_DISPATCH'
  | 'CANCELLED_AFTER_DISPATCH'
  | 'OUTCOME_UNKNOWN'
  | 'STALE'
  | 'EXPIRED';

export interface AiJobProgress {
  phase: 'QUEUED' | 'WAITING_PROVIDER' | 'FINISHED';
  attemptsUsed: number;
  maxAttempts: number;
}

export interface AiProviderInfo {
  name: 'DEEPSEEK';
  requestedModel: string;
  returnedModel: string | null;
}

export interface AiUsageInfo {
  inputTokens: number | null;
  outputTokens: number | null;
  costEstimateUsd: string;
  costBasis: 'RESERVATION_ONLY';
}

export interface AiCancellationInfo {
  nextAttemptPrevented: boolean;
  possiblyDispatched: boolean;
  priorAttemptsUsed: number;
  remoteCancellationConfirmed: false;
  providerCostStatus: 'UNKNOWN';
}

export interface AiJobView {
  operationId: string;
  importId: string;
  version: number;
  state: AiJobState;
  acceptedAt: string;
  updatedAt: string;
  deadlineAt: string;
  extractionIdentityHash: string;
  blockMapHash: string;
  selectionHash: string;
  resultHash: string | null;
  contentAvailable: boolean;
  applyEligible: boolean;
  safeReason: string | null;
  progress: AiJobProgress;
  provider: AiProviderInfo;
  usage: AiUsageInfo;
  result: AiResult | null;
  cancellation?: AiCancellationInfo;
}

export interface AiTombstoneReceipt {
  compacted?: boolean;
  state?: AiJobState;
  version?: number;
  acceptedAt?: string;
  updatedAt?: string;
  attemptsUsed?: number;
  resultHash?: string;
  policyHash?: string;
}

export interface AiTombstoneReceiptView {
  operationId: string;
  importId: string;
  contentAvailable: false;
  applyEligible: false;
  receipt: AiTombstoneReceipt;
}

export type AiJobResponse = AiJobView | AiTombstoneReceiptView;

export function isAiTombstoneView(view: AiJobResponse): view is AiTombstoneReceiptView {
  return 'receipt' in view && view.receipt != null && !('progress' in view);
}

export type AiErrorCode =
  | 'invalid_request'
  | 'request_too_large'
  | 'consent_required'
  | 'import_not_found'
  | 'import_expired'
  | 'import_consumed'
  | 'import_cancelled'
  | 'ai_disabled'
  | 'ai_schema_not_ready'
  | 'ai_provider_unavailable'
  | 'ai_recovery_required'
  | 'map_limit'
  | 'invalid_range'
  | 'selection_too_large'
  | 'stale_version'
  | 'stale_selection'
  | 'idempotency_conflict'
  | 'preview_near_expiry'
  | 'actor_busy'
  | 'queue_full'
  | 'job_limit'
  | 'job_not_found'
  | 'actor_changed'
  | 'forbidden'
  | 'unauthorized'
  | 'internal_error'
  | 'network_uncertain';

export interface ParsedAiError {
  status: number;
  error: string;
  code: AiErrorCode | string;
  message: string;
  retryAfterSeconds?: number;
  isUncertainNetwork: boolean;
  isAuthError: boolean;
  isPermissionError: boolean;
}

/** Per-suggestion human review & editable draft fields (source excerpt/locator/spans stay read-only) */
export interface AiSuggestionReviewDraft {
  suggestionId: string;
  clientChunkKey: string;
  title: string;
  topic: Topic | null;
  stage: GrowthStage | null;
  applicabilityNotes: string | null;
  measurementNotes: string | null;
  reviewed: boolean;
  selected: boolean;
}

export type AiApplyMode = 'APPEND' | 'REPLACE_SELECTED';

export interface SerializedEditorChunk {
  clientChunkKey: string;
  title: string;
  topic: Topic | null;
  stage: GrowthStage | null;
  content: string;
  originalExcerpt: string | null;
  locator: string | null;
  applicabilityNotes: string | null;
  measurementNotes: string | null;
  locatorStatus: LocatorStatus;
  selectedSpans: Span[];
  originTag?: 'manual' | 'ai_applied';
  sourceSuggestionId?: string | null;
}

export interface SerializedEditorMetadata {
  title: string;
  authors: string | null;
  publisher: string | null;
  sourceType: string;
  year: number | null;
  edition: string | null;
  sourceUrl: string | null;
  evidenceReference: string | null;
  provenanceNotes: string | null;
  proposedTier: string;
  proposedTierRationale: string | null;
}

export interface SerializedOriginDraft {
  includeOrigin: boolean;
  originClass: string;
  authorState: string;
  publicAuthorName: string;
  declarationConfirmed: boolean;
  displayAuthorized: boolean;
  authorshipEvidence: string;
  displayAuthorizationEvidence: string;
  originalExpertUserIdInput: string;
}

export interface EditorBufferPayload {
  contractVersion: typeof KIA_CONTRACT_VERSION;
  actorId: string;
  importId: string;
  importVersion: number;
  extractionIdentityHash: string;
  blockMapHash: string;
  metadata: SerializedEditorMetadata;
  originForm: SerializedOriginDraft;
  chunks: SerializedEditorChunk[];
  reviewConfirmed: boolean;
}

/** Actor-level CAS fence row (`keyPath: 'actorId'`) per KIA-EDITOR-CAS-1 */
export interface EditorScopeRecord {
  actorId: string;
  scopeEpoch: string; // UUIDv4
  writable: boolean;
  updatedAt: string;
}

export interface EditorBufferRecord {
  bufferKey: string; // `${actorId}:${importId}:${blockMapHash}`
  actorId: string;
  importId: string;
  blockMapHash: string;
  scopeEpoch: string; // UUIDv4
  bufferInstance: string; // UUIDv4
  persistedVersion: number;
  bufferHash: string;
  payload: EditorBufferPayload;
  byteSize: number;
  expiresAt: string;
  updatedAt: string;
}

export type CasMutationKind = 'AUTOSAVE' | 'MANUAL_EDIT' | 'APPLY' | 'UNDO' | 'RECONCILE';

export interface EditorMutationRecord {
  mutationKey: string; // `${bufferKey}#${scopeEpoch}:${mutationId}`
  bufferKey: string;
  actorId: string;
  importId: string;
  blockMapHash: string;
  scopeEpoch: string; // UUIDv4
  bufferInstance: string; // UUIDv4
  mutationId: string; // UUIDv4
  requestHash: string; // Immutable KIA-1:APPLY canonical request digest
  kind: CasMutationKind;
  mode?: AiApplyMode;
  targetKeys?: string[];
  operationId?: string | null;
  resultHash?: string | null;
  expectedVersion: number;
  resultingVersion: number;
  beforeHash: string | null;
  afterHash: string;
  addedChunkKeys: string[];
  undoSnapshotBefore?: EditorBufferPayload | null;
  createdAt: string;
}

export type CasStorageMode = 'UNDECIDED' | 'PERSISTED' | 'MEMORY_ONLY';

export interface CasConflictInfo {
  bufferKey: string;
  expectedScopeEpoch: string | null;
  expectedVersion: number;
  expectedBufferHash: string | null;
  persistedBuffer: EditorBufferRecord | null;
  persistedScope: EditorScopeRecord | null;
  unsavedLocalPayload: EditorBufferPayload;
  scopeClosed?: boolean;
  mutationConflict?: boolean;
}

export interface PendingOperationRecord {
  actorId: string;
  importId: string;
  blockMapHash: string;
  extractionIdentityHash: string;
  importVersion: number;
  operationId: string;
  createBody: AiCreateRequest;
  submittedAt: string;
  expiresAt: string;
  admissionState: 'PREPARED' | 'UNKNOWN' | 'ADMITTED';
  lastKnownVersion?: number;
  lastKnownState?: AiJobState;
  cancelOperationId?: string | null;
}
