import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  executeCareOperationRaw,
  getCareCapabilities,
  getCareOperationReceipt,
  getCarePlanDetail,
  getCarePlans,
  getCareReminderPreference,
  getCareRules,
  getCareTasks,
  getCareZoneContext,
  getTaskEligibility,
  parseCareApiError,
} from '../api/carePlans';
import { getTelegramStatus } from '../api/notifications';
import { buildSignedCommand } from '../utils/carePlanCanonical';
import {
  addDaysIsoDate,
  todayHoChiMinhDate,
} from '../utils/carePlanDecimal';
import {
  clearPendingCareOperation,
  loadPendingCareOperation,
  savePendingCareOperation,
} from '../utils/careRecoveryStorage';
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
import { buildCareFixtureScenario, type CareFixtureScenario } from '../fixtures/carePlanFixture';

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

export function useCarePlanWorkspace({
  actorId,
  farmId,
  zoneId,
  planIdParam,
  dateFrom: externalFrom,
  dateTo: externalTo,
  fixtureState,
}: UseCarePlanWorkspaceParams) {
  const defaultFrom = externalFrom ?? todayHoChiMinhDate();
  const defaultTo = externalTo ?? addDaysIsoDate(defaultFrom, 29);

  const [status, setStatus] = useState<CareWorkspaceStatus>('loading');
  const [capabilities, setCapabilities] = useState<CapabilitiesView | null>(null);
  const [context, setContext] = useState<CareZoneContext | null>(null);
  const [plans, setPlans] = useState<CarePlanHeadRow[]>([]);
  const [plansHasMore, setPlansHasMore] = useState(false);
  const [plansNextAfterId, setPlansNextAfterId] = useState<string | null>(null);
  const [activePlanDetail, setActivePlanDetail] = useState<CarePlanDetail | null>(null);
  const [tasks, setTasks] = useState<CareTaskRow[]>([]);
  const [tasksHasMore, setTasksHasMore] = useState(false);
  const [tasksNextAfterId, setTasksNextAfterId] = useState<string | null>(null);
  const [eligibilityByTaskId, setEligibilityByTaskId] = useState<Record<string, TaskEligibility>>({});
  const [rules, setRules] = useState<CareRuleSummary[]>([]);
  const [reminderPreference, setReminderPreference] = useState<ReminderPreferenceView | null>(null);
  const [telegramLinked, setTelegramLinked] = useState<boolean | null>(null);
  const [pendingOperation, setPendingOperation] = useState<PendingCareOperation | null>(null);
  const [lastReceipt, setLastReceipt] = useState<OperationReceipt | null>(null);
  const [apiError, setApiError] = useState<CareApiErrorInfo | null>(null);
  const [isMutating, setIsMutating] = useState(false);
  const [fixtureMeta, setFixtureMeta] = useState<CareFixtureScenario | null>(null);

  const generationRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const scopeSignature = `${String(actorId ?? 'anon')}|${farmId ?? ''}|${zoneId ?? ''}|${defaultFrom}|${defaultTo}|${fixtureState ?? ''}`;
  const activeScopeRef = useRef(scopeSignature);
  useLayoutEffect(() => {
    activeScopeRef.current = scopeSignature;
  }, [scopeSignature]);

  // Immediate synchronous reset on scope transition so stale data from previous zone/farm/actor never flashes
  useEffect(() => {
    setApiError(null);
    setLastReceipt(null);
    setEligibilityByTaskId({});
    if (fixtureState) {
      return;
    }
    const pending = loadPendingCareOperation(actorId, farmId, zoneId);
    setPendingOperation(pending);
  }, [actorId, farmId, zoneId, fixtureState]);

  const loadWorkspace = useCallback(async () => {
    abortRef.current?.abort();
    const gen = ++generationRef.current;
    const scopeAtStart = scopeSignature;

    if (fixtureState) {
      const fx = buildCareFixtureScenario(fixtureState);
      setFixtureMeta(fx);
      setStatus(fx.pageStatus);
      setCapabilities(fx.capabilities);
      setContext(fx.context);
      setPlans(fx.plans);
      setPlansHasMore(false);
      setPlansNextAfterId(null);
      setActivePlanDetail(fx.activePlanDetail);
      setTasks(fx.tasks);
      setTasksHasMore(false);
      setTasksNextAfterId(null);
      setEligibilityByTaskId(fx.eligibilityByTaskId);
      setRules(fx.rules);
      setReminderPreference(fx.reminderPreference);
      setTelegramLinked(fx.reminderPreference?.telegramLinked ?? null);
      setPendingOperation(fx.pendingOperation);
      setApiError(fx.apiError);
      return;
    }

    setFixtureMeta(null);

    if (!actorId || !farmId) {
      setStatus('loading');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setStatus('loading');
    setApiError(null);

    try {
      const caps = await getCareCapabilities(farmId, controller.signal);
      if (gen !== generationRef.current || activeScopeRef.current !== scopeAtStart) return;
      setCapabilities(caps);
      if (!caps.enabled) {
        setStatus('feature_off');
        return;
      }

      if (!zoneId) {
        setContext(null);
        setPlans([]);
        setTasks([]);
        setRules([]);
        setStatus('ready');
        return;
      }

      const ctx = await getCareZoneContext(farmId, zoneId, controller.signal);
      if (gen !== generationRef.current || activeScopeRef.current !== scopeAtStart) return;
      setContext(ctx);

      const [plansPage, tasksPage, rulesPage] = await Promise.all([
        getCarePlans(farmId, zoneId, '0', 20, controller.signal),
        getCareTasks(farmId, zoneId, defaultFrom, defaultTo, '0', 20, controller.signal),
        getCareRules(farmId, zoneId, '0', 20, controller.signal),
      ]);
      if (gen !== generationRef.current || activeScopeRef.current !== scopeAtStart) return;

      setPlans(plansPage.items);
      setPlansHasMore(plansPage.hasMore);
      setPlansNextAfterId(plansPage.nextAfterId);

      setTasks(tasksPage.items);
      setTasksHasMore(tasksPage.hasMore);
      setTasksNextAfterId(tasksPage.nextAfterId);

      setRules(rulesPage.items);

      // Load reminder preference + telegram link independently without failing workspace
      getCareReminderPreference(farmId, zoneId, controller.signal)
        .then((pref) => {
          if (gen === generationRef.current && activeScopeRef.current === scopeAtStart) {
            setReminderPreference(pref);
          }
        })
        .catch(() => {
          if (gen === generationRef.current && activeScopeRef.current === scopeAtStart) {
            setReminderPreference(null);
          }
        });

      getTelegramStatus(controller.signal)
        .then((tg) => {
          if (gen === generationRef.current && activeScopeRef.current === scopeAtStart) {
            setTelegramLinked(tg.status === 'ACTIVE');
          }
        })
        .catch(() => {
          if (gen === generationRef.current && activeScopeRef.current === scopeAtStart) {
            setTelegramLinked(null);
          }
        });

      const targetPlanId =
        planIdParam ??
        plansPage.items.find((p) => p.state === 'DRAFT')?.id ??
        plansPage.items.find((p) => p.state === 'ACTIVE')?.id ??
        null;

      if (targetPlanId) {
        const detail = await getCarePlanDetail(farmId, targetPlanId, zoneId, controller.signal);
        if (gen !== generationRef.current || activeScopeRef.current !== scopeAtStart) return;
        setActivePlanDetail(detail);
      } else {
        setActivePlanDetail(null);
      }

      setStatus('ready');
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      if (gen !== generationRef.current || activeScopeRef.current !== scopeAtStart) return;
      const parsed = parseCareApiError(err);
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
  }, [actorId, farmId, zoneId, planIdParam, defaultFrom, defaultTo, fixtureState, scopeSignature]);

  useEffect(() => {
    void loadWorkspace();
    return () => abortRef.current?.abort();
  }, [loadWorkspace]);

  const loadMoreTasks = useCallback(async () => {
    if (!farmId || !zoneId || !tasksNextAfterId || fixtureState) return;
    const gen = generationRef.current;
    const scopeAtStart = scopeSignature;
    try {
      const next = await getCareTasks(farmId, zoneId, defaultFrom, defaultTo, tasksNextAfterId, 20);
      if (gen !== generationRef.current || activeScopeRef.current !== scopeAtStart) return;
      setTasks((prev) => [...prev, ...next.items]);
      setTasksHasMore(next.hasMore);
      setTasksNextAfterId(next.nextAfterId);
    } catch (err) {
      if (gen === generationRef.current) setApiError(parseCareApiError(err));
    }
  }, [farmId, zoneId, defaultFrom, defaultTo, tasksNextAfterId, fixtureState, scopeSignature]);

  const loadMorePlans = useCallback(async () => {
    if (!farmId || !zoneId || !plansNextAfterId || fixtureState) return;
    const gen = generationRef.current;
    const scopeAtStart = scopeSignature;
    try {
      const next = await getCarePlans(farmId, zoneId, plansNextAfterId, 20);
      if (gen !== generationRef.current || activeScopeRef.current !== scopeAtStart) return;
      setPlans((prev) => [...prev, ...next.items]);
      setPlansHasMore(next.hasMore);
      setPlansNextAfterId(next.nextAfterId);
    } catch (err) {
      if (gen === generationRef.current) setApiError(parseCareApiError(err));
    }
  }, [farmId, zoneId, plansNextAfterId, fixtureState, scopeSignature]);

  const fetchPlanDetailById = useCallback(
    async (planId: string) => {
      if (!farmId || !zoneId || fixtureState) return;
      const gen = generationRef.current;
      const scopeAtStart = scopeSignature;
      try {
        const detail = await getCarePlanDetail(farmId, planId, zoneId);
        if (gen !== generationRef.current || activeScopeRef.current !== scopeAtStart) return;
        setActivePlanDetail(detail);
      } catch (err) {
        if (gen === generationRef.current) setApiError(parseCareApiError(err));
      }
    },
    [farmId, zoneId, fixtureState, scopeSignature]
  );

  const inspectEligibility = useCallback(
    async (taskId: string) => {
      if (!farmId || !zoneId) return null;
      if (fixtureState) {
        return eligibilityByTaskId[taskId] ?? null;
      }
      const gen = generationRef.current;
      const scopeAtStart = scopeSignature;
      try {
        const res = await getTaskEligibility(farmId, taskId, zoneId);
        if (gen !== generationRef.current || activeScopeRef.current !== scopeAtStart) return null;
        setEligibilityByTaskId((prev) => ({ ...prev, [taskId]: res }));
        return res;
      } catch (err) {
        if (gen === generationRef.current) setApiError(parseCareApiError(err));
        return null;
      }
    },
    [farmId, zoneId, fixtureState, eligibilityByTaskId, scopeSignature]
  );

  const submitCommand = useCallback(
    async (
      kind: CareCommandKind,
      payload: Record<string, unknown>,
      summary: string,
      existingOpId?: string
    ): Promise<CommandSubmitResult> => {
      if (!farmId || !zoneId || !actorId || isMutating) {
        return { ok: false };
      }
      if (fixtureState) {
        // Explicit fixture preview does not execute live API calls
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

      const gen = generationRef.current;
      const scopeAtStart = scopeSignature;
      setIsMutating(true);
      setApiError(null);

      try {
        const signed = await buildSignedCommand(kind, farmId, zoneId, payload, existingOpId);
        const pending: PendingCareOperation = {
          operationId: signed.envelope.operationId,
          kind,
          farmId,
          zoneId,
          canonicalCommandJson: signed.bodyJson,
          requestHash: signed.requestHash,
          createdAt: new Date().toISOString(),
          summary,
          status: 'IN_FLIGHT',
        };
        savePendingCareOperation(actorId, pending);
        setPendingOperation(pending);

        const receipt = await executeCareOperationRaw(signed.bodyJson);
        if (gen !== generationRef.current || activeScopeRef.current !== scopeAtStart) {
          return { ok: false };
        }
        clearPendingCareOperation(actorId, farmId, zoneId);
        setPendingOperation(null);
        setLastReceipt(receipt);
        await loadWorkspace();
        return { ok: true, receipt };
      } catch (err: unknown) {
        if (gen !== generationRef.current || activeScopeRef.current !== scopeAtStart) {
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
          const existingPending = loadPendingCareOperation(actorId, farmId, zoneId);
          if (existingPending) {
            const updated: PendingCareOperation = {
              ...existingPending,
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
            savePendingCareOperation(actorId, updated);
            setPendingOperation(updated);
          }
          return { ok: false, error: parsed, conflict: true };
        }
        if (parsed.status === 400 || parsed.status === 422) {
          clearPendingCareOperation(actorId, farmId, zoneId);
          setPendingOperation(null);
          return { ok: false, error: parsed };
        }

        // Network timeout / 503 / uncertain outcome -> keep EXACT operationId & payload in scoped storage!
        const stored = loadPendingCareOperation(actorId, farmId, zoneId);
        if (stored) {
          const uncertainOp: PendingCareOperation = {
            ...stored,
            status:
              parsed.status === 503 ? 'VALIDATION_UNAVAILABLE' : 'UNKNOWN_TIMEOUT',
            lastErrorCode: parsed.code,
            lastErrorMessage: parsed.message,
          };
          savePendingCareOperation(actorId, uncertainOp);
          setPendingOperation(uncertainOp);
        }
        return { ok: false, error: parsed, uncertain: true };
      } finally {
        setIsMutating(false);
      }
    },
    [actorId, farmId, zoneId, isMutating, fixtureState, scopeSignature, loadWorkspace]
  );

  const readbackPendingOperation = useCallback(async (): Promise<boolean> => {
    if (!pendingOperation || !farmId || !zoneId || !actorId || isMutating || fixtureState) return false;
    setIsMutating(true);
    setApiError(null);
    const op = pendingOperation;
    try {
      const receipt = await getCareOperationReceipt(farmId, zoneId, op.operationId);
      clearPendingCareOperation(actorId, farmId, zoneId);
      setPendingOperation(null);
      setLastReceipt(receipt);
      await loadWorkspace();
      return true;
    } catch (err: unknown) {
      const parsed = parseCareApiError(err);
      setApiError(parsed);
      if (parsed.status === 404) {
        const next: PendingCareOperation = {
          ...op,
          status: 'READBACK_NOT_FOUND',
          lastErrorCode: 'not_found',
          lastErrorMessage: parsed.message,
        };
        savePendingCareOperation(actorId, next);
        setPendingOperation(next);
      }
      return false;
    } finally {
      setIsMutating(false);
    }
  }, [pendingOperation, farmId, zoneId, actorId, isMutating, fixtureState, loadWorkspace]);

  const replayPendingOperation = useCallback(async (): Promise<boolean> => {
    if (!pendingOperation || !farmId || !zoneId || !actorId || isMutating || fixtureState) return false;
    setIsMutating(true);
    setApiError(null);
    const op = pendingOperation;
    try {
      const receipt = await executeCareOperationRaw(op.canonicalCommandJson);
      clearPendingCareOperation(actorId, farmId, zoneId);
      setPendingOperation(null);
      setLastReceipt(receipt);
      await loadWorkspace();
      return true;
    } catch (err: unknown) {
      const parsed = parseCareApiError(err);
      setApiError(parsed);
      const next: PendingCareOperation = {
        ...op,
        status: parsed.status === 409 ? 'CONFLICT' : parsed.status === 503 ? 'VALIDATION_UNAVAILABLE' : 'UNKNOWN_TIMEOUT',
        lastErrorCode: parsed.code,
        lastErrorMessage: parsed.message,
      };
      savePendingCareOperation(actorId, next);
      setPendingOperation(next);
      return false;
    } finally {
      setIsMutating(false);
    }
  }, [pendingOperation, farmId, zoneId, actorId, isMutating, fixtureState, loadWorkspace]);

  const discardPendingOperation = useCallback(() => {
    clearPendingCareOperation(actorId, farmId, zoneId);
    setPendingOperation(null);
    setApiError(null);
  }, [actorId, farmId, zoneId]);

  return {
    status,
    capabilities,
    context,
    plans,
    plansHasMore,
    activePlanDetail,
    tasks,
    tasksHasMore,
    eligibilityByTaskId,
    rules,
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
