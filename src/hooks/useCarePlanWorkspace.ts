import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  executeCareOperationRaw,
  getCareCapabilities,
  getCareOperationReceipt,
  getCarePlanDetail,
  getCarePlans,
  getCareReminderPreference,
  getCareRuleDetail,
  getCareRules,
  getCareTasks,
  getCareZoneContext,
  getTaskEligibility,
  parseCareApiError,
} from '../api/carePlans';
import { getTelegramStatus } from '../api/notifications';
import { buildSignedCommand, isValidUuid } from '../utils/carePlanCanonical';
import {
  addDaysIsoDate,
  isValidIsoDate,
  todayHoChiMinhDate,
} from '../utils/carePlanDecimal';
import { classifyCareRules, type CareRuleClassification } from '../utils/careRuleClassification';
import {
  clearPendingCareOperation,
  loadPendingCareOperation,
  savePendingCareOperation,
} from '../utils/careRecoveryStorage';
import type { CareAiRuleDetailView } from '../types/careAiProposal';
import type {
  CapabilitiesView,
  CareApiErrorInfo,
  CareCommandKind,
  CarePlanDetail,
  CarePlanHeadRow,
  CareRuleSummary,
  CareSurfaceStateId,
  CareTaskRow,
  CareZoneContext,
  OperationReceipt,
  PendingCareOperation,
  ReminderPreferenceView,
  TaskEligibility,
} from '../types/carePlan';
import type { CareFixtureScenario } from '../fixtures/carePlanFixture';

export type CareWorkspaceStatus =
  | 'loading'
  | 'ready'
  | 'feature_off'
  | 'forbidden'
  | 'load_error'
  | 'session_expired';

export interface CommandSubmitResult {
  ok: boolean;
  receipt?: OperationReceipt;
  error?: CareApiErrorInfo;
  uncertain?: boolean;
  conflict?: boolean;
}

export interface UseCarePlanWorkspaceParams {
  actorId: number | string | null | undefined;
  farmId: string | null;
  zoneId: string | null;
  planIdParam?: string | null;
  dateFrom?: string;
  dateTo?: string;
  fixtureState?: CareSurfaceStateId | null;
}

const FIXTURE_CAPABLE = import.meta.env.DEV || import.meta.env.MODE === 'test';

export function useCarePlanWorkspace({
  actorId,
  farmId,
  zoneId,
  planIdParam,
  dateFrom: externalFrom,
  dateTo: externalTo,
  fixtureState: rawFixtureState,
}: UseCarePlanWorkspaceParams) {
  const fixtureState = FIXTURE_CAPABLE ? rawFixtureState ?? null : null;
  const defaultFrom = externalFrom ?? todayHoChiMinhDate();
  const defaultTo = externalTo ?? addDaysIsoDate(defaultFrom, 29);

  const [status, setStatus] = useState<CareWorkspaceStatus>('loading');
  const [capabilities, setCapabilities] = useState<CapabilitiesView | null>(null);
  const [context, setContext] = useState<CareZoneContext | null>(null);
  const [plans, setPlans] = useState<CarePlanHeadRow[]>([]);
  const [plansHasMore, setPlansHasMore] = useState(false);
  const [plansNextAfterId, setPlansNextAfterId] = useState<string | null>(null);
  const [activePlanDetail, setActivePlanDetail] = useState<CarePlanDetail | null>(null);
  const [activeCyclePlanDetail, setActiveCyclePlanDetail] = useState<CarePlanDetail | null>(null);
  const [isLoadingPlanDetail, setIsLoadingPlanDetail] = useState(false);
  const [planDetailError, setPlanDetailError] = useState<CareApiErrorInfo | null>(null);
  const [activeReplacingPlanId, setActiveReplacingPlanId] = useState<string | null>(null);
  const [tasks, setTasks] = useState<CareTaskRow[]>([]);
  const [tasksHasMore, setTasksHasMore] = useState(false);
  const [tasksNextAfterId, setTasksNextAfterId] = useState<string | null>(null);
  const [eligibilityByTaskId, setEligibilityByTaskId] = useState<Record<string, TaskEligibility>>({});
  const [rules, setRules] = useState<CareRuleSummary[]>([]);
  const [reminderPreference, setReminderPreference] = useState<ReminderPreferenceView | null>(null);
  const [telegramLinked, setTelegramLinked] = useState<boolean | null>(null);
  const [pendingOperation, setPendingOperation] = useState<PendingCareOperation | null>(() =>
    fixtureState ? null : loadPendingCareOperation(actorId, farmId, zoneId)
  );
  const [lastReceipt, setLastReceipt] = useState<OperationReceipt | null>(null);
  const [apiError, setApiError] = useState<CareApiErrorInfo | null>(null);
  const [isMutating, setIsMutating] = useState(false);
  const [fixtureMeta, setFixtureMeta] = useState<CareFixtureScenario | null>(null);
  const scopeSignature = `${String(actorId ?? 'anon')}|${farmId ?? ''}|${zoneId ?? ''}|${defaultFrom}|${defaultTo}|${fixtureState ?? ''}`;
  const [ruleDetailState, setRuleDetailState] = useState<{
    scopeSignature: string;
    forDate: string;
    loading: boolean;
    detailsById: Record<string, CareAiRuleDetailView>;
    errorsById: Record<string, CareApiErrorInfo>;
  }>({
    scopeSignature,
    forDate: defaultFrom,
    loading: false,
    detailsById: {},
    errorsById: {},
  });

  const loadGenerationRef = useRef(0);
  const scopeGenerationRef = useRef(0);
  const ruleDetailGenRef = useRef(0);
  const planDetailGenRef = useRef(0);
  const mountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);
  const ruleDetailAbortRef = useRef<AbortController | null>(null);
  const planDetailAbortRef = useRef<AbortController | null>(null);
  const mutationAbortRef = useRef<AbortController | null>(null);
  const mutatingScopeRef = useRef<string | null>(null);
  const pendingRef = useRef<PendingCareOperation | null>(pendingOperation);
  const rulesRef = useRef<CareRuleSummary[]>(rules);
  const activeRuleForDateRef = useRef<string>(defaultFrom);
  const activeReplacingPlanIdRef = useRef<string | null>(null);

  const activeScopeRef = useRef(scopeSignature);
  const activeActorRef = useRef<number | string | null | undefined>(actorId);
  const activeFarmRef = useRef<string | null>(farmId);
  const activeZoneRef = useRef<string | null>(zoneId);

  useLayoutEffect(() => {
    activeScopeRef.current = scopeSignature;
    activeActorRef.current = actorId;
    activeFarmRef.current = farmId;
    activeZoneRef.current = zoneId;
    activeRuleForDateRef.current = defaultFrom;
  }, [scopeSignature, actorId, farmId, zoneId, defaultFrom]);

  useLayoutEffect(() => {
    pendingRef.current = pendingOperation;
  }, [pendingOperation]);

  useLayoutEffect(() => {
    rulesRef.current = rules;
  }, [rules]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      scopeGenerationRef.current += 1;
      loadGenerationRef.current += 1;
      ruleDetailGenRef.current += 1;
      planDetailGenRef.current += 1;
      abortRef.current?.abort();
      ruleDetailAbortRef.current?.abort();
      planDetailAbortRef.current?.abort();
      mutationAbortRef.current?.abort();
      mutatingScopeRef.current = null;
    };
  }, []);

  // Synchronous scope/actor reset so stale responses or late continuations never bleed across actors/farms/zones
  useEffect(() => {
    scopeGenerationRef.current += 1;
    loadGenerationRef.current += 1;
    ruleDetailGenRef.current += 1;
    abortRef.current?.abort();
    ruleDetailAbortRef.current?.abort();
    mutationAbortRef.current?.abort();
    mutatingScopeRef.current = null;
    setIsMutating(false);
    setApiError(null);
    setLastReceipt(null);
    setEligibilityByTaskId({});
    setCapabilities(null);
    setContext(null);
    setPlans([]);
    setActivePlanDetail(null);
    setActiveCyclePlanDetail(null);
    setTasks([]);
    setRules([]);
    rulesRef.current = [];
    setRuleDetailState({
      scopeSignature,
      forDate: defaultFrom,
      loading: false,
      detailsById: {},
      errorsById: {},
    });
    setReminderPreference(null);
    setTelegramLinked(null);
    if (fixtureState) {
      return;
    }
    const pending = loadPendingCareOperation(actorId, farmId, zoneId);
    pendingRef.current = pending;
    setPendingOperation(pending);
  }, [actorId, farmId, zoneId, fixtureState, scopeSignature, defaultFrom]);

  const loadRuleDetailsForRules = useCallback(
    async (
      ruleSummaries: CareRuleSummary[],
      options?: { forDate?: string; loadGen?: number }
    ): Promise<void> => {
      ruleDetailAbortRef.current?.abort();
      const detailGen = ++ruleDetailGenRef.current;
      const scopeGen = scopeGenerationRef.current;
      const actorAtStart = activeActorRef.current ?? actorId;
      const farmAtStart = activeFarmRef.current ?? farmId;
      const zoneAtStart = activeZoneRef.current ?? zoneId;
      const scopeAtStart = activeScopeRef.current;
      const targetDate =
        options?.forDate && isValidIsoDate(options.forDate)
          ? options.forDate
          : defaultFrom;
      activeRuleForDateRef.current = targetDate;

      const approved = ruleSummaries.filter((r) => r.reviewState === 'APPROVED');
      if (
        fixtureState ||
        !actorAtStart ||
        !farmAtStart ||
        !zoneAtStart ||
        approved.length === 0
      ) {
        setRuleDetailState({
          scopeSignature: scopeAtStart,
          forDate: targetDate,
          loading: false,
          detailsById: {},
          errorsById: {},
        });
        return;
      }

      const detailController = new AbortController();
      ruleDetailAbortRef.current = detailController;

      const isStaleDetail = (sig?: AbortSignal) =>
        !mountedRef.current ||
        Boolean(sig?.aborted) ||
        ruleDetailGenRef.current !== detailGen ||
        scopeGenerationRef.current !== scopeGen ||
        activeScopeRef.current !== scopeAtStart ||
        activeActorRef.current !== actorAtStart ||
        activeFarmRef.current !== farmAtStart ||
        activeZoneRef.current !== zoneAtStart ||
        activeRuleForDateRef.current !== targetDate ||
        (options?.loadGen !== undefined && loadGenerationRef.current !== options.loadGen);

      setRuleDetailState({
        scopeSignature: scopeAtStart,
        forDate: targetDate,
        loading: true,
        detailsById: {},
        errorsById: {},
      });

      const settled = await Promise.allSettled(
        approved.map((item) =>
          getCareRuleDetail(
            farmAtStart,
            zoneAtStart,
            item.ruleRevisionId,
            targetDate,
            detailController.signal
          )
        )
      );

      if (isStaleDetail(detailController.signal)) return;

      const detailsById: Record<string, CareAiRuleDetailView> = {};
      const errorsById: Record<string, CareApiErrorInfo> = {};
      approved.forEach((item, idx) => {
        const result = settled[idx];
        if (result.status === 'fulfilled') {
          detailsById[item.ruleRevisionId] = result.value;
        } else {
          errorsById[item.ruleRevisionId] = parseCareApiError(result.reason);
        }
      });

      setRuleDetailState({
        scopeSignature: scopeAtStart,
        forDate: targetDate,
        loading: false,
        detailsById,
        errorsById,
      });
    },
    [actorId, farmId, zoneId, defaultFrom, fixtureState]
  );

  const retryRuleDetails = useCallback(
    async (forDateOverride?: string) => {
      await loadRuleDetailsForRules(rulesRef.current, { forDate: forDateOverride });
    },
    [loadRuleDetailsForRules]
  );

  const loadWorkspace = useCallback(async (options?: { background?: boolean }) => {
    abortRef.current?.abort();
    planDetailAbortRef.current?.abort();
    planDetailGenRef.current += 1;
    const loadGen = ++loadGenerationRef.current;
    const scopeGen = scopeGenerationRef.current;
    const scopeAtStart = scopeSignature;
    const actorAtStart = actorId;
    const farmAtStart = farmId;
    const zoneAtStart = zoneId;
    activeReplacingPlanIdRef.current = null;
    setActiveReplacingPlanId(null);
    setPlanDetailError(null);
    setIsLoadingPlanDetail(false);

    const isStaleLoad = (sig?: AbortSignal) =>
      !mountedRef.current ||
      Boolean(sig?.aborted) ||
      loadGenerationRef.current !== loadGen ||
      scopeGenerationRef.current !== scopeGen ||
      activeScopeRef.current !== scopeAtStart ||
      activeActorRef.current !== actorAtStart ||
      activeFarmRef.current !== farmAtStart ||
      activeZoneRef.current !== zoneAtStart;

    if (fixtureState && FIXTURE_CAPABLE) {
      const { buildCareFixtureScenario } = await import('../fixtures/carePlanFixture');
      if (isStaleLoad()) return;
      const fx = buildCareFixtureScenario(fixtureState);
      setFixtureMeta(fx);
      setStatus(fx.pageStatus);
      setCapabilities(fx.capabilities);
      setContext(fx.context);
      setPlans(fx.plans);
      setPlansHasMore(false);
      setPlansNextAfterId(null);
      setActivePlanDetail(fx.activePlanDetail);
      setActiveCyclePlanDetail(null);
      setTasks(fx.tasks);
      setTasksHasMore(false);
      setTasksNextAfterId(null);
      setEligibilityByTaskId(fx.eligibilityByTaskId);
      setRules(fx.rules);
      setReminderPreference(fx.reminderPreference);
      setTelegramLinked(fx.reminderPreference?.telegramLinked ?? null);
      pendingRef.current = fx.pendingOperation;
      setPendingOperation(fx.pendingOperation);
      setApiError(fx.apiError);
      return;
    }

    setFixtureMeta(null);

    if (!actorAtStart || !farmAtStart) {
      setStatus('loading');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    if (!options?.background) {
      setStatus('loading');
    }
    setApiError(null);

    try {
      const caps = await getCareCapabilities(farmAtStart, controller.signal);
      if (isStaleLoad(controller.signal)) return;
      setCapabilities(caps);
      if (!caps.enabled) {
        setStatus('feature_off');
        return;
      }

      if (!zoneAtStart) {
        setContext(null);
        setPlans([]);
        setTasks([]);
        setRules([]);
        setStatus('ready');
        return;
      }

      const ctx = await getCareZoneContext(farmAtStart, zoneAtStart, controller.signal);
      if (isStaleLoad(controller.signal)) return;
      if (ctx.farmId !== farmAtStart || ctx.zoneId !== zoneAtStart) {
        setStatus('load_error');
        return;
      }
      setContext(ctx);

      const [plansPage, tasksPage, rulesPage] = await Promise.all([
        getCarePlans(farmAtStart, zoneAtStart, '0', 20, controller.signal),
        getCareTasks(farmAtStart, zoneAtStart, defaultFrom, defaultTo, '0', 20, controller.signal),
        getCareRules(farmAtStart, zoneAtStart, '0', 20, controller.signal),
      ]);
      if (isStaleLoad(controller.signal)) return;

      const allPlanItems = [...plansPage.items];
      let nextPlanCursor = plansPage.nextAfterId;
      let morePlansAvailable = plansPage.hasMore;
      const cycleId = ctx.cycle?.id ?? null;
      let planScanCount = 0;
      while (
        cycleId &&
        morePlansAvailable &&
        nextPlanCursor &&
        planScanCount < 4 &&
        !allPlanItems.some((p) => p.state === 'ACTIVE' && p.cycle_id === cycleId)
      ) {
        const extraPlansPage = await getCarePlans(farmAtStart, zoneAtStart, nextPlanCursor, 20, controller.signal);
        if (isStaleLoad(controller.signal)) return;
        allPlanItems.push(...extraPlansPage.items);
        morePlansAvailable = extraPlansPage.hasMore;
        nextPlanCursor = extraPlansPage.nextAfterId;
        planScanCount += 1;
      }

      setPlans(allPlanItems);
      setPlansHasMore(morePlansAvailable);
      setPlansNextAfterId(nextPlanCursor);

      setTasks(tasksPage.items);
      setTasksHasMore(tasksPage.hasMore);
      setTasksNextAfterId(tasksPage.nextAfterId);

      setRules(rulesPage.items);
      rulesRef.current = rulesPage.items;
      void loadRuleDetailsForRules(rulesPage.items, { forDate: defaultFrom, loadGen });

      // Load reminder preference + telegram link independently without failing workspace
      const [prefRes, tgRes] = await Promise.allSettled([
        getCareReminderPreference(farmAtStart, zoneAtStart, controller.signal),
        getTelegramStatus(controller.signal),
      ]);
      if (isStaleLoad(controller.signal)) return;
      setReminderPreference(prefRes.status === 'fulfilled' ? prefRes.value : null);
      setTelegramLinked(tgRes.status === 'fulfilled' ? tgRes.value.status === 'ACTIVE' : null);

      const activePlanOnCycle = cycleId
        ? allPlanItems.find((p) => p.state === 'ACTIVE' && p.cycle_id === cycleId) ?? null
        : allPlanItems.find((p) => p.state === 'ACTIVE') ?? null;

      const targetPlanId =
        planIdParam ??
        allPlanItems.find((p) => p.state === 'DRAFT')?.id ??
        activePlanOnCycle?.id ??
        null;

      const [targetDetail, activeDetailRes] = await Promise.all([
        targetPlanId
          ? getCarePlanDetail(farmAtStart, targetPlanId, zoneAtStart, controller.signal)
          : Promise.resolve(null),
        activePlanOnCycle && activePlanOnCycle.id !== targetPlanId
          ? getCarePlanDetail(farmAtStart, activePlanOnCycle.id, zoneAtStart, controller.signal).catch(() => null)
          : Promise.resolve(null),
      ]);
      if (isStaleLoad(controller.signal)) return;

      setActivePlanDetail(targetDetail);
      if (activePlanOnCycle && activePlanOnCycle.id === targetPlanId) {
        setActiveCyclePlanDetail(targetDetail);
      } else {
        setActiveCyclePlanDetail(activeDetailRes);
      }

      setStatus('ready');
    } catch (err: unknown) {
      if (isStaleLoad(controller.signal)) return;
      ruleDetailAbortRef.current?.abort();
      ruleDetailGenRef.current += 1;
      const parsed = parseCareApiError(err);
      setActivePlanDetail((prev) =>
        prev ? { ...prev, prospectiveBudget: null, prospectiveBudgetParseState: 'absent' } : null
      );
      setPlanDetailError(parsed);
      setApiError(parsed);
      if (parsed.status === 401) {
        setStatus('session_expired');
      } else if (parsed.status === 403) {
        setStatus('forbidden');
      } else if (parsed.code === 'CCP_DISABLED') {
        setStatus('feature_off');
      } else {
        setStatus('load_error');
      }
    }
  }, [actorId, farmId, zoneId, planIdParam, defaultFrom, defaultTo, fixtureState, scopeSignature, loadRuleDetailsForRules]);

  useEffect(() => {
    void loadWorkspace();
    return () => {
      abortRef.current?.abort();
      mutationAbortRef.current?.abort();
    };
  }, [loadWorkspace]);

  const loadMoreTasks = useCallback(async () => {
    if (!farmId || !zoneId || !tasksNextAfterId || fixtureState) return;
    const loadGen = loadGenerationRef.current;
    const scopeGen = scopeGenerationRef.current;
    const scopeAtStart = scopeSignature;
    try {
      const next = await getCareTasks(farmId, zoneId, defaultFrom, defaultTo, tasksNextAfterId, 20, abortRef.current?.signal);
      if (loadGenerationRef.current !== loadGen || scopeGenerationRef.current !== scopeGen || activeScopeRef.current !== scopeAtStart) return;
      setTasks((prev) => [...prev, ...next.items]);
      setTasksHasMore(next.hasMore);
      setTasksNextAfterId(next.nextAfterId);
    } catch (err) {
      if (loadGenerationRef.current === loadGen && scopeGenerationRef.current === scopeGen && activeScopeRef.current === scopeAtStart) {
        setApiError(parseCareApiError(err));
      }
    }
  }, [farmId, zoneId, defaultFrom, defaultTo, tasksNextAfterId, fixtureState, scopeSignature]);

  const loadMorePlans = useCallback(async () => {
    if (!farmId || !zoneId || !plansNextAfterId || fixtureState) return;
    const loadGen = loadGenerationRef.current;
    const scopeGen = scopeGenerationRef.current;
    const scopeAtStart = scopeSignature;
    try {
      const next = await getCarePlans(farmId, zoneId, plansNextAfterId, 20, abortRef.current?.signal);
      if (loadGenerationRef.current !== loadGen || scopeGenerationRef.current !== scopeGen || activeScopeRef.current !== scopeAtStart) return;
      setPlans((prev) => [...prev, ...next.items]);
      setPlansHasMore(next.hasMore);
      setPlansNextAfterId(next.nextAfterId);
    } catch (err) {
      if (loadGenerationRef.current === loadGen && scopeGenerationRef.current === scopeGen && activeScopeRef.current === scopeAtStart) {
        setApiError(parseCareApiError(err));
      }
    }
  }, [farmId, zoneId, plansNextAfterId, fixtureState, scopeSignature]);

  const fetchPlanDetailById = useCallback(
    async (
      planId: string,
      options?: { replacingPlanId?: string | null }
    ): Promise<boolean> => {
      if (!farmId || !zoneId || fixtureState || !isValidUuid(planId.toLowerCase())) {
        return false;
      }
      const normalizedPlanId = planId.toLowerCase();
      const rawReplacing = options?.replacingPlanId ?? null;
      const normalizedReplacing =
        typeof rawReplacing === 'string' && rawReplacing.trim().length > 0
          ? rawReplacing.trim().toLowerCase()
          : null;
      if (normalizedReplacing && !isValidUuid(normalizedReplacing)) {
        return false;
      }

      planDetailAbortRef.current?.abort();
      const detailGen = ++planDetailGenRef.current;
      const controller = new AbortController();
      planDetailAbortRef.current = controller;
      activeReplacingPlanIdRef.current = normalizedReplacing;
      setActiveReplacingPlanId(normalizedReplacing);
      setPlanDetailError(null);
      setIsLoadingPlanDetail(true);
      setActivePlanDetail((prev) =>
        prev && prev.head.id.toLowerCase() === normalizedPlanId
          ? { ...prev, prospectiveBudget: null, prospectiveBudgetParseState: 'absent' }
          : prev
      );

      const loadGen = loadGenerationRef.current;
      const scopeGen = scopeGenerationRef.current;
      const actorAtStart = activeActorRef.current ?? actorId;
      const farmAtStart = activeFarmRef.current ?? farmId;
      const zoneAtStart = activeZoneRef.current ?? zoneId;
      const scopeAtStart = activeScopeRef.current;
      const isStale = () =>
        !mountedRef.current ||
        controller.signal.aborted ||
        planDetailGenRef.current !== detailGen ||
        loadGenerationRef.current !== loadGen ||
        scopeGenerationRef.current !== scopeGen ||
        activeScopeRef.current !== scopeAtStart ||
        activeActorRef.current !== actorAtStart ||
        activeFarmRef.current !== farmAtStart ||
        activeZoneRef.current !== zoneAtStart ||
        activeReplacingPlanIdRef.current !== normalizedReplacing;
      try {
        const detail = await getCarePlanDetail(
          farmAtStart,
          normalizedPlanId,
          zoneAtStart,
          controller.signal,
          normalizedReplacing
        );
        if (isStale()) return false;
        if (
          detail.head.id.toLowerCase() !== normalizedPlanId ||
          detail.head.farm_id !== farmAtStart ||
          detail.head.zone_id !== zoneAtStart
        ) {
          return false;
        }
        setActivePlanDetail(detail);
        return true;
      } catch (err) {
        if (!isStale()) {
          const parsed = parseCareApiError(err);
          setActivePlanDetail((prev) =>
            prev && prev.head.id.toLowerCase() === normalizedPlanId
              ? { ...prev, prospectiveBudget: null, prospectiveBudgetParseState: 'absent' }
              : prev
          );
          setPlanDetailError(parsed);
          setApiError(parsed);
        }
        return false;
      } finally {
        if (!isStale()) {
          setIsLoadingPlanDetail(false);
        }
      }
    },
    [actorId, farmId, zoneId, fixtureState]
  );

  const inspectEligibility = useCallback(
    async (taskId: string) => {
      if (!farmId || !zoneId) return null;
      if (fixtureState) {
        return eligibilityByTaskId[taskId] ?? null;
      }
      const loadGen = loadGenerationRef.current;
      const scopeGen = scopeGenerationRef.current;
      const scopeAtStart = scopeSignature;
      try {
        const res = await getTaskEligibility(farmId, taskId, zoneId, abortRef.current?.signal);
        if (loadGenerationRef.current !== loadGen || scopeGenerationRef.current !== scopeGen || activeScopeRef.current !== scopeAtStart) return null;
        setEligibilityByTaskId((prev) => ({ ...prev, [taskId]: res }));
        return res;
      } catch (err) {
        if (loadGenerationRef.current === loadGen && scopeGenerationRef.current === scopeGen && activeScopeRef.current === scopeAtStart) {
          setApiError(parseCareApiError(err));
        }
        return null;
      }
    },
    [farmId, zoneId, fixtureState, eligibilityByTaskId, scopeSignature]
  );

  const submitCommand = useCallback(
    async (
      kind: CareCommandKind,
      payload: Record<string, unknown>,
      summary: string
    ): Promise<CommandSubmitResult> => {
      const actorAtStart = activeActorRef.current ?? actorId;
      const farmAtStart = activeFarmRef.current ?? farmId;
      const zoneAtStart = activeZoneRef.current ?? zoneId;
      const scopeAtStart = activeScopeRef.current;

      if (!farmAtStart || !zoneAtStart || !actorAtStart) {
        return { ok: false };
      }
      if (fixtureState) {
        return {
          ok: false,
          error: {
            status: 400,
            code: 'FIXTURE_MODE',
            field: null,
            retryable: false,
            readbackRequired: false,
            message: 'Đang ở chế độ xem mẫu thiết kế tĩnh (không gửi lệnh thật).',
          },
        };
      }

      // R1: synchronous lock against same-render / concurrent double submission
      if (mutatingScopeRef.current !== null || isMutating) {
        const errInfo: CareApiErrorInfo = {
          status: 409,
          code: 'CCP_IN_FLIGHT',
          field: null,
          retryable: false,
          readbackRequired: false,
          message: 'Một thao tác khác đang được xử lý. Vui lòng chờ hoàn tất.',
        };
        return { ok: false, error: errInfo };
      }

      // R1: block minting new commands whenever an unresolved pending operation exists in this scope
      const existingPending =
        pendingRef.current ?? loadPendingCareOperation(actorAtStart, farmAtStart, zoneAtStart);
      if (existingPending) {
        pendingRef.current = existingPending;
        setPendingOperation(existingPending);
        const lockError: CareApiErrorInfo = {
          status: 409,
          code:
            existingPending.status === 'CONFLICT'
              ? 'CCP_CONFLICT_UNRESOLVED'
              : 'CCP_PENDING_RECOVERY',
          field: null,
          retryable: false,
          readbackRequired: existingPending.status !== 'CONFLICT',
          message:
            existingPending.status === 'CONFLICT'
              ? 'Hãy xử lý hoặc đóng xung đột phiên bản trước khi gửi lệnh mới.'
              : 'Đang có thao tác chưa rõ kết quả cần kiểm tra (readback) hoặc thử lại đúng mã cũ trước khi gửi lệnh mới.',
        };
        setApiError(lockError);
        return { ok: false, error: lockError, uncertain: existingPending.status !== 'CONFLICT' };
      }

      const scopeGen = scopeGenerationRef.current;
      const controller = new AbortController();
      mutatingScopeRef.current = scopeAtStart;
      mutationAbortRef.current = controller;
      setIsMutating(true);
      setApiError(null);

      const isStaleMutation = () =>
        !mountedRef.current ||
        controller.signal.aborted ||
        scopeGenerationRef.current !== scopeGen ||
        activeScopeRef.current !== scopeAtStart ||
        activeActorRef.current !== actorAtStart ||
        activeFarmRef.current !== farmAtStart ||
        activeZoneRef.current !== zoneAtStart;

      let persisted = false;
      try {
        const signed = await buildSignedCommand(kind, farmAtStart, zoneAtStart, payload);
        // R2: check staleness immediately after async signing before writing storage or dispatching POST
        if (isStaleMutation()) {
          return { ok: false };
        }

        const pending: PendingCareOperation = {
          operationId: signed.envelope.operationId,
          kind,
          farmId: farmAtStart,
          zoneId: zoneAtStart,
          canonicalCommandJson: signed.bodyJson,
          requestHash: signed.requestHash,
          createdAt: new Date().toISOString(),
          summary,
          status: 'IN_FLIGHT',
        };

        // R3: verify durable storage persistence & readback BEFORE admitting HTTP POST
        const saveResult = savePendingCareOperation(actorAtStart, pending);
        if (!saveResult.ok) {
          const storageError: CareApiErrorInfo = {
            status: null,
            code: 'CCP_RECOVERY_STORAGE_FAILED',
            field: null,
            retryable: false,
            readbackRequired: false,
            message:
              'Không thể lưu mã khôi phục thao tác vào bộ nhớ cục bộ (localStorage bị chặn hoặc đầy). Đã hủy gửi lệnh để tránh mất dấu thao tác.',
          };
          if (!isStaleMutation()) {
            setApiError(storageError);
          }
          return { ok: false, error: storageError };
        }

        persisted = true;
        pendingRef.current = pending;
        setPendingOperation(pending);

        if (isStaleMutation()) {
          return { ok: false };
        }

        const receipt = await executeCareOperationRaw(signed.bodyJson, controller.signal);
        if (isStaleMutation()) {
          return { ok: false };
        }
        if (receipt.operationId !== signed.envelope.operationId) {
          throw new Error('CCP_RECEIPT_MISMATCH');
        }

        clearPendingCareOperation(actorAtStart, farmAtStart, zoneAtStart);
        if (isStaleMutation()) {
          return { ok: false };
        }
        pendingRef.current = null;
        setPendingOperation(null);
        setLastReceipt(receipt);
        await loadWorkspace({ background: true });
        if (isStaleMutation()) {
          return { ok: false };
        }
        return { ok: true, receipt };
      } catch (err: unknown) {
        if (isStaleMutation()) {
          return { ok: false };
        }
        const parsed = parseCareApiError(err);
        setApiError(parsed);

        if (parsed.status === 401) {
          setStatus('session_expired');
          return { ok: false, error: parsed };
        }
        if (parsed.status === 403) {
          setStatus('forbidden');
          return { ok: false, error: parsed };
        }
        if (parsed.status === 409) {
          const existing = loadPendingCareOperation(actorAtStart, farmAtStart, zoneAtStart);
          if (existing) {
            const updated: PendingCareOperation = {
              ...existing,
              status: 'CONFLICT',
              lastErrorCode: parsed.code,
              lastErrorMessage: parsed.message,
              clientVersionSent:
                (payload.expectedVersion as string) ??
                (payload.expectedCycleVersion as string) ??
                (payload.expectedPlanVersion as string) ??
                (payload.expectedTaskVersion as string) ??
                null,
            };
            savePendingCareOperation(actorAtStart, updated);
            pendingRef.current = updated;
            setPendingOperation(updated);
          }
          return { ok: false, error: parsed, conflict: true };
        }
        if (parsed.status === 400 || parsed.status === 422) {
          clearPendingCareOperation(actorAtStart, farmAtStart, zoneAtStart);
          pendingRef.current = null;
          setPendingOperation(null);
          return { ok: false, error: parsed };
        }

        if (persisted) {
          const stored = loadPendingCareOperation(actorAtStart, farmAtStart, zoneAtStart);
          if (stored) {
            const uncertainOp: PendingCareOperation = {
              ...stored,
              status:
                parsed.status === 503 ? 'VALIDATION_UNAVAILABLE' : 'UNKNOWN_TIMEOUT',
              lastErrorCode: parsed.code,
              lastErrorMessage: parsed.message,
            };
            savePendingCareOperation(actorAtStart, uncertainOp);
            pendingRef.current = uncertainOp;
            setPendingOperation(uncertainOp);
          }
        }
        return { ok: false, error: parsed, uncertain: true };
      } finally {
        if (
          scopeGenerationRef.current === scopeGen &&
          activeScopeRef.current === scopeAtStart &&
          mutatingScopeRef.current === scopeAtStart
        ) {
          mutatingScopeRef.current = null;
          setIsMutating(false);
        }
      }
    },
    [actorId, farmId, zoneId, isMutating, fixtureState, loadWorkspace]
  );

  const readbackPendingOperation = useCallback(async (): Promise<boolean> => {
    const actorAtStart = activeActorRef.current ?? actorId;
    const farmAtStart = activeFarmRef.current ?? farmId;
    const zoneAtStart = activeZoneRef.current ?? zoneId;
    const scopeAtStart = activeScopeRef.current;
    const op = pendingRef.current ?? pendingOperation;

    if (!op || !farmAtStart || !zoneAtStart || !actorAtStart || mutatingScopeRef.current !== null || isMutating || fixtureState) {
      return false;
    }

    const scopeGen = scopeGenerationRef.current;
    const controller = new AbortController();
    mutatingScopeRef.current = scopeAtStart;
    mutationAbortRef.current = controller;
    setIsMutating(true);
    setApiError(null);

    const isStaleMutation = () =>
      !mountedRef.current ||
      controller.signal.aborted ||
      scopeGenerationRef.current !== scopeGen ||
      activeScopeRef.current !== scopeAtStart ||
      activeActorRef.current !== actorAtStart ||
      activeFarmRef.current !== farmAtStart ||
      activeZoneRef.current !== zoneAtStart;

    try {
      const receipt = await getCareOperationReceipt(
        farmAtStart,
        zoneAtStart,
        op.operationId,
        controller.signal
      );
      if (isStaleMutation()) return false;
      if (receipt.operationId !== op.operationId) {
        throw new Error('CCP_RECEIPT_MISMATCH');
      }
      clearPendingCareOperation(actorAtStart, farmAtStart, zoneAtStart);
      if (isStaleMutation()) return false;
      pendingRef.current = null;
      setPendingOperation(null);
      setLastReceipt(receipt);
      await loadWorkspace({ background: true });
      return !isStaleMutation();
    } catch (err: unknown) {
      if (isStaleMutation()) return false;
      const parsed = parseCareApiError(err);
      setApiError(parsed);
      if (parsed.status === 404) {
        const next: PendingCareOperation = {
          ...op,
          status: 'READBACK_NOT_FOUND',
          lastErrorCode: 'not_found',
          lastErrorMessage: parsed.message,
        };
        savePendingCareOperation(actorAtStart, next);
        pendingRef.current = next;
        setPendingOperation(next);
      }
      return false;
    } finally {
      if (
        scopeGenerationRef.current === scopeGen &&
        activeScopeRef.current === scopeAtStart &&
        mutatingScopeRef.current === scopeAtStart
      ) {
        mutatingScopeRef.current = null;
        setIsMutating(false);
      }
    }
  }, [pendingOperation, farmId, zoneId, actorId, isMutating, fixtureState, loadWorkspace]);

  const replayPendingOperation = useCallback(async (): Promise<boolean> => {
    const actorAtStart = activeActorRef.current ?? actorId;
    const farmAtStart = activeFarmRef.current ?? farmId;
    const zoneAtStart = activeZoneRef.current ?? zoneId;
    const scopeAtStart = activeScopeRef.current;
    const op = pendingRef.current ?? pendingOperation;

    if (!op || !farmAtStart || !zoneAtStart || !actorAtStart || mutatingScopeRef.current !== null || isMutating || fixtureState) {
      return false;
    }

    const scopeGen = scopeGenerationRef.current;
    const controller = new AbortController();
    mutatingScopeRef.current = scopeAtStart;
    mutationAbortRef.current = controller;
    setIsMutating(true);
    setApiError(null);

    const isStaleMutation = () =>
      controller.signal.aborted ||
      scopeGenerationRef.current !== scopeGen ||
      activeScopeRef.current !== scopeAtStart ||
      activeActorRef.current !== actorAtStart ||
      activeFarmRef.current !== farmAtStart ||
      activeZoneRef.current !== zoneAtStart;

    try {
      const receipt = await executeCareOperationRaw(op.canonicalCommandJson, controller.signal);
      if (isStaleMutation()) return false;
      if (receipt.operationId !== op.operationId) {
        throw new Error('CCP_RECEIPT_MISMATCH');
      }
      clearPendingCareOperation(actorAtStart, farmAtStart, zoneAtStart);
      if (isStaleMutation()) return false;
      pendingRef.current = null;
      setPendingOperation(null);
      setLastReceipt(receipt);
      await loadWorkspace({ background: true });
      return !isStaleMutation();
    } catch (err: unknown) {
      if (isStaleMutation()) return false;
      const parsed = parseCareApiError(err);
      setApiError(parsed);
      if (parsed.status === 400 || parsed.status === 422) {
        clearPendingCareOperation(actorAtStart, farmAtStart, zoneAtStart);
        pendingRef.current = null;
        setPendingOperation(null);
        return false;
      }
      const next: PendingCareOperation = {
        ...op,
        status:
          parsed.status === 409
            ? 'CONFLICT'
            : parsed.status === 503
            ? 'VALIDATION_UNAVAILABLE'
            : 'UNKNOWN_TIMEOUT',
        lastErrorCode: parsed.code,
        lastErrorMessage: parsed.message,
      };
      savePendingCareOperation(actorAtStart, next);
      pendingRef.current = next;
      setPendingOperation(next);
      return false;
    } finally {
      if (
        scopeGenerationRef.current === scopeGen &&
        activeScopeRef.current === scopeAtStart &&
        mutatingScopeRef.current === scopeAtStart
      ) {
        mutatingScopeRef.current = null;
        setIsMutating(false);
      }
    }
  }, [pendingOperation, farmId, zoneId, actorId, isMutating, fixtureState, loadWorkspace]);

  // R1: Only permit discarding a confirmed server-rejected CONFLICT (409); NEVER discard uncertain pending commands
  const discardPendingOperation = useCallback((): boolean => {
    const op = pendingRef.current ?? loadPendingCareOperation(actorId, farmId, zoneId);
    if (!op) return true;
    if (op.status !== 'CONFLICT') {
      return false;
    }
    clearPendingCareOperation(actorId, farmId, zoneId);
    pendingRef.current = null;
    setPendingOperation(null);
    setApiError(null);
    return true;
  }, [actorId, farmId, zoneId]);

  const scopedRuleDetailState =
    ruleDetailState.scopeSignature === scopeSignature
      ? ruleDetailState
      : {
          scopeSignature,
          forDate: defaultFrom,
          loading: false,
          detailsById: {},
          errorsById: {},
        };

  const ruleClassification: CareRuleClassification = useMemo(
    () =>
      classifyCareRules({
        summaries: rules,
        detailsById: scopedRuleDetailState.detailsById,
        detailErrorsById: scopedRuleDetailState.errorsById,
        isLoadingDetails: scopedRuleDetailState.loading,
        forDate: scopedRuleDetailState.forDate,
        isFixture: Boolean(fixtureState),
      }),
    [rules, scopedRuleDetailState, fixtureState]
  );

  return {
    status,
    capabilities,
    context,
    plans,
    plansHasMore,
    activePlanDetail,
    activeCyclePlanDetail,
    isLoadingPlanDetail,
    planDetailError,
    activeReplacingPlanId,
    tasks,
    tasksHasMore,
    eligibilityByTaskId,
    rules,
    ruleClassification,
    reminderPreference,
    telegramLinked,
    pendingOperation,
    lastReceipt,
    apiError,
    isMutating,
    fixtureMeta,
    defaultFrom,
    defaultTo,
    loadWorkspace,
    retryRuleDetails,
    loadMoreTasks,
    loadMorePlans,
    fetchPlanDetailById,
    inspectEligibility,
    submitCommand,
    readbackPendingOperation,
    replayPendingOperation,
    discardPendingOperation,
    clearApiError: () => setApiError(null),
  };
}
