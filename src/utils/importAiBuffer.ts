/**
 * Serialization & Transformation Helpers between React Editor State and KIA-EDITOR-CAS-1 Buffer Payloads
 */

import type { GrowthStage, KnowledgeMetadata, SourceType, Topic } from '../types/governance';
import type { PreviewSession } from '../types/import';
import {
  KIA_CONTRACT_VERSION,
  type AiApplyMode,
  type AiSuggestion,
  type AiSuggestionReviewDraft,
  type EditorBufferPayload,
  type SerializedEditorChunk,
  type SerializedOriginDraft,
} from '../types/importAi';
import type { ChunkEditorState } from '../components/knowledge/import/ImportChunkEditor';
import type { OriginDraftFormState } from './originValidation';
import { generateCasUuid } from './importAiCas';

export function serializeEditorStateToPayload(params: {
  actorId: string;
  session: PreviewSession;
  blockMapHash: string;
  metadata: KnowledgeMetadata;
  originForm: OriginDraftFormState;
  includeOrigin: boolean;
  chunks: ChunkEditorState[];
  reviewConfirmed: boolean;
  addedChunkKeys?: Set<string>;
  suggestionByChunkKey?: Map<string, string>;
}): EditorBufferPayload {
  const serializedChunks: SerializedEditorChunk[] = params.chunks.map(c => ({
    clientChunkKey: c.chunk.clientChunkKey,
    title: c.chunk.title,
    topic: c.chunk.topic ?? null,
    stage: c.chunk.stage ?? null,
    content: c.chunk.content,
    originalExcerpt: c.chunk.originalExcerpt ?? null,
    locator: c.chunk.locator ?? null,
    applicabilityNotes: c.chunk.applicabilityNotes ?? null,
    measurementNotes: c.chunk.measurementNotes ?? null,
    locatorStatus: c.locatorStatus,
    selectedSpans: c.selectedSpans.map(sp => ({
      segmentId: sp.segmentId,
      start: sp.start,
      end: sp.end,
    })),
    originTag: params.addedChunkKeys?.has(c.chunk.clientChunkKey) ? 'ai_applied' : 'manual',
    sourceSuggestionId: params.suggestionByChunkKey?.get(c.chunk.clientChunkKey) ?? null,
  }));

  const serializedOrigin: SerializedOriginDraft = {
    includeOrigin: params.includeOrigin,
    originClass: params.originForm.originClass,
    authorState: params.originForm.authorState,
    publicAuthorName: params.originForm.publicAuthorName,
    declarationConfirmed: params.originForm.declarationConfirmed,
    displayAuthorized: params.originForm.displayAuthorized,
    authorshipEvidence: params.originForm.authorshipEvidence,
    displayAuthorizationEvidence: params.originForm.displayAuthorizationEvidence,
    originalExpertUserIdInput: params.originForm.originalExpertUserIdInput,
  };

  return {
    contractVersion: KIA_CONTRACT_VERSION,
    actorId: params.actorId,
    importId: params.session.id,
    importVersion: params.session.version,
    extractionIdentityHash: params.session.extraction?.textSha256 || '',
    blockMapHash: params.blockMapHash,
    metadata: {
      title: params.metadata.title,
      authors: params.metadata.authors ?? null,
      publisher: params.metadata.publisher ?? null,
      sourceType: String(params.metadata.sourceType || ''),
      year: params.metadata.year ?? null,
      edition: params.metadata.edition ?? null,
      sourceUrl: params.metadata.sourceUrl ?? null,
      evidenceReference: params.metadata.evidenceReference ?? null,
      provenanceNotes: params.metadata.provenanceNotes ?? null,
      proposedTier: params.metadata.proposedTier || 'UNKNOWN',
      proposedTierRationale: params.metadata.proposedTierRationale ?? null,
    },
    originForm: serializedOrigin,
    chunks: serializedChunks,
    reviewConfirmed: params.reviewConfirmed,
  };
}

export function deserializePayloadToEditorState(payload: EditorBufferPayload): {
  metadata: KnowledgeMetadata;
  originForm: OriginDraftFormState;
  includeOrigin: boolean;
  chunks: ChunkEditorState[];
  reviewConfirmed: boolean;
  addedChunkKeys: string[];
} {
  const metadata: KnowledgeMetadata = {
    title: payload.metadata.title,
    authors: payload.metadata.authors,
    publisher: payload.metadata.publisher,
    sourceType: (payload.metadata.sourceType || '') as unknown as SourceType,
    year: payload.metadata.year,
    edition: payload.metadata.edition,
    sourceUrl: payload.metadata.sourceUrl,
    evidenceReference: payload.metadata.evidenceReference,
    provenanceNotes: payload.metadata.provenanceNotes,
    proposedTier: (payload.metadata.proposedTier || 'UNKNOWN') as KnowledgeMetadata['proposedTier'],
    proposedTierRationale: payload.metadata.proposedTierRationale,
  };

  const originForm: OriginDraftFormState = {
    originClass: (payload.originForm.originClass || 'UNDETERMINED') as OriginDraftFormState['originClass'],
    authorState: (payload.originForm.authorState || 'UNKNOWN') as OriginDraftFormState['authorState'],
    publicAuthorName: payload.originForm.publicAuthorName || '',
    declarationConfirmed: Boolean(payload.originForm.declarationConfirmed),
    displayAuthorized: Boolean(payload.originForm.displayAuthorized),
    authorshipEvidence: payload.originForm.authorshipEvidence || '',
    displayAuthorizationEvidence: payload.originForm.displayAuthorizationEvidence || '',
    originalExpertUserIdInput: payload.originForm.originalExpertUserIdInput || '',
  };

  const chunks: ChunkEditorState[] = payload.chunks.map(c => ({
    chunk: {
      clientChunkKey: c.clientChunkKey,
      title: c.title,
      topic: (c.topic || null) as unknown as Topic,
      stage: (c.stage || null) as GrowthStage | null,
      content: c.content,
      originalExcerpt: c.originalExcerpt,
      locator: c.locator,
      applicabilityNotes: c.applicabilityNotes,
      measurementNotes: c.measurementNotes,
    },
    selectedSpans: c.selectedSpans || [],
    locatorStatus: c.locatorStatus,
  }));

  const addedChunkKeys = payload.chunks
    .filter(c => c.originTag === 'ai_applied')
    .map(c => c.clientChunkKey);

  return {
    metadata,
    originForm,
    includeOrigin: Boolean(payload.originForm.includeOrigin),
    chunks,
    reviewConfirmed: Boolean(payload.reviewConfirmed),
    addedChunkKeys,
  };
}

/**
 * Transform existing editor chunks + approved AI suggestions via APPEND or REPLACE_SELECTED.
 * Preserves exact server reconstructed content/excerpt/locator/spans with locatorStatus = EXACT_SPAN,
 * and drops single initial blank placeholder if user had 0 real content yet? NO: C0-v3 rule says
 * "APPEND mặc định giữ nguyên các đoạn thủ công hiện có; REPLACE_SELECTED thay đúng target keys".
 */
export function buildChunksAfterAiApply(params: {
  existingChunks: ChunkEditorState[];
  selectedSuggestions: Array<{ server: AiSuggestion; draft: AiSuggestionReviewDraft }>;
  mode: AiApplyMode;
  targetKeys: string[];
}): {
  nextChunks: ChunkEditorState[];
  addedChunkKeys: string[];
  suggestionByChunkKey: Map<string, string>;
} {
  const existingKeySet = new Set(params.existingChunks.map(c => c.chunk.clientChunkKey));
  const replaceSet = new Set(params.mode === 'REPLACE_SELECTED' ? params.targetKeys : []);
  const suggestionByChunkKey = new Map<string, string>();
  const addedChunkKeys: string[] = [];

  const newEntries: ChunkEditorState[] = params.selectedSuggestions.map(({ server, draft }) => {
    let key = server.clientChunkKey;
    // Prevent accidental clientChunkKey collision if replacing/reapplying into buffer
    if (existingKeySet.has(key) && !replaceSet.has(key)) {
      key = generateCasUuid();
    }
    addedChunkKeys.push(key);
    suggestionByChunkKey.set(key, server.suggestionId);

    return {
      chunk: {
        clientChunkKey: key,
        title: draft.title.trim(),
        topic: draft.topic as Topic,
        stage: draft.stage,
        content: server.content,
        originalExcerpt: server.originalExcerpt,
        locator: server.locator,
        applicabilityNotes: draft.applicabilityNotes,
        measurementNotes: draft.measurementNotes,
      },
      selectedSpans: server.selectedSpans.map(sp => ({
        segmentId: sp.segmentId,
        start: sp.start,
        end: sp.end,
      })),
      locatorStatus: 'EXACT_SPAN',
    };
  });

  const retained =
    params.mode === 'APPEND'
      ? params.existingChunks
      : params.existingChunks.filter(c => !replaceSet.has(c.chunk.clientChunkKey));

  return {
    nextChunks: [...retained, ...newEntries].slice(0, 20),
    addedChunkKeys,
    suggestionByChunkKey,
  };
}
