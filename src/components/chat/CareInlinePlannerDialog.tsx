import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { t } from '../../i18n';
import { useAuth } from '../../hooks/useAuth';
import { getFarms } from '../../api/farms';
import { getZones } from '../../api/zones';
import type { Farm } from '../../types/farm';
import type { Zone } from '../../types/zone';
import { normalizeCareText } from '../../utils/carePlanCanonical';
import { useCareWorkflowHost } from '../../hooks/useCareWorkflowHost';
import { CareWorkflowHostContent } from '../care/CareWorkflowHostContent';
import { CareBadge, CareNoticeBanner } from '../care/CareCommon';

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
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [farms, setFarms] = useState<Farm[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [scopeLoading, setScopeLoading] = useState(false);
  const [scopeLoadError, setScopeLoadError] = useState<string | null>(null);

  const isOwner = user?.role === 'OWNER';
  const isAdmin = user?.role === 'ADMIN';
  const isExpert = user?.role === 'EXPERT';

  const ownerFarmId =
    isOwner && user?.farmId && user.farmId > 0 ? String(user.farmId) : null;

  const [adminSelectedFarmId, setAdminSelectedFarmId] = useState<string>('');
  const [selectedZoneId, setSelectedZoneId] = useState<string>('');
  const [zoneNotice, setZoneNotice] = useState<{
    kind: 'duplicate' | 'mismatch';
    zoneCode: string;
  } | null>(null);

  const resolvedFarmId = isOwner ? ownerFarmId : adminSelectedFarmId || null;

  // Reset scope state cleanly when seed or open state changes
  useEffect(() => {
    if (!open || !seed) return;
    queueMicrotask(() => {
      setSelectedZoneId('');
      setZoneNotice(null);
      if (isAdmin) {
        setAdminSelectedFarmId('');
      }
    });
  }, [open, seed?.seedKey, isAdmin]);

  // Fetch current authorized farms and zones when dialog opens
  useEffect(() => {
    if (!open || !user || isExpert) return;
    const ctrl = new AbortController();
    queueMicrotask(() => {
      setScopeLoading(true);
      setScopeLoadError(null);
    });
    Promise.all([getFarms(ctrl.signal), getZones(ctrl.signal)])
      .then(([farmList, zoneList]) => {
        if (ctrl.signal.aborted) return;
        setFarms(Array.isArray(farmList) ? farmList : []);
        setZones(Array.isArray(zoneList) ? zoneList : []);
      })
      .catch(() => {
        if (ctrl.signal.aborted) return;
        setScopeLoadError(t('Không thể tải danh sách nông trại và khu vực hiện hành.'));
      })
      .finally(() => {
        if (!ctrl.signal.aborted) {
          setScopeLoading(false);
        }
      });
    return () => {
      ctrl.abort();
    };
  }, [open, user, isExpert, seed?.seedKey]);

  const scopedZones = resolvedFarmId
    ? zones.filter((z) => String(z.farmId ?? '') === resolvedFarmId)
    : [];

  // Re-evaluate safe zone seeding whenever farm or zone list changes
  useEffect(() => {
    if (!open || !seed || scopeLoading || !resolvedFarmId) return;
    queueMicrotask(() => {
      const currentStillValid = scopedZones.some((z) => String(z.id) === selectedZoneId);
      if (currentStillValid) return;

      const chatZone = seed.chatZoneCode?.trim();
      if (!chatZone) {
        setSelectedZoneId('');
        setZoneNotice(null);
        return;
      }

      const matches = scopedZones.filter(
        (z) => z.code === chatZone || (z.name && z.name === chatZone)
      );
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
    seed,
    scopeLoading,
    resolvedFarmId,
    zones,
    selectedZoneId,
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

  const selectedZoneObj = scopedZones.find((z) => String(z.id) === selectedZoneId) ?? null;
  const activeFarmName = resolvedFarmId
    ? farms.find((f) => String(f.id) === resolvedFarmId)?.name ??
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
    user && !isExpert && resolvedFarmId && selectedZoneId && selectedZoneObj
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
            {resolvedFarmId && selectedZoneId && (
              <Link
                to={`/care?farmId=${encodeURIComponent(resolvedFarmId)}&zoneId=${encodeURIComponent(selectedZoneId)}`}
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

          {isExpert ? (
            <CareNoticeBanner
              tone="warning"
              role="alert"
              icon="lock"
              title={t('Tài khoản Chuyên gia không có quyền lập lịch chăm sóc')}
              description={t('Chỉ Quản trị viên (ADMIN) hoặc Chủ vườn (OWNER) mới có quyền mở và xác nhận lịch chăm sóc.')}
            />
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

                {scopeLoadError && (
                  <CareNoticeBanner tone="error" role="alert" icon="error" title={scopeLoadError} />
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
                        value={adminSelectedFarmId}
                        onChange={(e) => {
                          setAdminSelectedFarmId(e.target.value);
                          setSelectedZoneId('');
                          setZoneNotice(null);
                        }}
                        className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                      >
                        <option value="">{t('-- Chọn nông trại --')}</option>
                        {farms.map((f) => (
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
                      disabled={!resolvedFarmId || scopeLoading}
                      value={selectedZoneId}
                      onChange={(e) => {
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

                {zoneNotice?.kind === 'duplicate' && (
                  <div data-testid="inline-care-duplicate-zone-notice">
                    <CareNoticeBanner
                      tone="warning"
                      role="alert"
                      icon="warning"
                      title={t('Có nhiều khu vực trùng tên "{0}"', [zoneNotice.zoneCode])}
                      description={t(
                        'Vui lòng chọn đích danh khu vực (#mã) trước khi lập đề xuất để tránh gửi nhầm khu vực.'
                      )}
                    />
                  </div>
                )}

                {zoneNotice?.kind === 'mismatch' && (
                  <div data-testid="inline-care-zone-mismatch-notice">
                    <CareNoticeBanner
                      tone="warning"
                      role="alert"
                      icon="warning"
                      title={t('Khu vực "{0}" không khớp nông trại đang chọn', [zoneNotice.zoneCode])}
                      description={t(
                        'Không tự chọn khu vực khác nông trại. Vui lòng chọn một khu vực thuộc nông trại này.'
                      )}
                    />
                  </div>
                )}

                {!canMountWorkflowHost && !scopeLoading && (
                  <p className="text-xs text-text-secondary">
                    {!resolvedFarmId
                      ? t('Hãy chọn nông trại quản lý trước khi mở biểu mẫu chăm sóc.')
                      : t('Hãy chọn đúng khu vực trong danh sách trên để tải ngữ cảnh và tiếp tục.')}
                  </p>
                )}
              </section>

              {canMountWorkflowHost && user && resolvedFarmId && selectedZoneId && (
                <CareInlinePlannerHostBody
                  key={`${String(user.id)}:${resolvedFarmId}:${selectedZoneId}`}
                  actorId={user.id}
                  farmId={resolvedFarmId}
                  zoneId={selectedZoneId}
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
