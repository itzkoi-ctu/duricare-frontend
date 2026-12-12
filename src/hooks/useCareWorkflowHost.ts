import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { t } from '../i18n';
import { addDaysIsoDate, todayHoChiMinhDate } from '../utils/carePlanDecimal';
import { isValidUuid } from '../utils/carePlanCanonical';
import {
  claimCareWorkflowOwner,
  getActiveCareWorkflowOwner,
  releaseCareWorkflowOwner,
  subscribeCareWorkflowOwner,
} from '../utils/careWorkflowLock';
import { useCarePlanWorkspace } from './useCarePlanWorkspace';
import { useCareAiProposal } from './useCareAiProposal';
import type {
  CareApiErrorInfo,
  CarePlanDetail,
  CareSurfaceStateId,
  CareTaskKind,
  CareTaskRow,
  OperationReceipt,
} from '../types/carePlan';
import type { CareAiSurfaceStateId } from '../types/careAiProposal';
import type { CommandSubmitResult } from './useCarePlanWorkspace';

export type CareWorkflowSection =
  | 'calendar'
  | 'profile'
  | 'cycle'
  | 'manual'
  | 'fertilizer'
  | 'review'
  | 'daily'
  | 'actual'
  | 'correction'
  | 'reminders'
  | 'recovery'
  | 'ai-request'
  | 'ai-review'
  | 'ai-recovery'
  | 'ai-executions';

export interface CareAiDraftSeed {
  objective: string;
  windowStart?: string;
  windowEnd?: string;
  windowDaysHint?: number | null;
  requestedKinds?: CareTaskKind[];
}

export interface PostCommitPlanState {
  scopeKey: string;
  viewScopeKey: string;
  kind: 'ACTIVATE_PLAN' | 'SUPERSEDE_PLAN';
  planId: string;
  receipt: OperationReceipt;
  readStatus: 'verifying' | 'resolved' | 'unresolved';
  readError: CareApiErrorInfo | null;
  verifiedDetail: CarePlanDetail | null;
  verifiedTasks: CareTaskRow[];
  originalProposalId: string | null;
}

export interface UseCareWorkflowHostParams {
  actorId: number | string | null | undefined;
  farmId: string | null;
  zoneId: string | null;
  mode: 'standalone' | 'inline';
  routePlanId?: string | null;
  routeProposalId?: string | null;
  isAiRoute?: boolean;
  dateWindowDays?: 30 | 60 | 89;
  fixtureState?: CareSurfaceStateId | null;
  aiFixtureState?: CareAiSurfaceStateId | null;
  initialAiSeed?: CareAiDraftSeed | null;
  seedVersionKey?: string;
  onSyncProposalRoute?: (proposalId: string | null) => void;
}

export function useCareWorkflowHost({
  actorId,
  farmId,
  zoneId,
  mode,
  routePlanId = null,
  routeProposalId = null,
  isAiRoute = false,
  dateWindowDays = 30,
  fixtureState = null,
  aiFixtureState = null,
  initialAiSeed = null,
  seedVersionKey = '',
  onSyncProposalRoute,
}: UseCareWorkflowHostParams) {
  const hostId = useId();
  const [hasMutationOwnership, setHasMutationOwnership] = useState<boolean>(() =>
    claimCareWorkflowOwner(hostId)
  );

  useEffect(() => {
    const syncOwner = () => {
      const current = getActiveCareWorkflowOwner();
      if (current === null || current === hostId) {
        setHasMutationOwnership(claimCareWorkflowOwner(hostId));
      } else {
        setHasMutationOwnership(false);
      }
    };
    syncOwner();
    const unsub = subscribeCareWorkflowOwner(syncOwner);
    return () => {
      unsub();
      releaseCareWorkflowOwner(hostId);
    };
  }, [hostId]);

  const anyFixtureActive = Boolean(fixtureState || aiFixtureState);
  const dateFrom = useMemo(
    () => (anyFixtureActive ? '2026-12-07' : todayHoChiMinhDate()),
    [anyFixtureActive]
  );
  const dateTo = useMemo(
    () => addDaysIsoDate(dateFrom, dateWindowDays === 30 ? 29 : dateWindowDays === 60 ? 59 : 89),
    [dateFrom, dateWindowDays]
  );

  const normalizedRouteProposalId =
    routeProposalId && isValidUuid(routeProposalId.toLowerCase())
      ? routeProposalId.toLowerCase()
      : null;

  const workspace = useCarePlanWorkspace({
    actorId,
    farmId,
    zoneId,
    planIdParam: routePlanId,
    dateFrom,
    dateTo,
    fixtureState,
  });

  const scopeKey = `${String(actorId ?? 'anon')}|${farmId ?? ''}|${zoneId ?? ''}|${fixtureState ?? ''}|${aiFixtureState ?? ''}`;
  const scopeKeyRef = useRef(scopeKey);
  useLayoutEffect(() => {
    scopeKeyRef.current = scopeKey;
  }, [scopeKey]);

  const [aiAuthGate, setAiAuthGate] = useState<{
    scopeKey: string;
    status: 'forbidden' | 'session_expired';
    err: CareApiErrorInfo;
  } | null>(null);

  const handleAiAuthError = useCallback((st: 401 | 403, err: CareApiErrorInfo) => {
    setAiAuthGate({
      scopeKey: scopeKeyRef.current,
      status: st === 401 ? 'session_expired' : 'forbidden',
      err,
    });
  }, []);

  const { loadWorkspace: reloadWorkspace } = workspace;
  const refreshWorkspaceVoid = useCallback(
    async (options?: { background?: boolean }) => {
      await reloadWorkspace(options);
    },
    [reloadWorkspace]
  );

  const aiWorkspace = useCareAiProposal({
    actorId,
    farmId,
    zoneId,
    urlProposalId: routeProposalId,
    fixtureState: aiFixtureState,
    workspaceMutating: workspace.isMutating || !hasMutationOwnership,
    onAuthStatusError: handleAiAuthError,
    onRefreshWorkspace: refreshWorkspaceVoid,
  });

  const matchingPendingAiOp =
    aiWorkspace.pendingOp &&
    (!normalizedRouteProposalId ||
      aiWorkspace.pendingOp.proposalId?.toLowerCase() === normalizedRouteProposalId)
      ? aiWorkspace.pendingOp
      : null;

  const [section, setSection] = useState<CareWorkflowSection>(() => {
    if (mode === 'inline') {
      return matchingPendingAiOp
        ? 'ai-recovery'
        : workspace.pendingOperation
        ? 'recovery'
        : aiWorkspace.proposal || aiWorkspace.isLoadingProposal || aiWorkspace.knownProposalId
        ? 'ai-review'
        : 'ai-request';
    }
    if (routePlanId) return 'review';
    if (routeProposalId) return 'ai-review';
    if (isAiRoute) return 'ai-request';
    return 'calendar';
  });

  const [recoveryOriginSection, setRecoveryOriginSection] = useState<CareWorkflowSection | null>(
    null
  );
  const [calendarTab, setCalendarTab] = useState<'scheduled' | 'history' | 'drafts' | 'daily'>(
    'scheduled'
  );
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [statusFlashState, setStatusFlashState] = useState<{
    scopeKey: string;
    text: string;
  } | null>(null);
  const [cancelRacedState, setCancelRacedState] = useState<string | null>(null);
  const [refreshingAiContext, setRefreshingAiContext] = useState<{
    scopeKey: string;
    scopeGeneration: number;
    token: number;
  } | null>(null);
  const aiContextRefreshTokenRef = useRef(0);
  const [aiRequestDraft, setAiRequestDraft] = useState<{
    scopeKey: string;
    seedVersionKey: string;
    objective: string;
    windowStart?: string;
    windowEnd?: string;
    windowDaysHint?: number | null;
    requestedKinds?: CareTaskKind[];
  } | null>(null);
  const [reviewSource, setReviewSource] = useState<{
    kind: 'workspace' | 'ai-adopted';
    proposalId: string | null;
  } | null>(null);
  const [postCommitState, setPostCommitState] = useState<PostCommitPlanState | null>(null);
  const [isRetryingPostCommitRead, setIsRetryingPostCommitRead] = useState(false);
  const postCommitGenRef = useRef(0);
  const sectionRef = useRef<CareWorkflowSection>(section);
  useLayoutEffect(() => {
    sectionRef.current = section;
  }, [section]);

  const navigateSection = useCallback(
    (
      next:
        | CareWorkflowSection
        | ((prev: CareWorkflowSection) => CareWorkflowSection)
    ) => {
      const target = typeof next === 'function' ? next(sectionRef.current) : next;
      if (target !== sectionRef.current) {
        postCommitGenRef.current += 1;
        if (target !== 'review') {
          pageViewScopeRef.current.generation += 1;
          setPostCommitState(null);
          setIsRetryingPostCommitRead(false);
        }
      }
      sectionRef.current = target;
      setSection(target);
    },
    []
  );

  const onSyncProposalRouteRef = useRef(onSyncProposalRoute);
  useLayoutEffect(() => {
    onSyncProposalRouteRef.current = onSyncProposalRoute;
  }, [onSyncProposalRoute]);

  const pageScopeRef = useRef({ scopeKey, generation: 0, mounted: true });
  const viewScopeKey = `${scopeKey}|${normalizedRouteProposalId ?? ''}`;
  const pageViewScopeRef = useRef({ viewScopeKey, generation: 0, mounted: true });

  useLayoutEffect(() => {
    if (pageScopeRef.current.scopeKey !== scopeKey) {
      pageScopeRef.current = {
        scopeKey,
        generation: pageScopeRef.current.generation + 1,
        mounted: true,
      };
      aiContextRefreshTokenRef.current += 1;
    }
  }, [scopeKey]);

  useLayoutEffect(() => {
    if (pageViewScopeRef.current.viewScopeKey !== viewScopeKey) {
      pageViewScopeRef.current = {
        viewScopeKey,
        generation: pageViewScopeRef.current.generation + 1,
        mounted: true,
      };
      postCommitGenRef.current += 1;
    }
  }, [viewScopeKey]);

  useEffect(() => {
    setPostCommitState(null);
    setIsRetryingPostCommitRead(false);
  }, [scopeKey, viewScopeKey]);

  useEffect(() => {
    pageScopeRef.current.mounted = true;
    pageViewScopeRef.current.mounted = true;
    return () => {
      pageScopeRef.current.mounted = false;
      pageScopeRef.current.generation += 1;
      pageViewScopeRef.current.mounted = false;
      pageViewScopeRef.current.generation += 1;
      aiContextRefreshTokenRef.current += 1;
      postCommitGenRef.current += 1;
    };
  }, []);

  useEffect(() => {
    return () => {
      aiContextRefreshTokenRef.current += 1;
      setRefreshingAiContext(null);
    };
  }, [scopeKey]);

  // Inline host: sync section cleanly when scope / pending operation changes
  const prevInlineKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (mode !== 'inline') return;
    const inlineKey = `${scopeKey}|${seedVersionKey}`;
    if (prevInlineKeyRef.current === inlineKey) return;
    prevInlineKeyRef.current = inlineKey;
    queueMicrotask(() => {
      if (matchingPendingAiOp) setSection('ai-recovery');
      else if (workspace.pendingOperation) setSection('recovery');
      else if (aiWorkspace.proposal || aiWorkspace.isLoadingProposal || aiWorkspace.knownProposalId) {
        setSection('ai-review');
      } else {
        setSection('ai-request');
      }
    });
  }, [
    mode,
    scopeKey,
    seedVersionKey,
    matchingPendingAiOp,
    workspace.pendingOperation,
    aiWorkspace.proposal,
    aiWorkspace.isLoadingProposal,
    aiWorkspace.knownProposalId,
  ]);

  const beginPageAsyncScope = useCallback(() => {
    const startGen = pageScopeRef.current.generation;
    const startScope = pageScopeRef.current.scopeKey;
    return () =>
      !pageScopeRef.current.mounted ||
      pageScopeRef.current.generation !== startGen ||
      pageScopeRef.current.scopeKey !== startScope;
  }, []);

  const beginPageAiViewScope = useCallback(() => {
    const startGen = pageViewScopeRef.current.generation;
    const startViewScope = pageViewScopeRef.current.viewScopeKey;
    return () =>
      !pageViewScopeRef.current.mounted ||
      pageViewScopeRef.current.generation !== startGen ||
      pageViewScopeRef.current.viewScopeKey !== startViewScope;
  }, []);

  const bumpViewGeneration = useCallback(() => {
    pageViewScopeRef.current.generation += 1;
    postCommitGenRef.current += 1;
  }, []);

  const beginPostCommitContinuation = useCallback(() => {
    const isStaleScope = beginPageAsyncScope();
    const isStaleView = beginPageAiViewScope();
    const startPostGen = postCommitGenRef.current;
    return () =>
      isStaleScope() ||
      isStaleView() ||
      postCommitGenRef.current !== startPostGen;
  }, [beginPageAsyncScope, beginPageAiViewScope]);

  const invalidateContextRefresh = useCallback(() => {
    aiContextRefreshTokenRef.current += 1;
    setRefreshingAiContext(null);
  }, []);

  const statusFlash = statusFlashState?.scopeKey === scopeKey ? statusFlashState.text : null;
  const setStatusFlash = useCallback((text: string | null) => {
    setStatusFlashState(text === null ? null : { scopeKey: pageScopeRef.current.scopeKey, text });
  }, []);

  const isRecoveryScreen = section === 'recovery' && Boolean(workspace.pendingOperation);
  const formSections: CareWorkflowSection[] = useMemo(
    () => ['profile', 'cycle', 'manual', 'fertilizer', 'actual', 'correction'],
    []
  );
  const activeEditorSection = section === 'recovery' ? recoveryOriginSection : section;
  const hasPreservedFormOrigin = Boolean(
    recoveryOriginSection && formSections.includes(recoveryOriginSection)
  );

  const enterRecovery = useCallback((origin: CareWorkflowSection) => {
    setRecoveryOriginSection(origin);
    setSection('recovery');
  }, []);

  const [settledAiScopeKey, setSettledAiScopeKey] = useState(scopeKey);
  useEffect(() => {
    setSettledAiScopeKey(scopeKey);
  }, [scopeKey]);

  const lastSyncedRouteRef = useRef<{
    planId?: string | null;
    proposalId?: string | null;
    isAiRoute: boolean;
    scopeKey: string;
  } | null>(null);

  // Sync URL planId/proposalId route on standalone route transitions or fixture scenarios
  useEffect(() => {
    if (mode !== 'standalone') return;
    if (aiWorkspace.fixtureScenario) {
      const aiFx = aiWorkspace.fixtureScenario;
      if (aiFx.viewKind === 'request') setSection('ai-request');
      else if (aiFx.viewKind === 'proposal') setSection('ai-review');
      else if (aiFx.viewKind === 'recovery') setSection('ai-recovery');
      else if (aiFx.viewKind === 'draft') setSection('review');
      else if (aiFx.viewKind === 'history-chain') setSection('ai-executions');
      else {
        setSection('calendar');
        setCalendarTab('scheduled');
      }
      return;
    }
    if (workspace.fixtureMeta) {
      const fx = workspace.fixtureMeta;
      setSelectedTaskId(fx.selectedTaskId ?? fx.tasks[0]?.id ?? null);
      if (fx.activeSection === 'daily') {
        setSection('calendar');
        setCalendarTab('daily');
      } else if (fx.activeSection === 'history') {
        setSection('calendar');
        setCalendarTab('history');
      } else if (fx.activeSection === 'accept') {
        setSection('review');
      } else {
        setSection(fx.activeSection);
        setCalendarTab('scheduled');
      }
      return;
    }

    if (settledAiScopeKey !== scopeKey) {
      return;
    }

    const prev = lastSyncedRouteRef.current;
    const routeChanged =
      !prev ||
      prev.planId !== routePlanId ||
      prev.proposalId !== routeProposalId ||
      prev.isAiRoute !== isAiRoute ||
      (isAiRoute && prev.scopeKey !== scopeKey);
    if (!routeChanged) {
      return;
    }
    lastSyncedRouteRef.current = {
      planId: routePlanId,
      proposalId: routeProposalId,
      isAiRoute,
      scopeKey,
    };

    const scopedProposal =
      aiWorkspace.proposal &&
      (!farmId || aiWorkspace.proposal.farmId === farmId) &&
      (!zoneId || aiWorkspace.proposal.zoneId === zoneId)
        ? aiWorkspace.proposal
        : null;

    if (routePlanId) {
      setReviewSource({ kind: 'workspace', proposalId: null });
      setSection('review');
    } else if (routeProposalId) {
      setSection('ai-review');
    } else if (isAiRoute) {
      setSection(
        matchingPendingAiOp
          ? 'ai-recovery'
          : scopedProposal || aiWorkspace.isLoadingProposal || aiWorkspace.knownProposalId
          ? 'ai-review'
          : 'ai-request'
      );
    } else if (prev?.proposalId || prev?.planId || prev?.isAiRoute) {
      setSection('calendar');
      setCalendarTab('scheduled');
    }
  }, [
    mode,
    aiWorkspace.fixtureScenario,
    workspace.fixtureMeta,
    routePlanId,
    routeProposalId,
    isAiRoute,
    scopeKey,
    settledAiScopeKey,
    farmId,
    zoneId,
    matchingPendingAiOp,
    aiWorkspace.proposal,
    aiWorkspace.isLoadingProposal,
    aiWorkspace.knownProposalId,
  ]);

  const syncAiProposalRoute = useCallback(
    (proposalId: string | null) => {
      if (aiWorkspace.fixtureScenario) return;
      onSyncProposalRouteRef.current?.(proposalId);
    },
    [aiWorkspace.fixtureScenario]
  );

  const handlePrepareNewAiRequest = useCallback(
    (options?: { fromDraftReview?: boolean }) => {
      if (!hasMutationOwnership) return;
      if (!aiWorkspace.startFreshProposalDraft()) {
        if (options?.fromDraftReview) {
          navigateSection('ai-recovery');
        }
        return;
      }
      setPostCommitState(null);
      setIsRetryingPostCommitRead(false);
      setAiRequestDraft(null);
      setCancelRacedState(null);
      const startScope = scopeKey;
      const startGeneration = pageScopeRef.current.generation;
      const refreshToken = aiContextRefreshTokenRef.current + 1;
      aiContextRefreshTokenRef.current = refreshToken;
      setRefreshingAiContext({
        scopeKey: startScope,
        scopeGeneration: startGeneration,
        token: refreshToken,
      });
      const isStaleScope = beginPageAsyncScope();
      pageViewScopeRef.current.generation += 1;
      postCommitGenRef.current += 1;
      void workspace.loadWorkspace({ background: true }).finally(() => {
        if (isStaleScope() || aiContextRefreshTokenRef.current !== refreshToken) {
          return;
        }
        setRefreshingAiContext((prev) =>
          prev &&
          prev.scopeKey === startScope &&
          prev.scopeGeneration === startGeneration &&
          prev.token === refreshToken
            ? null
            : prev
        );
      });
      navigateSection('ai-request');
      if (routeProposalId || routePlanId || !isAiRoute) {
        syncAiProposalRoute(null);
      }
    },
    [
      hasMutationOwnership,
      aiWorkspace,
      scopeKey,
      beginPageAsyncScope,
      workspace,
      routeProposalId,
      routePlanId,
      isAiRoute,
      syncAiProposalRoute,
      navigateSection,
    ]
  );

  const handleOpenAiFromManual = useCallback(() => {
    workspace.clearApiError();
    aiWorkspace.clearAiError();
    setStatusFlash(null);
    setRecoveryOriginSection(null);
    setPostCommitState(null);
    setIsRetryingPostCommitRead(false);
    if (matchingPendingAiOp || !aiWorkspace.startFreshProposalDraft()) {
      navigateSection('ai-recovery');
      return;
    }
    setAiRequestDraft(null);
    setCancelRacedState(null);
    pageViewScopeRef.current.generation += 1;
    postCommitGenRef.current += 1;
    navigateSection('ai-request');
    if (routeProposalId || routePlanId || !isAiRoute) {
      syncAiProposalRoute(null);
    }
  }, [
    workspace,
    aiWorkspace,
    setStatusFlash,
    matchingPendingAiOp,
    routeProposalId,
    routePlanId,
    isAiRoute,
    syncAiProposalRoute,
    navigateSection,
  ]);

  const handleStepNav = useCallback((step: 'profile' | 'cycle' | 'draft' | 'review') => {
    if (step === 'profile') setSection('profile');
    else if (step === 'cycle') setSection('cycle');
    else if (step === 'draft') setSection('manual');
    else {
      setReviewSource({ kind: 'workspace', proposalId: null });
      setSection('review');
    }
  }, []);

  const activeAiAuthGate = aiAuthGate?.scopeKey === scopeKey ? aiAuthGate : null;
  const aiFx = aiWorkspace.fixtureScenario;
  const effectiveStatus = activeAiAuthGate
    ? activeAiAuthGate.status
    : aiFx
    ? aiFx.pageStatus
    : workspace.status;
  const isGateState =
    effectiveStatus === 'loading' ||
    effectiveStatus === 'feature_off' ||
    effectiveStatus === 'forbidden' ||
    effectiveStatus === 'load_error' ||
    effectiveStatus === 'session_expired';

  const activeContext = aiFx?.context ?? workspace.context;
  const activeCapabilities = aiFx?.capabilities ?? workspace.capabilities;
  const activeRules = aiFx?.rules ?? workspace.rules;
  const activeLedger = activeContext?.ledger ?? aiFx?.ledger ?? null;
  const completedTotal =
    activeLedger?.status === 'COMPLETE'
      ? activeLedger.completedTotal
      : activeContext?.completedTotal ??
        activeContext?.cycle?.document?.completedTotal ??
        activeContext?.cycle?.document?.baselineTotal ??
        null;
  const reservedTotal =
    activeLedger?.status === 'COMPLETE'
      ? activeLedger.reservedTotal
      : activeContext?.reservedTotal ??
        activeContext?.cycle?.document?.reservedTotal ??
        null;

  const selectedTask: CareTaskRow | null =
    workspace.tasks.find((item) => item.id === selectedTaskId) ??
    workspace.tasks[0] ??
    null;

  const effectiveInitialAiDraft = useMemo(() => {
    if (
      aiRequestDraft &&
      aiRequestDraft.scopeKey === scopeKey &&
      aiRequestDraft.seedVersionKey === seedVersionKey
    ) {
      return aiRequestDraft;
    }
    if (initialAiSeed) {
      return initialAiSeed;
    }
    return null;
  }, [aiRequestDraft, scopeKey, seedVersionKey, initialAiSeed]);

  const isContextRefreshing = Boolean(
    aiFx?.initialContextLoading ||
      (refreshingAiContext !== null && refreshingAiContext.scopeKey === scopeKey)
  );

  const blockIfNotOwner = useCallback((): { ok: boolean; error?: CareApiErrorInfo } => {
    if (hasMutationOwnership) return { ok: true };
    const err: CareApiErrorInfo = {
      status: 409,
      code: 'CCP_CONCURRENT_HOST_OWNER',
      field: null,
      retryable: false,
      readbackRequired: false,
      message: t(
        'Một phiên lập lịch chăm sóc khác đang mở trong cùng trình duyệt. Vui lòng đóng màn hình kia hoặc tải lại trạng thái.'
      ),
    };
    return { ok: false, error: err };
  }, [hasMutationOwnership]);

  const applyPostCommitCommandResult = useCallback(
    (params: {
      kind: 'ACTIVATE_PLAN' | 'SUPERSEDE_PLAN';
      targetPlanId: string;
      originalProposalId: string | null;
      res: CommandSubmitResult;
    }) => {
      const { kind, targetPlanId, originalProposalId, res } = params;
      if (!res.receipt) return;
      const normalizedTargetId = targetPlanId.toLowerCase();
      aiWorkspace.clearAdoptedDraftDetail();
      setReviewSource({ kind: 'workspace', proposalId: originalProposalId });

      const fetched = res.fetchedPlanDetail ?? null;
      const isValidPostCommitDetail =
        Boolean(res.postCommitReadOk) &&
        Boolean(fetched) &&
        fetched!.head.id.toLowerCase() === normalizedTargetId &&
        (!farmId || fetched!.head.farm_id === farmId) &&
        (!zoneId || fetched!.head.zone_id === zoneId) &&
        (fetched!.head.state === 'ACTIVE' || fetched!.head.state === 'CANCELLED');

      if (mode === 'standalone' && res.postCommitReadOk) {
        const resolvedProposalId =
          fetched?.revision.snapshot.aiProposalId ?? originalProposalId;
        setReviewSource({ kind: 'workspace', proposalId: resolvedProposalId });
        setPostCommitState(null);
        setRecoveryOriginSection(null);
        setStatusFlash(
          kind === 'ACTIVATE_PLAN'
            ? t('Đã kích hoạt kế hoạch chăm sóc và ghi vào Lịch.')
            : t('Đã thay thế kế hoạch cũ thành công.')
        );
        navigateSection('calendar');
        setCalendarTab('scheduled');
        return;
      }

      if (isValidPostCommitDetail && fetched) {
        const resolvedProposalId =
          fetched.revision.snapshot.aiProposalId ?? originalProposalId;
        setReviewSource({ kind: 'workspace', proposalId: resolvedProposalId });
        setStatusFlash(
          kind === 'ACTIVATE_PLAN'
            ? t('Đã kích hoạt kế hoạch chăm sóc và ghi vào Lịch.')
            : t('Đã thay thế kế hoạch cũ thành công.')
        );
        setPostCommitState({
          scopeKey,
          viewScopeKey,
          kind,
          planId: normalizedTargetId,
          receipt: res.receipt,
          readStatus: 'resolved',
          readError: null,
          verifiedDetail: fetched,
          verifiedTasks: res.fetchedTasks ?? [],
          originalProposalId: resolvedProposalId,
        });
        setRecoveryOriginSection(null);
        navigateSection('review');
        return;
      }

      // If GET returned 401 session_expired, useCarePlanWorkspace already sets session_expired gate
      if (res.postCommitReadError?.status === 401) {
        setPostCommitState(null);
        return;
      }

      // Postcommit GET failed (timeout/403/503) or returned stale/mismatched state:
      // show confirmed historical receipt separately from unresolved current state; never revive DRAFT.
      setStatusFlash(null);
      setPostCommitState({
        scopeKey,
        viewScopeKey,
        kind,
        planId: normalizedTargetId,
        receipt: res.receipt,
        readStatus: 'unresolved',
        readError: res.postCommitReadError ?? {
          status: 503,
          code: 'FE_POSTCOMMIT_READ_UNVERIFIED',
          field: null,
          retryable: true,
          readbackRequired: true,
          message: t('Chưa đọc được trạng thái kế hoạch hiện hành sau khi lưu lệnh.'),
        },
        verifiedDetail: null,
        verifiedTasks: [],
        originalProposalId,
      });
      setRecoveryOriginSection(null);
      navigateSection('review');
    },
    [farmId, zoneId, mode, scopeKey, viewScopeKey, setStatusFlash, navigateSection, aiWorkspace]
  );

  const commitPlanActivation = useCallback(
    async (detail: CarePlanDetail): Promise<{ ok: boolean }> => {
      if (!blockIfNotOwner().ok) return { ok: false };
      if (!workspace.context?.cycle) return { ok: false };
      const isStale = beginPostCommitContinuation();
      const origProposalId =
        detail.revision.snapshot.aiProposalId ??
        (reviewSource?.kind === 'ai-adopted' ? reviewSource.proposalId : null);
      const res = await workspace.submitCommand(
        'ACTIVATE_PLAN',
        {
          planId: detail.head.id,
          expectedPlanVersion: detail.head.version,
          expectedCycleVersion: workspace.context.cycle.version,
          draftHash: detail.revision.draft_hash,
          reviewed: true,
        },
        t('Kích hoạt kế hoạch {0}', [detail.revision.snapshot.title]),
        {
          suppressPostCommitErrorGate: true,
          focusPlanId: detail.head.id,
        }
      );
      if (isStale()) return { ok: false };
      if (res.ok) {
        applyPostCommitCommandResult({
          kind: 'ACTIVATE_PLAN',
          targetPlanId: detail.head.id,
          originalProposalId: origProposalId,
          res,
        });
      } else if (res.uncertain || res.conflict) {
        enterRecovery('review');
      }
      return { ok: res.ok };
    },
    [
      blockIfNotOwner,
      workspace,
      beginPostCommitContinuation,
      reviewSource,
      applyPostCommitCommandResult,
      enterRecovery,
    ]
  );

  const commitPlanSupersede = useCallback(
    async (oldPlanId: string, newDetail: CarePlanDetail): Promise<{ ok: boolean }> => {
      if (!blockIfNotOwner().ok) return { ok: false };
      const oldPlan = workspace.plans.find((p) => p.id === oldPlanId);
      if (!oldPlan || !workspace.context?.cycle) return { ok: false };
      const isStale = beginPostCommitContinuation();
      const origProposalId =
        newDetail.revision.snapshot.aiProposalId ??
        (reviewSource?.kind === 'ai-adopted' ? reviewSource.proposalId : null);
      const res = await workspace.submitCommand(
        'SUPERSEDE_PLAN',
        {
          oldPlanId,
          newDraftPlanId: newDetail.head.id,
          expectedOldVersion: oldPlan.version,
          expectedNewVersion: newDetail.head.version,
          expectedCycleVersion: workspace.context.cycle.version,
          draftHash: newDetail.revision.draft_hash,
          reviewed: true,
        },
        t('Thay thế kế hoạch bằng {0}', [newDetail.revision.snapshot.title]),
        {
          suppressPostCommitErrorGate: true,
          focusPlanId: newDetail.head.id,
        }
      );
      if (isStale()) return { ok: false };
      if (res.ok) {
        applyPostCommitCommandResult({
          kind: 'SUPERSEDE_PLAN',
          targetPlanId: newDetail.head.id,
          originalProposalId: origProposalId,
          res,
        });
      } else if (res.uncertain || res.conflict) {
        enterRecovery('review');
      }
      return { ok: res.ok };
    },
    [
      blockIfNotOwner,
      workspace,
      beginPostCommitContinuation,
      reviewSource,
      applyPostCommitCommandResult,
      enterRecovery,
    ]
  );

  const cancelCommittedPlan = useCallback(
    async (planId: string, version: string, reason: string): Promise<{ ok: boolean }> => {
      if (!blockIfNotOwner().ok) return { ok: false };
      if (!workspace.context?.cycle) return { ok: false };
      const isStale = beginPostCommitContinuation();
      const res = await workspace.submitCommand(
        'CANCEL_PLAN',
        {
          planId,
          expectedPlanVersion: version,
          expectedCycleVersion: workspace.context.cycle.version,
          reason,
        },
        t('Hủy kế hoạch {0}', [planId])
      );
      if (isStale()) return { ok: false };
      if (res.ok) {
        setPostCommitState(null);
        aiWorkspace.clearAdoptedDraftDetail();
        setReviewSource({ kind: 'workspace', proposalId: null });
        setStatusFlash(t('Đã hủy kế hoạch và nhả phần dinh dưỡng đã dành.'));
        if (mode === 'standalone') navigateSection('calendar');
        else navigateSection('ai-request');
      } else if (res.uncertain || res.conflict) {
        enterRecovery('review');
      }
      return { ok: res.ok };
    },
    [
      blockIfNotOwner,
      workspace,
      beginPostCommitContinuation,
      setStatusFlash,
      mode,
      navigateSection,
      enterRecovery,
      aiWorkspace,
    ]
  );

  const retryPostCommitReadback = useCallback(async (): Promise<void> => {
    const current = postCommitState;
    if (
      !current ||
      current.scopeKey !== scopeKey ||
      current.viewScopeKey !== viewScopeKey ||
      isRetryingPostCommitRead
    ) {
      return;
    }
    const isStale = beginPostCommitContinuation();
    setIsRetryingPostCommitRead(true);
    setPostCommitState((prev) =>
      prev && prev.receipt.operationId === current.receipt.operationId
        ? { ...prev, readStatus: 'verifying', readError: null }
        : prev
    );
    const refreshRes = await workspace.loadWorkspace({
      background: true,
      focusPlanId: current.planId,
      suppressErrorGate: true,
    });
    if (isStale()) return;
    setIsRetryingPostCommitRead(false);
    applyPostCommitCommandResult({
      kind: current.kind,
      targetPlanId: current.planId,
      originalProposalId: current.originalProposalId,
      res: {
        ok: true,
        receipt: current.receipt,
        postCommitReadOk: refreshRes.ok,
        postCommitReadError: refreshRes.error ?? null,
        fetchedPlanDetail: refreshRes.targetDetail ?? null,
        fetchedTasks: refreshRes.tasks ?? [],
      },
    });
  }, [
    postCommitState,
    scopeKey,
    viewScopeKey,
    isRetryingPostCommitRead,
    beginPostCommitContinuation,
    workspace,
    applyPostCommitCommandResult,
    mode,
  ]);

  const loadMoreWorkspaceTasks = useCallback(async () => {
    const postCommitGen = postCommitGenRef.current;
    const isStale = beginPostCommitContinuation();
    const extra = await workspace.loadMoreTasks();
    if (isStale() || postCommitGenRef.current !== postCommitGen || extra.length === 0) return;
    setPostCommitState((prev) => {
      if (!prev || prev.readStatus !== 'resolved' || prev.scopeKey !== scopeKey || prev.viewScopeKey !== viewScopeKey) {
        return prev;
      }
      const existingIds = new Set(prev.verifiedTasks.map((t) => t.id));
      const fresh = extra.filter((t) => !existingIds.has(t.id));
      return fresh.length > 0 ? { ...prev, verifiedTasks: [...prev.verifiedTasks, ...fresh] } : prev;
    });
  }, [workspace, beginPostCommitContinuation, scopeKey, viewScopeKey]);

  return {
    hostId,
    hasMutationOwnership,
    blockIfNotOwner,
    scopeKey,
    viewScopeKey,
    normalizedRouteProposalId,
    workspace,
    aiWorkspace,
    matchingPendingAiOp,
    section,
    setSection: navigateSection,
    recoveryOriginSection,
    setRecoveryOriginSection,
    calendarTab,
    setCalendarTab,
    selectedTaskId,
    setSelectedTaskId,
    selectedTask,
    statusFlash,
    setStatusFlash,
    aiAuthGate,
    setAiAuthGate,
    activeAiAuthGate,
    cancelRacedState,
    setCancelRacedState,
    isContextRefreshing,
    effectiveInitialAiDraft,
    setAiRequestDraft,
    reviewSource,
    setReviewSource,
    postCommitState,
    isRetryingPostCommitRead,
    applyPostCommitCommandResult,
    commitPlanActivation,
    commitPlanSupersede,
    cancelCommittedPlan,
    retryPostCommitReadback,
    loadMoreWorkspaceTasks,
    clearPostCommitState: () => {
      postCommitGenRef.current += 1;
      setPostCommitState(null);
      setIsRetryingPostCommitRead(false);
    },
    isRecoveryScreen,
    formSections,
    activeEditorSection,
    hasPreservedFormOrigin,
    enterRecovery,
    beginPageAsyncScope,
    beginPageAiViewScope,
    beginPostCommitContinuation,
    bumpViewGeneration,
    invalidateContextRefresh,
    syncAiProposalRoute,
    handlePrepareNewAiRequest,
    handleOpenAiFromManual,
    handleStepNav,
    effectiveStatus,
    isGateState,
    aiFx,
    activeContext,
    activeCapabilities,
    activeRules,
    activeLedger,
    completedTotal,
    reservedTotal,
  };
}

export type CareWorkflowHostController = ReturnType<typeof useCareWorkflowHost>;
