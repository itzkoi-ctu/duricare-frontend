/**
 * FE-KNOWLEDGE-IMPORT-001 + KNOWLEDGE-IMPORT-AI-001 (KIA-1 / C0-v3) KnowledgeImportPage
 * Preserves existing manual upload, extracted text preview, chunk editor, origin form (FE-RAG-ORIGIN-002),
 * session recovery, and DRAFT confirm flows while integrating optional KIA-1 AI suggestions & KIA-EDITOR-CAS-1.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { t } from '../i18n';
import { useLanguage } from '../i18n/useLanguage';
import { useAuth } from '../hooks/useAuth';
import useExpertProfile from '../hooks/useExpertProfile';
import type {
  Capabilities,
  PreviewSession,
  ConfirmReceipt,
  ConfirmRequest,
  Binding,
  FrozenConfirmRecord,
} from '../types/import';
import type {
  AiApplyMode,
  CasConflictInfo,
  CasStorageMode,
  EditorBufferPayload,
} from '../types/importAi';
import { isAiTombstoneView } from '../types/importAi';
import type { KnowledgeMetadata, OriginDeclaration, SourceType, Topic } from '../types/governance';
import {
  INITIAL_ORIGIN_FORM_STATE,
  buildAndValidateDraftOrigin,
  hasAnyOriginFormInput,
  type OriginDraftFormState,
} from '../utils/originValidation';
import {
  getImportCapabilities,
  getImportPreview,
  deleteImportPreview,
  parseImportError,
} from '../api/import';
import {
  formatBytes,
  formatTimeRemaining,
  generateUUID,
} from '../utils/importUtils';
import {
  clearCasCleanupWarning,
  clearImportAiStorageForActor,
  clearSinglePreviewBuffer,
  commitEditorBufferCas,
  generateCasUuid,
  getActorScopeFence,
  getActorScopeFenceKey,
  getActorStoragePreference,
  getCasCleanupWarning,
  readEditorCasState,
  reopenAuthenticatedActorScope,
  setActorStoragePreference,
  type ReopenScopePrecondition,
} from '../utils/importAiCas';
import {
  buildChunksAfterAiApply,
  deserializePayloadToEditorState,
  serializeEditorStateToPayload,
} from '../utils/importAiBuffer';
import { useImportAiSuggestions } from '../hooks/useImportAiSuggestions';
import ImportUploadStep from '../components/knowledge/import/ImportUploadStep';
import ExtractedTextPanel from '../components/knowledge/import/ExtractedTextPanel';
import ImportChunkEditor, {
  type ChunkEditorState,
  initializeChunksFromProposals,
} from '../components/knowledge/import/ImportChunkEditor';
import ImportConfirmModal from '../components/knowledge/import/ImportConfirmModal';
import ImportSessionsModal from '../components/knowledge/import/ImportSessionsModal';
import KiaEntryCard from '../components/knowledge/import/ai/KiaEntryCard';
import KiaScopeSelectorModal from '../components/knowledge/import/ai/KiaScopeSelectorModal';
import KiaConsentModal from '../components/knowledge/import/ai/KiaConsentModal';
import KiaJobStatusModal from '../components/knowledge/import/ai/KiaJobStatusModal';
import KiaReviewWorkspace from '../components/knowledge/import/ai/KiaReviewWorkspace';
import KiaApplyDiffModal from '../components/knowledge/import/ai/KiaApplyDiffModal';
import KiaPostApplyBanner from '../components/knowledge/import/ai/KiaPostApplyBanner';
import KnowledgeOriginSection from '../components/knowledge/KnowledgeOriginSection';
import {
  KiaCasConflictModal,
  KiaLeaveGuardModal,
  KiaStorageConsentModal,
} from '../components/knowledge/import/ai/KiaRecoveryModals';

const DEFAULT_METADATA: KnowledgeMetadata = {
  title: '',
  authors: null,
  publisher: null,
  sourceType: '' as unknown as SourceType,
  year: null,
  edition: null,
  sourceUrl: null,
  evidenceReference: null,
  provenanceNotes: null,
  proposedTier: 'UNKNOWN',
  proposedTierRationale: null,
};

function computeContentSignature(
  meta: KnowledgeMetadata,
  chunkStates: ChunkEditorState[],
  origin?: OriginDeclaration
): string {
  return JSON.stringify({
    title: meta.title,
    sourceType: meta.sourceType,
    authors: meta.authors,
    publisher: meta.publisher,
    year: meta.year,
    edition: meta.edition,
    sourceUrl: meta.sourceUrl,
    evidenceReference: meta.evidenceReference,
    provenanceNotes: meta.provenanceNotes,
    origin: origin ?? null,
    chunks: chunkStates.map(c => ({
      title: c.chunk.title,
      topic: c.chunk.topic,
      stage: c.chunk.stage,
      content: c.chunk.content,
      originalExcerpt: c.chunk.originalExcerpt,
      locator: c.chunk.locator,
      applicabilityNotes: c.chunk.applicabilityNotes,
      measurementNotes: c.chunk.measurementNotes,
      locatorStatus: c.locatorStatus,
      selectedSpans: c.selectedSpans,
    })),
  });
}

export default function KnowledgeImportPage() {
  useLanguage();
  const navigate = useNavigate();
  const { user, accessToken, isAuthenticated, logout } = useAuth();
  const { profile, loading: profileLoading, error: profileError } = useExpertProfile();

  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [loadingCapabilities, setLoadingCapabilities] = useState(true);
  const [capabilitiesError, setCapabilitiesError] = useState<string | null>(null);

  const [activeSession, setActiveSession] = useState<PreviewSession | null>(null);
  const [metadata, setMetadata] = useState<KnowledgeMetadata>(DEFAULT_METADATA);
  const [originForm, setOriginForm] = useState<OriginDraftFormState>({
    ...INITIAL_ORIGIN_FORM_STATE,
  });
  const [includeOrigin, setIncludeOrigin] = useState<boolean>(false);
  const [chunks, setChunks] = useState<ChunkEditorState[]>([]);
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Frozen confirm records preserved in memory by importId
  const [frozenConfirmRecords, setFrozenConfirmRecords] = useState<Record<string, FrozenConfirmRecord>>({});

  const [isSessionsModalOpen, setIsSessionsModalOpen] = useState(false);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [cancellingSession, setCancellingSession] = useState(false);
  const [viewTab, setViewTab] = useState<'editor' | 'extraction'>('editor');

  // KIA-EDITOR-CAS-1 state
  const [storageMode, setStorageMode] = useState<CasStorageMode>('UNDECIDED');
  const [storageUnavailableReason, setStorageUnavailableReason] = useState<string | null>(null);
  const [casCleanupWarning, setCasCleanupWarning] = useState<string | null>(() => getCasCleanupWarning());
  const [isStorageModalOpen, setIsStorageModalOpen] = useState(false);
  const [isReviewOriginExpanded, setIsReviewOriginExpanded] = useState(false);
  const [casConflict, setCasConflict] = useState<CasConflictInfo | null>(null);
  const [isApplyModalOpen, setIsApplyModalOpen] = useState(false);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [postApplyInfo, setPostApplyInfo] = useState<{
    addedCount: number;
    addedChunkKeys: string[];
  } | null>(null);
  const [undoSnapshotMemory, setUndoSnapshotMemory] = useState<EditorBufferPayload | null>(null);
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [pendingNavAction, setPendingNavAction] = useState<(() => void) | null>(null);

  const casExpectedEpochRef = useRef<string | null>(null);
  const casExpectedInstanceRef = useRef<string | null>(null);
  const casExpectedVersionRef = useRef<number>(0);
  const casExpectedHashRef = useRef<string | null>(null);
  const pendingApplyAfterStorageRef = useRef<boolean>(false);
  const lastSavedPayloadJsonRef = useRef<string | null>(null);
  const resumeGenerationRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);
  const authSessionGenerationRef = useRef<number>(0);
  const liveAuthSnapshotRef = useRef<{
    actorId: string | null;
    accessToken: string | null;
    isAuthenticated: boolean;
    importId: string | null;
  }>({
    actorId: null,
    accessToken: null,
    isAuthenticated: false,
    importId: null,
  });

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Authority & write eligibility enforcement (Fail closed)
  const isAdmin = user?.role === 'ADMIN';
  const isExpert = user?.role === 'EXPERT';
  const isExpertVerified =
    isExpert && !profileLoading && !profileError && profile?.verificationStatus === 'VERIFIED';
  const isPendingExpert = isExpert && profile?.verificationStatus === 'PENDING';
  const isCapabilitiesReady =
    !loadingCapabilities && !capabilitiesError && Boolean(capabilities && capabilities.enabled === true);
  const canWrite = (isAdmin || isExpertVerified) && isCapabilitiesReady;

  const actorId = user?.id != null ? String(user.id) : null;

  // Track auth/session generation & cross-tab storage fence to invalidate late async opt-in/apply/restore continuations
  useEffect(() => {
    authSessionGenerationRef.current += 1;
    liveAuthSnapshotRef.current = {
      actorId,
      accessToken: accessToken ?? null,
      isAuthenticated,
      importId: activeSession?.id ?? null,
    };
    if (!isAuthenticated || !actorId) {
      casExpectedEpochRef.current = null;
      casExpectedInstanceRef.current = null;
      casExpectedVersionRef.current = 0;
      casExpectedHashRef.current = null;
      pendingApplyAfterStorageRef.current = false;
      setStorageMode('MEMORY_ONLY');
      setIsStorageModalOpen(false);
      setIsApplyModalOpen(false);
    }
  }, [actorId, accessToken, isAuthenticated, activeSession?.id]);

  useEffect(() => {
    if (!actorId) return;
    const targetKey = getActorScopeFenceKey(actorId);
    const onStorage = (e: StorageEvent) => {
      if (e.key === targetKey || e.key === null) {
        authSessionGenerationRef.current += 1;
        casExpectedEpochRef.current = null;
        casExpectedInstanceRef.current = null;
        casExpectedVersionRef.current = 0;
        casExpectedHashRef.current = null;
        pendingApplyAfterStorageRef.current = false;
        setStorageMode('MEMORY_ONLY');
        setStorageUnavailableReason(
          t('Phiên đăng nhập hoặc phạm vi lưu cục bộ đã thay đổi ở tab khác. Nội dung vẫn giữ trong bộ nhớ phiên.')
        );
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [actorId]);

  const captureContinuationGuard = useCallback(() => {
    const currentActorId = user?.id != null ? String(user.id) : null;
    return {
      authGen: authSessionGenerationRef.current,
      resumeGen: resumeGenerationRef.current,
      actorId: currentActorId,
      accessToken: accessToken ?? null,
      importId: activeSession?.id ?? null,
      fenceToken: currentActorId ? getActorScopeFence(currentActorId) : null,
    };
  }, [user?.id, accessToken, activeSession?.id]);

  const isContinuationValid = useCallback(
    (snap: ReturnType<typeof captureContinuationGuard>): boolean => {
      if (!isMountedRef.current) return false;
      if (authSessionGenerationRef.current !== snap.authGen) return false;
      if (resumeGenerationRef.current !== snap.resumeGen) return false;
      const live = liveAuthSnapshotRef.current;
      if (!live.isAuthenticated || !live.actorId || live.actorId !== snap.actorId) return false;
      if (live.accessToken !== snap.accessToken || live.importId !== snap.importId) return false;
      if (snap.actorId && getActorScopeFence(snap.actorId) !== snap.fenceToken) return false;
      return true;
    },
    []
  );

  const ai = useImportAiSuggestions({
    actorId,
    canWriteImport: canWrite,
    session: activeSession,
    existingChunkCount: chunks.length,
  });

  const activeBlockMapHash =
    ai.sourceMap?.blockMapHash ||
    (ai.jobView && !isAiTombstoneView(ai.jobView) ? ai.jobView.blockMapHash : null) ||
    activeSession?.extraction?.textSha256 ||
    'default';

  const writeDisabledReason = !canWrite
    ? (isPendingExpert
      ? t('Tài khoản chuyên gia đang chờ xác thực (PENDING). Vui lòng chờ quản trị viên duyệt trước khi nhập tài liệu.')
      : !isAdmin && !isExpertVerified
        ? t('Chỉ chuyên gia đã xác thực hoặc Quản trị viên mới có quyền nhập tài liệu.')
        : loadingCapabilities
          ? t('Đang tải cấu hình nhập tài liệu...')
          : capabilitiesError
            ? capabilitiesError
            : capabilities?.enabled === false
              ? t('Tính năng nhập tài liệu hiện đang tạm tắt trên hệ thống')
              : t('Tính năng nhập tài liệu hiện không khả dụng'))
    : null;

  // Load import capabilities on mount
  useEffect(() => {
    let mounted = true;
    setLoadingCapabilities(true);
    setCapabilitiesError(null);

    getImportCapabilities()
      .then(cap => {
        if (!mounted) return;
        setCapabilities(cap);
        setLoadingCapabilities(false);
      })
      .catch(err => {
        if (!mounted) return;
        const parsed = parseImportError(err, t('Không thể tải thông số cấu hình nhập tài liệu.'));
        setCapabilitiesError(parsed.message);
        setLoadingCapabilities(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  // Prevent accidental tab close when editing in memory or active AI flight
  useEffect(() => {
    if (!activeSession) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [activeSession]);

  // Restore CAS persisted buffer on session open when actor already opted-in & persisted buffer matches owned preview
  useEffect(() => {
    if (!activeSession || !actorId || !activeBlockMapHash || !isAuthenticated) return;
    let active = true;
    const guard = captureContinuationGuard();
    const pref = getActorStoragePreference(actorId);

    void readEditorCasState(actorId, activeSession.id, activeBlockMapHash).then(casRes => {
      if (!active || !isContinuationValid(guard)) return;
      if (!casRes.available) {
        setStorageUnavailableReason(
          t('Trình duyệt từ chối hoặc không hỗ trợ lưu cục bộ. Nội dung chưa được lưu bền vững.')
        );
        if (pref === 'MEMORY_ONLY') setStorageMode('MEMORY_ONLY');
        return;
      }

      if (casRes.cleanupPendingWarning) {
        setCasCleanupWarning(
          getCasCleanupWarning() ||
            t('Không thể xóa hoàn toàn dữ liệu bản nháp cục bộ của phiên trước. Vui lòng thử dọn lại.')
        );
      }

      if (casRes.scopeClosed) {
        // Closed tombstone (e.g. after logout): fence off persistence until explicit reauth + opt-in
        casExpectedEpochRef.current = null;
        casExpectedInstanceRef.current = null;
        casExpectedVersionRef.current = 0;
        casExpectedHashRef.current = null;
        setStorageMode(pref === 'MEMORY_ONLY' ? 'MEMORY_ONLY' : 'UNDECIDED');
        return;
      }

      if (casRes.actorScope?.writable) {
        casExpectedEpochRef.current = casRes.actorScope.scopeEpoch;
      } else {
        casExpectedEpochRef.current = null;
      }

      if (casRes.buffer) {
        casExpectedInstanceRef.current = casRes.buffer.bufferInstance;
        casExpectedVersionRef.current = casRes.buffer.persistedVersion;
        casExpectedHashRef.current = casRes.buffer.bufferHash;
      } else {
        casExpectedInstanceRef.current = null;
        casExpectedVersionRef.current = 0;
        casExpectedHashRef.current = null;
      }

      if (
        casRes.buffer &&
        !casRes.expired &&
        casRes.actorScope?.writable &&
        pref !== 'MEMORY_ONLY'
      ) {
        setStorageMode('PERSISTED');
        setActorStoragePreference(actorId, 'PERSISTED');
        lastSavedPayloadJsonRef.current = JSON.stringify(casRes.buffer.payload);
        const restored = deserializePayloadToEditorState(casRes.buffer.payload);
        setMetadata(restored.metadata);
        setOriginForm(restored.originForm);
        setIncludeOrigin(restored.includeOrigin);
        setChunks(restored.chunks);
        setReviewConfirmed(restored.reviewConfirmed);
        if (restored.addedChunkKeys.length > 0) {
          setPostApplyInfo({
            addedCount: restored.addedChunkKeys.length,
            addedChunkKeys: restored.addedChunkKeys,
          });
        }
        const applyMut = [...casRes.mutations]
          .reverse()
          .find(m => m.kind === 'APPLY' && m.undoSnapshotBefore != null);
        if (applyMut?.undoSnapshotBefore) {
          setUndoSnapshotMemory(applyMut.undoSnapshotBefore);
        }
      } else if (pref === 'MEMORY_ONLY') {
        setStorageMode('MEMORY_ONLY');
      } else if (pref === 'PERSISTED' && casRes.actorScope?.writable) {
        setStorageMode('PERSISTED');
      }
    });

    return () => {
      active = false;
    };
  }, [activeSession, actorId, activeBlockMapHash, isAuthenticated, captureContinuationGuard, isContinuationValid]);

  // Helper to commit current React editor state via atomic CAS transaction
  const runCasMutation = useCallback(
    async (opts: {
      kind: 'AUTOSAVE' | 'MANUAL_EDIT' | 'APPLY' | 'UNDO' | 'RECONCILE';
      nextPayload: EditorBufferPayload;
      mode?: AiApplyMode;
      targetKeys?: string[];
      operationId?: string | null;
      resultHash?: string | null;
      addedChunkKeys?: string[];
      undoSnapshotBefore?: EditorBufferPayload | null;
      allowInitializeIfAbsent?: boolean;
      expectedFenceToken?: string | null;
    }): Promise<boolean> => {
      if (!actorId || !activeSession || !isAuthenticated) return false;
      const guard = captureContinuationGuard();
      const expectedScopeEpoch = casExpectedEpochRef.current;
      if (!expectedScopeEpoch) {
        setStorageMode('MEMORY_ONLY');
        setStorageUnavailableReason(
          t('Phạm vi lưu cục bộ đã đóng hoặc chưa mở khóa sau xác thực. Vui lòng đồng ý lưu lại trên thiết bị tin cậy.')
        );
        if (opts.kind !== 'AUTOSAVE') {
          setIsStorageModalOpen(true);
        }
        return false;
      }

      const res = await commitEditorBufferCas({
        actorId,
        importId: activeSession.id,
        blockMapHash: activeBlockMapHash,
        expiresAt: activeSession.expiresAt,
        mutationId: generateCasUuid(),
        kind: opts.kind,
        expectedScopeEpoch,
        expectedFenceToken: opts.expectedFenceToken !== undefined ? opts.expectedFenceToken : guard.fenceToken,
        expectedBufferInstance: casExpectedInstanceRef.current,
        expectedVersion: casExpectedVersionRef.current,
        expectedBufferHash: casExpectedHashRef.current,
        nextPayload: opts.nextPayload,
        mode: opts.mode,
        targetKeys: opts.targetKeys,
        operationId: opts.operationId,
        resultHash: opts.resultHash,
        addedChunkKeys: opts.addedChunkKeys,
        undoSnapshotBefore: opts.undoSnapshotBefore,
        allowInitializeBufferIfAbsent: opts.allowInitializeIfAbsent,
      });

      if (!isContinuationValid(guard)) {
        // Session/actor/fence transitioned while IDB transaction was running; never resurrect epoch refs
        casExpectedEpochRef.current = null;
        casExpectedInstanceRef.current = null;
        casExpectedVersionRef.current = 0;
        casExpectedHashRef.current = null;
        pendingApplyAfterStorageRef.current = false;
        setStorageMode('MEMORY_ONLY');
        return false;
      }

      if (res.status === 'COMMITTED') {
        casExpectedEpochRef.current = res.scope.scopeEpoch;
        casExpectedInstanceRef.current = res.buffer.bufferInstance;
        casExpectedVersionRef.current = res.buffer.persistedVersion;
        casExpectedHashRef.current = res.buffer.bufferHash;
        lastSavedPayloadJsonRef.current = JSON.stringify(res.buffer.payload);
        setStorageUnavailableReason(null);
        return true;
      }

      if (res.status === 'REPLAY_CURRENT') {
        casExpectedEpochRef.current = res.scope.scopeEpoch;
        casExpectedInstanceRef.current = res.buffer?.bufferInstance ?? null;
        casExpectedVersionRef.current = res.buffer?.persistedVersion ?? 0;
        casExpectedHashRef.current = res.buffer?.bufferHash ?? null;
        if (res.buffer) {
          lastSavedPayloadJsonRef.current = JSON.stringify(res.buffer.payload);
          const synced = deserializePayloadToEditorState(res.buffer.payload);
          setMetadata(synced.metadata);
          setOriginForm(synced.originForm);
          setIncludeOrigin(synced.includeOrigin);
          setChunks(synced.chunks);
          setReviewConfirmed(synced.reviewConfirmed);
        }
        return true;
      }

      if (res.status === 'CONFLICT') {
        if (res.conflict.scopeClosed || !res.conflict.persistedScope?.writable) {
          casExpectedEpochRef.current = null;
          setStorageMode('MEMORY_ONLY');
        }
        setCasConflict(res.conflict);
        return false;
      }

      // REJECTED (scope closed / aborted tx / quota / size limit / 3-preview limit / storage unavailable)
      if (res.reason === 'SCOPE_CLOSED') {
        casExpectedEpochRef.current = null;
        setStorageMode('MEMORY_ONLY');
      }
      setStorageUnavailableReason(res.message);
      if (opts.kind !== 'AUTOSAVE' || res.reason === 'SCOPE_CLOSED') {
        setIsStorageModalOpen(true);
      }
      return false;
    },
    [actorId, activeSession, activeBlockMapHash, isAuthenticated, captureContinuationGuard, isContinuationValid]
  );

  // Debounced autosave when user has explicitly opted into PERSISTED local storage
  useEffect(() => {
    if (!activeSession || !actorId || storageMode !== 'PERSISTED') return;
    const payload = serializeEditorStateToPayload({
      actorId,
      session: activeSession,
      blockMapHash: activeBlockMapHash,
      metadata,
      originForm,
      includeOrigin,
      chunks,
      reviewConfirmed,
      addedChunkKeys: postApplyInfo ? new Set(postApplyInfo.addedChunkKeys) : undefined,
    });
    const serialized = JSON.stringify(payload);
    if (serialized === lastSavedPayloadJsonRef.current) {
      return;
    }
    const timer = window.setTimeout(() => {
      void runCasMutation({
        kind: 'AUTOSAVE',
        nextPayload: payload,
        allowInitializeIfAbsent: casExpectedVersionRef.current === 0,
      });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [
    activeSession,
    actorId,
    activeBlockMapHash,
    storageMode,
    metadata,
    originForm,
    includeOrigin,
    chunks,
    reviewConfirmed,
    postApplyInfo,
    runCasMutation,
  ]);

  const handleUploadSuccess = useCallback((session: PreviewSession) => {
    resumeGenerationRef.current++;
    casExpectedEpochRef.current = null;
    casExpectedInstanceRef.current = null;
    casExpectedVersionRef.current = 0;
    casExpectedHashRef.current = null;
    lastSavedPayloadJsonRef.current = null;

    setActiveSession(session);
    setIsConfirmModalOpen(false);
    setPostApplyInfo(null);
    setUndoSnapshotMemory(null);
    setCasConflict(null);

    const rawFileName = session.file.displayName;
    const derivedTitle =
      session.metadataSuggestion?.title || rawFileName.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');

    setMetadata({
      ...DEFAULT_METADATA,
      title: derivedTitle,
      sourceType: session.metadataSuggestion?.sourceType || ('' as unknown as SourceType),
      provenanceNotes: t('Nhập tự động từ tệp {0} ({1}). Trình trích xuất: {2}.', [
        session.file.displayName,
        formatBytes(session.file.bytes),
        session.extraction?.parser || 'N/A',
      ]),
    });

    const initialChunks = initializeChunksFromProposals(session.proposals, session.extraction);
    setChunks(initialChunks);
    setOriginForm({ ...INITIAL_ORIGIN_FORM_STATE });
    setIncludeOrigin(false);
    setReviewConfirmed(false);
    setFieldErrors({});
    setViewTab('editor');
  }, []);

  const handleResumeSession = (session: PreviewSession) => {
    if (session.state === 'CONSUMED' && session.receipt?.created?.source?.id) {
      setIsSessionsModalOpen(false);
      navigate(`/knowledge/sources/${session.receipt.created.source.id}`, {
        state: {
          infoMessage: t('Phiên nhập này đã được xác nhận tạo hồ sơ.'),
        },
      });
      return;
    }
    setIsConfirmModalOpen(false);
    handleUploadSuccess(session);
  };

  // Add manual chunk from KIA-Entry button
  const handleAddManualChunkFromEntry = () => {
    if (chunks.length >= 20 || !canWrite) return;
    setChunks(prev => [
      ...prev,
      {
        chunk: {
          clientChunkKey: generateUUID(),
          title: `${t('Mảnh tri thức')} #${prev.length + 1}`,
          topic: 'GENERAL',
          stage: null,
          content: '',
          originalExcerpt: null,
          locator: null,
          applicabilityNotes: null,
          measurementNotes: null,
        },
        selectedSpans: [],
        locatorStatus: 'UNVERIFIED',
      },
    ]);
    ai.setWorkflowStage('IDLE');
    setViewTab('editor');
  };

  // Start / Check Storage Opt-in before Apply Diff
  const handleOpenApplyPreview = async () => {
    if (ai.selectedSuggestions.length === 0) return;
    const guard = captureContinuationGuard();

    if (storageMode === 'UNDECIDED') {
      if (actorId && activeSession) {
        const res = await readEditorCasState(actorId, activeSession.id, activeBlockMapHash);
        if (!isContinuationValid(guard)) {
          pendingApplyAfterStorageRef.current = false;
          return;
        }
        if (!res.available) {
          setStorageUnavailableReason(
            t('Kho lưu trữ trình duyệt không khả dụng. Cần chấp nhận chế độ chỉ dùng trong bộ nhớ trước khi áp dụng.')
          );
          pendingApplyAfterStorageRef.current = true;
          setIsStorageModalOpen(true);
          return;
        }
        if (res.actorScope?.writable && !res.scopeClosed) {
          casExpectedEpochRef.current = res.actorScope.scopeEpoch;
          setStorageMode('PERSISTED');
        } else {
          pendingApplyAfterStorageRef.current = true;
          setIsStorageModalOpen(true);
          return;
        }
      }
    }

    // Re-check fresh GET eligibility right before opening Apply diff modal
    setApplyError(null);
    const check = await ai.verifyApplyEligibility();
    if (!isContinuationValid(guard)) return;
    if (!check.eligible) {
      return;
    }
    setIsApplyModalOpen(true);
  };

  const handleStorageOptIn = async () => {
    if (!actorId || !activeSession || !isAuthenticated) return;
    const guard = captureContinuationGuard();

    const failClosedOnRace = (message: string) => {
      casExpectedEpochRef.current = null;
      casExpectedInstanceRef.current = null;
      casExpectedVersionRef.current = 0;
      casExpectedHashRef.current = null;
      pendingApplyAfterStorageRef.current = false;
      setStorageMode('MEMORY_ONLY');
      setStorageUnavailableReason(message);
    };

    // Freeze persisted actor-scope identity BEFORE launching async ownership readback
    const preCasState = await readEditorCasState(actorId, activeSession.id, activeBlockMapHash);
    if (!isContinuationValid(guard)) {
      failClosedOnRace(
        t('Phiên đăng nhập hoặc trạng thái lưu cục bộ đã thay đổi. Vui lòng xác thực lại trước khi lưu.')
      );
      return;
    }
    if (!preCasState.available) {
      setStorageUnavailableReason(
        t('Kho lưu trữ trình duyệt không khả dụng. Bạn có thể chọn chế độ chỉ lưu trong phiên.')
      );
      return;
    }

    const precondition: ReopenScopePrecondition = {
      expectedScopeExists: Boolean(preCasState.actorScope),
      expectedScopeEpoch: preCasState.actorScope?.scopeEpoch ?? null,
      expectedWritable: Boolean(preCasState.actorScope?.writable),
      expectedFenceToken: guard.fenceToken,
    };

    // F3 Gate: verify authenticated ownership via fresh preview readback BEFORE reopening IDB actor scope
    try {
      const verified = await getImportPreview(activeSession.id);
      if (!isContinuationValid(guard)) {
        failClosedOnRace(
          t('Phiên đăng nhập hoặc phạm vi lưu đã đóng trong lúc xác thực. Nội dung đang giữ trong bộ nhớ phiên.')
        );
        return;
      }
      if (!verified || verified.id !== activeSession.id || verified.state === 'CONSUMED' || verified.state === 'CANCELLED') {
        setStorageUnavailableReason(
          t('Phiên nhập không còn hợp lệ hoặc bạn không còn quyền sở hữu để lưu cục bộ.')
        );
        return;
      }
    } catch (err: unknown) {
      if (!isContinuationValid(guard)) {
        failClosedOnRace(
          t('Phiên đăng nhập hoặc phạm vi lưu đã đóng trong lúc xác thực. Nội dung đang giữ trong bộ nhớ phiên.')
        );
        return;
      }
      const parsed = parseImportError(
        err,
        t('Không thể xác thực lại quyền sở hữu phiên nhập. Vui lòng đăng nhập lại hoặc chọn chế độ chỉ dùng trong phiên.')
      );
      setStorageUnavailableReason(parsed.message);
      return;
    }

    // Conditionally reopen IDB actor scope ONLY if persisted actor scope & fence still match pre-check identity
    const reopened = await reopenAuthenticatedActorScope(actorId, undefined, precondition);
    if (!isContinuationValid(guard)) {
      failClosedOnRace(
        t('Phiên đăng nhập hoặc phạm vi lưu đã thay đổi ở tab khác. Đã giữ nguyên trạng thái đóng để bảo mật.')
      );
      return;
    }
    if (!reopened.ok) {
      failClosedOnRace(reopened.message);
      return;
    }

    // Bind ref cleanly to newly authorized scopeEpoch before running RECONCILE CAS commit
    casExpectedEpochRef.current = reopened.scope.scopeEpoch;
    casExpectedInstanceRef.current = null;
    casExpectedVersionRef.current = 0;
    casExpectedHashRef.current = null;

    const payload = serializeEditorStateToPayload({
      actorId,
      session: activeSession,
      blockMapHash: activeBlockMapHash,
      metadata,
      originForm,
      includeOrigin,
      chunks,
      reviewConfirmed,
    });
    const ok = await runCasMutation({
      kind: 'RECONCILE',
      nextPayload: payload,
      allowInitializeIfAbsent: true,
      expectedFenceToken: reopened.fenceToken,
    });
    if (!isContinuationValid(guard)) {
      failClosedOnRace(
        t('Phiên đăng nhập hoặc phạm vi lưu đã thay đổi trong lúc khởi tạo bản nháp.')
      );
      return;
    }
    if (!ok) return;

    setStorageMode('PERSISTED');
    setActorStoragePreference(actorId, 'PERSISTED');
    setCasCleanupWarning(null);
    setIsStorageModalOpen(false);
    if (pendingApplyAfterStorageRef.current) {
      pendingApplyAfterStorageRef.current = false;
      const check = await ai.verifyApplyEligibility();
      if (isContinuationValid(guard) && check.eligible) setIsApplyModalOpen(true);
    }
  };

  const handleStorageMemoryOnly = async () => {
    const guard = captureContinuationGuard();
    if (actorId) setActorStoragePreference(actorId, 'MEMORY_ONLY');
    setStorageMode('MEMORY_ONLY');
    setIsStorageModalOpen(false);
    if (pendingApplyAfterStorageRef.current) {
      pendingApplyAfterStorageRef.current = false;
      const check = await ai.verifyApplyEligibility();
      if (isContinuationValid(guard) && check.eligible) setIsApplyModalOpen(true);
    }
  };

  // Confirm AI Apply -> CAS mutation + invalidate reviewConfirmed & origin declarationConfirmed
  const handleConfirmAiApply = async (mode: AiApplyMode, targetKeys: string[]) => {
    if (!activeSession || !actorId || applying) return;
    const guard = captureContinuationGuard();
    setApplying(true);
    setApplyError(null);

    try {
      // Fresh server readback before preparing CAS write
      const check = await ai.verifyApplyEligibility();
      if (!isContinuationValid(guard)) {
        setApplying(false);
        setIsApplyModalOpen(false);
        return;
      }
      if (!check.eligible) {
        setApplying(false);
        setApplyError(check.reason);
        return;
      }

      const addedSetBefore = new Set(postApplyInfo?.addedChunkKeys || []);
      const snapshotBefore = serializeEditorStateToPayload({
        actorId,
        session: activeSession,
        blockMapHash: activeBlockMapHash,
        metadata,
        originForm,
        includeOrigin,
        chunks,
        reviewConfirmed,
        addedChunkKeys: addedSetBefore,
      });

      const { nextChunks, addedChunkKeys, suggestionByChunkKey } = buildChunksAfterAiApply({
        existingChunks: chunks,
        selectedSuggestions: ai.selectedSuggestions,
        mode,
        targetKeys,
      });

      // Reset content-bound confirmations (reviewConfirmed, declarationConfirmed, frozenConfirmRecords)
      // while preserving manually entered origin facts and NEVER auto-setting Tier or permissions.
      const nextOriginForm: OriginDraftFormState = {
        ...originForm,
        declarationConfirmed: false,
      };
      const mergedAddedSet = new Set([...addedSetBefore, ...addedChunkKeys]);
      const nextPayload = serializeEditorStateToPayload({
        actorId,
        session: activeSession,
        blockMapHash: activeBlockMapHash,
        metadata,
        originForm: nextOriginForm,
        includeOrigin,
        chunks: nextChunks,
        reviewConfirmed: false,
        addedChunkKeys: mergedAddedSet,
        suggestionByChunkKey,
      });

      if (storageMode === 'PERSISTED') {
        if (!isContinuationValid(guard)) {
          setApplying(false);
          setIsApplyModalOpen(false);
          return;
        }
        const ok = await runCasMutation({
          kind: 'APPLY',
          nextPayload,
          mode,
          targetKeys,
          operationId: check.job.operationId,
          resultHash: check.job.resultHash,
          addedChunkKeys,
          undoSnapshotBefore: snapshotBefore,
          allowInitializeIfAbsent: casExpectedVersionRef.current === 0,
        });
        if (!isContinuationValid(guard) || !ok) {
          setApplying(false);
          setIsApplyModalOpen(false);
          return;
        }
      }

      lastSavedPayloadJsonRef.current = JSON.stringify(nextPayload);
      setUndoSnapshotMemory(snapshotBefore);
      setChunks(nextChunks);
      setOriginForm(nextOriginForm);
      setReviewConfirmed(false);
      setFrozenConfirmRecords(prev => {
        const next = { ...prev };
        delete next[activeSession.id];
        return next;
      });
      setPostApplyInfo({
        addedCount: addedChunkKeys.length,
        addedChunkKeys: Array.from(mergedAddedSet),
      });
      setIsApplyModalOpen(false);
      ai.setWorkflowStage('IDLE');
      setViewTab('editor');
    } finally {
      setApplying(false);
    }
  };

  // Undo last Apply as a NEW CAS mutation
  const handleUndoAiApply = async () => {
    if (!activeSession || !actorId || !undoSnapshotMemory || undoing) return;
    const guard = captureContinuationGuard();
    setUndoing(true);
    try {
      const restored = deserializePayloadToEditorState(undoSnapshotMemory);
      if (storageMode === 'PERSISTED') {
        const ok = await runCasMutation({
          kind: 'UNDO',
          nextPayload: undoSnapshotMemory,
          undoSnapshotBefore: null,
          allowInitializeIfAbsent: casExpectedVersionRef.current === 0,
        });
        if (!isContinuationValid(guard) || !ok) return;
      }
      if (!isContinuationValid(guard)) return;
      lastSavedPayloadJsonRef.current = JSON.stringify(undoSnapshotMemory);
      setMetadata(restored.metadata);
      setOriginForm({
        ...restored.originForm,
        declarationConfirmed: false,
      });
      setIncludeOrigin(restored.includeOrigin);
      setChunks(restored.chunks);
      setReviewConfirmed(false);
      setFrozenConfirmRecords(prev => {
        const next = { ...prev };
        delete next[activeSession.id];
        return next;
      });
      setUndoSnapshotMemory(null);
      setPostApplyInfo(
        restored.addedChunkKeys.length > 0
          ? {
              addedCount: restored.addedChunkKeys.length,
              addedChunkKeys: restored.addedChunkKeys,
            }
          : null
      );
    } finally {
      setUndoing(false);
    }
  };

  // Resolve Two-Tab CAS Conflict safely: NEVER adopt closed/rotated scopeEpoch without fresh auth ownership check
  const handleViewCurrentSavedBuffer = async () => {
    if (!casConflict) return;
    const guard = captureContinuationGuard();
    const { persistedScope, persistedBuffer, scopeClosed } = casConflict;
    const expectedEpoch = casExpectedEpochRef.current;

    // F3 Fence: closed scope, missing persisted buffer, or rotated scopeEpoch must NEVER re-enable writes blindly
    if (
      scopeClosed ||
      !persistedScope?.writable ||
      !persistedBuffer ||
      !expectedEpoch ||
      persistedScope.scopeEpoch !== expectedEpoch
    ) {
      casExpectedEpochRef.current = null;
      casExpectedInstanceRef.current = persistedBuffer?.bufferInstance ?? null;
      casExpectedVersionRef.current = persistedBuffer?.persistedVersion ?? 0;
      casExpectedHashRef.current = persistedBuffer?.bufferHash ?? null;
      setStorageMode('MEMORY_ONLY');

      // Explicitly verify current authenticated ownership via server preview readback
      let ownershipOk = false;
      if (activeSession) {
        try {
          const verified = await getImportPreview(activeSession.id);
          if (!isContinuationValid(guard)) {
            setCasConflict(null);
            return;
          }
          ownershipOk = Boolean(
            verified &&
              verified.id === activeSession.id &&
              verified.state !== 'CONSUMED' &&
              verified.state !== 'CANCELLED'
          );
        } catch {
          ownershipOk = false;
        }
      }

      setStorageUnavailableReason(
        ownershipOk
          ? t('Phạm vi lưu trước đó đã đóng hoặc đổi phiên. Nội dung hiện tại được giữ trong bộ nhớ phiên; cần xác nhận lưu lại nếu muốn tiếp tục lưu cục bộ.')
          : t('Phiên lưu cục bộ đã bị khóa do đăng xuất hoặc hết quyền sở hữu. Đã chuyển sang chế độ chỉ lưu trong phiên.')
      );
      setCasConflict(null);
      return;
    }

    // Legitimate same-actor active-epoch multi-tab conflict: adopt current saved buffer cleanly
    casExpectedEpochRef.current = persistedScope.scopeEpoch;
    casExpectedInstanceRef.current = persistedBuffer.bufferInstance;
    casExpectedVersionRef.current = persistedBuffer.persistedVersion;
    casExpectedHashRef.current = persistedBuffer.bufferHash;
    lastSavedPayloadJsonRef.current = JSON.stringify(persistedBuffer.payload);
    const loaded = deserializePayloadToEditorState(persistedBuffer.payload);
    setMetadata(loaded.metadata);
    setOriginForm(loaded.originForm);
    setIncludeOrigin(loaded.includeOrigin);
    setChunks(loaded.chunks);
    setReviewConfirmed(loaded.reviewConfirmed);
    setPostApplyInfo(
      loaded.addedChunkKeys.length > 0
        ? { addedCount: loaded.addedChunkKeys.length, addedChunkKeys: loaded.addedChunkKeys }
        : null
    );
    setCasConflict(null);
  };

  // Explicit Leave Guard (UI-F02)
  const requestProtectedNavigation = (action: () => void) => {
    const hasPendingWork =
      Boolean(activeSession) &&
      (chunks.length > 0 ||
        ai.workflowStage === 'REVIEW' ||
        ai.workflowStage === 'WAITING' ||
        ai.workflowStage === 'ADMISSION_UNKNOWN' ||
        ai.workflowStage === 'OUTCOME_UNKNOWN');
    if (!hasPendingWork) {
      action();
      return;
    }
    setPendingNavAction(() => action);
    setIsLeaveModalOpen(true);
  };

  const buildConfirmPayload = (overrideRequestId?: string): {
    originPayload?: OriginDeclaration;
    contentSignature: string;
    preparedRequest: ConfirmRequest;
  } | null => {
    if (!activeSession) return null;

    const shouldSendOrigin = includeOrigin || hasAnyOriginFormInput(originForm);
    let originPayload: OriginDeclaration | undefined;
    if (shouldSendOrigin) {
      const originCheck = buildAndValidateDraftOrigin(originForm);
      if (Object.keys(originCheck.fieldErrors).length > 0 || !originCheck.payload) {
        setFieldErrors(originCheck.fieldErrors);
        return null;
      }
      originPayload = originCheck.payload;
    }

    const contentSignature = computeContentSignature(metadata, chunks, originPayload);
    const bindings: Binding[] = chunks.map(c => ({
      clientChunkKey: c.chunk.clientChunkKey,
      selectedSpans: c.selectedSpans,
      locatorStatus: c.locatorStatus,
    }));

    const preparedRequest: ConfirmRequest = {
      requestId: overrideRequestId || generateUUID(),
      version: activeSession.version,
      reviewConfirmed: true,
      metadata: {
        ...metadata,
        sourceType: metadata.sourceType as SourceType,
      },
      chunks: chunks.map(c => ({
        ...c.chunk,
        topic: c.chunk.topic as Topic,
      })),
      bindings,
      ...(originPayload ? { origin: originPayload } : {}),
    };

    return { originPayload, contentSignature, preparedRequest };
  };

  const handleProceedToConfirm = () => {
    if (!activeSession) return;
    if (!metadata.sourceType || !String(metadata.sourceType).trim()) return;
    if (chunks.some(c => !c.chunk.topic || !String(c.chunk.topic).trim())) return;

    setFieldErrors({});

    const built = buildConfirmPayload();
    if (!built) return;

    const existingRecord = frozenConfirmRecords[activeSession.id];
    if (existingRecord) {
      if (existingRecord.outcome === 'uncertain') {
        setIsConfirmModalOpen(true);
        return;
      }
      if (
        existingRecord.version === activeSession.version &&
        existingRecord.contentSignature === built.contentSignature
      ) {
        setIsConfirmModalOpen(true);
        return;
      }
    }

    const newRecord: FrozenConfirmRecord = {
      importId: activeSession.id,
      version: activeSession.version,
      requestId: built.preparedRequest.requestId,
      contentSignature: built.contentSignature,
      preparedRequest: built.preparedRequest,
      inFlight: false,
    };

    setFrozenConfirmRecords(prev => ({
      ...prev,
      [activeSession.id]: newRecord,
    }));
    setIsConfirmModalOpen(true);
  };

  const handleRegenerateConfirmRequestId = () => {
    if (!activeSession) return;
    const built = buildConfirmPayload(generateUUID());
    if (!built) return;
    setFrozenConfirmRecords(prev => ({
      ...prev,
      [activeSession.id]: {
        importId: activeSession.id,
        version: activeSession.version,
        requestId: built.preparedRequest.requestId,
        contentSignature: built.contentSignature,
        preparedRequest: built.preparedRequest,
        inFlight: false,
      },
    }));
  };

  const handleRecordOutcome = (
    outcome: 'uncertain' | 'error' | 'success',
    validationErrors?: Record<string, string>
  ) => {
    if (!activeSession) return;
    if (validationErrors && Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
    }
    setFrozenConfirmRecords(prev => {
      const cur = prev[activeSession.id];
      if (!cur) return prev;
      return {
        ...prev,
        [activeSession.id]: {
          ...cur,
          outcome,
          inFlight: false,
        },
      };
    });
  };

  const handleCancelSession = async () => {
    if (!activeSession) return;
    if (
      !confirm(
        t('Bạn có chắc chắn muốn hủy phiên làm việc này? Mọi nội dung đang biên tập trong bộ nhớ sẽ bị hủy.')
      )
    ) {
      return;
    }

    setCancellingSession(true);
    try {
      await deleteImportPreview(activeSession.id, activeSession.version);
    } catch (err: unknown) {
      console.warn('Lỗi khi hủy phiên preview phía máy chủ:', err);
    } finally {
      if (actorId) {
        await clearSinglePreviewBuffer(actorId, activeSession.id, activeBlockMapHash);
      }
      setCancellingSession(false);
      setFrozenConfirmRecords(prev => {
        const next = { ...prev };
        delete next[activeSession.id];
        return next;
      });
      setActiveSession(null);
      setMetadata(DEFAULT_METADATA);
      setChunks([]);
      setReviewConfirmed(false);
      setPostApplyInfo(null);
      setUndoSnapshotMemory(null);
      ai.resetAll();
    }
  };

  const handleConfirmSuccess = async (receipt: ConfirmReceipt) => {
    setIsConfirmModalOpen(false);
    if (activeSession) {
      if (actorId) {
        await clearSinglePreviewBuffer(actorId, activeSession.id, activeBlockMapHash);
      }
      setFrozenConfirmRecords(prev => {
        const next = { ...prev };
        delete next[activeSession.id];
        return next;
      });
    }
    setActiveSession(null);
    ai.resetAll();
    const targetSourceId = receipt.created.source.id;
    navigate(`/knowledge/sources/${targetSourceId}`, {
      state: {
        successMessage: t('Đã nhập và tạo thành công hồ sơ bản nháp từ tài liệu ({0} mảnh tri thức).', [
          receipt.created.revision.chunks.length,
        ]),
      },
    });
  };

  const isInAiReviewWorkspace =
    Boolean(activeSession?.extraction) &&
    ai.workflowStage === 'REVIEW' &&
    Boolean(ai.currentResult) &&
    Boolean(ai.jobView) &&
    !isAiTombstoneView(ai.jobView!);

  return (
    <div className={isInAiReviewWorkspace ? 'space-y-3' : 'space-y-6'}>
      {/* Cleanup failure visible warning banner (F3 fail-visible privacy hygiene) */}
      {casCleanupWarning && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E] dark:border-[#854D0E] dark:bg-[#3A2B15] dark:text-[#FDE68A]"
          data-testid="kia-cleanup-warning-banner"
        >
          <span>{casCleanupWarning}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void clearImportAiStorageForActor(actorId).then(res => {
                  if (res.ok) {
                    setCasCleanupWarning(null);
                  } else if (res.error) {
                    setCasCleanupWarning(res.error);
                  }
                });
              }}
              className="rounded-lg border border-[#F59E0B] bg-white px-2.5 py-1 font-semibold text-[#92400E] hover:bg-[#FEF3C7] dark:bg-[#1E293B] dark:text-[#FDE68A]"
            >
              {t('Thử xóa lại')}
            </button>
            <button
              type="button"
              onClick={() => {
                clearCasCleanupWarning();
                setCasCleanupWarning(null);
              }}
              className="underline hover:opacity-80"
            >
              {t('Ẩn')}
            </button>
          </div>
        </div>
      )}

      {/* Top Header & Breadcrumb (non-AI-review pages retain full Document Import header) */}
      {!isInAiReviewWorkspace && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-border pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-gray mb-1">
              <Link
                to="/knowledge/sources"
                onClick={e => {
                  if (activeSession) {
                    e.preventDefault();
                    requestProtectedNavigation(() => navigate('/knowledge/sources'));
                  }
                }}
                className="hover:text-text transition-colors"
              >
                {t('Nguồn tri thức')}
              </Link>
              <span>/</span>
              <span className="text-text font-semibold">{t('Nhập tài liệu tự động')}</span>
            </div>
            <h1 className="text-xl md:text-2xl font-bold text-text flex items-center gap-2">
              <span className="material-symbols-outlined text-navy dark:text-blue text-2xl">
                upload_file
              </span>
              {t('Nhập tài liệu tri thức (Document Import)')}
            </h1>
          </div>

          {/* Header Right Action */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsSessionsModalOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-semibold text-text shadow-sm hover:bg-border/30 transition-colors"
            >
              <span className="material-symbols-outlined text-base text-gray">history</span>
              {t('Phiên chờ xác nhận')}
            </button>
          </div>
        </div>
      )}

      {/* Single Stitch-aligned breadcrumb in AI Review Workspace (F6: avoids duplicate desktop header) */}
      {isInAiReviewWorkspace && (
        <div data-testid="kia-review-breadcrumb">
          <div className="hidden lg:flex items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
            <Link
              to="/knowledge/sources"
              onClick={e => {
                if (activeSession) {
                  e.preventDefault();
                  requestProtectedNavigation(() => navigate('/knowledge/sources'));
                }
              }}
              className="hover:text-[#14213D] dark:hover:text-[#F8FAFC] transition-colors"
            >
              {t('Nguồn tri thức')}
            </Link>
            <span>/</span>
            <span className="font-semibold text-[#14213D] dark:text-[#F8FAFC]">
              {t('Nhập tài liệu')}
            </span>
          </div>
          <div className="lg:hidden">
            <Link
              to="/knowledge/sources"
              onClick={e => {
                if (activeSession) {
                  e.preventDefault();
                  requestProtectedNavigation(() => navigate('/knowledge/sources'));
                }
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-[#1F5CA9] dark:text-[#60A5FA]"
            >
              <span>←</span>
              <span>{t('Nguồn tri thức')}</span>
            </Link>
          </div>
        </div>
      )}

      {/* Capabilities Loading / Error Banner */}
      {loadingCapabilities && (
        <div className="rounded-xl border border-border bg-card p-4 text-center text-xs text-gray">
          <div className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-navy border-t-transparent dark:border-blue dark:border-t-transparent mr-2 align-middle" />
          {t('Đang kiểm tra khả năng hỗ trợ nhập tài liệu...')}
        </div>
      )}

      {capabilitiesError && (
        <div className="rounded-xl border border-coral/40 bg-coral/10 p-4 text-xs text-coral dark:bg-coral/20 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-base">error</span>
            <span>{capabilitiesError}</span>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="underline font-semibold hover:text-coral/80"
          >
            {t('Thử lại')}
          </button>
        </div>
      )}

      {/* Main Flow: STEP 1 Upload vs STEP 2 Workspace */}
      {!activeSession ? (
        <ImportUploadStep
          capabilities={capabilities}
          onUploadSuccess={handleUploadSuccess}
          onOpenSessions={() => setIsSessionsModalOpen(true)}
          canWrite={canWrite}
          disabledReason={writeDisabledReason}
        />
      ) : (
        <div className="space-y-6">
          {/* Active Session Status Bar (hidden when AI Review workspace renders its own dedicated file summary bar) */}
          {!isInAiReviewWorkspace && (
          <div className="flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#334155] dark:bg-[#1E293B]">
            <div className="flex items-center gap-3 min-w-0">
              <span className="material-symbols-outlined text-2xl text-navy dark:text-blue shrink-0">
                description
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold text-text truncate max-w-md">
                    {activeSession.file.displayName}
                  </p>
                  <span className="rounded-md bg-navy/15 text-navy dark:bg-blue/20 dark:text-blue px-2 py-0.5 text-[11px] font-bold">
                    v{activeSession.version}
                  </span>
                  {storageMode === 'MEMORY_ONLY' && (
                    <span className="rounded-md border border-[#FCD34D] bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-medium text-[#92400E] dark:border-[#854D0E] dark:bg-[#3A2B15] dark:text-[#FDE68A]">
                      {t('Chỉ lưu trong phiên')}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-gray">
                  <span>{formatBytes(activeSession.file.bytes)}</span>
                  <span>•</span>
                  <span>
                    {activeSession.extraction?.counters.utf16Units.toLocaleString()} {t('ký tự')}
                  </span>
                  <span>•</span>
                  <span className="font-semibold text-amber">
                    {t('Hết hạn sau:')} {formatTimeRemaining(activeSession.expiresAt).text}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!isInAiReviewWorkspace && (
                <div className="flex items-center rounded-xl bg-bg p-1 border border-border lg:hidden">
                  <button
                    type="button"
                    onClick={() => setViewTab('editor')}
                    className={`min-h-[44px] rounded-lg px-2.5 py-1 text-xs font-semibold ${
                      viewTab === 'editor' ? 'bg-card text-text shadow-sm' : 'text-gray hover:text-text'
                    }`}
                  >
                    {t('Biên tập mảnh')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewTab('extraction')}
                    className={`min-h-[44px] rounded-lg px-2.5 py-1 text-xs font-semibold ${
                      viewTab === 'extraction' ? 'bg-card text-text shadow-sm' : 'text-gray hover:text-text'
                    }`}
                  >
                    {t('Xem văn bản gốc')}
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setIsStorageModalOpen(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-border bg-bg px-3 py-1.5 text-xs font-semibold text-text hover:bg-surface-hover transition-colors"
                data-testid="kia-storage-settings-btn"
              >
                {storageMode === 'PERSISTED' ? t('Lưu cục bộ: Bật') : t('Tùy chọn lưu bản nháp')}
              </button>

              <button
                type="button"
                onClick={handleCancelSession}
                disabled={cancellingSession}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-border bg-bg px-3 py-1.5 text-xs font-semibold text-coral hover:bg-coral/10 hover:border-coral/40 transition-colors disabled:opacity-40"
              >
                <span className="material-symbols-outlined text-sm">close</span>
                {t('Hủy phiên')}
              </button>
            </div>
          </div>
          )}

          {isInAiReviewWorkspace && activeSession.extraction && ai.currentResult && ai.jobView && !isAiTombstoneView(ai.jobView) ? (
            <>
              <KiaReviewWorkspace
                file={activeSession.file}
                extraction={activeSession.extraction}
                expiresAt={activeSession.expiresAt}
                sourceMap={ai.sourceMap}
                jobView={ai.jobView}
                result={ai.currentResult}
                reviewDrafts={ai.reviewDrafts}
                selectedSuggestions={ai.selectedSuggestions}
                existingChunkCount={chunks.length}
                reviewFilter={ai.reviewFilter}
                onReviewFilterChange={ai.setReviewFilter}
                onUpdateDraft={ai.updateSuggestionDraft}
                onSelectAllEligible={() => ai.selectAllEligibleSuggestions(0)}
                onClearSelected={ai.clearSelectedSuggestions}
                onChangeScope={() => void ai.setWorkflowStage('SCOPE_SELECT')}
                onContinueManual={() => {
                  ai.setWorkflowStage('IDLE');
                  setViewTab('editor');
                }}
                onPreviewApply={() => void handleOpenApplyPreview()}
              />

              {/* Collapsed Origin Disclosure matching Stitch desktop review frame */}
              <div
                className="hidden lg:block rounded-xl border border-[#E2E8F0] bg-white dark:border-[#334155] dark:bg-[#1E293B]"
                data-testid="kia-review-origin-disclosure"
              >
                <button
                  type="button"
                  onClick={() => setIsReviewOriginExpanded(prev => !prev)}
                  aria-expanded={isReviewOriginExpanded}
                  className="flex w-full items-center justify-between px-4 py-3 text-left"
                >
                  <span className="flex items-center gap-2 text-sm font-bold text-[#14213D] dark:text-[#F8FAFC]">
                    <span className="text-[#64748B] dark:text-[#94A3B8]">
                      {isReviewOriginExpanded ? '⌃' : '⌄'}
                    </span>
                    <span>{t('Khai báo xuất xứ tri thức')}</span>
                  </span>
                  <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                    {isReviewOriginExpanded ? t('Thu gọn') : t('Đã thu gọn')}
                  </span>
                </button>
                {isReviewOriginExpanded && (
                  <div className="border-t border-[#E2E8F0] p-4 dark:border-[#334155]">
                    <KnowledgeOriginSection
                      value={originForm}
                      onChange={setOriginForm}
                      fieldErrors={fieldErrors}
                      metadataAuthors={metadata.authors}
                      disabled={!canWrite}
                      isIncluded={includeOrigin}
                      onIncludeChange={setIncludeOrigin}
                      allowOmitToggle
                    />
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {/* UI-A01: Entry Card beside manual controls */}
              <KiaEntryCard
                filename={activeSession.file.displayName}
                aiCapabilities={ai.aiCapabilities}
                loadingCapabilities={ai.loadingCapabilities}
                loadingSourceMap={ai.loadingSourceMap}
                capabilitiesError={ai.capabilitiesError}
                hasActiveJob={Boolean(
                  ai.jobView &&
                    !isAiTombstoneView(ai.jobView) &&
                    ['QUEUED', 'RUNNING', 'RETRY_WAIT', 'CANCEL_REQUESTED'].includes(ai.jobView.state)
                )}
                hasReadySuggestions={Boolean(
                  ai.jobView &&
                    !isAiTombstoneView(ai.jobView) &&
                    ai.jobView.state === 'SUCCEEDED' &&
                    ai.jobView.contentAvailable
                )}
                disabled={!canWrite}
                onAddManualChunk={handleAddManualChunkFromEntry}
                onTriggerAiSuggest={() => void ai.openAiWorkflow()}
              />

              {/* UI-D02: Post-Apply Banner + Undo */}
              {postApplyInfo && (
                <KiaPostApplyBanner
                  addedCount={postApplyInfo.addedCount}
                  addedChunkKeys={postApplyInfo.addedChunkKeys}
                  chunks={chunks}
                  canUndo={Boolean(undoSnapshotMemory)}
                  undoing={undoing}
                  onUndo={() => void handleUndoAiApply()}
                />
              )}

              {/* Standard Manual Workspace Grid */}
              <div className="grid gap-6 lg:grid-cols-12">
                <div
                  className={`lg:col-span-5 ${
                    viewTab === 'extraction' ? 'block' : 'hidden lg:block'
                  }`}
                >
                  <div className="lg:sticky lg:top-4">
                    <ExtractedTextPanel
                      file={activeSession.file}
                      extraction={activeSession.extraction}
                    />
                  </div>
                </div>

                <div
                  className={`lg:col-span-7 ${
                    viewTab === 'editor' ? 'block' : 'hidden lg:block'
                  }`}
                >
                  <ImportChunkEditor
                    metadata={metadata}
                    onMetadataChange={setMetadata}
                    originForm={originForm}
                    onOriginFormChange={setOriginForm}
                    includeOrigin={includeOrigin}
                    onIncludeOriginChange={setIncludeOrigin}
                    chunks={chunks}
                    onChunksChange={setChunks}
                    extraction={activeSession.extraction}
                    metadataSuggestion={activeSession.metadataSuggestion}
                    reviewConfirmed={reviewConfirmed}
                    onReviewConfirmedChange={setReviewConfirmed}
                    onProceedToConfirm={handleProceedToConfirm}
                    fieldErrors={fieldErrors}
                    disabled={!canWrite}
                  />
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* UI-A02: Scope Selector Modal */}
      {activeSession?.extraction && ai.sourceMap && ai.aiCapabilities && (
        <KiaScopeSelectorModal
          isOpen={ai.workflowStage === 'SCOPE_SELECT'}
          onClose={() => ai.setWorkflowStage('IDLE')}
          onContinue={() => ai.setWorkflowStage('CONSENT')}
          sourceMap={ai.sourceMap}
          extraction={activeSession.extraction}
          capabilities={ai.aiCapabilities}
          selectionRange={ai.selectionRange}
          onSelectionChange={ai.setSelectionRange}
        />
      )}

      {/* UI-A03: Explicit Consent Modal */}
      {ai.scopeMetrics && ai.aiCapabilities && (
        <KiaConsentModal
          isOpen={ai.workflowStage === 'CONSENT'}
          onBack={() => ai.setWorkflowStage('SCOPE_SELECT')}
          onClose={() => ai.setWorkflowStage('IDLE')}
          onConfirmSubmit={() => void ai.submitSuggestionRequest(false)}
          submitting={ai.submitting}
          providerName={ai.aiCapabilities.provider}
          scopeMetrics={ai.scopeMetrics}
        />
      )}

      {/* UI-B01..B03 / E01..E04 / F03: Job Progress & Recovery Modal */}
      {activeSession && (
        <KiaJobStatusModal
          workflowStage={ai.workflowStage}
          sessionExpiresAt={activeSession.expiresAt}
          pendingOp={ai.pendingOp}
          jobView={ai.jobView}
          jobError={ai.jobError}
          capabilitiesError={ai.capabilitiesError}
          sourceMapError={ai.sourceMapError}
          submitting={ai.submitting}
          cancelling={ai.cancelling}
          admissionLookupCheckedOnce={ai.admissionLookupCheckedOnce}
          lastLookupWas404={ai.lastLookupWas404}
          pollStoppedByLimit={ai.pollStoppedByLimit}
          onCloseToManual={() => ai.setWorkflowStage('IDLE')}
          onCheckStatus={() => void ai.checkCurrentOperationStatus()}
          onResendSameRequest={() => void ai.submitSuggestionRequest(true)}
          onConfirmCancel={() => void ai.cancelCurrentJob()}
          onReuploadNewSession={() => {
            ai.resetAll();
            setActiveSession(null);
            setMetadata(DEFAULT_METADATA);
            setChunks([]);
          }}
          onCompareSourceAgain={() => void ai.openAiWorkflow()}
          onCheckAvailability={() => void ai.fetchCapabilities(true)}
          onReauthSameActor={() => {
            void logout();
          }}
        />
      )}

      {/* UI-D01: Apply Diff Modal */}
      {isApplyModalOpen && (
        <KiaApplyDiffModal
          isOpen={isApplyModalOpen}
          onClose={() => setIsApplyModalOpen(false)}
          onConfirmApply={(mode, targets) => void handleConfirmAiApply(mode, targets)}
          applying={applying}
          existingChunks={chunks}
          selectedSuggestions={ai.selectedSuggestions}
          applyError={applyError}
        />
      )}

      {/* UI-F01: Browser Storage Opt-In / Memory-Only Warning Modal */}
      <KiaStorageConsentModal
        isOpen={isStorageModalOpen}
        storageUnavailableReason={storageUnavailableReason}
        onAcceptMemoryOnly={() => void handleStorageMemoryOnly()}
        onOptInLocalStorage={() => void handleStorageOptIn()}
        onClose={() => {
          pendingApplyAfterStorageRef.current = false;
          setIsStorageModalOpen(false);
        }}
      />

      {/* UI-F02: Leave Review Screen Confirmation Modal */}
      <KiaLeaveGuardModal
        isOpen={isLeaveModalOpen}
        hasActiveAiJob={
          ai.workflowStage === 'WAITING' ||
          ai.workflowStage === 'ADMISSION_UNKNOWN' ||
          ai.workflowStage === 'OUTCOME_UNKNOWN'
        }
        isMemoryOnly={storageMode === 'MEMORY_ONLY'}
        onStay={() => {
          setPendingNavAction(null);
          setIsLeaveModalOpen(false);
        }}
        onLeave={() => {
          const fn = pendingNavAction;
          setPendingNavAction(null);
          setIsLeaveModalOpen(false);
          fn?.();
        }}
      />

      {/* Two-Tab IndexedDB CAS Conflict Modal */}
      <KiaCasConflictModal
        conflict={casConflict}
        onViewCurrentSaved={() => void handleViewCurrentSavedBuffer()}
        onDismissKeepLocal={() => setCasConflict(null)}
      />

      {/* Existing DRAFT Confirmation Modal (UI-D03) */}
      {activeSession && isConfirmModalOpen && frozenConfirmRecords[activeSession.id] && (
        <ImportConfirmModal
          isOpen={isConfirmModalOpen}
          onClose={() => setIsConfirmModalOpen(false)}
          previewSession={activeSession}
          preparedRequest={frozenConfirmRecords[activeSession.id].preparedRequest}
          metadata={frozenConfirmRecords[activeSession.id].preparedRequest.metadata}
          chunks={chunks}
          onConfirmSuccess={handleConfirmSuccess}
          onRecordOutcome={handleRecordOutcome}
          onRegenerateRequestId={handleRegenerateConfirmRequestId}
        />
      )}

      {/* Existing Unconfirmed Sessions List Modal (UI-F04) */}
      <ImportSessionsModal
        isOpen={isSessionsModalOpen}
        onClose={() => setIsSessionsModalOpen(false)}
        onResumeSession={handleResumeSession}
      />
    </div>
  );
}
