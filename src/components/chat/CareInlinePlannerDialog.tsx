import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { t } from '../../i18n';
import { useAuth } from '../../hooks/useAuth';
import { useOptionalOverviewContext } from '../../context/OverviewContext';
import { getFarms } from '../../api/farms';
import { getZones } from '../../api/zones';
import type { Farm } from '../../types/farm';
import type { Zone } from '../../types/zone';
import { normalizeCareText } from '../../utils/carePlanCanonical';
import { parsePositiveFarmId } from '../../utils/zoneRoutes';
import {
  buildCarePlannerActorScopeKey,
  classifyCareScopeFetchError,
  filterZonesForFarm,
  isCarePlannerRole,
  parseCarePlannerFarmList,
  parseCarePlannerZoneList,
  resolveOwnerFarmId,
  type CareScopeErrorKind,
} from '../../utils/carePlannerScope';
import { useCareWorkflowHost } from '../../hooks/useCareWorkflowHost';
import { CareWorkflowHostContent } from '../care/CareWorkflowHostContent';
import { CareBadge, CareNoticeBanner } from '../care/CareCommon';

interface ScopeFetchState {
  loadKey: string | null;
  status: 'idle' | 'ready' | 'error';
  farms: Farm[];
  zones: Zone[];
  errorKind: CareScopeErrorKind | null;
  errorMessage: string | null;
}

const EMPTY_SCOPE_STATE: ScopeFetchState = {
  loadKey: null,
  status: 'idle',
  farms: [],
  zones: [],
  errorKind: null,
  errorMessage: null,
};

export interface CareInlinePlannerSeed {
  messageId?: string;
  originConversationId?: string;
  chatZoneCode?: string;
  userQuestion?: string;
  windowDays?: number | null;
  isHistorical?: boolean;
  seedKey: string;
}

function CareInlinePlannerHostBody({
  actorId,
  farmId,
  zoneId,
  zoneLabel,
  seed,
  onClose,
}: {
  actorId: number | string | null | undefined;
  farmId: string;
  zoneId: string;
  zoneLabel: string;
  seed: CareInlinePlannerSeed;
  onClose: () => void;
}) {
  const initialAiSeed =
    seed.userQuestion?.trim()
      ? {
          objective: normalizeCareText(seed.userQuestion).slice(0, 1000),
          windowDaysHint: seed.windowDays ?? null,
        }
      : seed.windowDays !== null && seed.windowDays !== undefined
      ? {
          objective: t('Lập kế hoạch chăm sóc cho nhóm cây trong {0} ngày.', [seed.windowDays]),
          windowDaysHint: seed.windowDays,
        }
      : null;

  const host = useCareWorkflowHost({
    actorId,
    farmId,
    zoneId,
    mode: 'inline',
    initialAiSeed,
    seedVersionKey: seed.seedKey,
  });

  const calendarUrl = `/care?farmId=${encodeURIComponent(farmId)}&zoneId=${encodeURIComponent(zoneId)}`;

  return (
    <CareWorkflowHostContent
      host={host}
      mode="inline"
      actorId={actorId}
      resolvedFarmId={farmId}
      resolvedZoneId={zoneId}
      activeZoneLabel={zoneLabel}
      anyFixtureActive={false}
      seedVersionKey={seed.seedKey}
      standaloneCalendarUrl={calendarUrl}
      onReturnToCalendarOrClose={onClose}
    />
  );
}

export default function CareInlinePlannerDialog({
  open,
  seed,
  currentConversationId,
  onClose,
}: {
  open: boolean;
  seed: CareInlinePlannerSeed | null;
  currentConversationId?: string;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const overview = useOptionalOverviewContext();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const mountedRef = useRef(true);
  const scopeAbortRef = useRef<AbortController | null>(null);
  const scopeRequestGenRef = useRef(0);
  const scopeInFlightRef = useRef(false);

  const [scopeState, setScopeState] = useState<ScopeFetchState>(EMPTY_SCOPE_STATE);
  const [scopeLoading, setScopeLoading] = useState(false);
  const [scopeSelectionKey, setScopeSelectionKey] = useState<string | null>(null);
  const [adminSelectedFarmId, setAdminSelectedFarmId] = useState<string>('');
  const [selectedZoneId, setSelectedZoneId] = useState<string>('');
  const [zoneNotice, setZoneNotice] = useState<{
    kind: 'duplicate' | 'mismatch';
    zoneCode: string;
  } | null>(null);

  const role = user?.role ?? null;
  const isOwner = role === 'OWNER';
  const isAdmin = role === 'ADMIN';
  const isExpert = role === 'EXPERT';
  const hasSupportedCareRole = isCarePlannerRole(role);
  const ownerFarmId = resolveOwnerFarmId(user);
  const actorScopeKey = buildCarePlannerActorScopeKey(user);
  const isOwnerInvalidFarm = Boolean(user && isOwner && !ownerFarmId);

  const activeLoadKey =
    open && seed && user && hasSupportedCareRole && !isOwnerInvalidFarm && actorScopeKey
      ? `${actorScopeKey}|${seed.seedKey}`
      : null;

  const latestScopeMetaRef = useRef({
    activeLoadKey: null as string | null,
    actorScopeKey: null as string | null,
    role: null as string | null,
  });
  latestScopeMetaRef.current = {
    activeLoadKey,
    actorScopeKey,
    role,
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      scopeRequestGenRef.current += 1;
      scopeInFlightRef.current = false;
      scopeAbortRef.current?.abort();
      scopeAbortRef.current = null;
    };
  }, []);

  const runScopeFetch = useCallback(
    (
      targetLoadKey: string,
      targetActorKey: string,
      targetRole: 'ADMIN' | 'OWNER',
      deferInitialState: boolean
    ) => {
      scopeAbortRef.current?.abort();
      const ctrl = new AbortController();
      scopeAbortRef.current = ctrl;
      const reqGen = ++scopeRequestGenRef.current;
      scopeInFlightRef.current = true;

      const initUiState = () => {
        if (!mountedRef.current || ctrl.signal.aborted || scopeRequestGenRef.current !== reqGen) {
          return;
        }
        setScopeLoading(true);
        setScopeSelectionKey(targetLoadKey);
        setSelectedZoneId('');
        setZoneNotice(null);
        if (targetRole === 'ADMIN') {
          setAdminSelectedFarmId('');
        }
        setScopeState((prev) =>
          prev.loadKey === targetLoadKey && prev.status === 'error'
            ? { ...prev, farms: [], zones: [] }
            : { ...EMPTY_SCOPE_STATE, loadKey: targetLoadKey }
        );
      };

      if (deferInitialState) {
        queueMicrotask(initUiState);
      } else {
        initUiState();
      }

      const isStaleAttempt = () =>
        !mountedRef.current ||
        ctrl.signal.aborted ||
        scopeRequestGenRef.current !== reqGen ||
        latestScopeMetaRef.current.activeLoadKey !== targetLoadKey ||
        latestScopeMetaRef.current.actorScopeKey !== targetActorKey ||
        latestScopeMetaRef.current.role !== targetRole;

      const requestPromise: Promise<{ farms: Farm[] | null; zones: Zone[] | null }> =
        targetRole === 'ADMIN'
          ? Promise.all([getFarms(ctrl.signal), getZones(ctrl.signal)]).then(
              ([rawFarms, rawZones]) => ({
                farms: parseCarePlannerFarmList(rawFarms),
                zones: parseCarePlannerZoneList(rawZones),
              })
            )
          : getZones(ctrl.signal).then((rawZones) => ({
              farms: [],
              zones: parseCarePlannerZoneList(rawZones),
            }));

      requestPromise
        .then(({ farms: parsedFarms, zones: parsedZones }) => {
          if (isStaleAttempt()) return;
          if ((targetRole === 'ADMIN' && parsedFarms === null) || parsedZones === null) {
            setScopeState({
              loadKey: targetLoadKey,
              status: 'error',
              farms: [],
              zones: [],
              errorKind: 'malformed',
              errorMessage: t('Dữ liệu nông trại hoặc khu vực trả về từ máy chủ không hợp lệ.'),
            });
            setSelectedZoneId('');
            setZoneNotice(null);
            if (targetRole === 'ADMIN') setAdminSelectedFarmId('');
            return;
          }
          setScopeState({
            loadKey: targetLoadKey,
            status: 'ready',
            farms: parsedFarms ?? [],
            zones: parsedZones,
            errorKind: null,
            errorMessage: null,
          });
        })
        .catch((err: unknown) => {
          if (isStaleAttempt()) return;
          const classified = classifyCareScopeFetchError(err, targetRole === 'OWNER');
          setScopeState({
            loadKey: targetLoadKey,
            status: 'error',
            farms: [],
            zones: [],
            errorKind: classified.kind,
            errorMessage: t(classified.messageKey),
          });
          setSelectedZoneId('');
          setZoneNotice(null);
          if (targetRole === 'ADMIN') setAdminSelectedFarmId('');
        })
        .finally(() => {
          if (scopeRequestGenRef.current === reqGen) {
            scopeInFlightRef.current = false;
          }
          if (!isStaleAttempt()) {
            setScopeLoading(false);
          }
        });
    },
    []
  );

  // Fetch current authorized scope when dialog opens or actor/role/seed changes
  useEffect(() => {
    if (!activeLoadKey || !actorScopeKey || !isCarePlannerRole(role)) {
      scopeRequestGenRef.current += 1;
      scopeInFlightRef.current = false;
      scopeAbortRef.current?.abort();
      scopeAbortRef.current = null;
      queueMicrotask(() => {
        if (!mountedRef.current || latestScopeMetaRef.current.activeLoadKey !== null) return;
        setScopeLoading(false);
        setScopeState(EMPTY_SCOPE_STATE);
        setScopeSelectionKey(null);
        setAdminSelectedFarmId('');
        setSelectedZoneId('');
        setZoneNotice(null);
      });
      return;
    }

    runScopeFetch(activeLoadKey, actorScopeKey, role, true);

    return () => {
      scopeRequestGenRef.current += 1;
      scopeInFlightRef.current = false;
      scopeAbortRef.current?.abort();
      scopeAbortRef.current = null;
    };
  }, [activeLoadKey, actorScopeKey, role, runScopeFetch]);

  const handleRetryScope = () => {
    if (!activeLoadKey || !actorScopeKey || !isCarePlannerRole(role)) return;
    if (scopeInFlightRef.current || effectiveScopeLoading) return;
    runScopeFetch(activeLoadKey, actorScopeKey, role, false);
  };

  // Scope-matched values so role/actor switches or close clear stale data synchronously on render
  const scopeMatchesActive = Boolean(activeLoadKey && scopeState.loadKey === activeLoadKey);
  const selectionMatchesActive = Boolean(activeLoadKey && scopeSelectionKey === activeLoadKey);
  const effectiveFarms = scopeMatchesActive ? scopeState.farms : [];
  const effectiveZones = scopeMatchesActive ? scopeState.zones : [];
  const effectiveScopeStatus = scopeMatchesActive ? scopeState.status : 'idle';
  const effectiveScopeLoadError = scopeMatchesActive ? scopeState.errorMessage : null;
  const effectiveScopeLoading = Boolean(activeLoadKey) && (scopeLoading || !scopeMatchesActive);

  const effectiveAdminSelectedFarmId = selectionMatchesActive ? adminSelectedFarmId : '';
  const effectiveSelectedZoneId = selectionMatchesActive ? selectedZoneId : '';
  const effectiveZoneNotice = selectionMatchesActive ? zoneNotice : null;

  const resolvedFarmId = isOwner
    ? ownerFarmId
    : isAdmin && effectiveScopeStatus === 'ready' && effectiveFarms.some((f) => String(f.id) === effectiveAdminSelectedFarmId)
    ? effectiveAdminSelectedFarmId
    : null;

  const scopedZones = useMemo(
    () =>
      effectiveScopeStatus === 'ready' && !effectiveScopeLoadError
        ? filterZonesForFarm(effectiveZones, resolvedFarmId)
        : [],
    [effectiveScopeStatus, effectiveScopeLoadError, effectiveZones, resolvedFarmId]
  );

  // Re-evaluate safe zone seeding whenever verified farm or zone list changes
  const seedKey = seed?.seedKey ?? null;
  const seedChatZoneCode = seed?.chatZoneCode ?? null;
  useEffect(() => {
    if (
      !open ||
      !seedKey ||
      !activeLoadKey ||
      effectiveScopeLoading ||
      effectiveScopeStatus !== 'ready' ||
      effectiveScopeLoadError ||
      !resolvedFarmId
    ) {
      return;
    }
    queueMicrotask(() => {
      if (latestScopeMetaRef.current.activeLoadKey !== activeLoadKey) return;
      const currentStillValid = scopedZones.some((z) => String(z.id) === effectiveSelectedZoneId);
      if (currentStillValid) return;

      const chatZone = seedChatZoneCode?.trim();
      if (!chatZone) {
        setScopeSelectionKey(activeLoadKey);
        setSelectedZoneId('');
        setZoneNotice(null);
        return;
      }

      const matches = scopedZones.filter(
        (z) => z.code === chatZone || (z.name && z.name === chatZone)
      );
      setScopeSelectionKey(activeLoadKey);
      if (matches.length === 1) {
        setSelectedZoneId(String(matches[0].id));
        setZoneNotice(null);
      } else if (matches.length > 1) {
        setSelectedZoneId('');
        setZoneNotice({ kind: 'duplicate', zoneCode: chatZone });
      } else {
        setSelectedZoneId('');
        setZoneNotice({ kind: 'mismatch', zoneCode: chatZone });
      }
    });
  }, [
    open,
    seedKey,
    seedChatZoneCode,
    activeLoadKey,
    effectiveScopeLoading,
    effectiveScopeStatus,
    effectiveScopeLoadError,
    resolvedFarmId,
    effectiveSelectedZoneId,
    scopedZones,
  ]);

  // Accessible Escape & Focus trap + Focus restoration (respects child CareModalDialog stacking)
  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 20);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.querySelectorAll('[role="dialog"]').length > 1) {
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (focusable.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey) {
          if (
            document.activeElement === first ||
            !dialogRef.current.contains(document.activeElement)
          ) {
            e.preventDefault();
            last.focus();
          }
        } else if (
          document.activeElement === last ||
          !dialogRef.current.contains(document.activeElement)
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      if (previousFocusRef.current && previousFocusRef.current.isConnected) {
        previousFocusRef.current.focus();
      }
    };
  }, [open]);

  if (!open || !seed) return null;

  const selectedZoneObj =
    scopedZones.find((z) => String(z.id) === effectiveSelectedZoneId) ?? null;

  const matchedZoneFarmName =
    resolvedFarmId
      ? scopedZones
          .find((z) => typeof z.farmName === 'string' && z.farmName.trim().length > 0)
          ?.farmName?.trim() ?? null
      : null;
  const matchedOverviewFarmName =
    isOwner &&
    resolvedFarmId &&
    resolvedFarmId === ownerFarmId &&
    (overview?.selectedFarmId === null ||
      overview?.selectedFarmId === undefined ||
      parsePositiveFarmId(overview.selectedFarmId) === parsePositiveFarmId(resolvedFarmId)) &&
    typeof overview?.data?.farmName === 'string' &&
    overview.data.farmName.trim().length > 0
      ? overview.data.farmName.trim()
      : null;

  const activeFarmName = resolvedFarmId
    ? (isAdmin
        ? effectiveFarms.find((f) => String(f.id) === resolvedFarmId)?.name
        : matchedZoneFarmName ?? matchedOverviewFarmName) ??
      t('Nông trại #{0}', [resolvedFarmId])
    : null;

  const activeZoneLabel = selectedZoneObj
    ? selectedZoneObj.name && selectedZoneObj.name !== selectedZoneObj.code
      ? `${selectedZoneObj.name} (${selectedZoneObj.code})`
      : selectedZoneObj.code
    : '—';

  const conversationSwitched = Boolean(
    seed.originConversationId &&
      currentConversationId &&
      seed.originConversationId !== currentConversationId
  );

  const canMountWorkflowHost = Boolean(
    open &&
      seed &&
      user &&
      hasSupportedCareRole &&
      !isOwnerInvalidFarm &&
      scopeMatchesActive &&
      effectiveScopeStatus === 'ready' &&
      !effectiveScopeLoading &&
      !effectiveScopeLoadError &&
      resolvedFarmId &&
      effectiveSelectedZoneId &&
      selectedZoneObj &&
      parsePositiveFarmId(selectedZoneObj.farmId) === parsePositiveFarmId(resolvedFarmId)
  );

  const dialogContent = (
    <div
      data-testid="care-inline-planner-dialog"
      className="fixed inset-0 z-[60] flex justify-end bg-slate-900/55 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inline-care-dialog-title"
    >
      <div
        ref={dialogRef}
        className="w-full max-w-4xl h-full bg-bg border-l border-border shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="px-4 sm:px-6 py-3.5 border-b border-border bg-surface flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="inline-care-dialog-title"
                className="text-base sm:text-lg font-bold text-text"
              >
                {t('Lập lịch chăm sóc')}
              </h2>
              {seed.isHistorical && (
                <CareBadge tone="info">{t('Mở từ tin nhắn lịch sử')}</CareBadge>
              )}
              {seed.windowDays !== null && seed.windowDays !== undefined && (
                <CareBadge tone="neutral">{t('Gợi ý {0} ngày', [seed.windowDays])}</CareBadge>
              )}
            </div>
            <p className="text-xs text-text-secondary">
              {t(
                'Chọn và xác nhận đúng nông trại / khu vực hiện hành trước khi gửi yêu cầu AI hoặc lưu bản nháp.'
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canMountWorkflowHost && resolvedFarmId && effectiveSelectedZoneId && (
              <Link
                to={`/care?farmId=${encodeURIComponent(resolvedFarmId)}&zoneId=${encodeURIComponent(effectiveSelectedZoneId)}`}
                className="min-h-[44px] px-3 rounded-lg border border-border bg-surface hover:bg-surface-hover text-xs font-semibold text-text inline-flex items-center"
              >
                {t('Mở trang Lịch chăm sóc')}
              </Link>
            )}
            <button
              ref={closeBtnRef}
              type="button"
              data-testid="btn-close-inline-care"
              onClick={onClose}
              aria-label={t('Đóng')}
              className="min-h-[44px] min-w-[44px] px-3 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                close
              </span>
              <span>{t('Đóng')}</span>
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 space-y-5">
          {conversationSwitched && (
            <div data-testid="inline-care-conversation-changed-notice">
              <CareNoticeBanner
                tone="info"
                role="status"
                icon="swap_horiz"
                title={t('Đã chuyển sang cuộc trò chuyện khác')}
                description={t(
                  'Quy trình lập lịch trong hộp thoại vẫn gắn với khu vực đã chọn và không tự hủy yêu cầu đã gửi hay gắn nhầm kết quả vào tin nhắn mới.'
                )}
              />
            </div>
          )}

          {!user ? (
            <div data-testid="inline-care-auth-required">
              <CareNoticeBanner
                tone="warning"
                role="alert"
                icon="lock"
                title={t('Phiên đăng nhập chưa sẵn sàng')}
                description={t('Vui lòng đăng nhập lại trước khi mở quy trình lập lịch chăm sóc.')}
              />
            </div>
          ) : isExpert || !hasSupportedCareRole ? (
            <div data-testid="inline-care-role-blocked">
              <CareNoticeBanner
                tone="warning"
                role="alert"
                icon="lock"
                title={t('Tài khoản Chuyên gia không có quyền lập lịch chăm sóc')}
                description={t('Chỉ Quản trị viên (ADMIN) hoặc Chủ vườn (OWNER) mới có quyền mở và xác nhận lịch chăm sóc.')}
              />
            </div>
          ) : isOwnerInvalidFarm ? (
            <div data-testid="inline-care-owner-invalid-farm-notice">
              <CareNoticeBanner
                tone="error"
                role="alert"
                icon="error"
                title={t('Phiên Chủ vườn chưa có nông trại hợp lệ')}
                description={t(
                  'Tài khoản OWNER hiện thiếu hoặc không hợp lệ farmId nên không thể tải danh sách khu vực.'
                )}
              />
            </div>
          ) : (
            <>
              {/* Explicit Farm & Zone Scope Confirmation */}
              <section
                data-testid="inline-care-scope-selector"
                className="rounded-2xl border border-border bg-surface p-4 sm:p-5 shadow-xs space-y-3"
              >
                <h3 className="text-sm font-bold text-text">
                  {t('Phạm vi nông trại và khu vực áp dụng')}
                </h3>

                {effectiveScopeLoadError && (
                  <div data-testid="inline-care-scope-error" className="space-y-2.5">
                    <CareNoticeBanner
                      tone="error"
                      role="alert"
                      icon="error"
                      title={effectiveScopeLoadError}
                    />
                    <button
                      type="button"
                      data-testid="btn-retry-inline-care-scope"
                      disabled={effectiveScopeLoading}
                      onClick={handleRetryScope}
                      className="min-h-[44px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover disabled:opacity-60 text-xs font-semibold text-text inline-flex items-center cursor-pointer"
                    >
                      {effectiveScopeLoading
                        ? t('Đang tải lại phạm vi…')
                        : t('Thử tải lại danh sách')}
                    </button>
                  </div>
                )}

                {effectiveScopeLoading && !effectiveScopeLoadError && (
                  <p
                    data-testid="inline-care-scope-loading"
                    className="text-xs text-text-secondary"
                  >
                    {t('Đang tải danh sách phạm vi hiện hành…')}
                  </p>
                )}

                {!effectiveScopeLoading &&
                  !effectiveScopeLoadError &&
                  effectiveScopeStatus === 'ready' &&
                  isAdmin &&
                  effectiveFarms.length === 0 && (
                    <div data-testid="inline-care-farms-empty">
                      <CareNoticeBanner
                        tone="info"
                        role="status"
                        icon="info"
                        title={t('Hiện chưa có nông trại nào khả dụng để lập lịch.')}
                      />
                    </div>
                  )}

                {!effectiveScopeLoading &&
                  !effectiveScopeLoadError &&
                  effectiveScopeStatus === 'ready' &&
                  resolvedFarmId &&
                  scopedZones.length === 0 && (
                    <div data-testid="inline-care-zones-empty">
                      <CareNoticeBanner
                        tone="info"
                        role="status"
                        icon="info"
                        title={t('Nông trại này hiện chưa có khu vực nào để lập lịch.')}
                        description={t(
                          'Danh sách khu vực từ máy chủ đang trống. Vui lòng tạo hoặc gán khu vực trước khi lập lịch.'
                        )}
                      />
                    </div>
                  )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="inline-care-farm-select"
                      className="block text-xs font-semibold text-text-secondary"
                    >
                      {t('Nông trại')}
                    </label>
                    {isOwner ? (
                      <div
                        data-testid="inline-care-owner-farm-locked"
                        className="min-h-[44px] px-3 py-2 rounded-lg border border-border bg-bg/60 text-sm font-semibold text-text flex items-center justify-between gap-2"
                      >
                        <span className="truncate">{activeFarmName ?? '—'}</span>
                        <CareBadge tone="neutral">{t('Cố định theo OWNER')}</CareBadge>
                      </div>
                    ) : (
                      <select
                        id="inline-care-farm-select"
                        data-testid="inline-care-farm-select"
                        disabled={
                          effectiveScopeLoading ||
                          Boolean(effectiveScopeLoadError) ||
                          effectiveScopeStatus !== 'ready' ||
                          effectiveFarms.length === 0
                        }
                        value={effectiveAdminSelectedFarmId}
                        onChange={(e) => {
                          setScopeSelectionKey(activeLoadKey);
                          setAdminSelectedFarmId(e.target.value);
                          setSelectedZoneId('');
                          setZoneNotice(null);
                        }}
                        className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text disabled:opacity-60"
                      >
                        <option value="">{t('-- Chọn nông trại --')}</option>
                        {effectiveFarms.map((f) => (
                          <option key={f.id} value={String(f.id)}>
                            {f.name} (#{f.id})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="inline-care-zone-select"
                      className="block text-xs font-semibold text-text-secondary"
                    >
                      {t('Khu vực')}
                    </label>
                    <select
                      id="inline-care-zone-select"
                      data-testid="inline-care-zone-select"
                      disabled={
                        !resolvedFarmId ||
                        effectiveScopeLoading ||
                        Boolean(effectiveScopeLoadError) ||
                        effectiveScopeStatus !== 'ready' ||
                        scopedZones.length === 0
                      }
                      value={effectiveSelectedZoneId}
                      onChange={(e) => {
                        setScopeSelectionKey(activeLoadKey);
                        setSelectedZoneId(e.target.value);
                        setZoneNotice(null);
                      }}
                      className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text disabled:opacity-60"
                    >
                      <option value="">{t('-- Chọn khu vực --')}</option>
                      {scopedZones.map((z) => (
                        <option key={z.id} value={String(z.id)}>
                          {z.name && z.name !== z.code
                            ? `${z.name} (${z.code} · #${z.id})`
                            : `${z.code} (#${z.id})`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {effectiveZoneNotice?.kind === 'duplicate' && (
                  <div data-testid="inline-care-duplicate-zone-notice">
                    <CareNoticeBanner
                      tone="warning"
                      role="alert"
                      icon="warning"
                      title={t('Có nhiều khu vực trùng tên "{0}"', [effectiveZoneNotice.zoneCode])}
                      description={t(
                        'Vui lòng chọn đích danh khu vực (#mã) trước khi lập đề xuất để tránh gửi nhầm khu vực.'
                      )}
                    />
                  </div>
                )}

                {effectiveZoneNotice?.kind === 'mismatch' && (
                  <div data-testid="inline-care-zone-mismatch-notice">
                    <CareNoticeBanner
                      tone="warning"
                      role="alert"
                      icon="warning"
                      title={t('Khu vực "{0}" không khớp nông trại đang chọn', [
                        effectiveZoneNotice.zoneCode,
                      ])}
                      description={t(
                        'Không tự chọn khu vực khác nông trại. Vui lòng chọn một khu vực thuộc nông trại này.'
                      )}
                    />
                  </div>
                )}

                {!canMountWorkflowHost &&
                  !effectiveScopeLoading &&
                  !effectiveScopeLoadError &&
                  scopedZones.length > 0 && (
                    <p className="text-xs text-text-secondary">
                      {!resolvedFarmId
                        ? t('Hãy chọn nông trại quản lý trước khi mở biểu mẫu chăm sóc.')
                        : t('Hãy chọn đúng khu vực trong danh sách trên để tải ngữ cảnh và tiếp tục.')}
                    </p>
                  )}
              </section>

              {canMountWorkflowHost && user && resolvedFarmId && effectiveSelectedZoneId && (
                <CareInlinePlannerHostBody
                  key={`${String(user.id)}:${resolvedFarmId}:${effectiveSelectedZoneId}`}
                  actorId={user.id}
                  farmId={resolvedFarmId}
                  zoneId={effectiveSelectedZoneId}
                  zoneLabel={activeZoneLabel}
                  seed={seed}
                  onClose={onClose}
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(dialogContent, document.body)
    : dialogContent;
}
