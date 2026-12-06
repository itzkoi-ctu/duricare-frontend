import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLanguage } from '../i18n/useLanguage';
import { useNotificationSettings } from '../hooks/useNotificationSettings';
import { t } from '../i18n';
import { NotificationGuideCard } from '../components/notifications/NotificationGuideCard';
import { TelegramBindingCard } from '../components/notifications/TelegramBindingCard';
import { ZoneSubscriptionList } from '../components/notifications/ZoneSubscriptionList';
import { NotificationRecoveryPanel } from '../components/notifications/NotificationRecoveryPanel';
import { DisconnectTelegramDialog } from '../components/notifications/DisconnectTelegramDialog';
import { UnsavedNotificationDialog } from '../components/notifications/UnsavedNotificationDialog';

export default function NotificationSettingsPage() {
  useLanguage();
  const navigate = useNavigate();
  const state = useNotificationSettings();
  const disconnectTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [pendingLeaveTarget, setPendingLeaveTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!state.hasDirtyZones) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [state.hasDirtyZones]);

  useEffect(() => {
    if (!state.hasDirtyZones) return;
    const handleLinkClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      const targetEl = event.target as HTMLElement | null;
      const anchor = targetEl?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== '_self') return;
      const hrefAttr = anchor.getAttribute('href');
      if (!hrefAttr || hrefAttr.startsWith('http://') || hrefAttr.startsWith('https://') || hrefAttr.startsWith('#')) {
        return;
      }
      const url = new URL(anchor.href, window.location.origin);
      if (url.origin !== window.location.origin || url.pathname === '/settings/notifications') {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      setPendingLeaveTarget(url.pathname + url.search + url.hash);
    };
    document.addEventListener('click', handleLinkClick, true);
    return () => document.removeEventListener('click', handleLinkClick, true);
  }, [state.hasDirtyZones]);

  const unsavedOpen =
    state.pendingFarmSwitchId !== null || pendingLeaveTarget !== null;

  const handleStayUnsaved = () => {
    state.cancelPendingFarmSwitch();
    setPendingLeaveTarget(null);
  };

  const handleDiscardUnsaved = () => {
    if (state.pendingFarmSwitchId !== null) {
      state.confirmPendingFarmSwitch();
      return;
    }
    if (pendingLeaveTarget !== null) {
      const nextTarget = pendingLeaveTarget;
      setPendingLeaveTarget(null);
      navigate(nextTarget);
    }
  };

  const showCompactStatusBar =
    state.telegram !== null &&
    (state.telegram.status === 'ACTIVE' ||
      state.telegram.status === 'BLOCKED' ||
      state.telegram.status === 'RELINK_REQUIRED') &&
    state.linkPhase === 'idle';

  return (
    <div className="bg-bg min-h-full">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Page Header */}
        <header className="space-y-1.5">
          <p className="text-xs font-medium text-text-secondary">
            {t('Cá nhân / Nhận thông báo')}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-text tracking-tight">
            {t('Nhận thông báo')}
          </h1>
          <p className="text-sm text-text-secondary">
            {t('Chọn khu vực và loại cảnh báo gửi riêng đến Telegram của bạn.')}
          </p>
        </header>

        {/* Forbidden / Role Denied */}
        {state.pageStatus === 'forbidden' && (
          <section
            role="alert"
            className="rounded-xl border border-border bg-surface p-6 max-w-3xl space-y-4"
          >
            <div className="rounded-xl border border-status-error-border bg-status-error-bg p-5 space-y-2">
              <div className="flex items-start gap-2.5">
                <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-status-error shrink-0 mt-0.5">
                  lock
                </span>
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-text">
                    {t('Bạn không có quyền truy cập cài đặt nhận thông báo')}
                  </h2>
                  <p className="text-sm text-text-secondary">
                    {t('Tính năng nhận thông báo theo khu vực chỉ áp dụng cho Quản trị viên hoặc Chủ vườn.')}
                  </p>
                </div>
              </div>
            </div>
            <div>
              <Link
                to="/"
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text inline-flex items-center justify-center"
              >
                {t('Về trang chính')}
              </Link>
            </div>
          </section>
        )}

        {/* Feature Flag Disabled */}
        {state.pageStatus === 'disabled' && (
          <section
            aria-label={t('Tính năng đang tạm tắt')}
            className="rounded-xl border border-border bg-surface p-6 max-w-3xl space-y-4"
          >
            <div className="rounded-xl border border-status-warning-border bg-status-warning-bg p-5 space-y-3">
              <div className="flex items-start gap-2.5">
                <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-status-warning shrink-0 mt-0.5">
                  warning
                </span>
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-text">
                    {t('Tính năng đang tạm tắt')}
                  </h2>
                  <p className="text-sm text-text-secondary">
                    {t('Chưa thể quản lý liên kết Telegram hoặc đăng ký khu vực lúc này. Cảnh báo trong ứng dụng vẫn xem được.')}
                  </p>
                </div>
              </div>
              <div className="pl-0 sm:pl-7">
                <Link
                  to="/alerts"
                  className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text inline-flex items-center justify-center"
                >
                  {t('Xem cảnh báo trong ứng dụng')}
                </Link>
              </div>
            </div>
            <p className="text-sm text-text-secondary">
              {t('Bạn không cần tạo lại tài khoản. Hãy quay lại khi tính năng được mở.')}
            </p>
          </section>
        )}

        {/* Schema Not Ready */}
        {state.pageStatus === 'not_ready' && (
          <section
            aria-label={t('Hệ thống thông báo đang khởi tạo')}
            className="rounded-xl border border-border bg-surface p-6 max-w-3xl space-y-4"
          >
            <div className="rounded-xl border border-status-warning-border bg-status-warning-bg p-5 space-y-3">
              <div className="flex items-start gap-2.5">
                <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-status-warning shrink-0 mt-0.5">
                  build
                </span>
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-text">
                    {t('Chức năng thông báo đang bảo trì')}
                  </h2>
                  <p className="text-sm text-text-secondary">
                    {t('Dịch vụ thông báo Telegram đang được cập nhật cấu hình. Vui lòng thử lại sau ít phút.')}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2.5 pl-0 sm:pl-7">
                <button
                  type="button"
                  onClick={() => void state.bootstrap(state.selectedFarmId)}
                  className="min-h-[44px] px-4 rounded-lg bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-sm font-semibold cursor-pointer"
                >
                  {t('Thử lại')}
                </button>
                <Link
                  to="/alerts"
                  className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text inline-flex items-center justify-center"
                >
                  {t('Xem cảnh báo trong ứng dụng')}
                </Link>
              </div>
            </div>
          </section>
        )}

        {/* Initial Bootstrap Loading */}
        {state.pageStatus === 'loading' && (
          <section className="rounded-xl border border-border bg-surface p-8 max-w-3xl flex flex-col items-center justify-center gap-3 text-center">
            <span aria-hidden="true" className="material-symbols-outlined text-3xl animate-spin text-brand-primary">
              progress_activity
            </span>
            <p className="text-sm font-semibold text-text">
              {t('Đang tải cài đặt nhận thông báo...')}
            </p>
            <p className="text-xs text-text-secondary">
              {t('Đang kiểm tra trạng thái liên kết Telegram và danh sách khu vực.')}
            </p>
          </section>
        )}

        {/* Initial Bootstrap Read Error */}
        {state.pageStatus === 'error' && (
          <section className="rounded-xl border border-border bg-surface p-6 max-w-3xl">
            <div
              role="alert"
              className="rounded-xl border border-status-error-border bg-status-error-bg p-5 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-status-error shrink-0 mt-0.5">
                  warning
                </span>
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-text">
                    {t('Chưa tải được cài đặt')}
                  </h2>
                  <p className="text-sm text-text-secondary">
                    {state.pageErrorText ?? t('Dịch vụ tạm thời chưa phản hồi. Chưa thể xác định trạng thái liên kết hoặc lựa chọn khu vực.')}
                  </p>
                </div>
              </div>
              <div className="pl-0 sm:pl-7">
                <button
                  type="button"
                  onClick={() => void state.bootstrap(state.selectedFarmId)}
                  className="min-h-[44px] px-5 rounded-lg bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-sm font-semibold cursor-pointer"
                >
                  {t('Thử lại')}
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Ready Workspace */}
        {state.pageStatus === 'ready' && state.telegram && (
          <>
            {state.permissionNotice && (
              <div
                role="alert"
                className="rounded-xl border border-status-warning-border bg-status-warning-bg p-4 flex items-center justify-between gap-3 text-sm text-text"
              >
                <span>{state.permissionNotice}</span>
                <button
                  type="button"
                  onClick={state.dismissPermissionNotice}
                  className="min-h-[44px] px-3 rounded-lg hover:bg-surface/60 text-sm font-semibold cursor-pointer"
                >
                  {t('Đã hiểu')}
                </button>
              </div>
            )}

            {/* Inline Bot Guide / Step-by-step View */}
            {state.botGuideOpen ? (
              <section
                aria-label={t('Hướng dẫn liên kết và sử dụng bot Telegram')}
                className="rounded-xl border border-border bg-surface p-6 max-w-3xl space-y-5"
              >
                <div className="space-y-1">
                  <h2 className="text-lg font-bold text-text">{t('Cách liên kết Telegram')}</h2>
                  <p className="text-sm text-text-secondary">
                    {t('Các bước liên kết tài khoản cá nhân để nhận cảnh báo từ DuriCare.')}
                  </p>
                </div>

                <ol className="rounded-xl border border-border bg-bg p-5 space-y-4 text-sm">
                  <li className="space-y-1">
                    <p className="font-bold text-text">{t('1. Tạo liên kết riêng trong DuriCare')}</p>
                    <p className="text-text-secondary">
                      {t('Nhấn Liên kết Telegram để nhận liên kết dùng một lần, mở trực tiếp bot DuriCare.')}
                    </p>
                  </li>
                  <li className="space-y-1">
                    <p className="font-bold text-text">{t('2. Bấm Start trong ứng dụng Telegram')}</p>
                    <p className="text-text-secondary">
                      {t('Không gửi email hay mật khẩu. Sau khi bấm Start, quay lại DuriCare để xác nhận đúng tài khoản Telegram của bạn.')}
                    </p>
                  </li>
                  <li className="space-y-1">
                    <p className="font-bold text-text">{t('3. Chọn từng khu vực muốn nhận thông báo')}</p>
                    <p className="text-text-secondary">
                      {t('Cảnh báo ngưỡng và Nhận định AI được bật tắt độc lập cho từng khu vực và cần nhấn Lưu lựa chọn để áp dụng.')}
                    </p>
                  </li>
                  <li className="space-y-1">
                    <p className="font-bold text-text">{t('4. Khi bot bị chặn trên Telegram')}</p>
                    <p className="text-text-secondary">
                      {t('Mở lại cuộc trò chuyện với bot trên Telegram, chọn Bỏ chặn (Unblock), rồi quay lại DuriCare thực hiện Liên kết lại.')}
                    </p>
                  </li>
                </ol>

                <button
                  type="button"
                  onClick={state.closeBotGuide}
                  className="min-h-[44px] px-5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-text text-sm font-semibold cursor-pointer"
                >
                  {t('Quay lại cài đặt')}
                </button>
              </section>
            ) : showCompactStatusBar ? (
              <div className="space-y-6">
                <TelegramBindingCard
                  telegram={state.telegram}
                  linkPhase={state.linkPhase}
                  linkErrorText={state.linkErrorText}
                  intentState={state.intentState}
                  transientDeepLink={state.transientDeepLink}
                  pollPausedError={state.pollPausedError}
                  disconnectPhase={state.disconnectPhase}
                  disconnectTriggerRef={disconnectTriggerRef}
                  onStartLink={() => void state.startLinkFlow()}
                  onCheckLinkNow={state.checkLinkNow}
                  onConfirmLink={() => void state.confirmLink()}
                  onReadbackOutcome={() => void state.readbackLinkOutcome()}
                  onOpenDisconnect={state.openDisconnectModal}
                  onDismissDisconnectedNotice={state.dismissDisconnectedNotice}
                  onOpenBotGuide={state.openBotGuide}
                />

                <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-6 items-start">
                  {state.focusedZone ? (
                    <NotificationRecoveryPanel
                      zone={state.focusedZone}
                      errorText={state.focusedZoneErrorText}
                      isReadingBack={state.readingBackZoneId === state.focusedZone.zoneId}
                      onReadback={id => void state.readbackFocusedZone(id)}
                      onResubmit={id => void state.saveZone(id)}
                      onAcceptServer={id => void state.acceptServerChoiceForZone(id)}
                      onDefer={state.deferFocusedZone}
                    />
                  ) : (
                    <ZoneSubscriptionList
                      userRole={state.userRole}
                      telegramStatus={state.telegram.status}
                      farms={state.farms}
                      selectedFarmId={state.selectedFarmId}
                      searchQuery={state.searchQuery}
                      rows={state.rows}
                      filteredRows={state.filteredRows}
                      visibleRows={state.visibleRows}
                      isLoading={state.subscriptionsLoading}
                      errorText={state.subscriptionsErrorText}
                      onFarmChange={state.requestFarmChange}
                      onSearchChange={state.setSearchQuery}
                      onLoadMore={state.loadMoreZones}
                      onRetryLoad={state.retrySubscriptionsDrain}
                      onToggleZone={state.toggleZonePreference}
                      onSaveZone={id => void state.saveZone(id)}
                      onInspectZone={id => void state.inspectZoneOutcome(id)}
                    />
                  )}

                  <NotificationGuideCard onOpenBotGuide={state.openBotGuide} />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-6 items-start">
                <TelegramBindingCard
                  telegram={state.telegram}
                  linkPhase={state.linkPhase}
                  linkErrorText={state.linkErrorText}
                  intentState={state.intentState}
                  transientDeepLink={state.transientDeepLink}
                  pollPausedError={state.pollPausedError}
                  disconnectPhase={state.disconnectPhase}
                  disconnectTriggerRef={disconnectTriggerRef}
                  onStartLink={() => void state.startLinkFlow()}
                  onCheckLinkNow={state.checkLinkNow}
                  onConfirmLink={() => void state.confirmLink()}
                  onReadbackOutcome={() => void state.readbackLinkOutcome()}
                  onOpenDisconnect={state.openDisconnectModal}
                  onDismissDisconnectedNotice={state.dismissDisconnectedNotice}
                  onOpenBotGuide={state.openBotGuide}
                />

                <NotificationGuideCard onOpenBotGuide={state.openBotGuide} />
              </div>
            )}
          </>
        )}
      </div>

      <DisconnectTelegramDialog
        phase={state.disconnectPhase}
        errorText={state.disconnectErrorText}
        isCheckingStatus={state.disconnectReadbackPending}
        returnFocusRef={disconnectTriggerRef}
        onCancel={state.closeDisconnectModal}
        onConfirmDisconnect={() => void state.confirmDisconnect()}
        onReadbackStatus={() => void state.readbackDisconnectOutcome()}
      />

      <UnsavedNotificationDialog
        open={unsavedOpen}
        onStay={handleStayUnsaved}
        onDiscardAndLeave={handleDiscardUnsaved}
      />
    </div>
  );
}
