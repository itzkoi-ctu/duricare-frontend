import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  admitAiCareProposalRaw,
  cancelAiCareProposal,
  executeCareOperationRaw,
  getAiCareProposal,
  getCareOperationReceipt,
  getCarePlanDetail,
  getCareRuleDetail,
  getCareTaskExecutions,
  parseCareApiError,
} from '../api/carePlans';
import type {
  CareApiErrorInfo,
  CarePlanDetail,
  CareTaskKind,
  CycleRow,
  OperationReceipt,
  ProfileRevisionRow,
} from '../types/carePlan';
import {
  checkProposalExpiry,
  evaluateProspectiveBudgetForProposal,
} from '../utils/prospectiveBudget';
import {
  CARE_AI_ACTIVE_STATES,
  type CareAiActiveMutation,
  type CareAiExecutionChainView,
  type CareAiRuleDetailView,
  type CareAiSurfaceStateId,
  type CareAiView,
  type PendingCareAiOperation,
} from '../types/careAiProposal';
import {
  buildSignedAiAdmissionRequest,
  buildSignedCommand,
  createUuidV4,
  isValidUuid,
} from '../utils/carePlanCanonical';
import {
  clearPendingCareAiOperationIfMatching,
  loadScopedAiState,
  saveActiveAiReferences,
  savePendingCareAiOperation,
  updatePendingCareAiOperationIfMatching,
} from '../utils/careAiRecoveryStorage';
import type { CareAiFixtureScenario } from '../fixtures/careAiPlanFixture';

export interface UseCareAiProposalParams {
  actorId: number | string | null | undefined;
  farmId: string | null;
  zoneId: string | null;
  urlProposalId?: string | null;
  fixtureState?: CareAiSurfaceStateId | null;
  workspaceMutating?: boolean;
  onAuthStatusError?: (status: 401 | 403, err: CareApiErrorInfo) => void;
  onRefreshWorkspace?: (options?: { background?: boolean }) => Promise<void>;
}

const FIXTURE_CAPABLE = import.meta.env.DEV || import.meta.env.MODE === 'test';
const MAX_POLL_ITERATIONS = 90;

function clearRejectedAiOperationIfCurrent(
  actorId: number | string,
  farmId: string,
  zoneId: string,
  expectedOperationId: string,
  opKind: PendingCareAiOperation['kind'],
  rejectedProposalId?: string | null
): { cleared: boolean; currentPendingOp: PendingCareAiOperation | null } {
  const current = loadScopedAiState(actorId, farmId, zoneId);
  if (
    !current.pendingOp ||
    current.pendingOp.operationId.toLowerCase() !== expectedOperationId.toLowerCase()
  ) {
    return { cleared: false, currentPendingOp: current.pendingOp };
  }
  const rejectedIds = new Set(
    [expectedOperationId, rejectedProposalId]
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
      .map((id) => id.toLowerCase())
  );
  const preserveRefs =
    opKind === 'AI_ADMIT' &&
    current.activeProposalId &&
    rejectedIds.has(current.activeProposalId.toLowerCase())
      ? { activeProposalId: null }
      : undefined;
  const cleared = clearPendingCareAiOperationIfMatching(
    actorId,
    farmId,
    zoneId,
    expectedOperationId,
    preserveRefs
  );
  return {
    cleared,
    currentPendingOp: cleared ? null : loadScopedAiState(actorId, farmId, zoneId).pendingOp,
  };
}

export function useCareAiProposal({
  actorId,
  farmId,
  zoneId,
  urlProposalId,
  fixtureState: rawFixtureState,
  workspaceMutating = false,
  onAuthStatusError,
  onRefreshWorkspace,
}: UseCareAiProposalParams) {
  const fixtureState = FIXTURE_CAPABLE ? rawFixtureState ?? null : null;

  const initialScoped = fixtureState
    ? { pendingOp: null, activeProposalId: null, activeDraftPlanId: null }
    : loadScopedAiState(actorId, farmId, zoneId);

  const [proposal, setProposal] = useState<CareAiView | null>(null);
  const [pendingOp, setPendingOp] = useState<PendingCareAiOperation | null>(
    initialScoped.pendingOp
  );
  const [historicalReceipt, setHistoricalReceipt] = useState<OperationReceipt | null>(null);
  const [adoptedDraftDetail, setAdoptedDraftDetail] = useState<CarePlanDetail | null>(null);
  const [draftReadError, setDraftReadError] = useState<CareApiErrorInfo | null>(null);
  const [isLoadingDraft, setIsLoadingDraft] = useState(false);
  const [draftReplacingPlanId, setDraftReplacingPlanId] = useState<string | null>(null);
  const [proposalReadError, setProposalReadError] = useState(false);
  const [ruleDetail, setRuleDetail] = useState<CareAiRuleDetailView | null>(null);
  const [executionChain, setExecutionChain] = useState<CareAiExecutionChainView | null>(null);
  const [aiError, setAiError] = useState<CareApiErrorInfo | null>(null);
  const [isLoadingProposal, setIsLoadingProposal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeMutation, setActiveMutation] = useState<CareAiActiveMutation | null>(null);
  const [fixtureScenario, setFixtureScenario] = useState<CareAiFixtureScenario | null>(null);
  const [proposalRequestedKinds, setProposalRequestedKinds] = useState<
    Record<string, CareTaskKind[]>
  >({});

  const mountedRef = useRef(true);
  const scopeGenRef = useRef(0);
  const viewGenRef = useRef(0);
  const readGenRef = useRef(0);
  const draftGenRef = useRef(0);
  const pollGenRef = useRef(0);
  const readAbortRef = useRef<AbortController | null>(null);
  const draftAbortRef = useRef<AbortController | null>(null);
  const mutationAbortRef = useRef<AbortController | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeMutationRef = useRef<{ lockToken: string; mutation: CareAiActiveMutation } | null>(null);
  const pendingRef = useRef<PendingCareAiOperation | null>(pendingOp);
  const proposalRef = useRef<CareAiView | null>(proposal);
  const aiErrorRef = useRef<CareApiErrorInfo | null>(aiError);
  const passiveResumeAttemptedKeyRef = useRef<string | null>(null);

  const onAuthStatusErrorRef = useRef(onAuthStatusError);
  const onRefreshWorkspaceRef = useRef(onRefreshWorkspace);
  useLayoutEffect(() => {
    onAuthStatusErrorRef.current = onAuthStatusError;
    onRefreshWorkspaceRef.current = onRefreshWorkspace;
  }, [onAuthStatusError, onRefreshWorkspace]);

  const normalizedUrlProposalId =
    urlProposalId && isValidUuid(urlProposalId.toLowerCase())
      ? urlProposalId.toLowerCase()
      : null;

  const scopeSignature = `${String(actorId ?? 'anon')}|${farmId ?? ''}|${zoneId ?? ''}|${fixtureState ?? ''}`;
  const activeScopeRef = useRef(scopeSignature);
  const activeActorRef = useRef<number | string | null | undefined>(actorId);
  const activeFarmRef = useRef<string | null>(farmId);
  const activeZoneRef = useRef<string | null>(zoneId);
  const activeUrlProposalIdRef = useRef<string | null>(normalizedUrlProposalId);
  const prevUrlProposalIdRef = useRef<string | null>(normalizedUrlProposalId);
  const draftReplacingPlanIdRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    activeScopeRef.current = scopeSignature;
    activeActorRef.current = actorId;
    activeFarmRef.current = farmId;
    activeZoneRef.current = zoneId;
    activeUrlProposalIdRef.current = normalizedUrlProposalId;
  }, [scopeSignature, actorId, farmId, zoneId, normalizedUrlProposalId]);

  useLayoutEffect(() => {
    pendingRef.current = pendingOp;
    proposalRef.current = proposal;
    aiErrorRef.current = aiError;
  }, [pendingOp, proposal, aiError]);

  const stopPolling = useCallback(() => {
    pollGenRef.current += 1;
    if (pollTimerRef.current !== null) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      scopeGenRef.current += 1;
      stopPolling();
      readAbortRef.current?.abort();
      draftAbortRef.current?.abort();
      mutationAbortRef.current?.abort();
      activeMutationRef.current = null;
    };
  }, [stopPolling]);

  // Synchronous scope/actor isolation fence
  useEffect(() => {
    scopeGenRef.current += 1;
    viewGenRef.current += 1;
    readGenRef.current += 1;
    draftGenRef.current += 1;
    passiveResumeAttemptedKeyRef.current = null;
    stopPolling();
    readAbortRef.current?.abort();
    draftAbortRef.current?.abort();
    mutationAbortRef.current?.abort();
    activeMutationRef.current = null;
    setActiveMutation(null);
    setIsSubmitting(false);
    setIsLoadingProposal(false);
    setIsLoadingDraft(false);
    setProposal(null);
    proposalRef.current = null;
    setHistoricalReceipt(null);
    setAdoptedDraftDetail(null);
    setDraftReadError(null);
    draftReplacingPlanIdRef.current = null;
    setDraftReplacingPlanId(null);
    setProposalReadError(false);
    setRuleDetail(null);
    setExecutionChain(null);
    aiErrorRef.current = null;
    setAiError(null);
    setProposalRequestedKinds({});

    if (fixtureState && FIXTURE_CAPABLE) {
      let active = true;
      void import('../fixtures/careAiPlanFixture').then(({ buildCareAiFixtureScenario }) => {
        if (!active || !mountedRef.current || activeScopeRef.current !== scopeSignature) return;
        const fx = buildCareAiFixtureScenario(fixtureState);
        setFixtureScenario(fx);
        setProposal(fx.proposal);
        setPendingOp(fx.pendingOp);
        pendingRef.current = fx.pendingOp;
        setHistoricalReceipt(fx.historicalReceipt);
        setAdoptedDraftDetail(fx.draftPlanDetail);
        setDraftReadError(fx.draftReadError);
        setExecutionChain(fx.executionChain);
        setAiError(fx.aiError);
      });
      return () => {
        active = false;
      };
    }

    setFixtureScenario(null);
    const scoped = loadScopedAiState(actorId, farmId, zoneId);
    pendingRef.current = scoped.pendingOp;
    setPendingOp(scoped.pendingOp);
    if (!actorId || !farmId || !zoneId) {
      return undefined;
    }
    const targetStorageKey = `duricare_ccpa_v1:a:${String(actorId)}:f:${farmId}:z:${zoneId}`;
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== targetStorageKey) return;
      const latest = loadScopedAiState(actorId, farmId, zoneId);
      pendingRef.current = latest.pendingOp;
      setPendingOp(latest.pendingOp);
    };
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
    };
  }, [actorId, farmId, zoneId, fixtureState, scopeSignature, stopPolling]);

  // F2 + F4: Proposal URL navigation fence (A -> B, B <-> A back/forward) within the same actor/farm/zone
  // Note: Does NOT abort in-flight mutation HTTP POSTs; increments viewGenRef so late A responses update bookkeeping only.
  // When a freshly admitted/readback proposal B updates the URL from request route -> /care/ai/B, preserve B and its active polling.
  useEffect(() => {
    if (fixtureState) return;
    if (prevUrlProposalIdRef.current === normalizedUrlProposalId) return;
    prevUrlProposalIdRef.current = normalizedUrlProposalId;
    if (
      normalizedUrlProposalId &&
      proposalRef.current &&
      proposalRef.current.proposalId.toLowerCase() === normalizedUrlProposalId &&
      proposalRef.current.farmId === farmId &&
      proposalRef.current.zoneId === zoneId
    ) {
      passiveResumeAttemptedKeyRef.current = `${scopeSignature}|${normalizedUrlProposalId}|${normalizedUrlProposalId}`;
      return;
    }
    viewGenRef.current += 1;
    readGenRef.current += 1;
    draftGenRef.current += 1;
    passiveResumeAttemptedKeyRef.current = null;
    stopPolling();
    readAbortRef.current?.abort();
    draftAbortRef.current?.abort();
    setIsLoadingProposal(false);
    setIsLoadingDraft(false);
    setProposal(null);
    proposalRef.current = null;
    setHistoricalReceipt(null);
    setAdoptedDraftDetail(null);
    setDraftReadError(null);
    draftReplacingPlanIdRef.current = null;
    setDraftReplacingPlanId(null);
    setProposalReadError(false);
    setRuleDetail(null);
    setExecutionChain(null);
    aiErrorRef.current = null;
    setAiError(null);
    setProposalRequestedKinds({});
  }, [normalizedUrlProposalId, fixtureState, stopPolling, farmId, zoneId, scopeSignature]);

  const makeScopeCheck = useCallback(
    (
      scopeGen: number,
      scopeAtStart: string,
      actorAtStart: number | string | null | undefined,
      farmAtStart: string | null,
      zoneAtStart: string | null,
      signal?: AbortSignal
    ) => {
      return () =>
        !mountedRef.current ||
        Boolean(signal?.aborted) ||
        scopeGenRef.current !== scopeGen ||
        activeScopeRef.current !== scopeAtStart ||
        activeActorRef.current !== actorAtStart ||
        activeFarmRef.current !== farmAtStart ||
        activeZoneRef.current !== zoneAtStart;
    },
    []
  );

  const makeStaleCheck = useCallback(
    (
      scopeGen: number,
      scopeAtStart: string,
      actorAtStart: number | string | null | undefined,
      farmAtStart: string | null,
      zoneAtStart: string | null,
      signal?: AbortSignal,
      readGenAtStart?: number,
      targetProposalIdAtStart?: string | null,
      viewGenAtStart?: number,
      urlAtStart?: string | null
    ) => {
      return () =>
        !mountedRef.current ||
        Boolean(signal?.aborted) ||
        scopeGenRef.current !== scopeGen ||
        (viewGenAtStart !== undefined && viewGenRef.current !== viewGenAtStart) ||
        (readGenAtStart !== undefined && readGenRef.current !== readGenAtStart) ||
        activeScopeRef.current !== scopeAtStart ||
        activeActorRef.current !== actorAtStart ||
        activeFarmRef.current !== farmAtStart ||
        activeZoneRef.current !== zoneAtStart ||
        (urlAtStart !== undefined && activeUrlProposalIdRef.current !== urlAtStart) ||
        (targetProposalIdAtStart !== undefined &&
          targetProposalIdAtStart !== null &&
          activeUrlProposalIdRef.current !== null &&
          activeUrlProposalIdRef.current !== targetProposalIdAtStart);
    },
    []
  );

  const readProposalById = useCallback(
    async (
      targetProposalId: string,
      options?: {
        silent?: boolean;
        preserveExistingError?: boolean;
        preserveProposalOnReadError?: boolean;
      }
    ): Promise<CareAiView | null> => {
      const actorAtStart = activeActorRef.current ?? actorId;
      const farmAtStart = activeFarmRef.current ?? farmId;
      const zoneAtStart = activeZoneRef.current ?? zoneId;
      const scopeAtStart = activeScopeRef.current;
      const scopeGen = scopeGenRef.current;
      const viewGenAtStart = viewGenRef.current;
      const urlAtStart = activeUrlProposalIdRef.current;
      const normalizedTarget = targetProposalId.toLowerCase();

      if (!actorAtStart || !farmAtStart || !zoneAtStart || !isValidUuid(normalizedTarget) || fixtureState) {
        return null;
      }

      readAbortRef.current?.abort();
      const readGenAtStart = ++readGenRef.current;
      const controller = new AbortController();
      readAbortRef.current = controller;
      const isStale = makeStaleCheck(
        scopeGen,
        scopeAtStart,
        actorAtStart,
        farmAtStart,
        zoneAtStart,
        controller.signal,
        readGenAtStart,
        normalizedTarget,
        viewGenAtStart,
        urlAtStart
      );

      if (!options?.silent && !options?.preserveExistingError) {
        setIsLoadingProposal(true);
        aiErrorRef.current = null;
        setAiError(null);
      }

      try {
        const view = await getAiCareProposal(
          farmAtStart,
          zoneAtStart,
          normalizedTarget,
          controller.signal
        );
        if (isStale()) return null;
        if (
          view.farmId !== farmAtStart ||
          view.zoneId !== zoneAtStart ||
          view.proposalId.toLowerCase() !== normalizedTarget
        ) {
          return null;
        }
        setProposalReadError(false);
        proposalRef.current = view;
        setProposal(view);
        saveActiveAiReferences(actorAtStart, farmAtStart, zoneAtStart, {
          activeProposalId: view.proposalId,
        });
        return view;
      } catch (err: unknown) {
        if (isStale()) return null;
        const parsed = parseCareApiError(err);
        setProposalReadError(true);
        // Never keep a previously cached READY preview enabled after a read failure
        setProposal((prev) =>
          prev && prev.proposalId.toLowerCase() === normalizedTarget
            ? {
                ...prev,
                prospectiveBudget: null,
                prospectiveBudgetParseState: 'absent',
              }
            : prev
        );
        if (
          (!options?.preserveProposalOnReadError &&
            (!options?.preserveExistingError || aiErrorRef.current === null)) ||
          parsed.status === 401 ||
          parsed.status === 403
        ) {
          aiErrorRef.current = parsed;
          setAiError(parsed);
        }
        if (parsed.status === 401 || parsed.status === 403) {
          stopPolling();
          onAuthStatusErrorRef.current?.(parsed.status, parsed);
        }
        return null;
      } finally {
        if (!isStale()) {
          setIsLoadingProposal(false);
        }
      }
    },
    [actorId, farmId, zoneId, fixtureState, makeStaleCheck, stopPolling]
  );

  // F1 + F2: Bounded one-shot passive resume keyed to (scope, urlTarget, candidateId) — NEVER loops on 404/5xx or re-renders
  useEffect(() => {
    if (fixtureState || !actorId || !farmId || !zoneId) return;
    const candidateId =
      normalizedUrlProposalId ?? loadScopedAiState(actorId, farmId, zoneId).activeProposalId;
    if (!candidateId) return;

    // F2: Pending operation only suppresses passive read for its own proposal (or when no explicit URL proposal B is active)
    if (
      pendingOp &&
      (!normalizedUrlProposalId ||
        pendingOp.proposalId?.toLowerCase() === normalizedUrlProposalId)
    ) {
      return;
    }
    if (
      proposalRef.current &&
      proposalRef.current.proposalId.toLowerCase() === candidateId.toLowerCase()
    ) {
      return;
    }

    const resumeKey = `${scopeSignature}|${normalizedUrlProposalId ?? 'stored'}|${candidateId}`;
    if (passiveResumeAttemptedKeyRef.current === resumeKey) {
      return;
    }
    passiveResumeAttemptedKeyRef.current = resumeKey;
    const keepCurrentError = aiErrorRef.current !== null;
    void readProposalById(
      candidateId,
      keepCurrentError ? { silent: true, preserveExistingError: true } : undefined
    );
  }, [actorId, farmId, zoneId, normalizedUrlProposalId, fixtureState, pendingOp, scopeSignature, readProposalById]);

  const retryLoadProposal = useCallback(
    async (explicitProposalId?: string | null): Promise<CareAiView | null> => {
      const target =
        explicitProposalId && isValidUuid(explicitProposalId.toLowerCase())
          ? explicitProposalId.toLowerCase()
          : normalizedUrlProposalId ?? loadScopedAiState(actorId, farmId, zoneId).activeProposalId;
      if (!target) return null;
      return readProposalById(target);
    },
    [actorId, farmId, zoneId, normalizedUrlProposalId, readProposalById]
  );

  // Bounded cancellable polling while proposal is in ACCEPTED/CAPTURING/GENERATING/VALIDATING
  useEffect(() => {
    stopPolling();
    if (
      fixtureState ||
      !actorId ||
      !farmId ||
      !zoneId ||
      !proposal ||
      pendingOp ||
      !CARE_AI_ACTIVE_STATES.has(proposal.state)
    ) {
      return;
    }

    const myPollGen = ++pollGenRef.current;
    const scopeGen = scopeGenRef.current;
    const scopeAtStart = scopeSignature;
    const proposalIdAtStart = proposal.proposalId;
    const waitMs = Math.max(1, Math.min(30, proposal.pollAfterSeconds || 2)) * 1000;
    let iterationCount = 0;

    const scheduleNext = (delayMs: number) => {
      if (
        !mountedRef.current ||
        pollGenRef.current !== myPollGen ||
        scopeGenRef.current !== scopeGen ||
        activeScopeRef.current !== scopeAtStart
      ) {
        return;
      }
      pollTimerRef.current = setTimeout(async () => {
        if (
          !mountedRef.current ||
          pollGenRef.current !== myPollGen ||
          scopeGenRef.current !== scopeGen ||
          activeScopeRef.current !== scopeAtStart
        ) {
          return;
        }
        iterationCount += 1;
        const latest = await readProposalById(proposalIdAtStart, { silent: true });
        if (
          !mountedRef.current ||
          pollGenRef.current !== myPollGen ||
          scopeGenRef.current !== scopeGen ||
          activeScopeRef.current !== scopeAtStart
        ) {
          return;
        }
        if (latest && CARE_AI_ACTIVE_STATES.has(latest.state) && iterationCount < MAX_POLL_ITERATIONS) {
          const nextMs = Math.max(1, Math.min(30, latest.pollAfterSeconds || 2)) * 1000;
          scheduleNext(nextMs);
        }
      }, delayMs);
    };

    scheduleNext(waitMs);

    return () => {
      pollGenRef.current += 1;
      if (pollTimerRef.current !== null) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [actorId, farmId, zoneId, proposal, pendingOp, fixtureState, scopeSignature, readProposalById, stopPolling]);

  const loadDraftPlanAfterAdoption = useCallback(
    async (
      planId: string,
      actorAtStart: number | string,
      farmAtStart: string,
      zoneAtStart: string,
      isStale: () => boolean,
      expectedProposalId?: string | null,
      signal?: AbortSignal,
      options?: { replacingPlanId?: string | null; keepDraftShellOnError?: boolean }
    ): Promise<boolean> => {
      const rawReplacing = options?.replacingPlanId ?? null;
      const normalizedReplacing =
        typeof rawReplacing === 'string' && rawReplacing.trim().length > 0
          ? rawReplacing.trim().toLowerCase()
          : null;
      if (normalizedReplacing && !isValidUuid(normalizedReplacing)) {
        return false;
      }
      draftReplacingPlanIdRef.current = normalizedReplacing;
      setDraftReplacingPlanId(normalizedReplacing);
      setDraftReadError(null);
      setIsLoadingDraft(true);
      if (options?.keepDraftShellOnError) {
        setAdoptedDraftDetail((prev) =>
          prev && prev.head.id.toLowerCase() === planId.toLowerCase()
            ? { ...prev, prospectiveBudget: null, prospectiveBudgetParseState: 'absent' }
            : prev
        );
      }
      try {
        const detail = await getCarePlanDetail(
          farmAtStart,
          planId,
          zoneAtStart,
          signal ?? mutationAbortRef.current?.signal ?? readAbortRef.current?.signal,
          normalizedReplacing
        );
        if (isStale() || draftReplacingPlanIdRef.current !== normalizedReplacing) return false;
        if (
          detail.head.id.toLowerCase() !== planId.toLowerCase() ||
          detail.head.farm_id !== farmAtStart ||
          detail.head.zone_id !== zoneAtStart ||
          (expectedProposalId &&
            typeof detail.revision?.snapshot?.aiProposalId === 'string' &&
            detail.revision.snapshot.aiProposalId.length > 0 &&
            detail.revision.snapshot.aiProposalId.toLowerCase() !== expectedProposalId.toLowerCase())
        ) {
          throw new Error('CCP_ADOPTED_PLAN_MISMATCH');
        }
        setAdoptedDraftDetail(detail);
        saveActiveAiReferences(actorAtStart, farmAtStart, zoneAtStart, {
          activeDraftPlanId: detail.head.id,
        });
        return true;
      } catch (err: unknown) {
        if (isStale() || draftReplacingPlanIdRef.current !== normalizedReplacing) return false;
        const parsed = parseCareApiError(err);
        if (options?.keepDraftShellOnError) {
          setAdoptedDraftDetail((prev) =>
            prev && prev.head.id.toLowerCase() === planId.toLowerCase()
              ? { ...prev, prospectiveBudget: null, prospectiveBudgetParseState: 'absent' }
              : null
          );
        } else {
          setAdoptedDraftDetail(null);
        }
        if (parsed.status === 401 || parsed.status === 403) {
          onAuthStatusErrorRef.current?.(parsed.status, parsed);
        }
        setDraftReadError(parsed);
        return false;
      } finally {
        if (!isStale() && draftReplacingPlanIdRef.current === normalizedReplacing) {
          setIsLoadingDraft(false);
        }
      }
    },
    []
  );

  const submitProposal = useCallback(
    async (params: {
      windowStart: string;
      windowEnd: string;
      objective: string;
      requestedKinds: CareTaskKind[];
      expectedProfileHash: string;
      expectedCycleVersion: string;
      todayIso?: string;
    }): Promise<{ ok: boolean; view?: CareAiView; uncertain?: boolean; conflict?: boolean; staleView?: boolean; error?: CareApiErrorInfo }> => {
      const actorAtStart = activeActorRef.current ?? actorId;
      const farmAtStart = activeFarmRef.current ?? farmId;
      const zoneAtStart = activeZoneRef.current ?? zoneId;
      const scopeAtStart = activeScopeRef.current;

      if (!actorAtStart || !farmAtStart || !zoneAtStart) {
        return { ok: false };
      }
      if (fixtureState) {
        return { ok: false };
      }

      if (activeMutationRef.current !== null || isSubmitting || workspaceMutating) {
        return { ok: false };
      }

      const existing =
        loadScopedAiState(actorAtStart, farmAtStart, zoneAtStart).pendingOp ?? pendingRef.current;
      if (existing) {
        pendingRef.current = existing;
        setPendingOp(existing);
        const lockErr: CareApiErrorInfo = {
          status: 409,
          code: existing.status === 'CONFLICT' ? 'CCPA_OPERATION_REUSE' : 'CCPA_PENDING_RECOVERY',
          field: null,
          retryable: false,
          readbackRequired: existing.status !== 'CONFLICT',
          message:
            'Đang có thao tác AI chưa rõ kết quả hoặc xung đột. Hãy kiểm tra (readback) trước khi tạo yêu cầu mới.',
        };
        setAiError(lockErr);
        return { ok: false, error: lockErr, uncertain: existing.status !== 'CONFLICT' };
      }

      const scopeGen = scopeGenRef.current;
      const viewGenAtStart = viewGenRef.current;
      const urlAtStart = activeUrlProposalIdRef.current;
      const lockToken = createUuidV4();
      const controller = new AbortController();
      const initialMut: CareAiActiveMutation = {
        operationId: lockToken,
        kind: 'AI_ADMIT',
        proposalId: null,
      };
      activeMutationRef.current = { lockToken, mutation: initialMut };
      setActiveMutation(initialMut);
      mutationAbortRef.current = controller;
      setIsSubmitting(true);
      aiErrorRef.current = null;
      setAiError(null);
      setHistoricalReceipt(null);
      setAdoptedDraftDetail(null);
      setDraftReadError(null);
      stopPolling();

      const isScopeStale = makeScopeCheck(
        scopeGen,
        scopeAtStart,
        actorAtStart,
        farmAtStart,
        zoneAtStart,
        controller.signal
      );
      const isViewStale = makeStaleCheck(
        scopeGen,
        scopeAtStart,
        actorAtStart,
        farmAtStart,
        zoneAtStart,
        controller.signal,
        undefined,
        undefined,
        viewGenAtStart,
        urlAtStart
      );

      let persisted = false;
      let opIdAtStart: string | null = null;
      try {
        const signed = await buildSignedAiAdmissionRequest({
          farmId: farmAtStart,
          zoneId: zoneAtStart,
          windowStart: params.windowStart,
          windowEnd: params.windowEnd,
          objective: params.objective,
          requestedKinds: params.requestedKinds,
          expectedProfileHash: params.expectedProfileHash,
          expectedCycleVersion: params.expectedCycleVersion,
          todayIso: params.todayIso,
        });
        if (isScopeStale()) return { ok: false };

        opIdAtStart = signed.request.operationId;
        const normalizedReqKinds = [...params.requestedKinds];
        setProposalRequestedKinds((prev) => ({
          ...prev,
          [signed.request.operationId.toLowerCase()]: normalizedReqKinds,
        }));
        const signedMut: CareAiActiveMutation = {
          operationId: signed.request.operationId,
          kind: 'AI_ADMIT',
          proposalId: signed.request.operationId,
        };
        if (activeMutationRef.current?.lockToken === lockToken) {
          activeMutationRef.current = { lockToken, mutation: signedMut };
          setActiveMutation(signedMut);
        }

        const pending: PendingCareAiOperation = {
          operationId: signed.request.operationId,
          kind: 'AI_ADMIT',
          farmId: farmAtStart,
          zoneId: zoneAtStart,
          proposalId: signed.request.operationId,
          canonicalBodyJson: signed.bodyJson,
          requestHash: signed.requestHash,
          createdAt: new Date().toISOString(),
          summary: `AI đề xuất (${signed.request.windowStart} – ${signed.request.windowEnd})`,
          status: 'IN_FLIGHT',
        };

        const preSubmitRefs = loadScopedAiState(actorAtStart, farmAtStart, zoneAtStart);
        const saveRes = savePendingCareAiOperation(
          actorAtStart,
          pending,
          preSubmitRefs.activeProposalId,
          preSubmitRefs.activeDraftPlanId
        );
        if (!saveRes.ok) {
          const storageErr: CareApiErrorInfo = {
            status: null,
            code: 'CCPA_RECOVERY_STORAGE_FAILED',
            field: null,
            retryable: false,
            readbackRequired: false,
            message:
              'Không thể lưu mã khôi phục yêu cầu AI vào bộ nhớ cục bộ. Đã hủy gửi yêu cầu để tránh mất dấu.',
          };
          if (!isViewStale()) {
            setAiError(storageErr);
          }
          return { ok: false, error: storageErr, staleView: isViewStale() };
        }

        persisted = true;
        pendingRef.current = pending;
        setPendingOp(pending);

        const { view } = await admitAiCareProposalRaw(signed.bodyJson, controller.signal);
        if (isScopeStale()) return { ok: false };

        clearPendingCareAiOperationIfMatching(
          actorAtStart,
          farmAtStart,
          zoneAtStart,
          signed.request.operationId,
          {
            activeProposalId: view.proposalId,
            activeDraftPlanId: null,
          }
        );
        if (pendingRef.current?.operationId === signed.request.operationId) {
          pendingRef.current = null;
          setPendingOp(null);
        }
        if (isViewStale()) {
          return { ok: false, staleView: true };
        }

        setAiError(null);
        setProposalReadError(false);
        proposalRef.current = view;
        setProposal(view);
        if (
          view.state === 'VALIDATED_DRAFT' &&
          view.result?.normalizedDraft?.numeric &&
          view.prospectiveBudgetParseState === 'absent'
        ) {
          void readProposalById(view.proposalId, {
            silent: true,
            preserveProposalOnReadError: true,
          });
        }
        return { ok: true, view };
      } catch (err: unknown) {
        if (isScopeStale()) return { ok: false };
        const parsed = parseCareApiError(err);

        // Definite rejections before admitting a job (not ambiguous network/503 uncertainty)
        const definiteNoAdmit =
          parsed.status === 400 ||
          parsed.status === 422 ||
          parsed.status === 429 ||
          parsed.code === 'CCPA_DISABLED' ||
          parsed.code === 'CCPA_BUDGET_EXHAUSTED' ||
          parsed.code === 'CCPA_BUSY' ||
          parsed.code === 'CCPA_WINDOW_OUTSIDE_CYCLE' ||
          parsed.code === 'CCPA_STALE_CONTEXT';

        if (definiteNoAdmit) {
          if (opIdAtStart) {
            const clearRes = clearRejectedAiOperationIfCurrent(
              actorAtStart,
              farmAtStart,
              zoneAtStart,
              opIdAtStart,
              'AI_ADMIT',
              opIdAtStart
            );
            if (clearRes.cleared || pendingRef.current?.operationId === opIdAtStart) {
              pendingRef.current = clearRes.currentPendingOp;
              setPendingOp(clearRes.currentPendingOp);
            }
          }
          if (isViewStale()) return { ok: false, staleView: true };
          aiErrorRef.current = parsed;
          setAiError(parsed);
          return {
            ok: false,
            error: parsed,
            conflict: parsed.status === 409,
          };
        }

        if (parsed.status === 409 && persisted && opIdAtStart) {
          const updated = updatePendingCareAiOperationIfMatching(
            actorAtStart,
            farmAtStart,
            zoneAtStart,
            opIdAtStart,
            (stored) => ({
              ...stored,
              status: 'CONFLICT',
              lastErrorCode: parsed.code,
              lastErrorMessage: parsed.message,
            })
          );
          if (updated && pendingRef.current?.operationId === opIdAtStart) {
            pendingRef.current = updated;
            setPendingOp(updated);
          }
          if (isViewStale()) return { ok: false, staleView: true };
          setAiError(parsed);
          return { ok: false, error: parsed, conflict: true };
        }

        if (persisted && opIdAtStart) {
          const updated = updatePendingCareAiOperationIfMatching(
            actorAtStart,
            farmAtStart,
            zoneAtStart,
            opIdAtStart,
            (stored) => ({
              ...stored,
              status:
                parsed.status === 503 ? 'VALIDATION_UNAVAILABLE' : 'UNKNOWN_TIMEOUT',
              lastErrorCode: parsed.code,
              lastErrorMessage: parsed.message,
            })
          );
          if (updated && pendingRef.current?.operationId === opIdAtStart) {
            pendingRef.current = updated;
            setPendingOp(updated);
          }
        }
        if (isViewStale()) return { ok: false, staleView: true };
        setAiError(parsed);
        if (parsed.status === 401 || parsed.status === 403) {
          onAuthStatusErrorRef.current?.(parsed.status, parsed);
          return { ok: false, error: parsed };
        }
        return { ok: false, error: parsed, uncertain: true };
      } finally {
        if (
          scopeGenRef.current === scopeGen &&
          activeScopeRef.current === scopeAtStart &&
          activeMutationRef.current?.lockToken === lockToken
        ) {
          activeMutationRef.current = null;
          setActiveMutation(null);
          setIsSubmitting(false);
        }
      }
    },
    [
      actorId,
      farmId,
      zoneId,
      fixtureState,
      isSubmitting,
      workspaceMutating,
      makeScopeCheck,
      makeStaleCheck,
      stopPolling,
      readProposalById,
    ]
  );

  const adoptProposal = useCallback(
    async (
      target: CareAiView,
      expectedCycleVersion: string,
      profile?: ProfileRevisionRow | null,
      cycle?: CycleRow | null
    ): Promise<{ ok: boolean; receipt?: OperationReceipt; uncertain?: boolean; conflict?: boolean; staleView?: boolean; error?: CareApiErrorInfo }> => {
      const actorAtStart = activeActorRef.current ?? actorId;
      const farmAtStart = activeFarmRef.current ?? farmId;
      const zoneAtStart = activeZoneRef.current ?? zoneId;
      const scopeAtStart = activeScopeRef.current;

      if (!actorAtStart || !farmAtStart || !zoneAtStart || fixtureState) {
        return { ok: false };
      }

      if (activeMutationRef.current !== null || isSubmitting || workspaceMutating) {
        return { ok: false };
      }

      const existing =
        loadScopedAiState(actorAtStart, farmAtStart, zoneAtStart).pendingOp ?? pendingRef.current;
      if (existing) {
        pendingRef.current = existing;
        setPendingOp(existing);
        return { ok: false, uncertain: existing.status !== 'CONFLICT' };
      }

      if (
        target.state !== 'VALIDATED_DRAFT' ||
        !target.resultHash ||
        !target.contextHash ||
        !target.result?.normalizedDraft
      ) {
        return { ok: false };
      }

      const nowBeforeAdopt = Date.now();
      const budgetEval = evaluateProspectiveBudgetForProposal({
        proposal: target,
        actorId: actorAtStart,
        farmId: farmAtStart,
        zoneId: zoneAtStart,
        profile: profile ?? null,
        cycle: cycle ?? null,
        readError: proposalReadError,
        nowMs: nowBeforeAdopt,
      });
      const expiryBeforeAdopt = checkProposalExpiry(target.expiresAt, nowBeforeAdopt);
      if (
        (budgetEval.isNumeric && (!budgetEval.canProceed || expiryBeforeAdopt.expired)) ||
        (!budgetEval.isNumeric && expiryBeforeAdopt.valid && expiryBeforeAdopt.expired)
      ) {
        const previewErr: CareApiErrorInfo = {
          status: 422,
          code: expiryBeforeAdopt.expired
            ? 'CCPA_EXPIRED'
            : budgetEval.reason ?? 'CPB_READ_UNAVAILABLE',
          field: expiryBeforeAdopt.expired ? 'expiresAt' : 'prospectiveBudget',
          retryable: budgetEval.canRetryRead,
          readbackRequired: false,
          message: expiryBeforeAdopt.expired
            ? 'Đề xuất AI đã hết hạn hoặc thiếu thời hạn hợp lệ. Không tạo bản nháp mới.'
            : `${budgetEval.title}. ${budgetEval.description}`,
        };
        setAiError(previewErr);
        return { ok: false, error: previewErr };
      }

      const scopeGen = scopeGenRef.current;
      const viewGenAtStart = viewGenRef.current;
      const urlAtStart = activeUrlProposalIdRef.current;
      const adoptionOpId = createUuidV4();
      const lockToken = createUuidV4();
      const controller = new AbortController();
      const adoptMut: CareAiActiveMutation = {
        operationId: adoptionOpId,
        kind: 'ADOPT_AI_PROPOSAL',
        proposalId: target.proposalId,
      };
      activeMutationRef.current = { lockToken, mutation: adoptMut };
      setActiveMutation(adoptMut);
      mutationAbortRef.current = controller;
      setIsSubmitting(true);
      setAiError(null);
      setDraftReadError(null);

      const isScopeStale = makeScopeCheck(
        scopeGen,
        scopeAtStart,
        actorAtStart,
        farmAtStart,
        zoneAtStart,
        controller.signal
      );
      const isViewStale = makeStaleCheck(
        scopeGen,
        scopeAtStart,
        actorAtStart,
        farmAtStart,
        zoneAtStart,
        controller.signal,
        undefined,
        undefined,
        viewGenAtStart,
        urlAtStart
      );

      let persisted = false;
      try {
        const planId = createUuidV4();
        const signed = await buildSignedCommand(
          'ADOPT_AI_PROPOSAL',
          farmAtStart,
          zoneAtStart,
          {
            proposalId: target.proposalId,
            expectedProposalVersion: target.version,
            resultHash: target.resultHash,
            contextHash: target.contextHash,
            expectedCycleVersion,
            planId,
            expectedPlanVersion: '0',
          },
          adoptionOpId
        );
        if (isScopeStale()) return { ok: false };

        const expiryBeforePersist = checkProposalExpiry(target.expiresAt, Date.now());
        if (
          (Boolean(target.result?.normalizedDraft?.numeric) && expiryBeforePersist.expired) ||
          (!target.result?.normalizedDraft?.numeric &&
            expiryBeforePersist.valid &&
            expiryBeforePersist.expired)
        ) {
          const expiredErr: CareApiErrorInfo = {
            status: 422,
            code: 'CCPA_EXPIRED',
            field: 'expiresAt',
            retryable: false,
            readbackRequired: false,
            message: 'Đề xuất AI đã hết hạn trước khi gửi lệnh tạo bản nháp.',
          };
          if (!isViewStale()) setAiError(expiredErr);
          return { ok: false, error: expiredErr, staleView: isViewStale() };
        }

        const pending: PendingCareAiOperation = {
          operationId: signed.envelope.operationId,
          kind: 'ADOPT_AI_PROPOSAL',
          farmId: farmAtStart,
          zoneId: zoneAtStart,
          proposalId: target.proposalId,
          planId,
          canonicalBodyJson: signed.bodyJson,
          requestHash: signed.requestHash,
          createdAt: new Date().toISOString(),
          summary: `Tạo bản nháp từ đề xuất AI`,
          status: 'IN_FLIGHT',
        };

        const saveRes = savePendingCareAiOperation(
          actorAtStart,
          pending,
          target.proposalId,
          planId
        );
        if (!saveRes.ok) {
          const storageErr: CareApiErrorInfo = {
            status: null,
            code: 'CCPA_RECOVERY_STORAGE_FAILED',
            field: null,
            retryable: false,
            readbackRequired: false,
            message:
              'Không thể lưu mã khôi phục thao tác tạo bản nháp vào bộ nhớ cục bộ. Đã hủy gửi lệnh.',
          };
          if (!isViewStale()) setAiError(storageErr);
          return { ok: false, error: storageErr, staleView: isViewStale() };
        }

        persisted = true;
        pendingRef.current = pending;
        setPendingOp(pending);
        if (isScopeStale()) return { ok: false };

        const receipt = await executeCareOperationRaw(signed.bodyJson, controller.signal);
        if (isScopeStale()) return { ok: false };
        if (receipt.operationId !== signed.envelope.operationId) {
          throw new Error('CCP_RECEIPT_MISMATCH');
        }

        const resultPlanId =
          typeof receipt.result?.planId === 'string' && isValidUuid(receipt.result.planId)
            ? receipt.result.planId
            : planId;

        clearPendingCareAiOperationIfMatching(
          actorAtStart,
          farmAtStart,
          zoneAtStart,
          adoptionOpId,
          isViewStale()
            ? undefined
            : {
                activeProposalId: target.proposalId,
                activeDraftPlanId: resultPlanId,
              }
        );
        if (pendingRef.current?.operationId === adoptionOpId) {
          pendingRef.current = null;
          setPendingOp(null);
        }

        if (isViewStale()) {
          void (onRefreshWorkspaceRef.current?.({ background: true }) ?? Promise.resolve());
          return { ok: false, staleView: true };
        }

        setAiError(null);
        setHistoricalReceipt(receipt);

        // Refresh proposal state to ADOPTED cleanly (best-effort) + read current plan detail
        await Promise.allSettled([
          loadDraftPlanAfterAdoption(
            resultPlanId,
            actorAtStart,
            farmAtStart,
            zoneAtStart,
            isViewStale,
            target.proposalId
          ),
          getAiCareProposal(farmAtStart, zoneAtStart, target.proposalId, controller.signal)
            .then((v) => {
              if (!isViewStale()) setProposal(v);
            })
            .catch(() => undefined),
          onRefreshWorkspaceRef.current?.({ background: true }) ?? Promise.resolve(),
        ]);

        if (isViewStale()) return { ok: false, staleView: true };
        return { ok: true, receipt };
      } catch (err: unknown) {
        if (isScopeStale()) return { ok: false };
        const parsed = parseCareApiError(err);

        if (parsed.status === 400 || parsed.status === 422) {
          clearPendingCareAiOperationIfMatching(actorAtStart, farmAtStart, zoneAtStart, adoptionOpId);
          if (pendingRef.current?.operationId === adoptionOpId) {
            pendingRef.current = null;
            setPendingOp(null);
          }
          if (isViewStale()) return { ok: false, staleView: true };
          setAiError(parsed);
          return { ok: false, error: parsed };
        }

        if (parsed.status === 409) {
          if (parsed.code === 'CCPA_ALREADY_ADOPTED' || parsed.code === 'CCPA_EXPIRED' || parsed.code === 'CCPA_STALE_CONTEXT') {
            clearPendingCareAiOperationIfMatching(actorAtStart, farmAtStart, zoneAtStart, adoptionOpId);
            if (pendingRef.current?.operationId === adoptionOpId) {
              pendingRef.current = null;
              setPendingOp(null);
            }
            if (isViewStale()) return { ok: false, staleView: true };
            setAiError(parsed);
            void readProposalById(target.proposalId, { silent: true });
            return { ok: false, error: parsed, conflict: true };
          }
          if (persisted) {
            const updated = updatePendingCareAiOperationIfMatching(
              actorAtStart,
              farmAtStart,
              zoneAtStart,
              adoptionOpId,
              (stored) => ({
                ...stored,
                status: 'CONFLICT',
                lastErrorCode: parsed.code,
                lastErrorMessage: parsed.message,
              })
            );
            if (updated && pendingRef.current?.operationId === adoptionOpId) {
              pendingRef.current = updated;
              setPendingOp(updated);
            }
          }
          if (isViewStale()) return { ok: false, staleView: true };
          setAiError(parsed);
          return { ok: false, error: parsed, conflict: true };
        }

        if (persisted) {
          const updated = updatePendingCareAiOperationIfMatching(
            actorAtStart,
            farmAtStart,
            zoneAtStart,
            adoptionOpId,
            (stored) => ({
              ...stored,
              status: parsed.status === 503 ? 'VALIDATION_UNAVAILABLE' : 'UNKNOWN_TIMEOUT',
              lastErrorCode: parsed.code,
              lastErrorMessage: parsed.message,
            })
          );
          if (updated && pendingRef.current?.operationId === adoptionOpId) {
            pendingRef.current = updated;
            setPendingOp(updated);
          }
        }
        if (isViewStale()) return { ok: false, staleView: true };
        setAiError(parsed);
        if (parsed.status === 401 || parsed.status === 403) {
          onAuthStatusErrorRef.current?.(parsed.status, parsed);
          return { ok: false, error: parsed };
        }
        return { ok: false, error: parsed, uncertain: true };
      } finally {
        if (
          scopeGenRef.current === scopeGen &&
          activeScopeRef.current === scopeAtStart &&
          activeMutationRef.current?.lockToken === lockToken
        ) {
          activeMutationRef.current = null;
          setActiveMutation(null);
          setIsSubmitting(false);
        }
      }
    },
    [
      actorId,
      farmId,
      zoneId,
      fixtureState,
      isSubmitting,
      workspaceMutating,
      makeScopeCheck,
      makeStaleCheck,
      loadDraftPlanAfterAdoption,
      readProposalById,
      proposalReadError,
    ]
  );

  const cancelProposal = useCallback(
    async (
      target: CareAiView
    ): Promise<{ ok: boolean; view?: CareAiView; uncertain?: boolean; staleView?: boolean; error?: CareApiErrorInfo }> => {
      const actorAtStart = activeActorRef.current ?? actorId;
      const farmAtStart = activeFarmRef.current ?? farmId;
      const zoneAtStart = activeZoneRef.current ?? zoneId;
      const scopeAtStart = activeScopeRef.current;

      if (!actorAtStart || !farmAtStart || !zoneAtStart || fixtureState) {
        return { ok: false };
      }

      if (activeMutationRef.current !== null || isSubmitting || workspaceMutating) {
        return { ok: false };
      }

      const existing =
        loadScopedAiState(actorAtStart, farmAtStart, zoneAtStart).pendingOp ?? pendingRef.current;
      if (existing) {
        pendingRef.current = existing;
        setPendingOp(existing);
        const lockErr: CareApiErrorInfo = {
          status: 409,
          code: existing.status === 'CONFLICT' ? 'CCPA_OPERATION_REUSE' : 'CCPA_PENDING_RECOVERY',
          field: null,
          retryable: false,
          readbackRequired: existing.status !== 'CONFLICT',
          message:
            'Đang có thao tác AI chưa rõ kết quả hoặc xung đột. Hãy kiểm tra (readback) trước khi gửi lệnh mới.',
        };
        setAiError(lockErr);
        return { ok: false, error: lockErr, uncertain: existing.status !== 'CONFLICT' };
      }

      const scopeGen = scopeGenRef.current;
      const viewGenAtStart = viewGenRef.current;
      const urlAtStart = activeUrlProposalIdRef.current;
      const cancelOpId = createUuidV4();
      const lockToken = createUuidV4();
      const controller = new AbortController();
      const cancelMut: CareAiActiveMutation = {
        operationId: cancelOpId,
        kind: 'AI_CANCEL',
        proposalId: target.proposalId,
      };
      activeMutationRef.current = { lockToken, mutation: cancelMut };
      setActiveMutation(cancelMut);
      mutationAbortRef.current = controller;
      setIsSubmitting(true);
      setAiError(null);
      stopPolling();

      const isScopeStale = makeScopeCheck(
        scopeGen,
        scopeAtStart,
        actorAtStart,
        farmAtStart,
        zoneAtStart,
        controller.signal
      );
      const isViewStale = makeStaleCheck(
        scopeGen,
        scopeAtStart,
        actorAtStart,
        farmAtStart,
        zoneAtStart,
        controller.signal,
        undefined,
        undefined,
        viewGenAtStart,
        urlAtStart
      );

      let persisted = false;
      try {
        const pending: PendingCareAiOperation = {
          operationId: cancelOpId,
          kind: 'AI_CANCEL',
          farmId: farmAtStart,
          zoneId: zoneAtStart,
          proposalId: target.proposalId,
          expectedVersion: target.version,
          createdAt: new Date().toISOString(),
          summary: `Hủy đề xuất AI`,
          status: 'IN_FLIGHT',
        };
        const saveRes = savePendingCareAiOperation(actorAtStart, pending, target.proposalId, null);
        if (!saveRes.ok) {
          const storageErr: CareApiErrorInfo = {
            status: null,
            code: 'CCPA_RECOVERY_STORAGE_FAILED',
            field: null,
            retryable: false,
            readbackRequired: false,
            message: 'Không thể lưu trạng thái khôi phục hủy đề xuất. Đã dừng gửi lệnh hủy.',
          };
          if (!isViewStale()) setAiError(storageErr);
          return { ok: false, error: storageErr, staleView: isViewStale() };
        }
        persisted = true;
        pendingRef.current = pending;
        setPendingOp(pending);

        const view = await cancelAiCareProposal(
          farmAtStart,
          zoneAtStart,
          target.proposalId,
          target.version,
          controller.signal
        );
        if (isScopeStale()) return { ok: false };

        clearPendingCareAiOperationIfMatching(
          actorAtStart,
          farmAtStart,
          zoneAtStart,
          cancelOpId,
          isViewStale()
            ? undefined
            : {
                activeProposalId: view.proposalId,
              }
        );
        if (pendingRef.current?.operationId === cancelOpId) {
          pendingRef.current = null;
          setPendingOp(null);
        }
        if (isViewStale()) {
          return { ok: false, staleView: true };
        }
        setProposal(view);

        // If adoption won the race (BE returns ADOPTED state!), notify cleanly via aiError? No: view.state === 'ADOPTED' renders the ADOPTED race notice truthfully!
        return { ok: true, view };
      } catch (err: unknown) {
        if (isScopeStale()) return { ok: false };
        const parsed = parseCareApiError(err);

        if (parsed.status === 409) {
          clearPendingCareAiOperationIfMatching(actorAtStart, farmAtStart, zoneAtStart, cancelOpId);
          if (pendingRef.current?.operationId === cancelOpId) {
            pendingRef.current = null;
            setPendingOp(null);
          }
          if (isViewStale()) return { ok: false, staleView: true };
          setAiError(parsed);
          await readProposalById(target.proposalId, { silent: true });
          return { ok: false, error: parsed };
        }

        if (persisted) {
          const updated = updatePendingCareAiOperationIfMatching(
            actorAtStart,
            farmAtStart,
            zoneAtStart,
            cancelOpId,
            (stored) => ({
              ...stored,
              status: parsed.status === 503 ? 'VALIDATION_UNAVAILABLE' : 'UNKNOWN_TIMEOUT',
              lastErrorCode: parsed.code,
              lastErrorMessage: parsed.message,
            })
          );
          if (updated && pendingRef.current?.operationId === cancelOpId) {
            pendingRef.current = updated;
            setPendingOp(updated);
          }
        }
        if (isViewStale()) return { ok: false, staleView: true };
        setAiError(parsed);
        if (parsed.status === 401 || parsed.status === 403) {
          onAuthStatusErrorRef.current?.(parsed.status, parsed);
          return { ok: false, error: parsed };
        }
        return { ok: false, error: parsed, uncertain: true };
      } finally {
        if (
          scopeGenRef.current === scopeGen &&
          activeScopeRef.current === scopeAtStart &&
          activeMutationRef.current?.lockToken === lockToken
        ) {
          activeMutationRef.current = null;
          setActiveMutation(null);
          setIsSubmitting(false);
        }
      }
    },
    [
      actorId,
      farmId,
      zoneId,
      fixtureState,
      isSubmitting,
      workspaceMutating,
      makeScopeCheck,
      makeStaleCheck,
      readProposalById,
      stopPolling,
    ]
  );

  const readbackPendingAiOperation = useCallback(async (): Promise<{
    resolved: boolean;
    staleView?: boolean;
    view?: CareAiView;
    receipt?: OperationReceipt;
  }> => {
    const actorAtStart = activeActorRef.current ?? actorId;
    const farmAtStart = activeFarmRef.current ?? farmId;
    const zoneAtStart = activeZoneRef.current ?? zoneId;
    const scopeAtStart = activeScopeRef.current;
    const op = pendingRef.current ?? pendingOp;

    if (!op || !actorAtStart || !farmAtStart || !zoneAtStart || activeMutationRef.current !== null || isSubmitting || fixtureState) {
      return { resolved: false };
    }

    const scopeGen = scopeGenRef.current;
    const viewGenAtStart = viewGenRef.current;
    const urlAtStart = activeUrlProposalIdRef.current;
    const lockToken = createUuidV4();
    const controller = new AbortController();
    const readbackMut: CareAiActiveMutation = {
      operationId: op.operationId,
      kind: 'AI_READBACK',
      proposalId: op.proposalId ?? null,
    };
    activeMutationRef.current = { lockToken, mutation: readbackMut };
    setActiveMutation(readbackMut);
    mutationAbortRef.current = controller;
    setIsSubmitting(true);
    aiErrorRef.current = null;
    setAiError(null);

    const isScopeStale = makeScopeCheck(
      scopeGen,
      scopeAtStart,
      actorAtStart,
      farmAtStart,
      zoneAtStart,
      controller.signal
    );
    const isViewStale = makeStaleCheck(
      scopeGen,
      scopeAtStart,
      actorAtStart,
      farmAtStart,
      zoneAtStart,
      controller.signal,
      undefined,
      undefined,
      viewGenAtStart,
      urlAtStart
    );

    try {
      if (op.kind === 'AI_ADMIT') {
        const view = await getAiCareProposal(
          farmAtStart,
          zoneAtStart,
          op.operationId,
          controller.signal
        );
        if (isScopeStale()) return { resolved: false };
        clearPendingCareAiOperationIfMatching(
          actorAtStart,
          farmAtStart,
          zoneAtStart,
          op.operationId,
          { activeProposalId: view.proposalId }
        );
        if (pendingRef.current?.operationId === op.operationId) {
          pendingRef.current = null;
          setPendingOp(null);
        }
        if (isViewStale()) return { resolved: false, staleView: true };
        proposalRef.current = view;
        setProposal(view);
        return { resolved: true, view };
      }

      if (op.kind === 'AI_CANCEL' && op.proposalId) {
        const view = await getAiCareProposal(
          farmAtStart,
          zoneAtStart,
          op.proposalId,
          controller.signal
        );
        if (isScopeStale()) return { resolved: false };
        clearPendingCareAiOperationIfMatching(
          actorAtStart,
          farmAtStart,
          zoneAtStart,
          op.operationId,
          isViewStale() ? undefined : { activeProposalId: view.proposalId }
        );
        if (pendingRef.current?.operationId === op.operationId) {
          pendingRef.current = null;
          setPendingOp(null);
        }
        if (isViewStale()) return { resolved: false, staleView: true };
        proposalRef.current = view;
        setProposal(view);
        return { resolved: true, view };
      }

      // ADOPT_AI_PROPOSAL readback via /v2/care/operations/{operationId}
      const receipt = await getCareOperationReceipt(
        farmAtStart,
        zoneAtStart,
        op.operationId,
        controller.signal
      );
      if (isScopeStale()) return { resolved: false };
      if (receipt.operationId !== op.operationId) {
        throw new Error('CCP_RECEIPT_MISMATCH');
      }
      const resultPlanId =
        typeof receipt.result?.planId === 'string' && isValidUuid(receipt.result.planId)
          ? receipt.result.planId
          : op.planId ?? null;

      clearPendingCareAiOperationIfMatching(
        actorAtStart,
        farmAtStart,
        zoneAtStart,
        op.operationId,
        isViewStale()
          ? undefined
          : {
              activeProposalId: op.proposalId,
              activeDraftPlanId: resultPlanId,
            }
      );
      if (pendingRef.current?.operationId === op.operationId) {
        pendingRef.current = null;
        setPendingOp(null);
      }
      if (isViewStale()) {
        void (onRefreshWorkspaceRef.current?.({ background: true }) ?? Promise.resolve());
        return { resolved: false, staleView: true };
      }
      setHistoricalReceipt(receipt);

      if (resultPlanId) {
        await loadDraftPlanAfterAdoption(
          resultPlanId,
          actorAtStart,
          farmAtStart,
          zoneAtStart,
          isViewStale,
          op.proposalId ?? undefined
        );
      }
      if (op.proposalId) {
        await getAiCareProposal(farmAtStart, zoneAtStart, op.proposalId, controller.signal)
          .then((v) => {
            if (!isViewStale()) setProposal(v);
          })
          .catch(() => undefined);
      }
      await (onRefreshWorkspaceRef.current?.({ background: true }) ?? Promise.resolve());
      return { resolved: !isViewStale(), receipt };
    } catch (err: unknown) {
      if (isScopeStale()) return { resolved: false };
      const parsed = parseCareApiError(err);
      if (parsed.status === 404) {
        const updated = updatePendingCareAiOperationIfMatching(
          actorAtStart,
          farmAtStart,
          zoneAtStart,
          op.operationId,
          (stored) => ({
            ...stored,
            status: 'READBACK_NOT_FOUND',
            lastErrorCode: 'not_found',
            lastErrorMessage: parsed.message,
          })
        );
        if (updated && pendingRef.current?.operationId === op.operationId) {
          pendingRef.current = updated;
          setPendingOp(updated);
        }
      }
      if (isViewStale()) return { resolved: false, staleView: true };
      setAiError(parsed);
      if (parsed.status === 401 || parsed.status === 403) {
        onAuthStatusErrorRef.current?.(parsed.status, parsed);
        return { resolved: false };
      }
      return { resolved: false };
    } finally {
      if (
        scopeGenRef.current === scopeGen &&
        activeScopeRef.current === scopeAtStart &&
        activeMutationRef.current?.lockToken === lockToken
      ) {
        activeMutationRef.current = null;
        setActiveMutation(null);
        setIsSubmitting(false);
      }
    }
  }, [
    actorId,
    farmId,
    zoneId,
    pendingOp,
    isSubmitting,
    fixtureState,
    makeScopeCheck,
    makeStaleCheck,
    loadDraftPlanAfterAdoption,
  ]);

  const replayPendingAiOperation = useCallback(async (): Promise<{
    ok: boolean;
    staleView?: boolean;
    definiteReject?: boolean;
    rejectedKind?: PendingCareAiOperation['kind'];
    error?: CareApiErrorInfo;
    view?: CareAiView;
    receipt?: OperationReceipt;
  }> => {
    const actorAtStart = activeActorRef.current ?? actorId;
    const farmAtStart = activeFarmRef.current ?? farmId;
    const zoneAtStart = activeZoneRef.current ?? zoneId;
    const scopeAtStart = activeScopeRef.current;
    const op = pendingRef.current ?? pendingOp;

    if (
      !op ||
      !op.canonicalBodyJson ||
      (op.kind !== 'AI_ADMIT' && op.kind !== 'ADOPT_AI_PROPOSAL') ||
      !actorAtStart ||
      !farmAtStart ||
      !zoneAtStart ||
      activeMutationRef.current !== null ||
      isSubmitting ||
      fixtureState
    ) {
      return { ok: false };
    }

    const scopeGen = scopeGenRef.current;
    const viewGenAtStart = viewGenRef.current;
    const urlAtStart = activeUrlProposalIdRef.current;
    const lockToken = createUuidV4();
    const controller = new AbortController();
    const replayMut: CareAiActiveMutation = {
      operationId: op.operationId,
      kind: 'AI_REPLAY',
      proposalId: op.proposalId ?? null,
    };
    activeMutationRef.current = { lockToken, mutation: replayMut };
    setActiveMutation(replayMut);
    mutationAbortRef.current = controller;
    setIsSubmitting(true);
    aiErrorRef.current = null;
    setAiError(null);

    const isScopeStale = makeScopeCheck(
      scopeGen,
      scopeAtStart,
      actorAtStart,
      farmAtStart,
      zoneAtStart,
      controller.signal
    );
    const isViewStale = makeStaleCheck(
      scopeGen,
      scopeAtStart,
      actorAtStart,
      farmAtStart,
      zoneAtStart,
      controller.signal,
      undefined,
      undefined,
      viewGenAtStart,
      urlAtStart
    );

    try {
      if (op.kind === 'AI_ADMIT') {
        const { view } = await admitAiCareProposalRaw(op.canonicalBodyJson, controller.signal);
        if (isScopeStale()) return { ok: false };
        clearPendingCareAiOperationIfMatching(
          actorAtStart,
          farmAtStart,
          zoneAtStart,
          op.operationId,
          { activeProposalId: view.proposalId }
        );
        if (pendingRef.current?.operationId === op.operationId) {
          pendingRef.current = null;
          setPendingOp(null);
        }
        if (isViewStale()) return { ok: false, staleView: true };
        setProposalReadError(false);
        proposalRef.current = view;
        setProposal(view);
        if (
          view.state === 'VALIDATED_DRAFT' &&
          view.result?.normalizedDraft?.numeric &&
          view.prospectiveBudgetParseState === 'absent'
        ) {
          void readProposalById(view.proposalId, {
            silent: true,
            preserveProposalOnReadError: true,
          });
        }
        return { ok: true, view };
      }

      const receipt = await executeCareOperationRaw(op.canonicalBodyJson, controller.signal);
      if (isScopeStale()) return { ok: false };
      if (receipt.operationId !== op.operationId) {
        throw new Error('CCP_RECEIPT_MISMATCH');
      }
      const resultPlanId =
        typeof receipt.result?.planId === 'string' && isValidUuid(receipt.result.planId)
          ? receipt.result.planId
          : op.planId ?? null;
      clearPendingCareAiOperationIfMatching(
        actorAtStart,
        farmAtStart,
        zoneAtStart,
        op.operationId,
        isViewStale()
          ? undefined
          : {
              activeProposalId: op.proposalId,
              activeDraftPlanId: resultPlanId,
            }
      );
      if (pendingRef.current?.operationId === op.operationId) {
        pendingRef.current = null;
        setPendingOp(null);
      }
      if (isViewStale()) {
        void (onRefreshWorkspaceRef.current?.({ background: true }) ?? Promise.resolve());
        return { ok: false, staleView: true };
      }
      setHistoricalReceipt(receipt);
      if (resultPlanId) {
        await loadDraftPlanAfterAdoption(
          resultPlanId,
          actorAtStart,
          farmAtStart,
          zoneAtStart,
          isViewStale,
          op.proposalId ?? undefined
        );
      }
      if (op.proposalId) {
        await getAiCareProposal(farmAtStart, zoneAtStart, op.proposalId, controller.signal)
          .then((v) => {
            if (!isViewStale()) setProposal(v);
          })
          .catch(() => undefined);
      }
      await (onRefreshWorkspaceRef.current?.({ background: true }) ?? Promise.resolve());
      return { ok: !isViewStale(), receipt };
    } catch (err: unknown) {
      if (isScopeStale()) return { ok: false };
      const parsed = parseCareApiError(err);
      const definiteNoReplay =
        parsed.status === 400 ||
        parsed.status === 422 ||
        parsed.code === 'CCPA_DISABLED' ||
        parsed.code === 'CCPA_WINDOW_OUTSIDE_CYCLE' ||
        (op.kind === 'AI_ADMIT' &&
          (parsed.status === 429 ||
            parsed.code === 'CCPA_BUDGET_EXHAUSTED' ||
            parsed.code === 'CCPA_BUSY'));
      if (definiteNoReplay) {
        const clearRes = clearRejectedAiOperationIfCurrent(
          actorAtStart,
          farmAtStart,
          zoneAtStart,
          op.operationId,
          op.kind,
          op.proposalId
        );
        if (clearRes.cleared || pendingRef.current?.operationId === op.operationId) {
          pendingRef.current = clearRes.currentPendingOp;
          setPendingOp(clearRes.currentPendingOp);
        }
        if (isViewStale()) return { ok: false, staleView: true };
        aiErrorRef.current = parsed;
        setAiError(parsed);
        return {
          ok: false,
          definiteReject: true,
          rejectedKind: op.kind,
          error: parsed,
        };
      }
      if (parsed.status === 409 && parsed.code === 'CCPA_ALREADY_ADOPTED' && op.proposalId) {
        clearPendingCareAiOperationIfMatching(actorAtStart, farmAtStart, zoneAtStart, op.operationId);
        if (pendingRef.current?.operationId === op.operationId) {
          pendingRef.current = null;
          setPendingOp(null);
        }
        if (isViewStale()) return { ok: false, staleView: true };
        setAiError(parsed);
        await readProposalById(op.proposalId, { silent: true });
        return { ok: false };
      }
      const updated = updatePendingCareAiOperationIfMatching(
        actorAtStart,
        farmAtStart,
        zoneAtStart,
        op.operationId,
        (stored) => ({
          ...stored,
          status:
            parsed.status === 409
              ? 'CONFLICT'
              : parsed.status === 503
              ? 'VALIDATION_UNAVAILABLE'
              : 'UNKNOWN_TIMEOUT',
          lastErrorCode: parsed.code,
          lastErrorMessage: parsed.message,
        })
      );
      if (updated && pendingRef.current?.operationId === op.operationId) {
        pendingRef.current = updated;
        setPendingOp(updated);
      }
      if (isViewStale()) return { ok: false, staleView: true };
      setAiError(parsed);
      if (parsed.status === 401 || parsed.status === 403) {
        onAuthStatusErrorRef.current?.(parsed.status, parsed);
        return { ok: false };
      }
      return { ok: false };
    } finally {
      if (
        scopeGenRef.current === scopeGen &&
        activeScopeRef.current === scopeAtStart &&
        activeMutationRef.current?.lockToken === lockToken
      ) {
        activeMutationRef.current = null;
        setActiveMutation(null);
        setIsSubmitting(false);
      }
    }
  }, [
    actorId,
    farmId,
    zoneId,
    pendingOp,
    isSubmitting,
    fixtureState,
    makeScopeCheck,
    makeStaleCheck,
    loadDraftPlanAfterAdoption,
    readProposalById,
  ]);

  const discardConflictPendingAiOperation = useCallback((): boolean => {
    if (activeMutationRef.current !== null) return false;
    const op = pendingRef.current ?? loadScopedAiState(actorId, farmId, zoneId).pendingOp;
    if (!op) return true;
    if (op.status !== 'CONFLICT') {
      return false;
    }
    clearPendingCareAiOperationIfMatching(actorId, farmId, zoneId, op.operationId);
    pendingRef.current = null;
    setPendingOp(null);
    aiErrorRef.current = null;
    setAiError(null);
    return true;
  }, [actorId, farmId, zoneId]);

  const startFreshProposalDraft = useCallback(() => {
    // Only permitted when there is NO unresolved pending op or in-flight mutation
    if (activeMutationRef.current !== null) {
      return false;
    }
    if (pendingRef.current && pendingRef.current.status !== 'CONFLICT') {
      return false;
    }
    viewGenRef.current += 1;
    readGenRef.current += 1;
    draftGenRef.current += 1;
    readAbortRef.current?.abort();
    draftAbortRef.current?.abort();
    stopPolling();
    setIsLoadingProposal(false);
    setIsLoadingDraft(false);
    setProposal(null);
    proposalRef.current = null;
    setHistoricalReceipt(null);
    setAdoptedDraftDetail(null);
    setDraftReadError(null);
    draftReplacingPlanIdRef.current = null;
    setDraftReplacingPlanId(null);
    setProposalReadError(false);
    setRuleDetail(null);
    setExecutionChain(null);
    aiErrorRef.current = null;
    setAiError(null);
    setProposalRequestedKinds({});
    saveActiveAiReferences(actorId, farmId, zoneId, {
      activeProposalId: null,
      activeDraftPlanId: null,
    });
    return true;
  }, [actorId, farmId, zoneId, stopPolling]);

  const loadRuleDetail = useCallback(
    async (ruleRevisionId: string, forDate?: string): Promise<CareAiRuleDetailView | null> => {
      const farmAtStart = activeFarmRef.current ?? farmId;
      const zoneAtStart = activeZoneRef.current ?? zoneId;
      const scopeAtStart = activeScopeRef.current;
      const scopeGen = scopeGenRef.current;
      const viewGenAtStart = viewGenRef.current;
      const urlAtStart = activeUrlProposalIdRef.current;
      if (!farmAtStart || !zoneAtStart || fixtureState) return null;
      try {
        const detail = await getCareRuleDetail(
          farmAtStart,
          zoneAtStart,
          ruleRevisionId,
          forDate,
          readAbortRef.current?.signal
        );
        if (
          !mountedRef.current ||
          scopeGenRef.current !== scopeGen ||
          viewGenRef.current !== viewGenAtStart ||
          activeScopeRef.current !== scopeAtStart ||
          activeUrlProposalIdRef.current !== urlAtStart
        ) {
          return null;
        }
        setRuleDetail(detail);
        return detail;
      } catch {
        return null;
      }
    },
    [farmId, zoneId, fixtureState]
  );

  const loadTaskExecutionChain = useCallback(
    async (taskId: string): Promise<CareAiExecutionChainView | null> => {
      const farmAtStart = activeFarmRef.current ?? farmId;
      const zoneAtStart = activeZoneRef.current ?? zoneId;
      const scopeAtStart = activeScopeRef.current;
      const scopeGen = scopeGenRef.current;
      const viewGenAtStart = viewGenRef.current;
      const urlAtStart = activeUrlProposalIdRef.current;
      if (!farmAtStart || !zoneAtStart || fixtureState) return executionChain;
      try {
        const chain = await getCareTaskExecutions(
          farmAtStart,
          zoneAtStart,
          taskId,
          readAbortRef.current?.signal
        );
        if (
          !mountedRef.current ||
          scopeGenRef.current !== scopeGen ||
          viewGenRef.current !== viewGenAtStart ||
          activeScopeRef.current !== scopeAtStart ||
          activeUrlProposalIdRef.current !== urlAtStart
        ) {
          return null;
        }
        setExecutionChain(chain);
        return chain;
      } catch (err: unknown) {
        if (
          mountedRef.current &&
          scopeGenRef.current === scopeGen &&
          viewGenRef.current === viewGenAtStart &&
          activeScopeRef.current === scopeAtStart &&
          activeUrlProposalIdRef.current === urlAtStart
        ) {
          setAiError(parseCareApiError(err));
        }
        return null;
      }
    },
    [farmId, zoneId, fixtureState, executionChain]
  );

  // F3: Resolve & verify the exact plan created by an ADOPTED proposal via adoptionOperationId receipt -> plan detail
  const openAdoptedDraftForProposal = useCallback(
    async (
      targetProposal?: CareAiView | null,
      options?: { replacingPlanId?: string | null; forceReload?: boolean; keepDraftShellOnError?: boolean }
    ): Promise<{ ok: boolean; detail?: CarePlanDetail; receipt?: OperationReceipt; error?: CareApiErrorInfo }> => {
      const target = targetProposal ?? proposalRef.current;
      const actorAtStart = activeActorRef.current ?? actorId;
      const farmAtStart = activeFarmRef.current ?? farmId;
      const zoneAtStart = activeZoneRef.current ?? zoneId;
      const scopeAtStart = activeScopeRef.current;
      const scopeGen = scopeGenRef.current;
      const viewGenAtStart = viewGenRef.current;
      const urlAtStart = activeUrlProposalIdRef.current;

      if (!target || target.state !== 'ADOPTED') {
        return { ok: false };
      }
      if (fixtureState) {
        return { ok: true };
      }
      if (!actorAtStart || !farmAtStart || !zoneAtStart) {
        return { ok: false };
      }

      const adoptionOpId = target.adoptionOperationId?.trim() ?? '';
      if (!adoptionOpId || !isValidUuid(adoptionOpId.toLowerCase())) {
        const missingErr: CareApiErrorInfo = {
          status: 422,
          code: 'CCPA_ADOPTION_RECEIPT_MISSING',
          field: 'adoptionOperationId',
          retryable: false,
          readbackRequired: true,
          message:
            'Đề xuất đã được chuyển sang nháp nhưng thiếu mã thao tác chuyển đổi hợp lệ để xác minh đúng kế hoạch.',
        };
        setAdoptedDraftDetail(null);
        setDraftReadError(missingErr);
        return { ok: false, error: missingErr };
      }

      // Fast path when current adoptedDraftDetail + historicalReceipt already match this exact proposal & operation
      const existingPlanId =
        typeof historicalReceipt?.result?.planId === 'string' ? historicalReceipt.result.planId : null;
      if (
        !options?.forceReload &&
        (options?.replacingPlanId ?? null) === draftReplacingPlanIdRef.current &&
        adoptedDraftDetail &&
        historicalReceipt &&
        historicalReceipt.operationId.toLowerCase() === adoptionOpId.toLowerCase() &&
        historicalReceipt.kind === 'ADOPT_AI_PROPOSAL' &&
        existingPlanId &&
        adoptedDraftDetail.head.id.toLowerCase() === existingPlanId.toLowerCase() &&
        adoptedDraftDetail.head.farm_id === farmAtStart &&
        adoptedDraftDetail.head.zone_id === zoneAtStart &&
        (!adoptedDraftDetail.revision?.snapshot?.aiProposalId ||
          adoptedDraftDetail.revision.snapshot.aiProposalId.toLowerCase() === target.proposalId.toLowerCase()) &&
        (!adoptedDraftDetail.revision?.snapshot?.numeric ||
          (adoptedDraftDetail.prospectiveBudgetParseState === 'valid' &&
            adoptedDraftDetail.prospectiveBudget?.status === 'READY'))
      ) {
        setDraftReadError(null);
        return { ok: true, detail: adoptedDraftDetail, receipt: historicalReceipt };
      }

      const rawReplacing = options?.replacingPlanId ?? null;
      const normalizedReplacing =
        typeof rawReplacing === 'string' && rawReplacing.trim().length > 0
          ? rawReplacing.trim().toLowerCase()
          : null;
      if (normalizedReplacing && !isValidUuid(normalizedReplacing)) {
        return { ok: false };
      }

      draftAbortRef.current?.abort();
      const draftGenAtStart = ++draftGenRef.current;
      draftReplacingPlanIdRef.current = normalizedReplacing;
      setDraftReplacingPlanId(normalizedReplacing);
      const controller = new AbortController();
      draftAbortRef.current = controller;

      const baseStale = makeStaleCheck(
        scopeGen,
        scopeAtStart,
        actorAtStart,
        farmAtStart,
        zoneAtStart,
        controller.signal,
        undefined,
        undefined,
        viewGenAtStart,
        urlAtStart
      );
      const isAdoptedStale = () =>
        baseStale() ||
        draftGenRef.current !== draftGenAtStart ||
        draftReplacingPlanIdRef.current !== normalizedReplacing ||
        urlAtStart !== activeUrlProposalIdRef.current ||
        (proposalRef.current !== null &&
          proposalRef.current.proposalId.toLowerCase() !== target.proposalId.toLowerCase());

      if (options?.keepDraftShellOnError && adoptedDraftDetail) {
        setAdoptedDraftDetail((prev) =>
          prev
            ? { ...prev, prospectiveBudget: null, prospectiveBudgetParseState: 'absent' }
            : null
        );
      } else {
        setAdoptedDraftDetail(null);
      }
      setDraftReadError(null);
      setIsLoadingDraft(true);

      try {
        const receipt =
          historicalReceipt &&
          historicalReceipt.operationId.toLowerCase() === adoptionOpId.toLowerCase()
            ? historicalReceipt
            : await getCareOperationReceipt(
                farmAtStart,
                zoneAtStart,
                adoptionOpId.toLowerCase(),
                controller.signal
              );
        if (isAdoptedStale()) return { ok: false };

        const resultPlanId =
          typeof receipt.result?.planId === 'string' ? receipt.result.planId : '';
        const receiptProposalId =
          typeof receipt.result?.proposalId === 'string' ? receipt.result.proposalId : null;

        if (
          receipt.operationId.toLowerCase() !== adoptionOpId.toLowerCase() ||
          receipt.kind !== 'ADOPT_AI_PROPOSAL' ||
          !isValidUuid(resultPlanId.toLowerCase()) ||
          (receiptProposalId &&
            receiptProposalId.toLowerCase() !== target.proposalId.toLowerCase())
        ) {
          const invalidReceiptErr: CareApiErrorInfo = {
            status: 422,
            code: 'CCPA_ADOPTION_RECEIPT_INVALID',
            field: 'adoptionOperationId',
            retryable: false,
            readbackRequired: true,
            message:
              'Biên nhận chuyển đổi đề xuất AI không khớp hoặc chưa xác nhận được mã kế hoạch nháp.',
          };
          setAdoptedDraftDetail(null);
          setDraftReadError(invalidReceiptErr);
          return { ok: false, error: invalidReceiptErr };
        }

        setHistoricalReceipt(receipt);
        const detail = await getCarePlanDetail(
          farmAtStart,
          resultPlanId.toLowerCase(),
          zoneAtStart,
          controller.signal,
          normalizedReplacing
        );
        if (isAdoptedStale()) return { ok: false };

        if (
          detail.head.id.toLowerCase() !== resultPlanId.toLowerCase() ||
          detail.head.farm_id !== farmAtStart ||
          detail.head.zone_id !== zoneAtStart ||
          (typeof detail.revision?.snapshot?.aiProposalId === 'string' &&
            detail.revision.snapshot.aiProposalId.length > 0 &&
            detail.revision.snapshot.aiProposalId.toLowerCase() !== target.proposalId.toLowerCase())
        ) {
          const mismatchErr: CareApiErrorInfo = {
            status: 422,
            code: 'CCP_ADOPTED_PLAN_MISMATCH',
            field: 'planId',
            retryable: false,
            readbackRequired: true,
            message:
              'Kế hoạch trả về không khớp đề xuất AI đã chuyển đổi hoặc không thuộc vùng chăm sóc này.',
          };
          setAdoptedDraftDetail(null);
          setDraftReadError(mismatchErr);
          return { ok: false, error: mismatchErr };
        }

        setAdoptedDraftDetail(detail);
        setDraftReadError(null);
        saveActiveAiReferences(actorAtStart, farmAtStart, zoneAtStart, {
          activeProposalId: target.proposalId,
          activeDraftPlanId: detail.head.id,
        });
        void (onRefreshWorkspaceRef.current?.({ background: true }) ?? Promise.resolve());
        return { ok: true, detail, receipt };
      } catch (err: unknown) {
        if (isAdoptedStale()) return { ok: false };
        if (options?.keepDraftShellOnError) {
          setAdoptedDraftDetail((prev) =>
            prev
              ? { ...prev, prospectiveBudget: null, prospectiveBudgetParseState: 'absent' }
              : null
          );
        } else {
          setAdoptedDraftDetail(null);
        }
        const parsed = parseCareApiError(err);
        if (parsed.status === 401 || parsed.status === 403) {
          onAuthStatusErrorRef.current?.(parsed.status, parsed);
        }
        setDraftReadError(parsed);
        return { ok: false, error: parsed };
      } finally {
        if (!isAdoptedStale()) {
          setIsLoadingDraft(false);
        }
      }
    },
    [actorId, farmId, zoneId, fixtureState, historicalReceipt, adoptedDraftDetail, makeStaleCheck]
  );

  const retryLoadDraftPlan = useCallback(
    async (
      planId?: string,
      options?: { replacingPlanId?: string | null; keepDraftShellOnError?: boolean }
    ): Promise<boolean> => {
      const targetReplacing =
        options && 'replacingPlanId' in options
          ? options.replacingPlanId ?? null
          : draftReplacingPlanIdRef.current;
      if (proposalRef.current?.state === 'ADOPTED' && !planId) {
        const res = await openAdoptedDraftForProposal(proposalRef.current, {
          replacingPlanId: targetReplacing,
          forceReload: true,
          keepDraftShellOnError: options?.keepDraftShellOnError,
        });
        return res.ok;
      }
      const actorAtStart = activeActorRef.current ?? actorId;
      const farmAtStart = activeFarmRef.current ?? farmId;
      const zoneAtStart = activeZoneRef.current ?? zoneId;
      const scopeAtStart = activeScopeRef.current;
      const scopeGen = scopeGenRef.current;
      const viewGenAtStart = viewGenRef.current;
      const urlAtStart = activeUrlProposalIdRef.current;
      if (!actorAtStart || !farmAtStart || !zoneAtStart || fixtureState) return false;
      const targetPlanId =
        planId ??
        adoptedDraftDetail?.head.id ??
        (historicalReceipt?.result?.planId as string | undefined) ??
        null;
      if (!targetPlanId || !isValidUuid(targetPlanId)) return false;
      draftAbortRef.current?.abort();
      const draftGenAtStart = ++draftGenRef.current;
      const controller = new AbortController();
      draftAbortRef.current = controller;
      const baseStale = makeStaleCheck(
        scopeGen,
        scopeAtStart,
        actorAtStart,
        farmAtStart,
        zoneAtStart,
        controller.signal,
        undefined,
        undefined,
        viewGenAtStart,
        urlAtStart
      );
      const isStale = () =>
        baseStale() || draftGenRef.current !== draftGenAtStart;
      return loadDraftPlanAfterAdoption(
        targetPlanId,
        actorAtStart,
        farmAtStart,
        zoneAtStart,
        isStale,
        proposalRef.current?.proposalId,
        controller.signal,
        {
          replacingPlanId: targetReplacing,
          keepDraftShellOnError: options?.keepDraftShellOnError,
        }
      );
    },
    [
      actorId,
      farmId,
      zoneId,
      fixtureState,
      adoptedDraftDetail,
      historicalReceipt,
      makeStaleCheck,
      loadDraftPlanAfterAdoption,
      openAdoptedDraftForProposal,
    ]
  );

  const knownProposalId =
    normalizedUrlProposalId ??
    (fixtureState || !actorId || !farmId || !zoneId
      ? null
      : loadScopedAiState(actorId, farmId, zoneId).activeProposalId);

  const activeProposalRequestedKinds: CareTaskKind[] | null = (() => {
    if (!proposal) return null;
    const mapped = proposalRequestedKinds[proposal.proposalId.toLowerCase()];
    if (mapped) return mapped;
    if (
      pendingOp?.kind === 'AI_ADMIT' &&
      pendingOp.proposalId?.toLowerCase() === proposal.proposalId.toLowerCase() &&
      pendingOp.canonicalBodyJson
    ) {
      try {
        const parsedBody = JSON.parse(pendingOp.canonicalBodyJson) as {
          requestedKinds?: unknown;
        };
        if (Array.isArray(parsedBody.requestedKinds)) {
          return parsedBody.requestedKinds.filter(
            (item): item is CareTaskKind => typeof item === 'string'
          );
        }
      } catch {
        return null;
      }
    }
    return null;
  })();

  return {
    proposal,
    activeProposalRequestedKinds,
    pendingOp,
    knownProposalId,
    historicalReceipt,
    adoptedDraftDetail,
    draftReadError,
    isLoadingDraft,
    draftReplacingPlanId,
    proposalReadError,
    ruleDetail,
    executionChain,
    aiError,
    isLoadingProposal,
    isSubmitting,
    activeMutation,
    fixtureScenario,
    readProposalById,
    retryLoadProposal,
    submitProposal,
    adoptProposal,
    cancelProposal,
    readbackPendingAiOperation,
    replayPendingAiOperation,
    discardConflictPendingAiOperation,
    startFreshProposalDraft,
    loadRuleDetail,
    loadTaskExecutionChain,
    openAdoptedDraftForProposal,
    retryLoadDraftPlan,
    clearAiError: () => {
      aiErrorRef.current = null;
      setAiError(null);
    },
    clearAdoptedDraftDetail: () => {
      draftGenRef.current += 1;
      draftAbortRef.current?.abort();
      setAdoptedDraftDetail(null);
      setDraftReadError(null);
    },
  };
}
