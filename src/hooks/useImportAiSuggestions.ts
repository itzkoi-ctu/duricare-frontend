/**
 * KNOWLEDGE-IMPORT-AI-001 (KIA-1 / C0-v3) State Controller Hook
 * Orchestrates capabilities, source-map, frozen admission, finite polling,
 * cancellation, review validation, apply eligibility, and CAS coordination.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  cancelAiSuggestionJob,
  createAiSuggestionJob,
  getAiCapabilities,
  getAiSourceMap,
  getAiSuggestionJob,
  parseAiError,
} from '../api/importAi';
import {
  KIA_BUDGET_POLICY_VERSION,
  KIA_CONTRACT_VERSION,
  KIA_OUTPUT_SCHEMA_VERSION,
  KIA_PROMPT_VERSION,
  KIA_SCOPE_CONSENT_VERSION,
  isAiTombstoneView,
  type AiCapabilities,
  type AiCreateRequest,
  type AiJobResponse,
  type AiJobView,
  type AiResult,
  type AiSelectionRange,
  type AiSourceMap,
  type AiSuggestion,
  type AiSuggestionReviewDraft,
  type ParsedAiError,
  type PendingOperationRecord,
} from '../types/importAi';
import type { PreviewSession } from '../types/import';
import {
  computeSelectionHash,
  evaluateBlockSelection,
  evaluateSuggestionApplyEligibility,
} from '../utils/importAiCanon';
import {
  clearPendingOperationRecord,
  generateCasUuid,
  loadPendingOperationRecord,
  savePendingOperationRecord,
} from '../utils/importAiCas';

const POLL_INTERVAL_MS = 5000;
const MAX_READS_PER_JOB = 60;

export type AiWorkflowStage =
  | 'IDLE'
  | 'SCOPE_SELECT'
  | 'CONSENT'
  | 'WAITING'
  | 'ADMISSION_UNKNOWN'
  | 'OUTCOME_UNKNOWN'
  | 'REVIEW'
  | 'NO_SUGGESTIONS'
  | 'ERROR'
  | 'EXPIRED'
  | 'STALE'
  | 'PERMISSION_DENIED';

const ACTIVE_STATES = new Set(['QUEUED', 'RUNNING', 'RETRY_WAIT', 'CANCEL_REQUESTED']);

function initializeReviewDrafts(result: AiResult | null): Record<string, AiSuggestionReviewDraft> {
  if (!result) return {};
  const map: Record<string, AiSuggestionReviewDraft> = {};
  for (const s of result.suggestions) {
    map[s.suggestionId] = {
      suggestionId: s.suggestionId,
      clientChunkKey: s.clientChunkKey,
      title: s.title,
      topic: s.topic,
      stage: s.stage,
      applicabilityNotes: null,
      measurementNotes: null,
      reviewed: false,
      selected: false,
    };
  }
  return map;
}

export interface UseImportAiSuggestionsParams {
  actorId: string | null;
  canWriteImport: boolean;
  session: PreviewSession | null;
  existingChunkCount: number;
}

export function useImportAiSuggestions({
  actorId,
  canWriteImport,
  session,
  existingChunkCount,
}: UseImportAiSuggestionsParams) {
  const [aiCapabilities, setAiCapabilities] = useState<AiCapabilities | null>(null);
  const [loadingCapabilities, setLoadingCapabilities] = useState(false);
  const [capabilitiesError, setCapabilitiesError] = useState<ParsedAiError | null>(null);

  const [sourceMap, setSourceMap] = useState<AiSourceMap | null>(null);
  const [loadingSourceMap, setLoadingSourceMap] = useState(false);
  const [sourceMapError, setSourceMapError] = useState<ParsedAiError | null>(null);

  const [workflowStage, setWorkflowStage] = useState<AiWorkflowStage>('IDLE');
  const [selectionRange, setSelectionRange] = useState<AiSelectionRange | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const [pendingOp, setPendingOp] = useState<PendingOperationRecord | null>(null);
  const [jobView, setJobView] = useState<AiJobResponse | null>(null);
  const [jobError, setJobError] = useState<ParsedAiError | null>(null);
  const [admissionLookupCheckedOnce, setAdmissionLookupCheckedOnce] = useState(false);
  const [lastLookupWas404, setLastLookupWas404] = useState(false);

  const [reviewDrafts, setReviewDrafts] = useState<Record<string, AiSuggestionReviewDraft>>({});
  const [reviewFilter, setReviewFilter] = useState<'ALL' | 'UNREVIEWED' | 'SELECTED'>('ALL');
  const [pollReadsCount, setPollReadsCount] = useState(0);
  const [pollStoppedByLimit, setPollStoppedByLimit] = useState(false);

  // Generation counter fences stale responses on actor switch, preview change, or session reset
  const generationRef = useRef<number>(0);
  const pollReadsRef = useRef<{ operationId: string; count: number }>({ operationId: '', count: 0 });
  const isMountedRef = useRef<boolean>(true);
  const abortControllerRef = useRef<AbortController | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const importId = session?.id ?? null;

  const stopPollingTimer = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const resetAll = useCallback(() => {
    generationRef.current += 1;
    pollReadsRef.current = { operationId: '', count: 0 };
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    stopPollingTimer();
    setAiCapabilities(null);
    setCapabilitiesError(null);
    setSourceMap(null);
    setSourceMapError(null);
    setWorkflowStage('IDLE');
    setSelectionRange(null);
    setSubmitting(false);
    setCancelling(false);
    setPendingOp(null);
    setJobView(null);
    setJobError(null);
    setAdmissionLookupCheckedOnce(false);
    setLastLookupWas404(false);
    setReviewDrafts({});
    setPollReadsCount(0);
    setPollStoppedByLimit(false);
  }, [stopPollingTimer]);

  // Fence everything cleanly on actorId or importId changes
  useEffect(() => {
    resetAll();
  }, [actorId, importId, resetAll]);

  // Helper to apply a fetched Job response safely
  const applyJobResponse = useCallback(
    (resp: AiJobResponse, reqGeneration: number) => {
      if (reqGeneration !== generationRef.current) return;
      setJobView(resp);
      setJobError(null);

      if (isAiTombstoneView(resp)) {
        const tombState = resp.receipt.state;
        if (tombState === 'EXPIRED' || tombState === 'CANCELLED_BEFORE_DISPATCH' || tombState === 'CANCELLED_AFTER_DISPATCH') {
          setWorkflowStage(tombState === 'EXPIRED' ? 'EXPIRED' : 'STALE');
        } else {
          setWorkflowStage('EXPIRED');
        }
        stopPollingTimer();
        return;
      }

      // Persist latest known state in pending op
      setPendingOp(prev => {
        if (!prev || prev.operationId !== resp.operationId) return prev;
        const next: PendingOperationRecord = {
          ...prev,
          admissionState: 'ADMITTED',
          lastKnownState: resp.state,
          lastKnownVersion: resp.version,
        };
        savePendingOperationRecord(next);
        return next;
      });

      if (resp.safeReason === 'import_expired' || resp.state === 'EXPIRED') {
        stopPollingTimer();
        setWorkflowStage('EXPIRED');
        return;
      }
      if (resp.safeReason === 'actor_changed') {
        stopPollingTimer();
        setWorkflowStage('PERMISSION_DENIED');
        return;
      }
      if (resp.safeReason === 'stale_selection' || resp.state === 'STALE') {
        stopPollingTimer();
        setWorkflowStage('STALE');
        return;
      }

      if (resp.state === 'OUTCOME_UNKNOWN') {
        stopPollingTimer();
        setWorkflowStage('OUTCOME_UNKNOWN');
        return;
      }

      if (resp.state === 'NO_SUGGESTIONS' && resp.contentAvailable) {
        stopPollingTimer();
        setWorkflowStage('NO_SUGGESTIONS');
        return;
      }

      if (resp.state === 'SUCCEEDED') {
        stopPollingTimer();
        if (!resp.contentAvailable || !resp.result) {
          setWorkflowStage(resp.safeReason === 'import_expired' ? 'EXPIRED' : 'STALE');
          return;
        }
        setReviewDrafts(prev => {
          // Only initialize drafts if we don't already have drafts for this exact resultHash
          const hasExisting = resp.result!.suggestions.every(s => Boolean(prev[s.suggestionId]));
          if (hasExisting && Object.keys(prev).length === resp.result!.suggestions.length) {
            return prev;
          }
          return initializeReviewDrafts(resp.result);
        });
        setWorkflowStage('REVIEW');
        return;
      }

      if (resp.state === 'FAILED' || resp.state === 'CANCELLED_BEFORE_DISPATCH' || resp.state === 'CANCELLED_AFTER_DISPATCH') {
        stopPollingTimer();
        if (resp.state === 'CANCELLED_BEFORE_DISPATCH' || resp.state === 'CANCELLED_AFTER_DISPATCH') {
          if (actorId && importId) clearPendingOperationRecord(actorId, importId);
          setWorkflowStage('IDLE');
        } else {
          setWorkflowStage('ERROR');
        }
        return;
      }

      if (ACTIVE_STATES.has(resp.state)) {
        setWorkflowStage('WAITING');
      }
    },
    [actorId, importId, stopPollingTimer]
  );

  // Read capabilities cleanly without auto-submitting any AI job
  const fetchCapabilities = useCallback(
    async (explicitCheck = false): Promise<AiCapabilities | null> => {
      if (!importId || !actorId || !canWriteImport) return null;
      const gen = generationRef.current;
      setLoadingCapabilities(true);
      if (explicitCheck) setCapabilitiesError(null);
      try {
        const cap = await getAiCapabilities(importId);
        if (gen !== generationRef.current) return null;
        setAiCapabilities(cap);
        setCapabilitiesError(null);
        return cap;
      } catch (err) {
        if (gen !== generationRef.current) return null;
        const parsed = parseAiError(err, 'Không thể kiểm tra cấu hình gợi ý AI.');
        setCapabilitiesError(parsed);
        return null;
      } finally {
        if (gen === generationRef.current) setLoadingCapabilities(false);
      }
    },
    [actorId, canWriteImport, importId]
  );

  // Check if there is a pending operation stored in sessionStorage for this actor+import on resume/reload
  useEffect(() => {
    if (!importId || !actorId || !canWriteImport) return;
    let active = true;
    const gen = generationRef.current;
    void fetchCapabilities(false).then(cap => {
      if (!active || gen !== generationRef.current || !cap) return;
      if (cap.enabled && cap.readiness === 'READY') {
        void getAiSourceMap(importId)
          .then(map => {
            if (active && gen === generationRef.current) setSourceMap(map);
          })
          .catch(() => {
            // source-map retry still happens on explicit openAiWorkflow click
          });
      }
      const saved = loadPendingOperationRecord(actorId, importId);
      if (!saved) return;
      setPendingOp(saved);
      if (saved.admissionState === 'UNKNOWN') {
        setWorkflowStage('ADMISSION_UNKNOWN');
        return;
      }
      // Perform single readback GET only (never auto-POST new UUID)
      void getAiSuggestionJob(importId, saved.operationId)
        .then(resp => {
          if (!active || gen !== generationRef.current) return;
          applyJobResponse(resp, gen);
        })
        .catch(err => {
          if (!active || gen !== generationRef.current) return;
          const parsed = parseAiError(err);
          if (parsed.isAuthError || parsed.isPermissionError) {
            setWorkflowStage('PERMISSION_DENIED');
          } else if (parsed.code === 'job_not_found' && saved.admissionState === 'PREPARED') {
            setLastLookupWas404(true);
            setAdmissionLookupCheckedOnce(true);
            setWorkflowStage('ADMISSION_UNKNOWN');
          } else {
            setJobError(parsed);
          }
        });
    });
    return () => {
      active = false;
    };
  }, [actorId, importId, canWriteImport, fetchCapabilities, applyJobResponse]);

  const activePollJobId =
    jobView && !isAiTombstoneView(jobView) && ACTIVE_STATES.has(jobView.state)
      ? jobView.operationId
      : null;
  const retryBackoffMs = jobError?.retryAfterSeconds
    ? Math.max(POLL_INTERVAL_MS, jobError.retryAfterSeconds * 1000)
    : POLL_INTERVAL_MS;
  const pollDelayRef = useRef<number>(retryBackoffMs);
  pollDelayRef.current = retryBackoffMs;

  // Visible polling loop decoupled from pollReadsCount state updates so incrementing read count never cancels the in-flight response
  useEffect(() => {
    if (workflowStage !== 'WAITING' || !importId || !activePollJobId) {
      stopPollingTimer();
      return;
    }

    if (pollReadsRef.current.operationId !== activePollJobId) {
      pollReadsRef.current = { operationId: activePollJobId, count: 0 };
      setPollReadsCount(0);
      setPollStoppedByLimit(false);
    }

    let disposed = false;
    const gen = generationRef.current;

    const executeReadAndReschedule = async () => {
      if (disposed || !isMountedRef.current || gen !== generationRef.current) return;
      if (pollReadsRef.current.count >= MAX_READS_PER_JOB) {
        setPollStoppedByLimit(true);
        stopPollingTimer();
        return;
      }

      pollReadsRef.current.count += 1;
      setPollReadsCount(pollReadsRef.current.count);

      try {
        const nextView = await getAiSuggestionJob(importId, activePollJobId);
        if (disposed || !isMountedRef.current || gen !== generationRef.current) return;
        applyJobResponse(nextView, gen);

        if (
          !isAiTombstoneView(nextView) &&
          ACTIVE_STATES.has(nextView.state) &&
          typeof document !== 'undefined' &&
          document.visibilityState !== 'hidden'
        ) {
          if (pollReadsRef.current.count >= MAX_READS_PER_JOB) {
            setPollStoppedByLimit(true);
          } else {
            scheduleNextTick(POLL_INTERVAL_MS);
          }
        }
      } catch (err) {
        if (disposed || !isMountedRef.current || gen !== generationRef.current) return;
        const parsed = parseAiError(err);
        setJobError(parsed);
        if (parsed.isAuthError || parsed.isPermissionError) {
          setWorkflowStage('PERMISSION_DENIED');
          return;
        }
        if (parsed.code === 'import_expired') {
          setWorkflowStage('EXPIRED');
          return;
        }
        if (parsed.code === 'ai_disabled' || parsed.code === 'ai_schema_not_ready') {
          setWorkflowStage('ERROR');
          return;
        }
        const nextDelay = parsed.retryAfterSeconds
          ? Math.max(POLL_INTERVAL_MS, parsed.retryAfterSeconds * 1000)
          : POLL_INTERVAL_MS;
        if (pollReadsRef.current.count >= MAX_READS_PER_JOB) {
          setPollStoppedByLimit(true);
        } else if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
          scheduleNextTick(nextDelay);
        }
      }
    };

    const scheduleNextTick = (delay: number) => {
      stopPollingTimer();
      if (disposed || !isMountedRef.current || gen !== generationRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      if (pollReadsRef.current.count >= MAX_READS_PER_JOB) {
        setPollStoppedByLimit(true);
        return;
      }
      pollTimerRef.current = window.setTimeout(() => {
        void executeReadAndReschedule();
      }, delay);
    };

    scheduleNextTick(pollDelayRef.current);

    const handleVisibilityChange = () => {
      if (disposed || !isMountedRef.current || gen !== generationRef.current) return;
      if (document.visibilityState === 'hidden') {
        stopPollingTimer();
      } else if (document.visibilityState === 'visible') {
        stopPollingTimer();
        void executeReadAndReschedule();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      disposed = true;
      stopPollingTimer();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [workflowStage, importId, activePollJobId, stopPollingTimer, applyJobResponse]);

  // Open AI Entry -> Fetch capabilities & source map, then go to SCOPE_SELECT (or resume active review/wait)
  const openAiWorkflow = useCallback(async () => {
    if (!importId || !session?.extraction || !canWriteImport) return;
    if (jobView && !isAiTombstoneView(jobView) && jobView.state === 'SUCCEEDED' && jobView.contentAvailable) {
      setWorkflowStage('REVIEW');
      return;
    }
    if (jobView && !isAiTombstoneView(jobView) && ACTIVE_STATES.has(jobView.state)) {
      setWorkflowStage('WAITING');
      return;
    }
    if (pendingOp && pendingOp.admissionState === 'UNKNOWN') {
      setWorkflowStage('ADMISSION_UNKNOWN');
      return;
    }

    const gen = generationRef.current;
    setLoadingSourceMap(true);
    setSourceMapError(null);

    try {
      const cap = aiCapabilities ?? (await fetchCapabilities(true));
      if (gen !== generationRef.current) return;
      if (!cap || !cap.enabled || cap.readiness !== 'READY') {
        setWorkflowStage('ERROR');
        return;
      }

      const map = await getAiSourceMap(importId);
      if (gen !== generationRef.current) return;
      setSourceMap(map);

      // Default selection: whole document ONLY if all blocks selectable & within limits; otherwise first valid contiguous window
      if (!selectionRange && map.blocks.length > 0) {
        const firstSelectable = map.blocks.find(b => b.selectable);
        const lastSelectable = [...map.blocks].reverse().find(b => b.selectable);
        if (firstSelectable && lastSelectable) {
          const fullTest = evaluateBlockSelection(map, session.extraction, {
            firstBlockId: firstSelectable.id,
            lastBlockId: lastSelectable.id,
          }, {
            selectionUtf16: cap.limits.selectionUtf16,
            selectionBlocks: cap.limits.selectionBlocks,
            messageUtf8: cap.limits.messageUtf8,
          });
          if (fullTest.valid && map.blocks.every(b => b.selectable)) {
            setSelectionRange({ firstBlockId: firstSelectable.id, lastBlockId: lastSelectable.id });
          } else {
            // Pick safe initial window starting at firstSelectable
            let endBlock = firstSelectable;
            let accUtf16 = firstSelectable.end - firstSelectable.start;
            let count = 1;
            const startIdx = map.blocks.indexOf(firstSelectable);
            for (let i = startIdx + 1; i < map.blocks.length; i++) {
              const blk = map.blocks[i];
              if (!blk.selectable) break;
              const nextUtf16 = blk.end - firstSelectable.start;
              if (count + 1 > cap.limits.selectionBlocks || nextUtf16 > cap.limits.selectionUtf16) break;
              endBlock = blk;
              accUtf16 = nextUtf16;
              count++;
              if (accUtf16 >= 4000) break;
            }
            setSelectionRange({ firstBlockId: firstSelectable.id, lastBlockId: endBlock.id });
          }
        }
      }
      setWorkflowStage('SCOPE_SELECT');
    } catch (err) {
      if (gen !== generationRef.current) return;
      const parsed = parseAiError(err, 'Không thể tải bản đồ văn bản nguồn.');
      setSourceMapError(parsed);
      if (parsed.isAuthError || parsed.isPermissionError) {
        setWorkflowStage('PERMISSION_DENIED');
      } else if (parsed.code === 'import_expired') {
        setWorkflowStage('EXPIRED');
      } else {
        setWorkflowStage('ERROR');
      }
    } finally {
      if (gen === generationRef.current) setLoadingSourceMap(false);
    }
  }, [
    importId,
    session,
    canWriteImport,
    jobView,
    pendingOp,
    aiCapabilities,
    fetchCapabilities,
    selectionRange,
  ]);

  const scopeMetrics = useMemo(() => {
    if (!sourceMap || !session?.extraction) return null;
    const limits = aiCapabilities?.limits ?? {
      selectionUtf16: 16000,
      selectionBlocks: 320,
      messageUtf8: 32768,
    };
    return evaluateBlockSelection(sourceMap, session.extraction, selectionRange, limits);
  }, [sourceMap, session, selectionRange, aiCapabilities]);

  // Explicit submit after unchecked consent
  const submitSuggestionRequest = useCallback(
    async (useExistingFrozenOp = false) => {
      if (!actorId || !importId || !session || !sourceMap || !selectionRange) return;
      if (!useExistingFrozenOp && (!scopeMetrics || !scopeMetrics.valid)) return;
      if (submitting) return;

      const gen = generationRef.current;
      setSubmitting(true);
      setJobError(null);
      setPollReadsCount(0);
      setPollStoppedByLimit(false);

      let frozenRecord: PendingOperationRecord;
      if (useExistingFrozenOp && pendingOp) {
        frozenRecord = pendingOp;
      } else {
        const operationId = generateCasUuid();
        const selectionHash = await computeSelectionHash(
          sourceMap.blockMapHash,
          selectionRange.firstBlockId,
          selectionRange.lastBlockId
        );
        if (gen !== generationRef.current) return;
        const createBody: AiCreateRequest = {
          contractVersion: KIA_CONTRACT_VERSION,
          operationId,
          importVersion: session.version,
          extractionIdentityHash: sourceMap.extractionIdentityHash,
          blockMapHash: sourceMap.blockMapHash,
          selection: { ...selectionRange },
          selectionHash,
          promptVersion: KIA_PROMPT_VERSION,
          outputSchemaVersion: KIA_OUTPUT_SCHEMA_VERSION,
          budgetPolicyVersion: KIA_BUDGET_POLICY_VERSION,
          scopeConsentVersion: KIA_SCOPE_CONSENT_VERSION,
          externalProcessingConfirmed: true,
        };
        frozenRecord = {
          actorId,
          importId,
          blockMapHash: sourceMap.blockMapHash,
          extractionIdentityHash: sourceMap.extractionIdentityHash,
          importVersion: session.version,
          operationId,
          createBody,
          submittedAt: new Date().toISOString(),
          expiresAt: session.expiresAt,
          admissionState: 'PREPARED',
        };
        savePendingOperationRecord(frozenRecord);
        setPendingOp(frozenRecord);
      }

      try {
        abortControllerRef.current?.abort();
        const controller = new AbortController();
        abortControllerRef.current = controller;
        const res = await createAiSuggestionJob(importId, frozenRecord.createBody, controller.signal);
        if (gen !== generationRef.current) return;
        setAdmissionLookupCheckedOnce(false);
        setLastLookupWas404(false);
        applyJobResponse(res.data, gen);
      } catch (err) {
        if (gen !== generationRef.current) return;
        const parsed = parseAiError(err, 'Không thể gửi yêu cầu gợi ý AI.');
        setJobError(parsed);

        if (parsed.isUncertainNetwork) {
          const unknownOp: PendingOperationRecord = {
            ...frozenRecord,
            admissionState: 'UNKNOWN',
          };
          savePendingOperationRecord(unknownOp);
          setPendingOp(unknownOp);
          setAdmissionLookupCheckedOnce(false);
          setLastLookupWas404(false);
          setWorkflowStage('ADMISSION_UNKNOWN');
        } else if (parsed.isAuthError || parsed.isPermissionError) {
          setWorkflowStage('PERMISSION_DENIED');
        } else if (parsed.code === 'import_expired') {
          setWorkflowStage('EXPIRED');
        } else if (parsed.code === 'stale_selection' || parsed.code === 'stale_version') {
          setWorkflowStage('STALE');
        } else if (parsed.code === 'ai_recovery_required') {
          setWorkflowStage('OUTCOME_UNKNOWN');
        } else {
          if (actorId && importId) clearPendingOperationRecord(actorId, importId);
          setWorkflowStage('ERROR');
        }
      } finally {
        if (gen === generationRef.current) setSubmitting(false);
      }
    },
    [
      actorId,
      importId,
      session,
      sourceMap,
      selectionRange,
      scopeMetrics,
      submitting,
      pendingOp,
      applyJobResponse,
    ]
  );

  // Explicit readback lookup GET /{operationId} — required before any same-body resend
  const checkCurrentOperationStatus = useCallback(async () => {
    const opId = (jobView && 'operationId' in jobView ? jobView.operationId : null) || pendingOp?.operationId;
    if (!importId || !opId) return;

    const gen = generationRef.current;
    setSubmitting(true);
    setJobError(null);
    try {
      const resp = await getAiSuggestionJob(importId, opId);
      if (gen !== generationRef.current) return;
      setAdmissionLookupCheckedOnce(true);
      setLastLookupWas404(false);
      applyJobResponse(resp, gen);
    } catch (err) {
      if (gen !== generationRef.current) return;
      const parsed = parseAiError(err);
      setAdmissionLookupCheckedOnce(true);
      if (parsed.status === 404 && parsed.code === 'job_not_found') {
        setLastLookupWas404(true);
        setJobError(parsed);
        setWorkflowStage('ADMISSION_UNKNOWN');
      } else if (parsed.isAuthError || parsed.isPermissionError) {
        setWorkflowStage('PERMISSION_DENIED');
      } else if (parsed.code === 'import_expired') {
        setWorkflowStage('EXPIRED');
      } else {
        setJobError(parsed);
      }
    } finally {
      if (gen === generationRef.current) setSubmitting(false);
    }
  }, [importId, jobView, pendingOp, applyJobResponse]);

  // Cancel job (QUEUED before dispatch vs RUNNING/RETRY_WAIT after possible dispatch)
  const cancelCurrentJob = useCallback(async () => {
    if (!importId || !jobView || isAiTombstoneView(jobView) || cancelling) return;
    const gen = generationRef.current;
    setCancelling(true);
    setJobError(null);

    const cancelOpId = pendingOp?.cancelOperationId || generateCasUuid();
    if (pendingOp) {
      const updated = { ...pendingOp, cancelOperationId: cancelOpId };
      savePendingOperationRecord(updated);
      setPendingOp(updated);
    }

    try {
      const cancelledView = await cancelAiSuggestionJob(importId, jobView.operationId, {
        cancelOperationId: cancelOpId,
        expectedJobVersion: jobView.version,
      });
      if (gen !== generationRef.current) return;
      applyJobResponse(cancelledView, gen);
    } catch (err) {
      if (gen !== generationRef.current) return;
      const parsed = parseAiError(err, 'Không thể dừng yêu cầu gợi ý AI.');
      setJobError(parsed);
      if (parsed.code === 'stale_version') {
        void checkCurrentOperationStatus();
      }
    } finally {
      if (gen === generationRef.current) setCancelling(false);
    }
  }, [importId, jobView, cancelling, pendingOp, applyJobResponse, checkCurrentOperationStatus]);

  // Fresh eligibility GET check right before preparing Apply CAS diff
  const verifyApplyEligibility = useCallback(async (): Promise<
    { eligible: true; job: AiJobView } | { eligible: false; reason: string; status: 'EXPIRED' | 'STALE' | 'ERROR' | 'PERMISSION_DENIED' }
  > => {
    if (!importId || !jobView || isAiTombstoneView(jobView)) {
      return { eligible: false, reason: 'Không tìm thấy tác vụ gợi ý hợp lệ.', status: 'STALE' };
    }
    try {
      const fresh = await getAiSuggestionJob(importId, jobView.operationId);
      if (isAiTombstoneView(fresh) || !fresh.applyEligible || !fresh.contentAvailable || !fresh.result) {
        const safe = !isAiTombstoneView(fresh) ? fresh.safeReason : 'import_expired';
        if (safe === 'import_expired') {
          setWorkflowStage('EXPIRED');
          return { eligible: false, reason: 'Phiên nhập đã hết hạn, không thể áp dụng.', status: 'EXPIRED' };
        }
        if (safe === 'actor_changed') {
          setWorkflowStage('PERMISSION_DENIED');
          return { eligible: false, reason: 'Tài khoản hoặc quyền đã thay đổi.', status: 'PERMISSION_DENIED' };
        }
        setWorkflowStage('STALE');
        return { eligible: false, reason: 'Kết quả gợi ý không còn hợp lệ để áp dụng.', status: 'STALE' };
      }
      if (jobView.resultHash && fresh.resultHash !== jobView.resultHash) {
        setJobView(fresh);
        setWorkflowStage('STALE');
        return { eligible: false, reason: 'Nội dung kết quả trên máy chủ đã thay đổi.', status: 'STALE' };
      }
      setJobView(fresh);
      return { eligible: true, job: fresh };
    } catch (err) {
      const parsed = parseAiError(err);
      if (parsed.isAuthError || parsed.isPermissionError) {
        setWorkflowStage('PERMISSION_DENIED');
        return { eligible: false, reason: parsed.message, status: 'PERMISSION_DENIED' };
      }
      if (parsed.code === 'import_expired') {
        setWorkflowStage('EXPIRED');
        return { eligible: false, reason: parsed.message, status: 'EXPIRED' };
      }
      return { eligible: false, reason: parsed.message, status: 'ERROR' };
    }
  }, [importId, jobView]);

  const updateSuggestionDraft = useCallback(
    (suggestionId: string, patch: Partial<AiSuggestionReviewDraft>) => {
      setReviewDrafts(prev => {
        const cur = prev[suggestionId];
        if (!cur) return prev;
        const nextDraft = { ...cur, ...patch };
        // Selecting requires reviewed + valid topic/title; automatically uncheck select if un-reviewed or topic cleared
        if (!nextDraft.reviewed || !nextDraft.topic || !nextDraft.title.trim()) {
          nextDraft.selected = false;
        }
        return { ...prev, [suggestionId]: nextDraft };
      });
    },
    []
  );

  const selectAllEligibleSuggestions = useCallback(
    (replaceTargetCount = 0) => {
      if (!jobView || isAiTombstoneView(jobView) || !jobView.result) return;
      const suggestions = jobView.result.suggestions;
      const maxSlots = Math.max(0, 20 - Math.max(0, existingChunkCount - replaceTargetCount));

      setReviewDrafts(prev => {
        const next = { ...prev };
        let count = 0;
        for (const s of suggestions) {
          const d = next[s.suggestionId];
          if (!d) continue;
          const check = evaluateSuggestionApplyEligibility(s, d);
          if (check.eligible && count < maxSlots) {
            next[s.suggestionId] = { ...d, selected: true };
            count++;
          } else {
            next[s.suggestionId] = { ...d, selected: false };
          }
        }
        return next;
      });
    },
    [jobView, existingChunkCount]
  );

  const clearSelectedSuggestions = useCallback(() => {
    setReviewDrafts(prev => {
      const next: Record<string, AiSuggestionReviewDraft> = {};
      for (const [k, v] of Object.entries(prev)) {
        next[k] = { ...v, selected: false };
      }
      return next;
    });
  }, []);

  const currentResult: AiResult | null =
    jobView && !isAiTombstoneView(jobView) && jobView.contentAvailable ? jobView.result : null;

  const selectedSuggestions = useMemo(() => {
    if (!currentResult) return [] as Array<{ server: AiSuggestion; draft: AiSuggestionReviewDraft }>;
    return currentResult.suggestions
      .map(server => ({ server, draft: reviewDrafts[server.suggestionId] }))
      .filter((pair): pair is { server: AiSuggestion; draft: AiSuggestionReviewDraft } => {
        if (!pair.draft || !pair.draft.selected) return false;
        return evaluateSuggestionApplyEligibility(pair.server, pair.draft).eligible;
      });
  }, [currentResult, reviewDrafts]);

  return {
    aiCapabilities,
    loadingCapabilities,
    capabilitiesError,
    sourceMap,
    loadingSourceMap,
    sourceMapError,
    workflowStage,
    setWorkflowStage,
    selectionRange,
    setSelectionRange,
    scopeMetrics,
    submitting,
    cancelling,
    pendingOp,
    jobView,
    jobError,
    admissionLookupCheckedOnce,
    lastLookupWas404,
    reviewDrafts,
    reviewFilter,
    setReviewFilter,
    pollReadsCount,
    pollStoppedByLimit,
    currentResult,
    selectedSuggestions,
    fetchCapabilities,
    openAiWorkflow,
    submitSuggestionRequest,
    checkCurrentOperationStatus,
    cancelCurrentJob,
    verifyApplyEligibility,
    updateSuggestionDraft,
    selectAllEligibleSuggestions,
    clearSelectedSuggestions,
    resetAll,
  };
}
