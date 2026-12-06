import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './useAuth';
import { useToast } from './useToast';
import { getFarms } from '../api/farms';
import { getZones } from '../api/zones';
import {
  confirmTelegramLinkIntent,
  createTelegramLinkIntent,
  disconnectTelegram,
  drainAllSubscriptions,
  getTelegramLinkIntent,
  getTelegramStatus,
  putZoneSubscription,
} from '../api/notifications';
import type { Farm } from '../types/farm';
import type { Zone } from '../types/zone';
import type {
  DisconnectPhase,
  IntentState,
  LinkFlowPhase,
  SubscriptionView,
  TelegramState,
  ZoneSubscriptionRowModel,
} from '../types/notification';
import {
  classifyNotificationError,
  clearNotificationIntentStorageForActor,
  loadPendingIntentId,
  savePendingIntentId,
  toSafePositiveDecimalId,
} from '../utils/notificationValidation';
import { t } from '../i18n';

export type NotificationPageStatus =
  | 'loading'
  | 'ready'
  | 'error'
  | 'disabled'
  | 'not_ready'
  | 'forbidden';

export interface NotificationFarmOption {
  farmId: string;
  name: string;
}

interface BootstrapOptions {
  fromPhase?: LinkFlowPhase | null;
}

interface HydrateContext {
  fromPhase: LinkFlowPhase | null;
  intentMissingStatus: 'expired' | 'not_found' | null;
}

const INITIAL_VISIBLE_ZONES = 20;
const VISIBLE_ZONES_STEP = 20;
const BASE_POLL_MS = 2500;
const MAX_POLL_BACKOFF_MS = 15000;
const MAX_POLL_CONSECUTIVE_ERRORS = 6;

export function useNotificationSettings() {
  const { user, logout } = useAuth();
  const { showSuccess, showError } = useToast();

  const actorId = useMemo(() => toSafePositiveDecimalId(user?.id), [user?.id]);
  const ownerFixedFarmId = useMemo(
    () => (user?.role === 'OWNER' ? toSafePositiveDecimalId(user?.farmId) : null),
    [user?.role, user?.farmId]
  );

  const [pageStatus, setPageStatus] = useState<NotificationPageStatus>('loading');
  const [pageErrorText, setPageErrorText] = useState<string | null>(null);
  const [telegram, setTelegram] = useState<TelegramState | null>(null);

  const [linkPhase, setLinkPhase] = useState<LinkFlowPhase>('idle');
  const [linkErrorText, setLinkErrorText] = useState<string | null>(null);
  const [intentState, setIntentState] = useState<IntentState | null>(null);
  /** Security invariant: deepLink exists ONLY in memory, never in storage/URL/logs. */
  const [transientDeepLink, setTransientDeepLink] = useState<string | null>(null);
  const [pollPausedError, setPollPausedError] = useState(false);

  const [disconnectPhase, setDisconnectPhase] = useState<DisconnectPhase>('idle');
  const [disconnectErrorText, setDisconnectErrorText] = useState<string | null>(null);
  const [disconnectReadbackPending, setDisconnectReadbackPending] = useState(false);

  const [farms, setFarms] = useState<NotificationFarmOption[]>([]);
  const [selectedFarmId, setSelectedFarmId] = useState<string | null>(null);
  const [pendingFarmSwitchId, setPendingFarmSwitchId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_ZONES);

  const [rows, setRows] = useState<ZoneSubscriptionRowModel[]>([]);
  const [subscriptionsLoading, setSubscriptionsLoading] = useState(false);
  const [subscriptionsErrorText, setSubscriptionsErrorText] = useState<string | null>(null);
  const [focusedZoneId, setFocusedZoneId] = useState<string | null>(null);
  const [focusedZoneErrorText, setFocusedZoneErrorText] = useState<string | null>(null);
  const [readingBackZoneId, setReadingBackZoneId] = useState<string | null>(null);

  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);
  const [botGuideOpen, setBotGuideOpen] = useState(false);

  const generationRef = useRef(0);
  const scopeGenRef = useRef(0);
  const linkOpGenRef = useRef(0);
  const pollGenRef = useRef(0);
  const actorIdRef = useRef<string | null>(actorId);
  const abortRef = useRef<AbortController | null>(null);
  const scopeAbortRef = useRef<AbortController | null>(null);
  const pollAbortRef = useRef<AbortController | null>(null);
  const inFlightZonesRef = useRef<Set<string>>(new Set());
  const inFlightReadbackZonesRef = useRef<Set<string>>(new Set());
  const linkWriteInFlightRef = useRef(false);
  const disconnectInFlightRef = useRef(false);
  const pollTimerRef = useRef<number | null>(null);
  const pollErrorsRef = useRef(0);
  const catalogZonesRef = useRef<Zone[]>([]);
  const farmsRef = useRef<NotificationFarmOption[]>([]);

  const telegramRef = useRef<TelegramState | null>(telegram);
  const linkPhaseRef = useRef<LinkFlowPhase>(linkPhase);
  const intentStateRef = useRef<IntentState | null>(intentState);
  const transientDeepLinkRef = useRef<{ intentId: string; deepLink: string } | null>(null);
  const disconnectPhaseRef = useRef<DisconnectPhase>(disconnectPhase);
  const rowsRef = useRef<ZoneSubscriptionRowModel[]>(rows);
  const selectedFarmIdRef = useRef<string | null>(selectedFarmId);
  const focusedZoneIdRef = useRef<string | null>(focusedZoneId);

  useEffect(() => {
    actorIdRef.current = actorId;
  }, [actorId]);

  const setTelegramSync = useCallback((next: TelegramState | null) => {
    telegramRef.current = next;
    setTelegram(next);
  }, []);

  const setLinkPhaseSync = useCallback((next: LinkFlowPhase) => {
    linkPhaseRef.current = next;
    setLinkPhase(next);
  }, []);

  const setIntentStateSync = useCallback((next: IntentState | null) => {
    intentStateRef.current = next;
    setIntentState(next);
  }, []);

  const setTransientDeepLinkSync = useCallback((intentId: string | null, deepLink: string | null) => {
    transientDeepLinkRef.current = intentId && deepLink ? { intentId, deepLink } : null;
    setTransientDeepLink(deepLink);
  }, []);

  const setDisconnectPhaseSync = useCallback((next: DisconnectPhase) => {
    disconnectPhaseRef.current = next;
    setDisconnectPhase(next);
  }, []);

  const setSelectedFarmIdSync = useCallback((next: string | null) => {
    selectedFarmIdRef.current = next;
    setSelectedFarmId(next);
  }, []);

  const setFocusedZoneIdSync = useCallback((next: string | null) => {
    focusedZoneIdRef.current = next;
    setFocusedZoneId(next);
  }, []);

  const updateRowsSync = useCallback(
    (updater: ZoneSubscriptionRowModel[] | ((prev: ZoneSubscriptionRowModel[]) => ZoneSubscriptionRowModel[])) => {
      if (typeof updater === 'function') {
        setRows(prev => {
          const next = updater(prev);
          rowsRef.current = next;
          return next;
        });
      } else {
        rowsRef.current = updater;
        setRows(updater);
      }
    },
    []
  );

  const stopPolling = useCallback(() => {
    pollGenRef.current += 1;
    pollAbortRef.current?.abort();
    pollAbortRef.current = null;
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    pollErrorsRef.current = 0;
  }, []);

  const isCurrentRun = useCallback((gen: number, expectedActor: string | null) => {
    return generationRef.current === gen && actorIdRef.current === expectedActor;
  }, []);

  const buildRowsForScope = useCallback(
    (
      zonesCatalog: Zone[],
      farmOptions: NotificationFarmOption[],
      targetFarmId: string | null,
      subMap: Map<string, SubscriptionView>
    ): { rows: ZoneSubscriptionRowModel[]; unsafeDetected: boolean } => {
      const farmNameMap = new Map<string, string>();
      for (const f of farmOptions) {
        farmNameMap.set(f.farmId, f.name);
      }

      const built: ZoneSubscriptionRowModel[] = [];
      for (const z of zonesCatalog) {
        const zId = toSafePositiveDecimalId(z.id);
        const zFarmId = toSafePositiveDecimalId(z.farmId);
        if (!zId || !zFarmId) {
          return { rows: [], unsafeDetected: true };
        }
        if (targetFarmId !== null && zFarmId !== targetFarmId) {
          continue;
        }
        const sub = subMap.get(zId);
        const hard = sub ? sub.hardAlerts : false;
        const ai = sub ? sub.agenticAlerts : false;
        const version = sub ? sub.version : '0';

        built.push({
          zoneId: zId,
          zoneCode: z.code,
          zoneName: z.name?.trim() || z.code,
          growthStage: z.growthStage ?? null,
          farmId: zFarmId,
          farmName: z.farmName ?? farmNameMap.get(zFarmId) ?? null,
          savedHardAlerts: hard,
          savedAgenticAlerts: ai,
          draftHardAlerts: hard,
          draftAgenticAlerts: ai,
          version,
          syncStatus: 'saved',
          submittedDraft: null,
          previousSaved: null,
        });
      }
      built.sort((a, b) => a.zoneName.localeCompare(b.zoneName));
      return { rows: built, unsafeDetected: false };
    },
    []
  );

  const handleFatalApiError = useCallback(
    (error: unknown, fallbackMessage: string, gen: number, expectedActor: string | null): boolean => {
      if (!isCurrentRun(gen, expectedActor)) return true;
      const classified = classifyNotificationError(error);
      if (classified.kind === 'canceled') return true;

      if (classified.kind === 'unauthorized') {
        stopPolling();
        setTransientDeepLinkSync(null, null);
        clearNotificationIntentStorageForActor(expectedActor);
        void logout();
        return true;
      }
      if (classified.kind === 'disabled') {
        stopPolling();
        setTransientDeepLinkSync(null, null);
        setPageStatus('disabled');
        return true;
      }
      if (classified.kind === 'not_ready') {
        stopPolling();
        setTransientDeepLinkSync(null, null);
        setPageStatus('not_ready');
        return true;
      }
      if (classified.kind === 'forbidden') {
        stopPolling();
        setTransientDeepLinkSync(null, null);
        setPageStatus('forbidden');
        return true;
      }
      setPageErrorText(fallbackMessage);
      setPageStatus('error');
      return false;
    },
    [isCurrentRun, logout, setTransientDeepLinkSync, stopPolling]
  );

  const hydrateIntentFromState = useCallback(
    (
      tg: TelegramState,
      loadedIntent: IntentState | null,
      ctx: HydrateContext,
      currentActor: string | null
    ) => {
      if (loadedIntent) {
        if (loadedIntent.status === 'CONFIRMED') {
          clearNotificationIntentStorageForActor(currentActor);
          setTransientDeepLinkSync(null, null);
          setIntentStateSync(null);
          setLinkPhaseSync('idle');
          if (ctx.fromPhase === 'confirm-unknown') {
            showSuccess(t('Đã liên kết Telegram thành công.'));
          }
          return;
        }

        if (loadedIntent.status === 'EXPIRED' || loadedIntent.status === 'REVOKED') {
          clearNotificationIntentStorageForActor(currentActor);
          setTransientDeepLinkSync(null, null);
          setIntentStateSync(null);
          if (tg.status === 'PENDING') {
            setLinkPhaseSync('lost-link');
          } else if (tg.status === 'UNLINKED') {
            if (loadedIntent.status === 'REVOKED' && ctx.fromPhase === 'confirm-unknown') {
              setLinkPhaseSync('link-conflict');
            } else if (
              loadedIntent.status === 'EXPIRED' ||
              ctx.fromPhase === 'confirm-unknown' ||
              ctx.fromPhase === 'issued' ||
              ctx.fromPhase === 'candidate' ||
              ctx.fromPhase === 'lost-link' ||
              ctx.fromPhase === 'expired'
            ) {
              setLinkPhaseSync('expired');
            } else {
              setLinkPhaseSync('idle');
            }
          } else {
            // Existing binding (ACTIVE / BLOCKED / RELINK_REQUIRED)
            if (ctx.fromPhase === 'confirm-unknown') {
              setLinkPhaseSync(loadedIntent.status === 'EXPIRED' ? 'expired' : 'link-conflict');
            } else {
              setLinkPhaseSync('idle');
            }
          }
          return;
        }

        // ISSUED or CANDIDATE: validate binding generation matches current server binding
        if (loadedIntent.expectedBindingVersion !== tg.bindingVersion) {
          clearNotificationIntentStorageForActor(currentActor);
          setTransientDeepLinkSync(null, null);
          setIntentStateSync(null);
          if (ctx.fromPhase === 'confirm-unknown') {
            setLinkPhaseSync('link-conflict');
          } else if (tg.status === 'PENDING') {
            setLinkPhaseSync('lost-link');
          } else {
            setLinkPhaseSync('idle');
          }
          return;
        }

        setIntentStateSync(loadedIntent);
        if (loadedIntent.status === 'CANDIDATE') {
          setTransientDeepLinkSync(null, null);
          setLinkPhaseSync('candidate');
        } else {
          const matchingDeepLink =
            transientDeepLinkRef.current?.intentId === loadedIntent.intentId
              ? transientDeepLinkRef.current.deepLink
              : null;
          if (!matchingDeepLink) {
            setTransientDeepLinkSync(null, null);
          }
          setLinkPhaseSync(matchingDeepLink ? 'issued' : 'lost-link');
        }
        return;
      }

      // No loaded intent
      setIntentStateSync(null);
      setTransientDeepLinkSync(null, null);
      if (tg.status === 'PENDING') {
        setLinkPhaseSync('lost-link');
        return;
      }
      if (tg.status === 'UNLINKED') {
        if (ctx.intentMissingStatus === 'expired') {
          setLinkPhaseSync('expired');
        } else if (ctx.fromPhase === 'expired' || ctx.fromPhase === 'link-conflict') {
          setLinkPhaseSync(ctx.fromPhase);
        } else {
          setLinkPhaseSync('idle');
        }
        return;
      }
      if (ctx.fromPhase === 'confirm-unknown' && ctx.intentMissingStatus === 'expired') {
        setLinkPhaseSync('expired');
      } else {
        setLinkPhaseSync('idle');
      }
    },
    [setIntentStateSync, setLinkPhaseSync, setTransientDeepLinkSync, showSuccess]
  );

  const loadScopeSubscriptions = useCallback(
    async (targetFarmId: string | null, gen: number, expectedActor: string | null, scopeGen: number) => {
      scopeAbortRef.current?.abort();
      const controller = new AbortController();
      scopeAbortRef.current = controller;

      setSubscriptionsLoading(true);
      setSubscriptionsErrorText(null);
      setVisibleCount(INITIAL_VISIBLE_ZONES);

      try {
        const subMap = await drainAllSubscriptions(targetFarmId, controller.signal);
        if (!isCurrentRun(gen, expectedActor) || scopeGenRef.current !== scopeGen) return;

        const { rows: nextRows, unsafeDetected } = buildRowsForScope(
          catalogZonesRef.current,
          farmsRef.current,
          targetFarmId,
          subMap
        );
        if (unsafeDetected) {
          setSubscriptionsErrorText(t('Dữ liệu khu vực hoặc vườn không hợp lệ. Vui lòng tải lại trang.'));
          updateRowsSync([]);
          return;
        }
        updateRowsSync(nextRows);
      } catch (error) {
        if (!isCurrentRun(gen, expectedActor) || scopeGenRef.current !== scopeGen) return;
        const classified = classifyNotificationError(error);
        if (classified.kind === 'canceled') return;
        if (classified.kind === 'unauthorized') {
          stopPolling();
          clearNotificationIntentStorageForActor(expectedActor);
          void logout();
          return;
        }
        if (classified.kind === 'disabled') {
          stopPolling();
          setPageStatus('disabled');
          return;
        }
        if (classified.kind === 'not_ready') {
          stopPolling();
          setPageStatus('not_ready');
          return;
        }
        if (classified.kind === 'forbidden') {
          setPermissionNotice(t('Quyền truy cập khu vực hoặc vườn đã thay đổi. Đang tải lại danh sách.'));
          updateRowsSync([]);
          return;
        }
        // Fail closed on incomplete cursor drain: do NOT populate saved=false defaults!
        setSubscriptionsErrorText(t('Chưa tải hết danh sách khu vực. Vui lòng thử lại để xác nhận lựa chọn hiện tại.'));
      } finally {
        if (isCurrentRun(gen, expectedActor) && scopeGenRef.current === scopeGen) {
          setSubscriptionsLoading(false);
        }
      }
    },
    [buildRowsForScope, isCurrentRun, logout, stopPolling, updateRowsSync]
  );

  const bootstrap = useCallback(
    async (preferredFarmId?: string | null, options?: BootstrapOptions) => {
      if (!user) return;
      if (user.role === 'EXPERT') {
        setPageStatus('forbidden');
        return;
      }

      const fromPhase = options?.fromPhase ?? null;

      stopPolling();
      abortRef.current?.abort();
      scopeAbortRef.current?.abort();
      inFlightZonesRef.current.clear();
      inFlightReadbackZonesRef.current.clear();

      const controller = new AbortController();
      abortRef.current = controller;
      const gen = ++generationRef.current;
      const scopeGen = ++scopeGenRef.current;
      const linkGen = ++linkOpGenRef.current;
      const currentActor = actorIdRef.current;

      setPageStatus('loading');
      setPageErrorText(null);
      setSubscriptionsErrorText(null);
      setFocusedZoneIdSync(null);
      setFocusedZoneErrorText(null);
      setReadingBackZoneId(null);
      setLinkErrorText(null);
      setDisconnectErrorText(null);
      setPollPausedError(false);

      if (!currentActor) {
        setPageErrorText(t('Không xác định được tài khoản hợp lệ.'));
        setPageStatus('error');
        return;
      }

      try {
        const [tgState, rawFarms, rawZones] = await Promise.all([
          getTelegramStatus(controller.signal),
          user.role === 'ADMIN' ? getFarms(controller.signal) : Promise.resolve([] as Farm[]),
          getZones(),
        ]);
        if (!isCurrentRun(gen, currentActor) || linkOpGenRef.current !== linkGen) return;

        // Validate numeric IDs strictly (fail closed on unsafe > MAX_SAFE_INTEGER / > BIGINT)
        const mappedFarms: NotificationFarmOption[] = [];
        for (const f of rawFarms) {
          const safeId = toSafePositiveDecimalId(f.id);
          if (!safeId) {
            setPageErrorText(t('Dữ liệu vườn không hợp lệ. Vui lòng liên hệ quản trị viên.'));
            setPageStatus('error');
            return;
          }
          mappedFarms.push({ farmId: safeId, name: f.name });
        }
        for (const z of rawZones) {
          if (!toSafePositiveDecimalId(z.id) || !toSafePositiveDecimalId(z.farmId)) {
            setPageErrorText(t('Dữ liệu khu vực không hợp lệ. Vui lòng liên hệ quản trị viên.'));
            setPageStatus('error');
            return;
          }
        }

        catalogZonesRef.current = rawZones;

        let activeFarmId: string | null = null;
        if (user.role === 'OWNER') {
          activeFarmId = ownerFixedFarmId;
          const fixedZone = rawZones.find(z => toSafePositiveDecimalId(z.farmId) === activeFarmId);
          farmsRef.current = activeFarmId
            ? [{ farmId: activeFarmId, name: fixedZone?.farmName ?? t('Vườn của bạn') }]
            : [];
        } else {
          farmsRef.current = mappedFarms;
          const candidateId = preferredFarmId ?? selectedFarmIdRef.current;
          if (candidateId && mappedFarms.some(f => f.farmId === candidateId)) {
            activeFarmId = candidateId;
          } else {
            activeFarmId = mappedFarms[0]?.farmId ?? null;
          }
        }
        setFarms(farmsRef.current);
        setSelectedFarmIdSync(activeFarmId);

        // Hydrate stored actor-owned intent independently of binding status (supports ACTIVE/BLOCKED replacement).
        const storedIntentId = loadPendingIntentId(currentActor);
        let loadedIntent: IntentState | null = null;
        let intentMissingStatus: 'expired' | 'not_found' | null = null;

        if (storedIntentId) {
          try {
            loadedIntent = await getTelegramLinkIntent(storedIntentId, controller.signal);
          } catch (intentErr) {
            if (!isCurrentRun(gen, currentActor) || linkOpGenRef.current !== linkGen) return;
            const classifiedIntent = classifyNotificationError(intentErr);
            if (classifiedIntent.kind === 'canceled') return;
            if (classifiedIntent.kind === 'unauthorized') {
              clearNotificationIntentStorageForActor(currentActor);
              void logout();
              return;
            }
            if (classifiedIntent.kind === 'disabled') {
              setPageStatus('disabled');
              return;
            }
            if (classifiedIntent.kind === 'not_ready') {
              setPageStatus('not_ready');
              return;
            }
            if (classifiedIntent.kind === 'forbidden') {
              setPageStatus('forbidden');
              return;
            }
            if (
              classifiedIntent.kind === 'gone' ||
              classifiedIntent.kind === 'link_expired' ||
              classifiedIntent.kind === 'not_found'
            ) {
              clearNotificationIntentStorageForActor(currentActor);
              setTransientDeepLinkSync(null, null);
              loadedIntent = null;
              intentMissingStatus = classifiedIntent.kind === 'not_found' ? 'not_found' : 'expired';
            } else {
              // Transient read failure on stored intent: keep storedIntentId intact and fail safely without discarding intent
              setTelegramSync(tgState);
              if (fromPhase === 'confirm-unknown') {
                setLinkPhaseSync('confirm-unknown');
                setLinkErrorText(t('Chưa tải được trạng thái mới từ hệ thống. Vui lòng thử lại.'));
                setPageStatus('ready');
              } else {
                setPageErrorText(
                  t('Dịch vụ tạm thời chưa phản hồi. Chưa thể xác định trạng thái liên kết hoặc lựa chọn khu vực.')
                );
                setPageStatus('error');
              }
              return;
            }
          }
        }
        if (!isCurrentRun(gen, currentActor) || linkOpGenRef.current !== linkGen) return;

        setTelegramSync(tgState);
        hydrateIntentFromState(tgState, loadedIntent, { fromPhase, intentMissingStatus }, currentActor);

        if (
          activeFarmId !== null &&
          (tgState.status === 'ACTIVE' || tgState.status === 'BLOCKED' || tgState.status === 'RELINK_REQUIRED')
        ) {
          setSubscriptionsLoading(true);
          try {
            const subMap = await drainAllSubscriptions(activeFarmId, controller.signal);
            if (!isCurrentRun(gen, currentActor)) return;
            const { rows: nextRows, unsafeDetected } = buildRowsForScope(
              rawZones,
              farmsRef.current,
              activeFarmId,
              subMap
            );
            if (unsafeDetected) {
              setSubscriptionsErrorText(t('Dữ liệu khu vực hoặc vườn không hợp lệ. Vui lòng tải lại trang.'));
              updateRowsSync([]);
            } else {
              updateRowsSync(nextRows);
            }
          } catch (subErr) {
            if (!isCurrentRun(gen, currentActor)) return;
            const classifiedSub = classifyNotificationError(subErr);
            if (classifiedSub.kind === 'canceled') return;
            if (classifiedSub.kind === 'unauthorized') {
              clearNotificationIntentStorageForActor(currentActor);
              void logout();
              return;
            }
            if (classifiedSub.kind === 'disabled') {
              setPageStatus('disabled');
              return;
            }
            if (classifiedSub.kind === 'not_ready') {
              setPageStatus('not_ready');
              return;
            }
            if (classifiedSub.kind === 'forbidden') {
              setPermissionNotice(t('Quyền truy cập khu vực hoặc vườn đã thay đổi. Đang tải lại danh sách.'));
              updateRowsSync([]);
            } else {
              setSubscriptionsErrorText(
                t('Chưa tải hết danh sách khu vực. Vui lòng thử lại để xác nhận lựa chọn hiện tại.')
              );
              updateRowsSync([]);
            }
          } finally {
            if (isCurrentRun(gen, currentActor)) {
              setSubscriptionsLoading(false);
            }
          }
        } else {
          updateRowsSync([]);
        }

        void scopeGen;
        setPageStatus('ready');
      } catch (error) {
        handleFatalApiError(
          error,
          t('Dịch vụ tạm thời chưa phản hồi. Chưa thể xác định trạng thái liên kết hoặc lựa chọn khu vực.'),
          gen,
          currentActor
        );
      }
    },
    [
      buildRowsForScope,
      handleFatalApiError,
      hydrateIntentFromState,
      isCurrentRun,
      logout,
      ownerFixedFarmId,
      setFocusedZoneIdSync,
      setLinkPhaseSync,
      setSelectedFarmIdSync,
      setTelegramSync,
      setTransientDeepLinkSync,
      stopPolling,
      updateRowsSync,
      user,
    ]
  );

  // Reset & re-bootstrap cleanly whenever actor changes or mounts
  useEffect(() => {
    actorIdRef.current = actorId;
    linkWriteInFlightRef.current = false;
    disconnectInFlightRef.current = false;
    setTransientDeepLinkSync(null, null);
    setIntentStateSync(null);
    setLinkPhaseSync('idle');
    setDisconnectPhaseSync('idle');
    setDisconnectReadbackPending(false);
    updateRowsSync([]);
    setPermissionNotice(null);
    setBotGuideOpen(false);
    void bootstrap(null);

    return () => {
      generationRef.current += 1;
      scopeGenRef.current += 1;
      linkOpGenRef.current += 1;
      linkWriteInFlightRef.current = false;
      disconnectInFlightRef.current = false;
      stopPolling();
      abortRef.current?.abort();
      scopeAbortRef.current?.abort();
      setTransientDeepLinkSync(null, null);
    };
    // Intentionally depend only on user identity + role + ownerFixedFarmId to fence actor switches cleanly
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actorId, user?.role, ownerFixedFarmId]);

  const pollCurrentIntent = useCallback(
    async (explicitCheck = false) => {
      if (linkWriteInFlightRef.current || disconnectInFlightRef.current) return;
      const activePhase = linkPhaseRef.current;
      if (activePhase !== 'issued' && activePhase !== 'lost-link') {
        return;
      }

      const currentActor = actorIdRef.current;
      const intentId = intentStateRef.current?.intentId ?? loadPendingIntentId(currentActor);
      if (!intentId || !currentActor) return;

      pollAbortRef.current?.abort();
      const controller = new AbortController();
      pollAbortRef.current = controller;

      const gen = generationRef.current;
      const linkGen = linkOpGenRef.current;
      const pollGen = ++pollGenRef.current;

      try {
        const nextIntent = await getTelegramLinkIntent(intentId, controller.signal);
        if (
          !isCurrentRun(gen, currentActor) ||
          linkOpGenRef.current !== linkGen ||
          pollGenRef.current !== pollGen ||
          linkWriteInFlightRef.current ||
          disconnectInFlightRef.current
        ) {
          return;
        }
        if (nextIntent.intentId !== intentId) return;
        const currentPhase = linkPhaseRef.current;
        if (currentPhase !== 'issued' && currentPhase !== 'lost-link') {
          return;
        }

        pollErrorsRef.current = 0;
        setPollPausedError(false);
        setIntentStateSync(nextIntent);

        if (nextIntent.status === 'CANDIDATE') {
          setTransientDeepLinkSync(null, null);
          setLinkPhaseSync('candidate');
          return;
        }
        if (nextIntent.status === 'CONFIRMED') {
          stopPolling();
          clearNotificationIntentStorageForActor(currentActor);
          setTransientDeepLinkSync(null, null);
          await bootstrap(selectedFarmIdRef.current);
          return;
        }
        if (nextIntent.status === 'EXPIRED' || nextIntent.status === 'REVOKED') {
          stopPolling();
          clearNotificationIntentStorageForActor(currentActor);
          setTransientDeepLinkSync(null, null);
          setIntentStateSync(null);
          setLinkPhaseSync(nextIntent.status === 'REVOKED' ? 'link-conflict' : 'expired');
          return;
        }
        if (explicitCheck && nextIntent.status === 'ISSUED') {
          setLinkErrorText(t('Telegram chưa ghi nhận lệnh Start. Hãy bấm Start trong bot rồi thử lại.'));
        }
      } catch (error) {
        if (
          !isCurrentRun(gen, currentActor) ||
          linkOpGenRef.current !== linkGen ||
          pollGenRef.current !== pollGen ||
          linkWriteInFlightRef.current ||
          disconnectInFlightRef.current
        ) {
          return;
        }
        const currentPhase = linkPhaseRef.current;
        if (currentPhase !== 'issued' && currentPhase !== 'lost-link') {
          return;
        }

        const classified = classifyNotificationError(error);
        if (classified.kind === 'canceled') return;
        if (classified.kind === 'unauthorized') {
          stopPolling();
          clearNotificationIntentStorageForActor(currentActor);
          void logout();
          return;
        }
        if (classified.kind === 'disabled') {
          stopPolling();
          setPageStatus('disabled');
          return;
        }
        if (classified.kind === 'not_ready') {
          stopPolling();
          setPageStatus('not_ready');
          return;
        }
        if (
          classified.kind === 'link_expired' ||
          classified.kind === 'gone' ||
          classified.kind === 'not_found'
        ) {
          stopPolling();
          clearNotificationIntentStorageForActor(currentActor);
          setTransientDeepLinkSync(null, null);
          setIntentStateSync(null);
          setLinkPhaseSync('expired');
          return;
        }
        pollErrorsRef.current += 1;
        if (pollErrorsRef.current >= MAX_POLL_CONSECUTIVE_ERRORS) {
          stopPolling();
          setPollPausedError(true);
        }
      }
    },
    [
      bootstrap,
      isCurrentRun,
      logout,
      setIntentStateSync,
      setLinkPhaseSync,
      setTransientDeepLinkSync,
      stopPolling,
    ]
  );

  // Visibility-aware bounded polling loop while link intent awaits user Start / confirmation
  useEffect(() => {
    const shouldPoll =
      pageStatus === 'ready' &&
      (linkPhase === 'issued' || (linkPhase === 'lost-link' && Boolean(intentState?.intentId))) &&
      Boolean(intentState?.intentId || loadPendingIntentId(actorId));

    if (!shouldPoll || pollPausedError) {
      return () => {
        stopPolling();
      };
    }

    let cancelled = false;

    const scheduleNext = () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      const delay = Math.min(
        BASE_POLL_MS * Math.pow(2, pollErrorsRef.current),
        MAX_POLL_BACKOFF_MS
      );
      pollTimerRef.current = window.setTimeout(() => {
        if (cancelled) return;
        void pollCurrentIntent(false).finally(() => {
          if (!cancelled) {
            scheduleNext();
          }
        });
      }, delay);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (pollTimerRef.current !== null) {
          window.clearTimeout(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        void pollCurrentIntent(false).finally(() => {
          if (!cancelled) scheduleNext();
        });
      } else if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    scheduleNext();

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [actorId, intentState?.intentId, linkPhase, pageStatus, pollCurrentIntent, pollPausedError, stopPolling]);

  const startLinkFlow = useCallback(async () => {
    if (linkWriteInFlightRef.current || disconnectInFlightRef.current) return;
    if (linkPhaseRef.current === 'creating' || linkPhaseRef.current === 'confirming') return;

    const currentActor = actorIdRef.current;
    if (!currentActor) return;

    linkWriteInFlightRef.current = true;
    const gen = generationRef.current;
    const linkGen = ++linkOpGenRef.current;

    stopPolling();
    setLinkErrorText(null);
    setPollPausedError(false);
    setTransientDeepLinkSync(null, null);
    setIntentStateSync(null);
    setLinkPhaseSync('creating');

    try {
      const created = await createTelegramLinkIntent();
      if (!isCurrentRun(gen, currentActor) || linkOpGenRef.current !== linkGen) return;

      savePendingIntentId(currentActor, created.intentId);
      setTransientDeepLinkSync(created.intentId, created.deepLink);
      // Keep existing ACTIVE / BLOCKED / RELINK_REQUIRED binding intact; only UNLINKED becomes PENDING locally.
      if (telegramRef.current?.status === 'UNLINKED') {
        setTelegramSync({ ...telegramRef.current, status: 'PENDING' });
      }
      setIntentStateSync({
        intentId: created.intentId,
        status: 'ISSUED',
        version: created.version,
        expectedBindingVersion: telegramRef.current?.bindingVersion ?? '0',
        expiresAt: created.expiresAt,
        maskedTelegramLabel: null,
      });
      setLinkPhaseSync('issued');
    } catch (error) {
      if (!isCurrentRun(gen, currentActor) || linkOpGenRef.current !== linkGen) return;
      const classified = classifyNotificationError(error);
      if (classified.kind === 'canceled') return;
      if (classified.kind === 'unauthorized') {
        clearNotificationIntentStorageForActor(currentActor);
        void logout();
        return;
      }
      if (classified.kind === 'disabled') {
        setPageStatus('disabled');
        return;
      }
      if (classified.kind === 'not_ready') {
        setPageStatus('not_ready');
        return;
      }
      if (classified.kind === 'link_conflict' || classified.kind === 'version_conflict') {
        setLinkPhaseSync('link-conflict');
        setLinkErrorText(t('Trạng thái liên kết Telegram vừa thay đổi ở phiên khác. Vui lòng tải lại trạng thái mới.'));
        return;
      }
      if (
        classified.kind === 'timeout' ||
        classified.kind === 'network' ||
        classified.kind === 'unavailable' ||
        classified.kind === 'unknown'
      ) {
        // Uncertain outcome on POST: never blind-retry; offer explicit readback check!
        setLinkPhaseSync('link-unknown');
        setLinkErrorText(t('Chưa xác định link đã được tạo chưa. Kiểm tra trạng thái trước khi tạo lại.'));
        return;
      }
      setLinkPhaseSync('idle');
      setLinkErrorText(t('Không thể tạo link liên kết lúc này. Vui lòng thử lại.'));
    } finally {
      linkWriteInFlightRef.current = false;
    }
  }, [
    isCurrentRun,
    logout,
    setIntentStateSync,
    setLinkPhaseSync,
    setTelegramSync,
    setTransientDeepLinkSync,
    stopPolling,
  ]);

  const confirmLink = useCallback(async () => {
    const currentIntent = intentStateRef.current;
    const currentActor = actorIdRef.current;
    if (
      !currentIntent ||
      currentIntent.status !== 'CANDIDATE' ||
      linkPhaseRef.current !== 'candidate' ||
      linkWriteInFlightRef.current ||
      disconnectInFlightRef.current ||
      !currentActor
    ) {
      return;
    }

    linkWriteInFlightRef.current = true;
    const gen = generationRef.current;
    const linkGen = ++linkOpGenRef.current;

    stopPolling();
    setLinkErrorText(null);
    setLinkPhaseSync('confirming');

    try {
      const nextTg = await confirmTelegramLinkIntent(currentIntent.intentId, {
        expectedVersion: currentIntent.version,
        expectedBindingVersion: currentIntent.expectedBindingVersion,
      });
      if (!isCurrentRun(gen, currentActor) || linkOpGenRef.current !== linkGen) return;

      clearNotificationIntentStorageForActor(currentActor);
      setTransientDeepLinkSync(null, null);
      setIntentStateSync(null);
      setTelegramSync(nextTg);
      setLinkPhaseSync('idle');
      showSuccess(t('Đã liên kết Telegram thành công.'));
      linkWriteInFlightRef.current = false;
      await bootstrap(selectedFarmIdRef.current);
    } catch (error) {
      if (!isCurrentRun(gen, currentActor) || linkOpGenRef.current !== linkGen) return;
      const classified = classifyNotificationError(error);
      if (classified.kind === 'canceled') return;
      if (classified.kind === 'unauthorized') {
        clearNotificationIntentStorageForActor(currentActor);
        void logout();
        return;
      }
      if (classified.kind === 'disabled') {
        setPageStatus('disabled');
        return;
      }
      if (classified.kind === 'not_ready') {
        setPageStatus('not_ready');
        return;
      }
      if (classified.kind === 'link_expired' || classified.kind === 'gone') {
        clearNotificationIntentStorageForActor(currentActor);
        setTransientDeepLinkSync(null, null);
        setIntentStateSync(null);
        setLinkPhaseSync('expired');
        return;
      }
      if (classified.kind === 'link_conflict' || classified.kind === 'version_conflict') {
        setLinkPhaseSync('link-conflict');
        setLinkErrorText(t('Tài khoản Telegram này đã được liên kết ở phiên khác hoặc thông tin đã thay đổi.'));
        return;
      }
      if (
        classified.kind === 'timeout' ||
        classified.kind === 'network' ||
        classified.kind === 'unavailable' ||
        classified.kind === 'unknown'
      ) {
        setLinkPhaseSync('confirm-unknown');
        setLinkErrorText(
          t('Chưa xác định xác nhận liên kết đã hoàn tất chưa. Kiểm tra trạng thái trước khi thao tác lại.')
        );
        return;
      }
      setLinkPhaseSync('candidate');
      setLinkErrorText(t('Không thể xác nhận liên kết. Vui lòng thử lại.'));
    } finally {
      linkWriteInFlightRef.current = false;
    }
  }, [
    bootstrap,
    isCurrentRun,
    logout,
    setIntentStateSync,
    setLinkPhaseSync,
    setTelegramSync,
    setTransientDeepLinkSync,
    showSuccess,
    stopPolling,
  ]);

  const readbackLinkOutcome = useCallback(async () => {
    if (linkWriteInFlightRef.current) return;
    const fromPhase = linkPhaseRef.current;
    setPollPausedError(false);
    pollErrorsRef.current = 0;
    await bootstrap(selectedFarmIdRef.current, { fromPhase });
  }, [bootstrap]);

  const openDisconnectModal = useCallback(() => {
    const currentTg = telegramRef.current;
    if (
      !currentTg ||
      (currentTg.status !== 'ACTIVE' && currentTg.status !== 'BLOCKED' && currentTg.status !== 'RELINK_REQUIRED')
    ) {
      return;
    }
    setDisconnectErrorText(null);
    setDisconnectPhaseSync('confirm-open');
  }, [setDisconnectPhaseSync]);

  const closeDisconnectModal = useCallback(() => {
    if (disconnectInFlightRef.current || disconnectPhaseRef.current === 'disconnecting') return;
    setDisconnectErrorText(null);
    setDisconnectPhaseSync('idle');
  }, [setDisconnectPhaseSync]);

  const confirmDisconnect = useCallback(async () => {
    const currentTg = telegramRef.current;
    const currentActor = actorIdRef.current;
    if (
      !currentTg ||
      !currentActor ||
      disconnectInFlightRef.current ||
      linkWriteInFlightRef.current ||
      disconnectPhaseRef.current === 'disconnecting'
    ) {
      return;
    }

    disconnectInFlightRef.current = true;
    const gen = generationRef.current;
    const linkGen = ++linkOpGenRef.current;

    stopPolling();
    setDisconnectErrorText(null);
    setDisconnectPhaseSync('disconnecting');

    try {
      const nextTg = await disconnectTelegram({
        expectedBindingVersion: currentTg.bindingVersion,
      });
      if (!isCurrentRun(gen, currentActor) || linkOpGenRef.current !== linkGen) return;

      clearNotificationIntentStorageForActor(currentActor);
      setTransientDeepLinkSync(null, null);
      setIntentStateSync(null);
      setLinkPhaseSync('idle');
      setTelegramSync(nextTg);
      setFocusedZoneIdSync(null);
      setFocusedZoneErrorText(null);
      updateRowsSync([]);
      setDisconnectPhaseSync('disconnected-notice');
      showSuccess(t('Đã ngắt liên kết Telegram.'));
    } catch (error) {
      if (!isCurrentRun(gen, currentActor) || linkOpGenRef.current !== linkGen) return;
      const classified = classifyNotificationError(error);
      if (classified.kind === 'canceled') return;
      if (classified.kind === 'unauthorized') {
        setDisconnectPhaseSync('idle');
        clearNotificationIntentStorageForActor(currentActor);
        void logout();
        return;
      }
      if (classified.kind === 'disabled') {
        setDisconnectPhaseSync('idle');
        setPageStatus('disabled');
        return;
      }
      if (classified.kind === 'not_ready') {
        setDisconnectPhaseSync('idle');
        setPageStatus('not_ready');
        return;
      }
      if (classified.kind === 'version_conflict' || classified.kind === 'link_conflict') {
        disconnectInFlightRef.current = false;
        setDisconnectPhaseSync('idle');
        await bootstrap(selectedFarmIdRef.current);
        showError(t('Trạng thái liên kết vừa thay đổi ở phiên khác. Đã tải lại trạng thái mới.'));
        return;
      }
      // Ambiguous outcome on disconnect: show readback CTA, never silent success
      setDisconnectPhaseSync('disconnect-unknown');
      setDisconnectErrorText(
        t('Chưa xác định ngắt liên kết đã hoàn tất chưa. Vui lòng kiểm tra trạng thái hiện tại.')
      );
    } finally {
      disconnectInFlightRef.current = false;
    }
  }, [
    bootstrap,
    isCurrentRun,
    logout,
    setDisconnectPhaseSync,
    setFocusedZoneIdSync,
    setIntentStateSync,
    setLinkPhaseSync,
    setTelegramSync,
    setTransientDeepLinkSync,
    showError,
    showSuccess,
    stopPolling,
    updateRowsSync,
  ]);

  /** Operation-specific disconnect readback: verify both binding and subscriptions before resolving modal. */
  const readbackDisconnectOutcome = useCallback(async () => {
    const currentActor = actorIdRef.current;
    if (!currentActor || disconnectInFlightRef.current) return;

    disconnectInFlightRef.current = true;
    setDisconnectReadbackPending(true);

    const gen = generationRef.current;
    const scopeGen = scopeGenRef.current;
    const linkGen = ++linkOpGenRef.current;
    const prevTg = telegramRef.current;
    const targetFarmId = selectedFarmIdRef.current;

    stopPolling();

    try {
      const [nextTg, subMap] = await Promise.all([
        getTelegramStatus(),
        drainAllSubscriptions(targetFarmId),
      ]);
      if (
        !isCurrentRun(gen, currentActor) ||
        scopeGenRef.current !== scopeGen ||
        linkOpGenRef.current !== linkGen
      ) {
        return;
      }

      if (nextTg.status === 'UNLINKED') {
        clearNotificationIntentStorageForActor(currentActor);
        setTransientDeepLinkSync(null, null);
        setIntentStateSync(null);
        setLinkPhaseSync('idle');
        setFocusedZoneIdSync(null);
        setFocusedZoneErrorText(null);
        updateRowsSync([]);
        setTelegramSync(nextTg);
        setDisconnectErrorText(null);
        setDisconnectPhaseSync('disconnected-notice');
        showSuccess(t('Đã ngắt liên kết Telegram.'));
        return;
      }

      if (nextTg.status === 'PENDING') {
        setTelegramSync(nextTg);
        updateRowsSync([]);
        setFocusedZoneIdSync(null);
        setFocusedZoneErrorText(null);
        setDisconnectErrorText(null);
        setDisconnectPhaseSync('idle');
        const storedId = loadPendingIntentId(currentActor);
        if (!storedId) {
          setIntentStateSync(null);
          setLinkPhaseSync('lost-link');
        }
        showError(t('Trạng thái liên kết vừa thay đổi ở phiên khác. Đã tải lại trạng thái mới.'));
        return;
      }

      // Still ACTIVE / BLOCKED / RELINK_REQUIRED: validate & rebuild rows from fresh subscription readback
      const { rows: nextRows, unsafeDetected } = buildRowsForScope(
        catalogZonesRef.current,
        farmsRef.current,
        targetFarmId,
        subMap
      );
      if (unsafeDetected) {
        setDisconnectPhaseSync('disconnect-unknown');
        setDisconnectErrorText(t('Chưa tải được trạng thái mới từ hệ thống. Vui lòng thử lại.'));
        return;
      }

      setTelegramSync(nextTg);
      updateRowsSync(nextRows);

      const sameBinding =
        prevTg !== null &&
        nextTg.bindingVersion === prevTg.bindingVersion &&
        nextTg.status === prevTg.status;

      if (sameBinding) {
        // Noncommitted timeout: keep modal updated on confirm-open with truthful status (never auto-resend disconnect)
        setDisconnectErrorText(
          t('Liên kết Telegram vẫn đang hoạt động. Yêu cầu ngắt trước đó chưa được ghi nhận trên hệ thống.')
        );
        setDisconnectPhaseSync('confirm-open');
      } else {
        // Binding changed in another session: dismiss modal, restore focus, notify truthfully
        setDisconnectErrorText(null);
        setDisconnectPhaseSync('idle');
        showError(t('Trạng thái liên kết vừa thay đổi ở phiên khác. Đã tải lại trạng thái mới.'));
      }
    } catch (error) {
      if (!isCurrentRun(gen, currentActor) || linkOpGenRef.current !== linkGen) return;
      const classified = classifyNotificationError(error);
      if (classified.kind === 'canceled') return;
      if (classified.kind === 'unauthorized') {
        setDisconnectPhaseSync('idle');
        clearNotificationIntentStorageForActor(currentActor);
        void logout();
        return;
      }
      if (classified.kind === 'disabled') {
        setDisconnectPhaseSync('idle');
        setPageStatus('disabled');
        return;
      }
      if (classified.kind === 'not_ready') {
        setDisconnectPhaseSync('idle');
        setPageStatus('not_ready');
        return;
      }
      if (classified.kind === 'forbidden') {
        setDisconnectPhaseSync('idle');
        setPageStatus('forbidden');
        return;
      }
      // Incomplete / failed readback: retain disconnect-unknown
      setDisconnectPhaseSync('disconnect-unknown');
      setDisconnectErrorText(t('Chưa tải được trạng thái mới từ hệ thống. Vui lòng thử lại.'));
    } finally {
      disconnectInFlightRef.current = false;
      setDisconnectReadbackPending(false);
    }
  }, [
    buildRowsForScope,
    isCurrentRun,
    logout,
    setDisconnectPhaseSync,
    setFocusedZoneIdSync,
    setIntentStateSync,
    setLinkPhaseSync,
    setTelegramSync,
    setTransientDeepLinkSync,
    showError,
    showSuccess,
    stopPolling,
    updateRowsSync,
  ]);

  const hasDirtyZones = useMemo(
    () =>
      rows.some(
        r =>
          r.syncStatus === 'dirty' ||
          r.syncStatus === 'conflict' ||
          r.syncStatus === 'conflict-loaded' ||
          r.syncStatus === 'unknown' ||
          r.syncStatus === 'save-error' ||
          r.draftHardAlerts !== r.savedHardAlerts ||
          r.draftAgenticAlerts !== r.savedAgenticAlerts
      ),
    [rows]
  );

  const toggleZonePreference = useCallback(
    (zoneId: string, field: 'hardAlerts' | 'agenticAlerts', checked: boolean) => {
      if (telegramRef.current?.status !== 'ACTIVE') return;
      updateRowsSync(prev =>
        prev.map(row => {
          if (
            row.zoneId !== zoneId ||
            row.syncStatus === 'saving' ||
            row.syncStatus === 'unknown' ||
            row.syncStatus === 'conflict' ||
            row.syncStatus === 'conflict-loaded'
          ) {
            return row;
          }
          const nextHard = field === 'hardAlerts' ? checked : row.draftHardAlerts;
          const nextAi = field === 'agenticAlerts' ? checked : row.draftAgenticAlerts;
          const isDirty = nextHard !== row.savedHardAlerts || nextAi !== row.savedAgenticAlerts;
          return {
            ...row,
            draftHardAlerts: nextHard,
            draftAgenticAlerts: nextAi,
            syncStatus: isDirty ? 'dirty' : 'saved',
          };
        })
      );
    },
    [updateRowsSync]
  );

  const saveZone = useCallback(
    async (zoneId: string) => {
      if (telegramRef.current?.status !== 'ACTIVE') return;
      if (inFlightZonesRef.current.has(zoneId) || inFlightReadbackZonesRef.current.has(zoneId)) return;

      const targetRow = rowsRef.current.find(r => r.zoneId === zoneId);
      if (!targetRow) return;
      // Lock writes for unresolved outcomes until fresh readback + explicit decision completes.
      if (
        targetRow.syncStatus === 'saving' ||
        targetRow.syncStatus === 'unknown' ||
        targetRow.syncStatus === 'conflict'
      ) {
        return;
      }

      const gen = generationRef.current;
      const scopeGen = scopeGenRef.current;
      const currentActor = actorIdRef.current;
      if (!currentActor) return;

      inFlightZonesRef.current.add(zoneId);
      const submitted =
        targetRow.syncStatus === 'conflict-loaded' && targetRow.submittedDraft
          ? targetRow.submittedDraft
          : {
              hardAlerts: targetRow.draftHardAlerts,
              agenticAlerts: targetRow.draftAgenticAlerts,
            };
      const priorSaved = {
        hardAlerts: targetRow.savedHardAlerts,
        agenticAlerts: targetRow.savedAgenticAlerts,
      };

      setFocusedZoneErrorText(null);
      updateRowsSync(prev =>
        prev.map(r =>
          r.zoneId === zoneId
            ? { ...r, syncStatus: 'saving', submittedDraft: submitted, previousSaved: priorSaved }
            : r
        )
      );

      try {
        const updated = await putZoneSubscription(zoneId, {
          expectedVersion: targetRow.version,
          hardAlerts: submitted.hardAlerts,
          agenticAlerts: submitted.agenticAlerts,
        });
        if (!isCurrentRun(gen, currentActor) || scopeGenRef.current !== scopeGen) return;

        updateRowsSync(prev =>
          prev.map(r =>
            r.zoneId === zoneId
              ? {
                  ...r,
                  savedHardAlerts: updated.hardAlerts,
                  savedAgenticAlerts: updated.agenticAlerts,
                  draftHardAlerts: updated.hardAlerts,
                  draftAgenticAlerts: updated.agenticAlerts,
                  version: updated.version,
                  syncStatus: 'saved',
                  submittedDraft: null,
                  previousSaved: null,
                }
              : r
          )
        );
        if (focusedZoneIdRef.current === zoneId) {
          setFocusedZoneIdSync(null);
          setFocusedZoneErrorText(null);
        }
        showSuccess(t('Đã lưu lựa chọn cho {0}.', [targetRow.zoneName]));
      } catch (error) {
        if (!isCurrentRun(gen, currentActor) || scopeGenRef.current !== scopeGen) return;
        const classified = classifyNotificationError(error);
        if (classified.kind === 'canceled') return;
        if (classified.kind === 'unauthorized') {
          clearNotificationIntentStorageForActor(currentActor);
          void logout();
          return;
        }
        if (classified.kind === 'disabled') {
          setPageStatus('disabled');
          return;
        }
        if (classified.kind === 'not_ready') {
          setPageStatus('not_ready');
          return;
        }
        if (classified.kind === 'forbidden') {
          setPermissionNotice(t('Bạn không còn quyền cấu hình khu vực này. Danh sách đã được tải lại.'));
          setFocusedZoneIdSync(null);
          await bootstrap(selectedFarmIdRef.current);
          return;
        }
        if (classified.kind === 'link_required') {
          setFocusedZoneIdSync(null);
          await bootstrap(selectedFarmIdRef.current);
          showError(t('Liên kết Telegram không còn hiệu lực. Vui lòng kiểm tra trạng thái liên kết.'));
          return;
        }
        if (classified.kind === 'version_conflict') {
          updateRowsSync(prev =>
            prev.map(r =>
              r.zoneId === zoneId
                ? { ...r, syncStatus: 'conflict', submittedDraft: submitted, previousSaved: priorSaved }
                : r
            )
          );
          setFocusedZoneIdSync(zoneId);
          return;
        }
        if (classified.kind === 'timeout' || classified.kind === 'network') {
          // Connection interrupted / timeout: outcome unknown -> readback CTA, never blind retry
          updateRowsSync(prev =>
            prev.map(r =>
              r.zoneId === zoneId
                ? { ...r, syncStatus: 'unknown', submittedDraft: submitted, previousSaved: priorSaved }
                : r
            )
          );
          setFocusedZoneIdSync(zoneId);
          setFocusedZoneErrorText(null);
          return;
        }
        // Deterministic rejection (validation / store unavailable / not found) -> save-error preserving draft
        updateRowsSync(prev =>
          prev.map(r =>
            r.zoneId === zoneId
              ? { ...r, syncStatus: 'save-error', submittedDraft: submitted, previousSaved: priorSaved }
              : r
          )
        );
        setFocusedZoneIdSync(zoneId);
        setFocusedZoneErrorText(t('Hệ thống chưa nhận thay đổi này. Lựa chọn trên màn hình vẫn được giữ.'));
      } finally {
        inFlightZonesRef.current.delete(zoneId);
      }
    },
    [
      bootstrap,
      isCurrentRun,
      logout,
      setFocusedZoneIdSync,
      showError,
      showSuccess,
      updateRowsSync,
    ]
  );

  /** Readback current server state for the focused Zone without blind mutation retry. */
  const readbackFocusedZone = useCallback(
    async (zoneId: string) => {
      if (inFlightZonesRef.current.has(zoneId) || inFlightReadbackZonesRef.current.has(zoneId)) return;
      const gen = generationRef.current;
      const scopeGen = scopeGenRef.current;
      const currentActor = actorIdRef.current;
      if (!currentActor) return;

      inFlightReadbackZonesRef.current.add(zoneId);
      setReadingBackZoneId(zoneId);
      setFocusedZoneErrorText(null);

      try {
        const subMap = await drainAllSubscriptions(selectedFarmIdRef.current);
        if (!isCurrentRun(gen, currentActor) || scopeGenRef.current !== scopeGen) return;

        const serverSub = subMap.get(zoneId);
        const serverHard = serverSub ? serverSub.hardAlerts : false;
        const serverAi = serverSub ? serverSub.agenticAlerts : false;
        const serverVersion = serverSub ? serverSub.version : '0';

        const currentRow = rowsRef.current.find(r => r.zoneId === zoneId);
        const draft = currentRow?.submittedDraft ?? {
          hardAlerts: currentRow?.draftHardAlerts ?? false,
          agenticAlerts: currentRow?.draftAgenticAlerts ?? false,
        };

        const alreadyMatches = draft.hardAlerts === serverHard && draft.agenticAlerts === serverAi;
        if (currentRow?.syncStatus === 'unknown' && alreadyMatches) {
          // Current-state equality establishes observed system state only, not receipt proof for the timed-out PUT.
          updateRowsSync(prev =>
            prev.map(r =>
              r.zoneId === zoneId
                ? {
                    ...r,
                    savedHardAlerts: serverHard,
                    savedAgenticAlerts: serverAi,
                    draftHardAlerts: serverHard,
                    draftAgenticAlerts: serverAi,
                    version: serverVersion,
                    syncStatus: 'saved',
                    submittedDraft: null,
                    previousSaved: null,
                  }
                : r
            )
          );
          setFocusedZoneIdSync(null);
          showSuccess(t('Đã tải lựa chọn hiện tại trên hệ thống cho {0}.', [currentRow.zoneName]));
          return;
        }

        updateRowsSync(prev =>
          prev.map(r =>
            r.zoneId === zoneId
              ? {
                  ...r,
                  savedHardAlerts: serverHard,
                  savedAgenticAlerts: serverAi,
                  draftHardAlerts: draft.hardAlerts,
                  draftAgenticAlerts: draft.agenticAlerts,
                  version: serverVersion,
                  syncStatus: 'conflict-loaded',
                  submittedDraft: draft,
                  previousSaved: { hardAlerts: serverHard, agenticAlerts: serverAi },
                }
              : r
          )
        );
      } catch (error) {
        if (!isCurrentRun(gen, currentActor) || scopeGenRef.current !== scopeGen) return;
        const classified = classifyNotificationError(error);
        if (classified.kind === 'unauthorized') {
          clearNotificationIntentStorageForActor(currentActor);
          void logout();
          return;
        }
        if (classified.kind === 'disabled') {
          setPageStatus('disabled');
          return;
        }
        if (classified.kind === 'not_ready') {
          setPageStatus('not_ready');
          return;
        }
        if (classified.kind === 'forbidden') {
          setPermissionNotice(t('Bạn không còn quyền cấu hình khu vực này. Danh sách đã được tải lại.'));
          setFocusedZoneIdSync(null);
          await bootstrap(selectedFarmIdRef.current);
          return;
        }
        setFocusedZoneErrorText(t('Chưa tải được trạng thái mới từ hệ thống. Vui lòng thử lại.'));
      } finally {
        inFlightReadbackZonesRef.current.delete(zoneId);
        setReadingBackZoneId(prev => (prev === zoneId ? null : prev));
      }
    },
    [bootstrap, isCurrentRun, logout, setFocusedZoneIdSync, showSuccess, updateRowsSync]
  );

  const inspectZoneOutcome = useCallback(
    async (zoneId: string) => {
      setFocusedZoneIdSync(zoneId);
      setFocusedZoneErrorText(null);
      await readbackFocusedZone(zoneId);
    },
    [readbackFocusedZone, setFocusedZoneIdSync]
  );

  const acceptServerChoiceForZone = useCallback(
    async (zoneId: string) => {
      const target = rowsRef.current.find(r => r.zoneId === zoneId);
      if (!target) {
        setFocusedZoneIdSync(null);
        return;
      }
      if (target.syncStatus === 'conflict-loaded') {
        updateRowsSync(prev =>
          prev.map(r =>
            r.zoneId === zoneId
              ? {
                  ...r,
                  draftHardAlerts: r.savedHardAlerts,
                  draftAgenticAlerts: r.savedAgenticAlerts,
                  syncStatus: 'saved',
                  submittedDraft: null,
                  previousSaved: null,
                }
              : r
          )
        );
        setFocusedZoneIdSync(null);
        setFocusedZoneErrorText(null);
        return;
      }
      if (inFlightReadbackZonesRef.current.has(zoneId)) return;

      // If still in initial conflict or unknown, readback fresh server state first!
      const gen = generationRef.current;
      const scopeGen = scopeGenRef.current;
      const currentActor = actorIdRef.current;
      inFlightReadbackZonesRef.current.add(zoneId);
      setReadingBackZoneId(zoneId);
      try {
        const subMap = await drainAllSubscriptions(selectedFarmIdRef.current);
        if (!isCurrentRun(gen, currentActor) || scopeGenRef.current !== scopeGen) return;
        const serverSub = subMap.get(zoneId);
        const serverHard = serverSub ? serverSub.hardAlerts : false;
        const serverAi = serverSub ? serverSub.agenticAlerts : false;
        const serverVersion = serverSub ? serverSub.version : '0';

        updateRowsSync(prev =>
          prev.map(r =>
            r.zoneId === zoneId
              ? {
                  ...r,
                  savedHardAlerts: serverHard,
                  savedAgenticAlerts: serverAi,
                  draftHardAlerts: serverHard,
                  draftAgenticAlerts: serverAi,
                  version: serverVersion,
                  syncStatus: 'saved',
                  submittedDraft: null,
                  previousSaved: null,
                }
              : r
          )
        );
        setFocusedZoneIdSync(null);
        setFocusedZoneErrorText(null);
      } catch {
        setFocusedZoneErrorText(t('Chưa tải được lựa chọn hiện tại trên hệ thống.'));
      } finally {
        inFlightReadbackZonesRef.current.delete(zoneId);
        setReadingBackZoneId(prev => (prev === zoneId ? null : prev));
      }
    },
    [isCurrentRun, setFocusedZoneIdSync, updateRowsSync]
  );

  const deferFocusedZone = useCallback(
    (zoneId: string) => {
      updateRowsSync(prev =>
        prev.map(r => {
          if (r.zoneId !== zoneId) return r;
          // Preserve unresolved outcomes ('unknown', 'conflict', 'conflict-loaded') when returning to list;
          // never downgrade an uncertain PUT into 'dirty' or 'saved' without readback.
          if (r.syncStatus === 'unknown' || r.syncStatus === 'conflict' || r.syncStatus === 'conflict-loaded') {
            return r;
          }
          return {
            ...r,
            syncStatus:
              r.draftHardAlerts !== r.savedHardAlerts || r.draftAgenticAlerts !== r.savedAgenticAlerts
                ? 'dirty'
                : 'saved',
          };
        })
      );
      setFocusedZoneIdSync(null);
      setFocusedZoneErrorText(null);
    },
    [setFocusedZoneIdSync, updateRowsSync]
  );

  const applyFarmSelection = useCallback(
    async (nextFarmId: string) => {
      if (user?.role !== 'ADMIN' || nextFarmId === selectedFarmIdRef.current) return;
      const gen = generationRef.current;
      const scopeGen = ++scopeGenRef.current;
      setPendingFarmSwitchId(null);
      setFocusedZoneIdSync(null);
      setFocusedZoneErrorText(null);
      setReadingBackZoneId(null);
      setSelectedFarmIdSync(nextFarmId);
      updateRowsSync([]);
      const currentTg = telegramRef.current;
      if (
        currentTg?.status === 'ACTIVE' ||
        currentTg?.status === 'BLOCKED' ||
        currentTg?.status === 'RELINK_REQUIRED'
      ) {
        await loadScopeSubscriptions(nextFarmId, gen, actorIdRef.current, scopeGen);
      }
    },
    [loadScopeSubscriptions, setFocusedZoneIdSync, setSelectedFarmIdSync, updateRowsSync, user?.role]
  );

  const requestFarmChange = useCallback(
    (nextFarmId: string) => {
      if (user?.role !== 'ADMIN' || nextFarmId === selectedFarmIdRef.current) return;
      if (hasDirtyZones) {
        setPendingFarmSwitchId(nextFarmId);
        return;
      }
      void applyFarmSelection(nextFarmId);
    },
    [applyFarmSelection, hasDirtyZones, user?.role]
  );

  const confirmPendingFarmSwitch = useCallback(() => {
    if (!pendingFarmSwitchId) return;
    void applyFarmSelection(pendingFarmSwitchId);
  }, [applyFarmSelection, pendingFarmSwitchId]);

  const cancelPendingFarmSwitch = useCallback(() => {
    setPendingFarmSwitchId(null);
  }, []);

  const retrySubscriptionsDrain = useCallback(() => {
    if (selectedFarmIdRef.current === null) return;
    const gen = generationRef.current;
    const scopeGen = ++scopeGenRef.current;
    void loadScopeSubscriptions(selectedFarmIdRef.current, gen, actorIdRef.current, scopeGen);
  }, [loadScopeSubscriptions]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      r =>
        r.zoneName.toLowerCase().includes(q) ||
        r.zoneCode.toLowerCase().includes(q)
    );
  }, [rows, searchQuery]);

  const visibleRows = useMemo(
    () => filteredRows.slice(0, visibleCount),
    [filteredRows, visibleCount]
  );

  const focusedZone = useMemo(
    () => (focusedZoneId ? rows.find(r => r.zoneId === focusedZoneId) ?? null : null),
    [focusedZoneId, rows]
  );

  return {
    userRole: user?.role ?? null,
    pageStatus,
    pageErrorText,
    telegram,
    linkPhase,
    linkErrorText,
    intentState,
    transientDeepLink,
    pollPausedError,
    disconnectPhase,
    disconnectErrorText,
    disconnectReadbackPending,
    farms,
    selectedFarmId,
    pendingFarmSwitchId,
    searchQuery,
    setSearchQuery,
    visibleCount,
    loadMoreZones: () => setVisibleCount(c => c + VISIBLE_ZONES_STEP),
    rows,
    filteredRows,
    visibleRows,
    subscriptionsLoading,
    subscriptionsErrorText,
    focusedZone,
    focusedZoneErrorText,
    readingBackZoneId,
    permissionNotice,
    dismissPermissionNotice: () => setPermissionNotice(null),
    botGuideOpen,
    openBotGuide: () => setBotGuideOpen(true),
    closeBotGuide: () => setBotGuideOpen(false),
    hasDirtyZones,
    bootstrap,
    startLinkFlow,
    checkLinkNow: () => void pollCurrentIntent(true),
    confirmLink,
    readbackLinkOutcome,
    openDisconnectModal,
    closeDisconnectModal,
    confirmDisconnect,
    readbackDisconnectOutcome,
    dismissDisconnectedNotice: () => setDisconnectPhaseSync('idle'),
    toggleZonePreference,
    saveZone,
    readbackFocusedZone,
    inspectZoneOutcome,
    acceptServerChoiceForZone,
    deferFocusedZone,
    requestFarmChange,
    confirmPendingFarmSwitch,
    cancelPendingFarmSwitch,
    retrySubscriptionsDrain,
  };
}
