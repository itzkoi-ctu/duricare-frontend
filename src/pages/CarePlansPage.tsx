import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLanguage } from '../i18n/useLanguage';
import { t } from '../i18n';
import { useAuth } from '../hooks/useAuth';
import { useOverviewContext } from '../context/OverviewContext';
import { getZones } from '../api/zones';
import type { Zone } from '../types/zone';
import { useCarePlanWorkspace } from '../hooks/useCarePlanWorkspace';
import { useCareAiProposal } from '../hooks/useCareAiProposal';
import type { CareApiErrorInfo, CareSurfaceStateId, CareTaskKind, CareTaskRow } from '../types/carePlan';
import type { CareAiSurfaceStateId } from '../types/careAiProposal';
import { addDaysIsoDate, todayHoChiMinhDate } from '../utils/carePlanDecimal';
import { isValidUuid } from '../utils/carePlanCanonical';
import { CareBadge, CareNoticeBanner } from '../components/care/CareCommon';
import { CareAvailabilityGate } from '../components/care/CareAvailabilityGate';
import { CareCohortProfileForm } from '../components/care/CareCohortProfileForm';
import { CareCycleReconciliation } from '../components/care/CareCycleReconciliation';
import { CareFertilizerPlanEditor, CareManualPlanEditor } from '../components/care/CarePlanEditors';
import { CareDraftReviewAndAccept } from '../components/care/CareDraftReviewAndAccept';
import { CareCalendarView } from '../components/care/CareCalendarView';
import { CareExecutionAndCorrection } from '../components/care/CareExecutionAndCorrection';
import { CareRecoveryPanel } from '../components/care/CareRecoveryPanel';
import { CareReminderPreferenceCard } from '../components/care/CareReminderPreferenceCard';
import { CareAiTechnicalDisclosure } from '../components/care/ai/CareAiCommon';
import { CareAiRequestPanel } from '../components/care/ai/CareAiRequestPanel';
import { CareAiProposalReviewPanel } from '../components/care/ai/CareAiProposalReviewPanel';
import { CareAiRecoveryPanel } from '../components/care/ai/CareAiRecoveryPanel';
import { CareAiExecutionChainPanel } from '../components/care/ai/CareAiExecutionChainPanel';

type WorkspaceSection =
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

const ALL_FIXTURE_STATES = new Set<CareSurfaceStateId>([
  'loading',
  'feature-off',
  'forbidden',
  'load-error',
  'sessionexpired',
  'empty',
  'profile',
  'profile-mixed',
  'profile-invalid',
  'profile-locked',
  'cycle',
  'cycle-history',
  'cycle-knownzero',
  'manual',
  'manual-invalid',
  'unsaved',
  'fertilizer',
  'fertilizer-blocked',
  'review-manual',
  'review',
  'review-unknown',
  'accept',
  'accepted',
  'supersede',
  'cancel',
  'calendar',
  'history',
  'withdrawn',
  'daily',
  'daily-hold',
  'reschedule',
  'skip',
  'historic',
  'actual',
  'actual-fertilizer',
  'actual-overbudget',
  'actual-reported',
  'correction',
  'recovery',
  'recovery404',
  'validation503',
  'conflict',
  'reminders',
  'reminders-unlinked',
  'reminder-unknown',
]);

const ALL_AI_FIXTURE_STATES = new Set<CareAiSurfaceStateId>([
  'entry',
  'request',
  'request-invalid',
  'context-loading',
  'accepted',
  'capturing',
  'generating',
  'validating',
  'review',
  'review-checked',
  'review-inspection',
  'source',
  'needs-input',
  'blocked-rule',
  'blocked-evidence',
  'invalid-output',
  'provider-failed',
  'validation-failed',
  'create-unknown',
  'read404',
  'unknown',
  'adopt-unknown',
  'historic503',
  'cancel-confirm',
  'cancel-unknown',
  'cancelled',
  'adopt-confirm',
  'adopting',
  'adopted',
  'draft',
  'activate-confirm',
  'active',
  'off',
  'off-existing',
  'quota',
  'forbidden',
  'sessionexpired',
  'schema',
  'expired',
  'stale',
  'ledger-unknown',
  'history-chain',
]);

export default function CarePlansPage() {
  useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const { planId: routePlanId, proposalId: routeProposalId } = useParams<{
    planId?: string;
    proposalId?: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { data: overviewData, farms, selectedFarmId } = useOverviewContext();

  // R4: Design fixture overrides only allowed in DEV/test builds — completely excluded from production bundles
  const rawAiFixture = searchParams.get('aiFixture') as CareAiSurfaceStateId | null;
  const aiFixtureState: CareAiSurfaceStateId | null =
    (import.meta.env.DEV || import.meta.env.MODE === 'test') &&
    rawAiFixture &&
    ALL_AI_FIXTURE_STATES.has(rawAiFixture)
      ? rawAiFixture
      : null;

  const rawFixture = searchParams.get('ccpFixture') as CareSurfaceStateId | null;
  const fixtureState: CareSurfaceStateId | null =
    !aiFixtureState &&
    (import.meta.env.DEV || import.meta.env.MODE === 'test') &&
    rawFixture &&
    ALL_FIXTURE_STATES.has(rawFixture)
      ? rawFixture
      : null;
  const anyFixtureActive = Boolean(fixtureState || aiFixtureState);

  const queryFarmId = searchParams.get('farmId');
  const queryZoneId = searchParams.get('zoneId');
  const [rawZones, setRawZones] = useState<Zone[]>([]);

  useEffect(() => {
    if (anyFixtureActive || !user) return;
    let active = true;
    getZones()
      .then((list) => {
        if (active) setRawZones(list);
      })
      .catch(() => {
        // Handled cleanly if no zone lookup matches
      });
    return () => {
      active = false;
    };
  }, [anyFixtureActive, user]);

  const resolvedFarmId = useMemo(() => {
    if (anyFixtureActive) return '4';
    if (queryFarmId && /^[1-9][0-9]*$/.test(queryFarmId)) return queryFarmId;
    if (user?.farmId && user.farmId > 0) return String(user.farmId);
    if (selectedFarmId && selectedFarmId > 0) return String(selectedFarmId);
    if (farms.length > 0 && farms[0].id > 0) return String(farms[0].id);
    if (rawZones.length > 0 && rawZones[0].farmId) return String(rawZones[0].farmId);
    return null;
  }, [anyFixtureActive, queryFarmId, user?.farmId, selectedFarmId, farms, rawZones]);

  const zones = useMemo(() => {
    if (anyFixtureActive) {
      return [{ id: 12, code: 'Khu A', name: 'Khu A' }];
    }
    const filtered = resolvedFarmId
      ? rawZones.filter((z) => String(z.farmId ?? '') === resolvedFarmId)
      : rawZones;
    return filtered.map((z) => ({
      id: z.id,
      code: z.code,
      name: z.name ?? null,
    }));
  }, [anyFixtureActive, rawZones, resolvedFarmId]);

  const resolvedZoneId = useMemo(() => {
    if (anyFixtureActive) return '12';
    if (queryZoneId && /^[1-9][0-9]*$/.test(queryZoneId)) return queryZoneId;
    if (zones.length > 0) return String(zones[0].id);
    return null;
  }, [anyFixtureActive, queryZoneId, zones]);

  const [dateWindowDays, setDateWindowDays] = useState<30 | 60 | 89>(30);
  const dateFrom = useMemo(() => (anyFixtureActive ? '2026-12-07' : todayHoChiMinhDate()), [anyFixtureActive]);
  const dateTo = useMemo(() => addDaysIsoDate(dateFrom, dateWindowDays === 30 ? 29 : dateWindowDays === 60 ? 59 : 89), [dateFrom, dateWindowDays]);

  const workspace = useCarePlanWorkspace({
    actorId: anyFixtureActive ? '1' : user?.id ?? null,
    farmId: resolvedFarmId,
    zoneId: resolvedZoneId,
    planIdParam: routePlanId ?? null,
    dateFrom,
    dateTo,
    fixtureState,
  });

  const isAiRoute = location.pathname.startsWith('/care/ai');
  const [section, setSection] = useState<WorkspaceSection>(
    routePlanId ? 'review' : routeProposalId ? 'ai-review' : isAiRoute ? 'ai-request' : 'calendar'
  );
  const [recoveryOriginSection, setRecoveryOriginSection] = useState<WorkspaceSection | null>(null);
  const [calendarTab, setCalendarTab] = useState<'scheduled' | 'history' | 'drafts' | 'daily'>('scheduled');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [statusFlashState, setStatusFlashState] = useState<{ scopeKey: string; text: string } | null>(null);
  const [aiAuthGate, setAiAuthGate] = useState<{
    scopeKey: string;
    status: 'forbidden' | 'session_expired';
    err: CareApiErrorInfo;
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
    objective: string;
    windowStart: string;
    windowEnd: string;
    requestedKinds: CareTaskKind[];
  } | null>(null);
  const [reviewSource, setReviewSource] = useState<{
    kind: 'workspace' | 'ai-adopted';
    proposalId: string | null;
  } | null>(null);

  const normalizedRouteProposalId =
    routeProposalId && isValidUuid(routeProposalId.toLowerCase())
      ? routeProposalId.toLowerCase()
      : null;

  const scopeKey = `${String(anyFixtureActive ? '1' : user?.id ?? 'anon')}|${resolvedFarmId ?? ''}|${resolvedZoneId ?? ''}|${fixtureState ?? ''}|${aiFixtureState ?? ''}`;
  const scopeKeyRef = useRef(scopeKey);
  useLayoutEffect(() => {
    scopeKeyRef.current = scopeKey;
  }, [scopeKey]);

  const handleAiAuthError = useCallback((st: 401 | 403, err: CareApiErrorInfo) => {
    setAiAuthGate({
      scopeKey: scopeKeyRef.current,
      status: st === 401 ? 'session_expired' : 'forbidden',
      err,
    });
  }, []);

  const aiWorkspace = useCareAiProposal({
    actorId: anyFixtureActive ? '1' : user?.id ?? null,
    farmId: resolvedFarmId,
    zoneId: resolvedZoneId,
    urlProposalId: routeProposalId ?? null,
    fixtureState: aiFixtureState,
    workspaceMutating: workspace.isMutating,
    onAuthStatusError: handleAiAuthError,
    onRefreshWorkspace: workspace.loadWorkspace,
  });

  const matchingPendingAiOp =
    aiWorkspace.pendingOp &&
    (!normalizedRouteProposalId ||
      aiWorkspace.pendingOp.proposalId?.toLowerCase() === normalizedRouteProposalId)
      ? aiWorkspace.pendingOp
      : null;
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
    }
  }, [viewScopeKey]);

  useEffect(() => {
    pageScopeRef.current.mounted = true;
    pageViewScopeRef.current.mounted = true;
    return () => {
      pageScopeRef.current.mounted = false;
      pageScopeRef.current.generation += 1;
      pageViewScopeRef.current.mounted = false;
      pageViewScopeRef.current.generation += 1;
      aiContextRefreshTokenRef.current += 1;
    };
  }, []);

  useEffect(() => {
    return () => {
      aiContextRefreshTokenRef.current += 1;
      setRefreshingAiContext(null);
    };
  }, [scopeKey]);

  const beginPageAsyncScope = () => {
    const startGen = pageScopeRef.current.generation;
    const startScope = pageScopeRef.current.scopeKey;
    return () =>
      !pageScopeRef.current.mounted ||
      pageScopeRef.current.generation !== startGen ||
      pageScopeRef.current.scopeKey !== startScope;
  };

  const beginPageAiViewScope = () => {
    const startGen = pageViewScopeRef.current.generation;
    const startViewScope = pageViewScopeRef.current.viewScopeKey;
    return () =>
      !pageViewScopeRef.current.mounted ||
      pageViewScopeRef.current.generation !== startGen ||
      pageViewScopeRef.current.viewScopeKey !== startViewScope;
  };

  const statusFlash = statusFlashState?.scopeKey === scopeKey ? statusFlashState.text : null;
  const setStatusFlash = (text: string | null) => {
    setStatusFlashState(text === null ? null : { scopeKey: pageScopeRef.current.scopeKey, text });
  };

  const isRecoveryScreen = section === 'recovery' && Boolean(workspace.pendingOperation);
  const formSections: WorkspaceSection[] = ['profile', 'cycle', 'manual', 'fertilizer', 'actual', 'correction'];
  const activeEditorSection = section === 'recovery' ? recoveryOriginSection : section;
  const hasPreservedFormOrigin = Boolean(
    recoveryOriginSection && formSections.includes(recoveryOriginSection)
  );

  const enterRecovery = (origin: WorkspaceSection) => {
    setRecoveryOriginSection(origin);
    setSection('recovery');
  };

  const [settledAiScopeKey, setSettledAiScopeKey] = useState(scopeKey);
  useEffect(() => {
    setSettledAiScopeKey(scopeKey);
  }, [scopeKey]);

  const lastSyncedRouteRef = useRef<{
    planId?: string;
    proposalId?: string;
    isAiRoute: boolean;
    scopeKey: string;
  } | null>(null);

  // Sync URL planId/proposalId route on route transitions or fixture scenarios (never hijack manual section changes)
  useEffect(() => {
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
      (!resolvedFarmId || aiWorkspace.proposal.farmId === resolvedFarmId) &&
      (!resolvedZoneId || aiWorkspace.proposal.zoneId === resolvedZoneId)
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
    aiWorkspace.fixtureScenario,
    workspace.fixtureMeta,
    routePlanId,
    routeProposalId,
    isAiRoute,
    scopeKey,
    settledAiScopeKey,
    resolvedFarmId,
    resolvedZoneId,
    matchingPendingAiOp,
    aiWorkspace.proposal,
    aiWorkspace.isLoadingProposal,
    aiWorkspace.knownProposalId,
  ]);

  const activeZoneObj = zones.find((z) => String(z.id) === resolvedZoneId);
  const aiFx = aiWorkspace.fixtureScenario;
  const activeContext = aiFx?.context ?? workspace.context;
  const activeCapabilities = aiFx?.capabilities ?? workspace.capabilities;
  const activeRules = aiFx?.rules ?? workspace.rules;
  const activeZoneLabel =
    activeContext?.zoneCode ?? activeZoneObj?.name ?? activeZoneObj?.code ?? (resolvedZoneId ? `#${resolvedZoneId}` : '—');
  const activeFarmName =
    anyFixtureActive
      ? t('Vườn minh họa')
      : farms.find((f) => String(f.id) === resolvedFarmId)?.name ??
        overviewData?.farmName ??
        t('Nông trại #{0}', [resolvedFarmId ?? '—']);

  const selectedTask: CareTaskRow | null =
    workspace.tasks.find((item) => item.id === selectedTaskId) ??
    workspace.tasks[0] ??
    null;

  const fx = workspace.fixtureMeta;

  const handleSelectZone = (nextZoneId: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('zoneId', nextZoneId);
    if (resolvedFarmId) next.set('farmId', resolvedFarmId);
    setSearchParams(next, { replace: true });
    setSelectedTaskId(null);
    setRecoveryOriginSection(null);
    setCancelRacedState(null);
    setAiRequestDraft(null);
    aiContextRefreshTokenRef.current += 1;
    setRefreshingAiContext(null);
    setSection('calendar');
    setCalendarTab('scheduled');
    if (routePlanId || routeProposalId || isAiRoute) {
      navigate(`/care?${next.toString()}`);
    }
  };

  const buildCareAiUrl = (proposalId?: string | null) => {
    const next = new URLSearchParams(searchParams);
    next.delete('aiState');
    next.delete('fixture');
    if (resolvedFarmId && !next.get('farmId')) next.set('farmId', resolvedFarmId);
    if (resolvedZoneId && !next.get('zoneId')) next.set('zoneId', resolvedZoneId);
    const qs = next.toString();
    const base = proposalId ? `/care/ai/${proposalId}` : '/care/ai';
    return qs ? `${base}?${qs}` : base;
  };

  const syncAiProposalRoute = (proposalId: string) => {
    if (aiFx) return;
    if (normalizedRouteProposalId === proposalId.toLowerCase()) return;
    navigate(buildCareAiUrl(proposalId), {
      replace: Boolean(isAiRoute && !normalizedRouteProposalId),
    });
  };

  const handlePrepareNewAiRequest = (options?: { fromDraftReview?: boolean }) => {
    if (!aiWorkspace.startFreshProposalDraft()) {
      if (options?.fromDraftReview) {
        setSection('ai-recovery');
      }
      return;
    }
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
    setSection('ai-request');
    if (routeProposalId || routePlanId || !isAiRoute) {
      navigate(buildCareAiUrl(null));
    }
  };

  const handleOpenAiFromManual = () => {
    workspace.clearApiError();
    aiWorkspace.clearAiError();
    setStatusFlash(null);
    setRecoveryOriginSection(null);
    if (matchingPendingAiOp || !aiWorkspace.startFreshProposalDraft()) {
      setSection('ai-recovery');
      return;
    }
    setAiRequestDraft(null);
    setCancelRacedState(null);
    pageViewScopeRef.current.generation += 1;
    setSection('ai-request');
    if (routeProposalId || routePlanId || !isAiRoute) {
      navigate(buildCareAiUrl(null));
    }
  };

  const handleStepNav = (step: 'profile' | 'cycle' | 'draft' | 'review') => {
    if (step === 'profile') setSection('profile');
    else if (step === 'cycle') setSection('cycle');
    else if (step === 'draft') setSection('manual');
    else {
      setReviewSource({ kind: 'workspace', proposalId: null });
      setSection('review');
    }
  };

  const pageHeading = (() => {
    if (section === 'ai-request') return t('Yêu cầu đề xuất AI');
    if (section === 'ai-review') return t('Rà soát đề xuất chăm sóc');
    if (section === 'ai-recovery') return t('Khôi phục thao tác đề xuất AI');
    if (section === 'ai-executions') return t('Lịch sử lượng thực tế và hiệu chỉnh');
    if (section === 'profile') return t('Hồ sơ khu vực');
    if (section === 'cycle') return t('Đối soát chu kỳ');
    if (section === 'manual') return t('Lập lịch thủ công');
    if (section === 'fertilizer') {
      return activeRules.some((r) => r.reviewState === 'APPROVED' && r.events?.length)
        ? t('Lập lịch bón phân')
        : t('Chưa đủ căn cứ tính lượng phân');
    }
    if (section === 'review') return t('Rà soát bản nháp');
    if (section === 'actual') {
      return selectedTask?.approved_payload.kind === 'FERTILIZE'
        ? t('Ghi nhận bón phân thực tế')
        : t('Ghi nhận kiểm tra thực tế');
    }
    if (section === 'correction') return t('Cải chính bản ghi thực hiện');
    if (section === 'recovery' && workspace.pendingOperation) return t('Chưa rõ kết quả thao tác');
    if (section === 'reminders') return t('Nhắc lịch chăm sóc');
    if (calendarTab === 'daily') return t('Chi tiết công việc');
    return t('Lịch chăm sóc');
  })();

  const activeAiAuthGate = aiAuthGate?.scopeKey === scopeKey ? aiAuthGate : null;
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

  // Compute completed/reserved totals safely from context/ledger/cycle when available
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

  return (
    <div className="bg-bg min-h-full">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Page Header */}
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-medium text-text-secondary">
              {t('Quản lý')} / {activeFarmName} / <strong className="text-text font-semibold">{activeZoneLabel}</strong>
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-text tracking-tight">
              {pageHeading}
            </h1>
            <p className="text-sm text-text-secondary">
              {t('Lên lịch, rà soát và ghi nhận công việc trong khu vực.')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(fx?.isDesignFixture || aiFx) && (
              <CareBadge tone="info">{t('Mẫu thiết kế')}</CareBadge>
            )}
            {resolvedZoneId && !isGateState && (
              <>
                {section !== 'calendar' && (
                  <button
                    type="button"
                    onClick={() => {
                      workspace.clearApiError();
                      aiWorkspace.clearAiError();
                      setStatusFlash(null);
                      setSection('calendar');
                      setCalendarTab('scheduled');
                    }}
                    className="min-h-[44px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-xs font-semibold text-text inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                      calendar_month
                    </span>
                    <span>{t('Lịch & Công việc')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    workspace.clearApiError();
                    setStatusFlash(null);
                    setSection('reminders');
                  }}
                  aria-pressed={section === 'reminders'}
                  className={`min-h-[40px] px-3.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    section === 'reminders'
                      ? 'border-brand-primary bg-[#eff4ff] dark:bg-[#172c49] text-brand-primary'
                      : 'border-border bg-surface hover:bg-surface-hover text-text'
                  }`}
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                    notifications_active
                  </span>
                  <span>{t('Nhắc lịch')}</span>
                </button>
                <Link
                  to={`/zones/${encodeURIComponent(workspace.context?.zoneCode ?? activeZoneObj?.code ?? '')}${resolvedFarmId ? `?farmId=${encodeURIComponent(resolvedFarmId)}` : ''}`}
                  className="min-h-[40px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-xs font-semibold text-text inline-flex items-center gap-1.5"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                    yard
                  </span>
                  <span>{t('Chi tiết khu vực')}</span>
                </Link>
              </>
            )}
          </div>
        </header>

        {statusFlash && (
          <CareNoticeBanner
            tone="success"
            icon="check_circle"
            title={statusFlash}
          />
        )}

        {aiFx?.initialActivatedBanner && (
          <CareNoticeBanner
            tone="success"
            icon="check_circle"
            title={t('Lịch đã kích hoạt')}
            description={t(
              'Công việc đã được tạo. Nhắc lịch phụ thuộc tùy chọn riêng và trạng thái kênh thông báo.'
            )}
          />
        )}

        {/* Inline Recovery Banner if a pending AI op exists while viewing another tab */}
        {!isGateState && matchingPendingAiOp && section !== 'ai-recovery' && section !== 'ai-review' && (
          <CareNoticeBanner
            tone={matchingPendingAiOp.status === 'CONFLICT' ? 'error' : 'warning'}
            icon="pending_actions"
            title={t('Có yêu cầu AI đang chờ kiểm tra: {0}', [matchingPendingAiOp.summary])}
            description={t('Mở màn hình khôi phục AI để đọc lại trạng thái trước khi tạo yêu cầu mới.')}
          >
            <button
              type="button"
              onClick={() => setSection('ai-recovery')}
              className="min-h-[44px] px-4 rounded-lg bg-brand-primary text-white text-xs font-semibold cursor-pointer mt-1"
            >
              {t('Mở khôi phục đề xuất AI')}
            </button>
          </CareNoticeBanner>
        )}

        {/* Inline Recovery Banner if a pending op exists while viewing another tab */}
        {!isGateState && workspace.pendingOperation && section !== 'recovery' && (
          <CareNoticeBanner
            tone={workspace.pendingOperation.status === 'CONFLICT' ? 'error' : 'warning'}
            icon="pending_actions"
            title={t('Có thao tác đang chờ xác nhận kết quả: {0}', [workspace.pendingOperation.summary])}
            description={t('Mở màn hình khôi phục để kiểm tra kết quả (readback) hoặc thử lại cùng mã thao tác.')}
          >
            <button
              type="button"
              onClick={() => setSection('recovery')}
              className="min-h-[38px] px-3.5 rounded-lg bg-brand-primary text-white text-xs font-semibold cursor-pointer mt-1"
            >
              {t('Mở khôi phục thao tác')}
            </button>
          </CareNoticeBanner>
        )}

        {/* MAIN CONTENT DISPATCH */}
        {isGateState ? (
          <CareAvailabilityGate
            status={effectiveStatus}
            apiError={activeAiAuthGate?.err ?? aiFx?.aiError ?? workspace.apiError}
            onRetry={() => {
              setAiAuthGate(null);
              void workspace.loadWorkspace();
            }}
          />
        ) : !resolvedZoneId ? (
          <CareAvailabilityGate
            status="ready"
            apiError={null}
            onRetry={() => void workspace.loadWorkspace()}
            onStartProfile={() => setSection('profile')}
          />
        ) : (
          <>
            {isRecoveryScreen && workspace.pendingOperation && (
              <CareRecoveryPanel
                zoneCode={activeZoneLabel}
                pendingOperation={workspace.pendingOperation}
                apiError={workspace.apiError}
                isMutating={workspace.isMutating}
                onReadback={async () => {
                  const isStale = beginPageAsyncScope();
                  const ok = await workspace.readbackPendingOperation();
                  if (isStale()) return;
                  if (ok) {
                    setStatusFlash(t('Đã khôi phục kết quả thao tác thành công.'));
                    setRecoveryOriginSection(null);
                    setSection('calendar');
                  }
                }}
                onReplaySameUuid={async () => {
                  const isStale = beginPageAsyncScope();
                  const ok = await workspace.replayPendingOperation();
                  if (isStale()) return;
                  if (ok) {
                    setStatusFlash(t('Đã khôi phục kết quả thao tác thành công.'));
                    setRecoveryOriginSection(null);
                    setSection('calendar');
                  }
                }}
                onDismissConflict={() => {
                  if (workspace.discardPendingOperation()) {
                    const back = recoveryOriginSection ?? 'calendar';
                    setRecoveryOriginSection(null);
                    setSection(back);
                  }
                }}
                onDeferView={() => {
                  setRecoveryOriginSection(null);
                  setSection('calendar');
                }}
                onReturnToForm={
                  hasPreservedFormOrigin
                    ? () => {
                        const back = recoveryOriginSection!;
                        setRecoveryOriginSection(null);
                        setSection(back);
                      }
                    : undefined
                }
                onReloadContext={async () => {
                  const isStale = beginPageAsyncScope();
                  workspace.discardPendingOperation();
                  await workspace.loadWorkspace({ background: true });
                  if (isStale()) return;
                  const back = recoveryOriginSection ?? 'calendar';
                  setRecoveryOriginSection(null);
                  setSection(back);
                }}
              />
            )}

            <div className={isRecoveryScreen ? 'hidden' : 'contents'}>
              {activeEditorSection === 'profile' ? (
                <CareCohortProfileForm
                  key={`profile:${resolvedFarmId ?? '0'}:${resolvedZoneId ?? '0'}`}
                  zoneCode={activeZoneLabel}
                  profile={workspace.context?.profile ?? null}
                  cycle={workspace.context?.cycle ?? null}
                  isMutating={workspace.isMutating}
                  serverError={workspace.apiError}
                  initialMixedConflict={fx?.initialProfileMixConflict}
                  initialLocked={fx?.initialProfileLocked}
                  initialInvalid={fx?.initialProfileInvalid}
                  onSelectStep={handleStepNav}
                  onCancel={() => {
                    setRecoveryOriginSection(null);
                    setSection('calendar');
                  }}
                  onSaveProfile={async (payload, summary) => {
                    const isStale = beginPageAsyncScope();
                    const res = await workspace.submitCommand('SET_PROFILE', payload, summary);
                    if (isStale()) return { ok: false };
                    if (res.ok) {
                      setRecoveryOriginSection(null);
                      setStatusFlash(t('Đã lưu hồ sơ khu vực. Tiếp theo hãy đối soát chu kỳ.'));
                      setSection('cycle');
                    } else if (res.uncertain || res.conflict) {
                      enterRecovery('profile');
                    }
                    return { ok: res.ok };
                  }}
                />
              ) : activeEditorSection === 'cycle' ? (
                <CareCycleReconciliation
                  key={`cycle:${resolvedFarmId ?? '0'}:${resolvedZoneId ?? '0'}`}
                  zoneCode={activeZoneLabel}
                  profile={workspace.context?.profile ?? null}
                  cycle={workspace.context?.cycle ?? null}
                  isMutating={workspace.isMutating}
                  serverError={workspace.apiError}
                  initialHistoryMismatch={fx?.initialCycleHistoryEpochMismatch}
                  initialKnownZero={fx?.initialCycleKnownZero}
                  onSelectStep={handleStepNav}
                  onBack={() => {
                    setRecoveryOriginSection(null);
                    setSection('profile');
                  }}
                  onReconcile={async (payload, summary) => {
                    const isStale = beginPageAsyncScope();
                    const res = await workspace.submitCommand('RECONCILE_CYCLE', payload, summary);
                    if (isStale()) return { ok: false };
                    if (res.ok) {
                      setRecoveryOriginSection(null);
                      setStatusFlash(t('Đã đối soát chu kỳ thành công. Bạn có thể tạo bản nháp kế hoạch.'));
                      setSection('manual');
                    } else if (res.uncertain || res.conflict) {
                      enterRecovery('cycle');
                    }
                    return { ok: res.ok };
                  }}
                />
              ) : activeEditorSection === 'manual' ? (
                <CareManualPlanEditor
                  key={`manual:${resolvedFarmId ?? '0'}:${resolvedZoneId ?? '0'}`}
                  zoneCode={activeZoneLabel}
                  profile={workspace.context?.profile ?? null}
                  cycle={workspace.context?.cycle ?? null}
                  existingDraft={workspace.activePlanDetail}
                  isMutating={workspace.isMutating}
                  serverError={workspace.apiError}
                  initialInvalid={fx?.initialManualInvalid}
                  initialUnsavedPrompt={fx?.initialUnsavedExit}
                  onSelectStep={handleStepNav}
                  onCancel={() => {
                    setRecoveryOriginSection(null);
                    setSection('calendar');
                  }}
                  onOpenFertilizer={() => {
                    setRecoveryOriginSection(null);
                    setSection('fertilizer');
                  }}
                  onSaveDraft={async (payload, summary) => {
                    const isStale = beginPageAsyncScope();
                    const res = await workspace.submitCommand('SAVE_DRAFT', payload, summary);
                    if (isStale()) return { ok: false };
                    if (res.ok) {
                      setRecoveryOriginSection(null);
                      const newPlanId = res.receipt?.result?.planId as string | undefined;
                      if (newPlanId) {
                        const loaded = await workspace.fetchPlanDetailById(newPlanId);
                        if (isStale() || !loaded) return { ok: false };
                      }
                      setStatusFlash(t('Đã lưu bản nháp. Rà soát kỹ trước khi kích hoạt kế hoạch.'));
                      setReviewSource({ kind: 'workspace', proposalId: null });
                      setSection('review');
                    } else if (res.uncertain || res.conflict) {
                      enterRecovery('manual');
                    }
                    return { ok: res.ok };
                  }}
                />
              ) : activeEditorSection === 'fertilizer' ? (
                <CareFertilizerPlanEditor
                  key={`fert:${resolvedFarmId ?? '0'}:${resolvedZoneId ?? '0'}`}
                  zoneCode={activeZoneLabel}
                  profile={workspace.context?.profile ?? null}
                  cycle={workspace.context?.cycle ?? null}
                  rules={workspace.rules}
                  ruleClassification={workspace.ruleClassification}
                  isMutating={workspace.isMutating}
                  serverError={workspace.apiError}
                  onSelectStep={handleStepNav}
                  onGoProfile={() => {
                    setRecoveryOriginSection(null);
                    setSection('profile');
                  }}
                  onGoCycle={() => {
                    setRecoveryOriginSection(null);
                    setSection('cycle');
                  }}
                  onSwitchManual={() => {
                    setRecoveryOriginSection(null);
                    setSection('manual');
                  }}
                  onOpenAiRequest={handleOpenAiFromManual}
                  onRetryRuleDetails={() => void workspace.retryRuleDetails()}
                  onSaveDraft={async (payload, summary) => {
                    const isStale = beginPageAsyncScope();
                    const res = await workspace.submitCommand('SAVE_DRAFT', payload, summary);
                    if (isStale()) return { ok: false };
                    if (res.ok) {
                      setRecoveryOriginSection(null);
                      const newPlanId = res.receipt?.result?.planId as string | undefined;
                      if (newPlanId) {
                        const loaded = await workspace.fetchPlanDetailById(newPlanId);
                        if (isStale() || !loaded) return { ok: false };
                      }
                      setStatusFlash(t('Đã lưu bản nháp bón phân. Vui lòng rà soát trước khi xác nhận.'));
                      setReviewSource({ kind: 'workspace', proposalId: null });
                      setSection('review');
                    } else if (res.uncertain || res.conflict) {
                      enterRecovery('fertilizer');
                    }
                    return { ok: res.ok };
                  }}
                />
              ) : activeEditorSection === 'actual' && selectedTask ? (
                <CareExecutionAndCorrection
                  key={`actual:${selectedTask.id}`}
                  task={selectedTask}
                  mode="complete"
                  isMutating={workspace.isMutating}
                  serverError={workspace.apiError}
                  initialOverBudget={fx?.initialOverBudgetActual}
                  initialReportedNotValidated={fx?.initialReportedNotValidated}
                  onCancel={() => {
                    setRecoveryOriginSection(null);
                    setSection('calendar');
                    setCalendarTab('daily');
                  }}
                  onSubmitCompletion={async (kind, rawPayload, summary) => {
                    const isStale = beginPageAsyncScope();
                    const cycleVer = workspace.context?.cycle?.version ?? '1';
                    const res = await workspace.submitCommand(
                      kind,
                      { ...rawPayload, expectedCycleVersion: cycleVer },
                      summary
                    );
                    if (isStale()) return { ok: false };
                    if (res.ok) {
                      setRecoveryOriginSection(null);
                      setStatusFlash(t('Đã ghi nhận công việc thực tế và đồng bộ sang Nhật ký chăm sóc.'));
                      setSection('calendar');
                      setCalendarTab('history');
                    } else if (res.uncertain || res.conflict) {
                      enterRecovery('actual');
                    }
                    return { ok: res.ok };
                  }}
                />
              ) : activeEditorSection === 'correction' && selectedTask ? (
                <CareExecutionAndCorrection
                  key={`correction:${selectedTask.id}`}
                  task={selectedTask}
                  mode="correct"
                  isMutating={workspace.isMutating}
                  serverError={workspace.apiError}
                  initialOverBudget={fx?.initialCorrectionOverbudget}
                  onCancel={() => {
                    setRecoveryOriginSection(null);
                    setSection('calendar');
                    setCalendarTab('history');
                  }}
                  onSubmitCompletion={async (kind, rawPayload, summary) => {
                    const isStale = beginPageAsyncScope();
                    const cycleVer = workspace.context?.cycle?.version ?? '1';
                    const res = await workspace.submitCommand(
                      kind,
                      { ...rawPayload, expectedCycleVersion: cycleVer },
                      summary
                    );
                    if (isStale()) return { ok: false };
                    if (res.ok) {
                      setRecoveryOriginSection(null);
                      setStatusFlash(t('Đã lưu bản ghi cải chính thực hiện (hiệu số chính xác).'));
                      setSection('calendar');
                      setCalendarTab('history');
                    } else if (res.uncertain || res.conflict) {
                      enterRecovery('correction');
                    }
                    return { ok: res.ok };
                  }}
                />
              ) : null}
            </div>

            {!isRecoveryScreen && section === 'ai-recovery' ? (
              <CareAiRecoveryPanel
                pendingOp={aiWorkspace.pendingOp}
                historicalReceipt={aiWorkspace.historicalReceipt}
                draftReadError={aiWorkspace.draftReadError}
                unknownProviderAttempt={
                  aiFx?.initialUnknownProviderAttempt ||
                  aiWorkspace.proposal?.state === 'UNKNOWN'
                }
                isSubmitting={aiWorkspace.isSubmitting}
                activeMutation={aiWorkspace.activeMutation}
                aiError={aiWorkspace.aiError}
                isFixture={Boolean(aiFx)}
                onReadback={async () => {
                  const isStale = beginPageAiViewScope();
                  const res = await aiWorkspace.readbackPendingAiOperation();
                  if (isStale() || res.staleView) return;
                  if (res.resolved) {
                    setSection('ai-review');
                    if (res.view) {
                      syncAiProposalRoute(res.view.proposalId);
                    }
                  }
                }}
                onReplayExact={async () => {
                  const isStale = beginPageAiViewScope();
                  const res = await aiWorkspace.replayPendingAiOperation();
                  if (isStale() || res.staleView) return;
                  if (res.ok) {
                    setSection('ai-review');
                    if (res.view) {
                      syncAiProposalRoute(res.view.proposalId);
                    }
                  } else if (res.definiteReject) {
                    setSection(res.rejectedKind === 'ADOPT_AI_PROPOSAL' ? 'ai-review' : 'ai-request');
                    if (
                      res.error?.code === 'CCPA_STALE_CONTEXT' ||
                      res.error?.code === 'CCPA_BUDGET_EXHAUSTED' ||
                      res.error?.code === 'CCPA_BUSY' ||
                      res.error?.code === 'CCPA_WINDOW_OUTSIDE_CYCLE' ||
                      res.error?.status === 429
                    ) {
                      void workspace.loadWorkspace({ background: true });
                    }
                  }
                }}
                onRetryDraftRead={async () => {
                  const isStale = beginPageAiViewScope();
                  const ok = await aiWorkspace.retryLoadDraftPlan();
                  if (isStale()) return;
                  if (ok) {
                    setReviewSource({
                      kind: 'ai-adopted',
                      proposalId:
                        aiWorkspace.proposal?.proposalId.toLowerCase() ??
                        normalizedRouteProposalId,
                    });
                    setSection('review');
                  }
                }}
                onDiscardConflict={() => {
                  if (aiWorkspace.discardConflictPendingAiOperation()) {
                    pageViewScopeRef.current.generation += 1;
                    setSection('ai-request');
                    if (routeProposalId || routePlanId || !isAiRoute) {
                      navigate(buildCareAiUrl(null));
                    }
                  }
                }}
                onDefer={() => setSection('calendar')}
              />
            ) : !isRecoveryScreen && section === 'ai-request' ? (
              <CareAiRequestPanel
                key={`${resolvedFarmId ?? ''}:${resolvedZoneId ?? ''}:${aiFixtureState ?? ''}`}
                capabilities={activeCapabilities}
                context={activeContext}
                existingUnexpiredProposal={
                  aiWorkspace.proposal?.state === 'VALIDATED_DRAFT' ? aiWorkspace.proposal : null
                }
                isContextLoading={Boolean(
                  aiFx?.initialContextLoading ||
                    (refreshingAiContext !== null && refreshingAiContext.scopeKey === scopeKey)
                )}
                isSubmitting={aiWorkspace.isSubmitting}
                activeMutation={aiWorkspace.activeMutation}
                serverError={aiWorkspace.aiError}
                initialInvalid={aiFx?.initialInvalidRequest}
                initialDraft={
                  aiRequestDraft && aiRequestDraft.scopeKey === scopeKey
                    ? {
                        objective: aiRequestDraft.objective,
                        windowStart: aiRequestDraft.windowStart,
                        windowEnd: aiRequestDraft.windowEnd,
                        requestedKinds: aiRequestDraft.requestedKinds,
                      }
                    : null
                }
                onSubmitRequest={async (reqParams) => {
                  const isStale = beginPageAiViewScope();
                  setAiRequestDraft({
                    scopeKey,
                    objective: reqParams.objective,
                    windowStart: reqParams.windowStart,
                    windowEnd: reqParams.windowEnd,
                    requestedKinds: [...reqParams.requestedKinds],
                  });
                  const res = await aiWorkspace.submitProposal(reqParams);
                  if (isStale() || res.staleView) return;
                  if (res.ok && res.view) {
                    setCancelRacedState(null);
                    setSection('ai-review');
                    syncAiProposalRoute(res.view.proposalId);
                  } else if (res.uncertain || (res.conflict && aiWorkspace.pendingOp?.status === 'CONFLICT')) {
                    setSection('ai-recovery');
                  } else if (
                    res.error?.code === 'CCPA_STALE_CONTEXT' ||
                    res.error?.code === 'CCPA_BUDGET_EXHAUSTED' ||
                    res.error?.code === 'CCPA_BUSY' ||
                    res.error?.code === 'CCPA_WINDOW_OUTSIDE_CYCLE' ||
                    res.error?.status === 429
                  ) {
                    // Reload fresh context on cycle/quota rejection cleanly while keeping error visible
                    void workspace.loadWorkspace({ background: true });
                  }
                }}
                onOpenExistingProposal={() => {
                  aiWorkspace.clearAiError();
                  setSection('ai-review');
                }}
                onGoManualPlan={() => setSection('manual')}
                onBackToCalendar={() => setSection('calendar')}
                onGoProfile={() => setSection('profile')}
                onGoCycle={() => setSection('cycle')}
              />
            ) : !isRecoveryScreen && section === 'ai-review' ? (
              matchingPendingAiOp || (aiWorkspace.historicalReceipt && aiWorkspace.draftReadError) ? (
                <CareAiRecoveryPanel
                  pendingOp={matchingPendingAiOp}
                  historicalReceipt={aiWorkspace.historicalReceipt}
                  draftReadError={aiWorkspace.draftReadError}
                  unknownProviderAttempt={aiWorkspace.proposal?.state === 'UNKNOWN'}
                  isSubmitting={aiWorkspace.isSubmitting}
                  activeMutation={aiWorkspace.activeMutation}
                  aiError={aiWorkspace.aiError}
                  isFixture={Boolean(aiFx)}
                  onReadback={async () => {
                    const isStale = beginPageAiViewScope();
                    const res = await aiWorkspace.readbackPendingAiOperation();
                    if (isStale() || res.staleView) return;
                    if (res.resolved && res.receipt && !aiWorkspace.draftReadError) {
                      setReviewSource({
                        kind: 'ai-adopted',
                        proposalId:
                          aiWorkspace.proposal?.proposalId.toLowerCase() ??
                          normalizedRouteProposalId,
                      });
                      setSection('review');
                    } else if (res.resolved && res.view) {
                      setSection('ai-review');
                      syncAiProposalRoute(res.view.proposalId);
                    }
                  }}
                  onReplayExact={async () => {
                    const isStale = beginPageAiViewScope();
                    const res = await aiWorkspace.replayPendingAiOperation();
                    if (isStale() || res.staleView) return;
                    if (res.ok && res.receipt && !aiWorkspace.draftReadError) {
                      setReviewSource({
                        kind: 'ai-adopted',
                        proposalId:
                          aiWorkspace.proposal?.proposalId.toLowerCase() ??
                          normalizedRouteProposalId,
                      });
                      setSection('review');
                    } else if (res.ok && res.view) {
                      setSection('ai-review');
                      syncAiProposalRoute(res.view.proposalId);
                    } else if (res.definiteReject) {
                      setSection(res.rejectedKind === 'ADOPT_AI_PROPOSAL' ? 'ai-review' : 'ai-request');
                      if (
                        res.error?.code === 'CCPA_STALE_CONTEXT' ||
                        res.error?.code === 'CCPA_BUDGET_EXHAUSTED' ||
                        res.error?.code === 'CCPA_BUSY' ||
                        res.error?.code === 'CCPA_WINDOW_OUTSIDE_CYCLE' ||
                        res.error?.status === 429
                      ) {
                        void workspace.loadWorkspace({ background: true });
                      }
                    }
                  }}
                  onRetryDraftRead={async () => {
                    const isStale = beginPageAiViewScope();
                    const ok = await aiWorkspace.retryLoadDraftPlan();
                    if (isStale()) return;
                    if (ok) {
                      setReviewSource({
                        kind: 'ai-adopted',
                        proposalId:
                          aiWorkspace.proposal?.proposalId.toLowerCase() ??
                          normalizedRouteProposalId,
                      });
                      setSection('review');
                    }
                  }}
                  onDiscardConflict={() => {
                    if (aiWorkspace.discardConflictPendingAiOperation()) {
                      pageViewScopeRef.current.generation += 1;
                      setSection('ai-request');
                      if (routeProposalId || routePlanId || !isAiRoute) {
                        navigate(buildCareAiUrl(null));
                      }
                    }
                  }}
                  onDefer={() => setSection('calendar')}
                />
              ) : aiWorkspace.proposal ? (
                <CareAiProposalReviewPanel
                  key={`${aiWorkspace.proposal.proposalId}:${aiWorkspace.proposal.state}:${aiFixtureState ?? ''}`}
                  proposal={aiWorkspace.proposal}
                  actorId={aiFx ? '1' : user?.id ?? null}
                  profile={activeContext?.profile ?? null}
                  cycle={activeContext?.cycle ?? null}
                  requestedKinds={aiWorkspace.activeProposalRequestedKinds}
                  capabilities={activeCapabilities}
                  ledger={activeLedger}
                  rules={activeRules}
                  historicalReceipt={aiWorkspace.historicalReceipt}
                  isLoadingProposal={aiWorkspace.isLoadingProposal}
                  isReadError={aiWorkspace.proposalReadError}
                  isSubmitting={aiWorkspace.isSubmitting}
                  activeMutation={aiWorkspace.activeMutation}
                  aiError={aiWorkspace.aiError}
                  initialReviewChecked={aiFx?.initialReviewChecked}
                  initialLedgerUnknown={aiFx?.initialLedgerUnknown}
                  initialModal={aiFx?.initialReviewModal ?? null}
                  initialSelectedEvidenceIndex={aiFx?.initialSelectedEvidenceIndex ?? null}
                  initialCancelRacedAdopted={cancelRacedState === aiWorkspace.proposal.proposalId}
                  canPrepareNewRequest={
                    !aiWorkspace.isSubmitting &&
                    (!aiWorkspace.pendingOp || aiWorkspace.pendingOp.status === 'CONFLICT')
                  }
                  isFixture={Boolean(aiFx)}
                  onConfirmAdopt={async () => {
                    if (!aiWorkspace.proposal || !activeContext?.cycle) return { ok: false };
                    const isStale = beginPageAiViewScope();
                    const res = await aiWorkspace.adoptProposal(
                      aiWorkspace.proposal,
                      activeContext.cycle.version,
                      activeContext.profile ?? null,
                      activeContext.cycle
                    );
                    if (isStale() || res.staleView) return { ok: false };
                    if (res.uncertain) {
                      setSection('ai-recovery');
                    }
                    return { ok: res.ok };
                  }}
                  onRetryProposalRead={() => {
                    if (aiWorkspace.proposal) {
                      void aiWorkspace.readProposalById(aiWorkspace.proposal.proposalId);
                    }
                  }}
                  onConfirmCancel={async () => {
                    if (!aiWorkspace.proposal) return { ok: false };
                    const targetId = aiWorkspace.proposal.proposalId;
                    const isStale = beginPageAiViewScope();
                    const res = await aiWorkspace.cancelProposal(aiWorkspace.proposal);
                    if (isStale() || res.staleView) return { ok: false };
                    if (res.view?.state === 'ADOPTED') {
                      setCancelRacedState(targetId);
                    } else if (res.uncertain) {
                      setSection('ai-recovery');
                    }
                    return { ok: res.ok, view: res.view };
                  }}
                  onOpenAdoptedDraft={async () => {
                    if (aiFx) {
                      setSection('review');
                      return;
                    }
                    const currentProposal = aiWorkspace.proposal;
                    if (!currentProposal) return;
                    const isStale = beginPageAiViewScope();
                    setReviewSource({
                      kind: 'ai-adopted',
                      proposalId: currentProposal.proposalId.toLowerCase(),
                    });
                    setSection('review');
                    await aiWorkspace.openAdoptedDraftForProposal(currentProposal);
                    if (isStale()) return;
                  }}
                  onViewExecutions={async () => {
                    const firstCompleted = workspace.tasks.find((item) => item.state === 'COMPLETED');
                    if (firstCompleted) {
                      const isStale = beginPageAiViewScope();
                      await aiWorkspace.loadTaskExecutionChain(firstCompleted.id);
                      if (isStale()) return;
                      setSection('ai-executions');
                      return;
                    }
                    setSection('calendar');
                    setCalendarTab('history');
                  }}
                  onBackToRequest={() => setSection('ai-request')}
                  onPrepareNewRequest={() => handlePrepareNewAiRequest()}
                  onSwitchInspectionOnly={() => handlePrepareNewAiRequest()}
                  onGoCycleReconcile={() => setSection('cycle')}
                  onGoManualPlan={() => setSection('manual')}
                  onBackToCalendar={() => setSection('calendar')}
                />
              ) : (() => {
                const isReadSchemaNotReady =
                  !aiWorkspace.isLoadingProposal &&
                  aiWorkspace.aiError?.code === 'CCPA_SCHEMA_NOT_READY';
                const isReadAuthError =
                  !aiWorkspace.isLoadingProposal &&
                  (aiWorkspace.aiError?.status === 401 || aiWorkspace.aiError?.status === 403);
                const hasSafeAiRequestDraft = Boolean(
                  aiRequestDraft && aiRequestDraft.scopeKey === scopeKey
                );
                const fallbackHeading = aiWorkspace.isLoadingProposal
                  ? t('Đang tải đề xuất AI…')
                  : isReadSchemaNotReady
                  ? t('Chưa thể hoàn tất kiểm tra đề xuất')
                  : isReadAuthError
                  ? aiWorkspace.aiError?.status === 401
                    ? t('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.')
                    : t('Bạn không có quyền truy cập trang này')
                  : t('Chưa tìm thấy đề xuất AI');

                return (
                  <section className="rounded-2xl border border-border bg-surface p-6 max-w-3xl mx-auto space-y-4">
                    <h2 className="text-lg font-bold text-text">{fallbackHeading}</h2>
                    {aiWorkspace.aiError && !aiWorkspace.isLoadingProposal && (
                      <CareNoticeBanner
                        tone={isReadAuthError ? 'error' : 'warning'}
                        role={isReadSchemaNotReady || isReadAuthError ? 'alert' : 'status'}
                        icon={isReadSchemaNotReady ? 'warning' : isReadAuthError ? 'lock' : 'info'}
                        title={
                          isReadSchemaNotReady
                            ? t(
                                'Dịch vụ gặp sự cố khi kiểm tra hoặc lưu đề xuất. Chưa tạo lịch mới. Giữ nguyên nội dung và mã yêu cầu nếu đã gửi.'
                              )
                            : aiWorkspace.aiError.message
                        }
                      />
                    )}
                    {isReadSchemaNotReady && (
                      <CareAiTechnicalDisclosure
                        proposalId={aiWorkspace.knownProposalId}
                        safeErrorCode={aiWorkspace.aiError?.code}
                        isFixture={Boolean(aiFx)}
                      />
                    )}
                    <div className="flex flex-wrap gap-3">
                      {!aiWorkspace.isLoadingProposal && aiWorkspace.knownProposalId && (
                        <button
                          type="button"
                          onClick={() => void aiWorkspace.retryLoadProposal()}
                          className="min-h-[44px] px-4 rounded-lg border border-brand-primary bg-surface hover:bg-surface-hover text-brand-primary text-sm font-semibold cursor-pointer"
                        >
                          {t('Thử tải lại đề xuất')}
                        </button>
                      )}
                      {isReadSchemaNotReady ? (
                        hasSafeAiRequestDraft && (
                          <button
                            type="button"
                            onClick={() => setSection('ai-request')}
                            className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                          >
                            {t('Xem lại yêu cầu')}
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={() => handlePrepareNewAiRequest()}
                          className="min-h-[44px] px-5 rounded-lg bg-brand-primary text-white text-sm font-semibold cursor-pointer"
                        >
                          {t('Chuẩn bị yêu cầu mới')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSection('calendar')}
                        className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                      >
                        {t('Về lịch chăm sóc')}
                      </button>
                    </div>
                  </section>
                );
              })()
            ) : !isRecoveryScreen && section === 'ai-executions' ? (
              <CareAiExecutionChainPanel
                chain={aiWorkspace.executionChain}
                isFixture={Boolean(aiFx)}
                onBackToReview={() => {
                  if (aiWorkspace.proposal) setSection('ai-review');
                  else setSection('calendar');
                }}
              />
            ) : !isRecoveryScreen && section === 'review' ? (
              (() => {
                const isAiAdoptedReview =
                  !aiFx &&
                  !routePlanId &&
                  reviewSource?.kind === 'ai-adopted' &&
                  (!normalizedRouteProposalId ||
                    reviewSource.proposalId === normalizedRouteProposalId);
                const reviewPlanDetail = aiFx
                  ? aiFx.draftPlanDetail
                  : isAiAdoptedReview
                  ? aiWorkspace.adoptedDraftDetail
                  : workspace.activePlanDetail;

                if (isAiAdoptedReview && !reviewPlanDetail) {
                  return (
                    <section className="rounded-2xl border border-border bg-surface p-6 max-w-3xl mx-auto space-y-4">
                      <h2 className="text-lg font-bold text-text">
                        {aiWorkspace.isLoadingDraft
                          ? t('Đang xác minh và tải bản nháp kế hoạch…')
                          : t('Chưa thể xác minh bản nháp kế hoạch từ đề xuất AI')}
                      </h2>
                      {aiWorkspace.draftReadError && (
                        <CareNoticeBanner
                          tone="warning"
                          role="status"
                          icon="info"
                          title={aiWorkspace.draftReadError.message}
                        />
                      )}
                      <div className="flex flex-wrap gap-3">
                        {!aiWorkspace.isLoadingDraft && (
                          <button
                            type="button"
                            onClick={() => void aiWorkspace.retryLoadDraftPlan()}
                            className="min-h-[44px] px-4 rounded-lg bg-brand-primary text-white text-sm font-semibold cursor-pointer"
                          >
                            {t('Thử tải lại bản nháp')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSection('ai-review')}
                          className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                        >
                          {t('Quay lại đề xuất AI')}
                        </button>
                      </div>
                    </section>
                  );
                }

                const activeReplacingForView = isAiAdoptedReview
                  ? aiWorkspace.draftReplacingPlanId
                  : workspace.activeReplacingPlanId;

                return (
          <CareDraftReviewAndAccept
            key={
              reviewPlanDetail
                ? `${reviewPlanDetail.head.id}:${reviewPlanDetail.head.version}:${reviewPlanDetail.head.state}:${activeReplacingForView ?? 'none'}:${aiFixtureState ?? fixtureState ?? ''}`
                : `empty-review:${aiFixtureState ?? fixtureState ?? ''}`
            }
            planDetail={reviewPlanDetail}
            replacedPlanDetail={workspace.activeCyclePlanDetail}
            activePlans={workspace.plans}
            actorId={anyFixtureActive ? '1' : user?.id ?? null}
            profile={activeContext?.profile ?? null}
            cycle={activeContext?.cycle ?? null}
            rules={activeRules}
            completedTotal={completedTotal}
            reservedTotal={reservedTotal}
            selectedReplacingPlanId={
              aiFx || fx ? null : activeReplacingForView
            }
            onSelectReplacingPlanId={(nextReplacingId) => {
              if (aiFx || fx || !reviewPlanDetail) return;
              if (isAiAdoptedReview) {
                void aiWorkspace.retryLoadDraftPlan(reviewPlanDetail.head.id, {
                  replacingPlanId: nextReplacingId,
                  keepDraftShellOnError: true,
                });
              } else {
                void workspace.fetchPlanDetailById(reviewPlanDetail.head.id, {
                  replacingPlanId: nextReplacingId,
                });
              }
            }}
            isLoadingPreview={
              !aiFx && !fx && (isAiAdoptedReview ? aiWorkspace.isLoadingDraft : workspace.isLoadingPlanDetail)
            }
            previewReadError={
              !aiFx &&
              !fx &&
              Boolean(isAiAdoptedReview ? aiWorkspace.draftReadError : workspace.planDetailError)
            }
            onRetryPreviewRead={() => {
              if (aiFx || fx || !reviewPlanDetail) return;
              if (isAiAdoptedReview) {
                void aiWorkspace.retryLoadDraftPlan(reviewPlanDetail.head.id, {
                  replacingPlanId: aiWorkspace.draftReplacingPlanId,
                  keepDraftShellOnError: true,
                });
              } else {
                void workspace.fetchPlanDetailById(reviewPlanDetail.head.id, {
                  replacingPlanId: workspace.activeReplacingPlanId,
                });
              }
            }}
            onGoCycleReconcile={() => setSection('cycle')}
            isMutating={workspace.isMutating}
            serverError={workspace.apiError}
            initialUnknownBudget={fx?.initialReviewUnknown}
            initialAcceptedBanner={fx?.initialAcceptedConfirmation}
            initialModal={
              aiFx?.initialDraftModal ??
              (fx?.openModal === 'supersede' || fx?.openModal === 'cancel' ? fx.openModal : null)
            }
            onSelectStep={handleStepNav}
            onOpenOriginalAiProposal={async (origProposalId) => {
              const isStale = beginPageAiViewScope();
              const view = await aiWorkspace.readProposalById(origProposalId);
              if (isStale()) return;
              if (view) {
                setSection('ai-review');
                syncAiProposalRoute(view.proposalId);
              } else {
                setStatusFlash(null);
              }
            }}
            onRequestNewAiProposal={() => handlePrepareNewAiRequest({ fromDraftReview: true })}
            onEditDraft={() => {
              const targetDetail =
                !aiFx &&
                !routePlanId &&
                reviewSource?.kind === 'ai-adopted' &&
                (!normalizedRouteProposalId ||
                  reviewSource.proposalId === normalizedRouteProposalId)
                  ? aiWorkspace.adoptedDraftDetail
                  : workspace.activePlanDetail;
              if (
                targetDetail &&
                !aiFx &&
                !routePlanId &&
                reviewSource?.kind === 'ai-adopted'
              ) {
                const isStale = beginPageAiViewScope();
                void workspace.fetchPlanDetailById(targetDetail.head.id).then((ok) => {
                  if (isStale() || !ok) return;
                  setReviewSource({ kind: 'workspace', proposalId: null });
                  setSection(
                    targetDetail.revision.snapshot.numeric ? 'fertilizer' : 'manual'
                  );
                });
                return;
              }
              setSection(
                targetDetail?.revision.snapshot.numeric
                  ? 'fertilizer'
                  : 'manual'
              );
            }}
            onOpenCalendar={() => {
              setSection('calendar');
              setCalendarTab('scheduled');
            }}
            onActivatePlan={async (detail) => {
              if (!workspace.context?.cycle) return { ok: false };
              const isStale = beginPageAsyncScope();
              const res = await workspace.submitCommand(
                'ACTIVATE_PLAN',
                {
                  planId: detail.head.id,
                  expectedPlanVersion: detail.head.version,
                  expectedCycleVersion: workspace.context.cycle.version,
                  draftHash: detail.revision.draft_hash,
                  reviewed: true,
                },
                t('Kích hoạt kế hoạch {0}', [detail.revision.snapshot.title])
              );
              if (isStale()) return { ok: false };
              if (res.ok) {
                setStatusFlash(t('Đã kích hoạt kế hoạch chăm sóc và ghi vào Lịch.'));
                setSection('calendar');
                setCalendarTab('scheduled');
              } else if (res.uncertain || res.conflict) {
                enterRecovery('review');
              }
              return { ok: res.ok };
            }}
            onSupersedePlan={async (oldPlanId, newDetail) => {
              const oldPlan = workspace.plans.find((p) => p.id === oldPlanId);
              if (!oldPlan || !workspace.context?.cycle) return { ok: false };
              const isStale = beginPageAsyncScope();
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
                t('Thay thế kế hoạch bằng {0}', [newDetail.revision.snapshot.title])
              );
              if (isStale()) return { ok: false };
              if (res.ok) {
                setStatusFlash(t('Đã thay thế kế hoạch cũ thành công.'));
                setSection('calendar');
                setCalendarTab('scheduled');
              } else if (res.uncertain || res.conflict) {
                enterRecovery('review');
              }
              return { ok: res.ok };
            }}
            onCancelPlan={async (planId, version, reason) => {
              if (!workspace.context?.cycle) return { ok: false };
              const isStale = beginPageAsyncScope();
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
                setStatusFlash(t('Đã hủy kế hoạch và nhả phần dinh dưỡng đã dành.'));
                setSection('calendar');
              } else if (res.uncertain || res.conflict) {
                enterRecovery('review');
              }
              return { ok: res.ok };
            }}
          />
                );
              })()
            ) : !isRecoveryScreen && section === 'reminders' ? (
          <CareReminderPreferenceCard
            zoneCode={activeZoneLabel}
            farmId={resolvedFarmId ?? '0'}
            preference={workspace.reminderPreference}
            telegramLinked={workspace.telegramLinked}
            capabilities={workspace.capabilities}
            isMutating={workspace.isMutating}
            serverError={workspace.apiError}
            initialUnknown={fx?.initialReminderUnknown}
            onToggleReminder={async (nextEnabled, expectedVersion) => {
              const isStale = beginPageAsyncScope();
              const res = await workspace.submitCommand(
                'SET_REMINDER_PREFERENCE',
                {
                  expectedVersion,
                  careReminders: nextEnabled,
                },
                nextEnabled ? t('Bật nhắc lịch chăm sóc') : t('Tắt nhắc lịch chăm sóc')
              );
              if (isStale()) return { ok: false };
              if (res.ok) {
                setStatusFlash(
                  nextEnabled
                    ? t('Đã bật tùy chọn nhắc lịch chăm sóc cho khu vực này.')
                    : t('Đã tắt nhắc lịch chăm sóc cho khu vực này.')
                );
              } else if (res.uncertain || res.conflict) {
                enterRecovery('reminders');
              }
              return { ok: res.ok };
            }}
          />
        ) : !isRecoveryScreen && !workspace.context?.profile && !workspace.context?.cycle && workspace.plans.length === 0 && fx?.stateId === 'empty' ? (
          <CareAvailabilityGate
            status="ready"
            apiError={null}
            onRetry={() => void workspace.loadWorkspace()}
            onStartProfile={() => setSection('profile')}
          />
        ) : !isRecoveryScreen && !formSections.includes(section) ? (
          <CareCalendarView
            zones={zones}
            selectedZoneId={resolvedZoneId}
            onSelectZone={handleSelectZone}
            dateWindowDays={dateWindowDays}
            onChangeDateWindowDays={setDateWindowDays}
            dateFrom={dateFrom}
            dateTo={dateTo}
            profile={workspace.context?.profile ?? null}
            cycle={workspace.context?.cycle ?? null}
            plans={workspace.plans}
            tasks={workspace.tasks}
            tasksHasMore={workspace.tasksHasMore}
            rules={workspace.rules}
            ruleClassification={workspace.ruleClassification}
            selectedTask={selectedTask}
            eligibilityByTaskId={workspace.eligibilityByTaskId}
            activeTab={calendarTab}
            isMutating={workspace.isMutating}
            serverError={workspace.apiError}
            initialRuleWithdrawn={fx?.initialRuleWithdrawn}
            initialTaskModal={fx?.openModal === 'reschedule' || fx?.openModal === 'skip' ? fx.openModal : null}
            onChangeTab={setCalendarTab}
            onSelectTask={(task) => {
              setSelectedTaskId(task.id);
              setCalendarTab('daily');
            }}
            onInspectEligibility={workspace.inspectEligibility}
            onLoadMoreTasks={() => void workspace.loadMoreTasks()}
            onOpenPlanDetail={async (id) => {
              const isStale = beginPageAsyncScope();
              const loaded = await workspace.fetchPlanDetailById(id);
              if (isStale() || !loaded) return;
              setReviewSource({ kind: 'workspace', proposalId: null });
              setSection('review');
            }}
            onOpenProfile={() => setSection('profile')}
            onOpenCycle={() => setSection('cycle')}
            onOpenCreatePlan={() => {
              if (!workspace.context?.profile) setSection('profile');
              else if (!workspace.context?.cycle || workspace.context.cycle.history_epoch !== workspace.context.cycle.reconciled_epoch) setSection('cycle');
              else setSection('manual');
            }}
            onOpenFertilizer={() => {
              setRecoveryOriginSection(null);
              if (!workspace.context?.profile) setSection('profile');
              else if (!workspace.context?.cycle || workspace.context.cycle.history_epoch !== workspace.context.cycle.reconciled_epoch) setSection('cycle');
              else setSection('fertilizer');
            }}
            onOpenAiRequestFromRule={handleOpenAiFromManual}
            onRetryRuleDetails={() => void workspace.retryRuleDetails()}
            onOpenAiPropose={() => {
              workspace.clearApiError();
              aiWorkspace.clearAiError();
              setStatusFlash(null);
              if (matchingPendingAiOp) setSection('ai-recovery');
              else if (
                aiWorkspace.proposal ||
                aiWorkspace.isLoadingProposal ||
                aiWorkspace.knownProposalId
              ) {
                setSection('ai-review');
              } else {
                setSection('ai-request');
              }
            }}
            onOpenExecutionChain={async (task) => {
              const isStale = beginPageAiViewScope();
              const chain = await aiWorkspace.loadTaskExecutionChain(task.id);
              if (isStale() || !chain) return;
              setSection('ai-executions');
            }}
            onOpenCompleteTask={(task) => {
              setSelectedTaskId(task.id);
              setSection('actual');
            }}
            onOpenCorrectExecution={(task) => {
              setSelectedTaskId(task.id);
              setSection('correction');
            }}
            onRescheduleTask={async (task, newDate, reason) => {
              if (!workspace.context?.cycle) return { ok: false };
              const isStale = beginPageAsyncScope();
              const res = await workspace.submitCommand(
                'RESCHEDULE_TASK',
                {
                  taskId: task.id,
                  expectedTaskVersion: task.version,
                  expectedCycleVersion: workspace.context.cycle.version,
                  newScheduledDate: newDate,
                  reason,
                },
                t('Dời lịch: {0}', [task.approved_payload.title])
              );
              if (isStale()) return { ok: false };
              if (res.ok) {
                setStatusFlash(t('Đã dời lịch công việc.'));
              } else if (res.uncertain || res.conflict) {
                enterRecovery('calendar');
              }
              return { ok: res.ok };
            }}
            onSkipTask={async (task, reason) => {
              if (!workspace.context?.cycle) return { ok: false };
              const isStale = beginPageAsyncScope();
              const res = await workspace.submitCommand(
                'SKIP_TASK',
                {
                  taskId: task.id,
                  expectedTaskVersion: task.version,
                  expectedCycleVersion: workspace.context.cycle.version,
                  reason,
                },
                t('Bỏ qua: {0}', [task.approved_payload.title])
              );
              if (isStale()) return { ok: false };
              if (res.ok) {
                setStatusFlash(t('Đã đánh dấu bỏ qua công việc.'));
              } else if (res.uncertain || res.conflict) {
                enterRecovery('calendar');
              }
              return { ok: res.ok };
            }}
          />
        ) : null}
          </>
        )}

        {/* Workspace Footer Strip */}
        <footer className="pt-4 border-t border-border/70 flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
          <span>{t('Ngày và lịch: UTC+7')}</span>
          <span>
            {fx?.isDesignFixture || aiFx
              ? t('Bản thiết kế minh họa — không kết nối hệ thống thật')
              : t('Không tự suy đoán liều bón hoặc phát cảnh báo khi thiếu căn cứ')}
          </span>
        </footer>
      </div>
    </div>
  );
}
