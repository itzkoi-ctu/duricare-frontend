import { useState, type RefObject } from 'react';
import type {
  DisconnectPhase,
  IntentState,
  LinkFlowPhase,
  TelegramState,
} from '../../types/notification';
import {
  formatIntentExpiryTime,
  isSafeTelegramDeepLink,
  PUBLIC_TELEGRAM_BOT_URL,
} from '../../utils/notificationValidation';
import { getLocale, t } from '../../i18n';
import { NotificationStatusBadge } from './NotificationStatusBadge';

export interface TelegramBindingCardProps {
  telegram: TelegramState;
  linkPhase: LinkFlowPhase;
  linkErrorText: string | null;
  intentState: IntentState | null;
  transientDeepLink: string | null;
  pollPausedError: boolean;
  disconnectPhase: DisconnectPhase;
  disconnectTriggerRef: RefObject<HTMLButtonElement | null>;
  onStartLink: () => void;
  onCheckLinkNow: () => void;
  onConfirmLink: () => void;
  onReadbackOutcome: () => void;
  onOpenDisconnect: () => void;
  onDismissDisconnectedNotice: () => void;
  onOpenBotGuide: () => void;
}

export function TelegramBindingCard({
  telegram,
  linkPhase,
  linkErrorText,
  intentState,
  transientDeepLink,
  pollPausedError,
  disconnectPhase,
  disconnectTriggerRef,
  onStartLink,
  onCheckLinkNow,
  onConfirmLink,
  onReadbackOutcome,
  onOpenDisconnect,
  onDismissDisconnectedNotice,
  onOpenBotGuide,
}: TelegramBindingCardProps) {
  const [consentedIntentId, setConsentedIntentId] = useState<string | null>(null);
  const consentChecked =
    (linkPhase === 'candidate' || linkPhase === 'confirming' || linkPhase === 'confirm-unknown') &&
    Boolean(intentState?.intentId) &&
    consentedIntentId === intentState?.intentId;

  const isReplacement =
    telegram.status === 'ACTIVE' ||
    telegram.status === 'BLOCKED' ||
    telegram.status === 'RELINK_REQUIRED';

  const isOnboarding =
    telegram.status === 'UNLINKED' ||
    telegram.status === 'PENDING' ||
    linkPhase !== 'idle';

  if (!isOnboarding && (telegram.status === 'ACTIVE' || telegram.status === 'BLOCKED' || telegram.status === 'RELINK_REQUIRED')) {
    const badgeVariant =
      telegram.status === 'ACTIVE'
        ? 'active'
        : telegram.status === 'BLOCKED'
          ? 'blocked'
          : 'relink';

    return (
      <div className="space-y-4">
        <section
          aria-label={t('Trạng thái liên kết Telegram')}
          className="rounded-xl border border-border bg-surface p-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-text">
                  send
                </span>
                <h2 className="text-lg font-bold text-text">{t('Telegram')}</h2>
                <NotificationStatusBadge variant={badgeVariant} />
              </div>
              <p className="text-sm font-semibold text-text break-words">
                {telegram.maskedTelegramLabel
                  ? `${t('Telegram')} · ${telegram.maskedTelegramLabel}`
                  : t('Tài khoản Telegram đã liên kết')}
              </p>
              <p className="text-xs text-text-secondary">
                {t('Cài đặt này chỉ áp dụng cho tài khoản của bạn.')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <a
                href={PUBLIC_TELEGRAM_BOT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-text text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors flex-1 sm:flex-initial whitespace-nowrap"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                  open_in_new
                </span>
                <span>{t('Mở Telegram')}</span>
              </a>

              <button
                ref={disconnectTriggerRef}
                type="button"
                onClick={onOpenDisconnect}
                className="min-h-[44px] px-4 rounded-lg text-status-error hover:bg-status-error-bg text-sm font-semibold inline-flex items-center justify-center transition-colors cursor-pointer flex-1 sm:flex-initial whitespace-nowrap"
              >
                {t('Ngắt liên kết')}
              </button>
            </div>
          </div>
        </section>

        {telegram.status === 'BLOCKED' && (
          <div
            role="alert"
            className="rounded-xl border border-status-warning-border bg-status-warning-bg p-5 space-y-3"
          >
            <div className="flex items-start gap-2.5">
              <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-status-warning shrink-0 mt-0.5">
                warning
              </span>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-text">
                  {t('Telegram đang chặn bot')}
                </h3>
                <p className="text-sm text-text-secondary">
                  {t('Mở Telegram, bỏ chặn bot DuriCare rồi thực hiện liên kết lại. Các lựa chọn cũ chưa được gửi thông báo.')}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5 pl-0 sm:pl-7">
              <button
                type="button"
                onClick={onOpenBotGuide}
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-text text-sm font-semibold cursor-pointer"
              >
                {t('Hướng dẫn mở chặn')}
              </button>
              <button
                type="button"
                onClick={onStartLink}
                className="min-h-[44px] px-4 rounded-lg bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-sm font-semibold cursor-pointer"
              >
                {t('Liên kết lại')}
              </button>
            </div>
          </div>
        )}

        {telegram.status === 'RELINK_REQUIRED' && (
          <div
            role="alert"
            className="rounded-xl border border-status-warning-border bg-status-warning-bg p-5 space-y-3"
          >
            <div className="flex items-start gap-2.5">
              <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-status-warning shrink-0 mt-0.5">
                warning
              </span>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-text">
                  {t('Cần liên kết lại Telegram')}
                </h3>
                <p className="text-sm text-text-secondary">
                  {t('Thông tin tài khoản đã thay đổi. Các lựa chọn cũ được giữ để đối chiếu nhưng chưa gửi tin cho đến khi liên kết lại.')}
                </p>
              </div>
            </div>
            <div className="pl-0 sm:pl-7">
              <button
                type="button"
                onClick={onStartLink}
                className="min-h-[44px] px-4 rounded-lg bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-sm font-semibold cursor-pointer"
              >
                {t('Liên kết lại Telegram')}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Onboarding / pending / error recovery views
  return (
    <section
      aria-label={t('Liên kết Telegram')}
      className="rounded-xl border border-border bg-surface p-6 space-y-5"
    >
      {disconnectPhase === 'disconnected-notice' && (
        <div
          role="status"
          className="rounded-lg border border-status-info-border bg-status-info-bg px-4 py-3 flex items-center justify-between gap-3 text-sm text-text"
        >
          <span>{t('Đã ngắt liên kết Telegram. Cảnh báo trong ứng dụng vẫn được giữ nguyên.')}</span>
          <button
            type="button"
            onClick={onDismissDisconnectedNotice}
            aria-label={t('Đóng thông báo')}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg hover:bg-surface/60 cursor-pointer"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>
      )}

      {/* Link Conflict */}
      {linkPhase === 'link-conflict' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-text">{t('Trạng thái liên kết vừa thay đổi')}</h2>
            <NotificationStatusBadge variant="relink" />
          </div>
          <div
            role="alert"
            className="rounded-xl border border-status-warning-border bg-status-warning-bg p-4 text-sm text-text"
          >
            {linkErrorText ?? t('Tài khoản Telegram này đã thay đổi trạng thái ở phiên khác. Vui lòng tải lại trước khi tiếp tục.')}
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onReadbackOutcome}
              className="min-h-[44px] px-5 rounded-lg bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-sm font-semibold cursor-pointer"
            >
              {t('Tải lại trạng thái')}
            </button>
            <button
              type="button"
              onClick={onStartLink}
              className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-text text-sm font-semibold cursor-pointer"
            >
              {t('Tạo link mới')}
            </button>
          </div>
        </div>
      )}

      {/* Link Creation Unknown Outcome */}
      {linkPhase === 'link-unknown' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-text">{t('Liên kết Telegram')}</h2>
            <NotificationStatusBadge variant="unlinked" />
          </div>
          <div
            role="alert"
            className="rounded-xl border border-status-warning-border bg-status-warning-bg p-4 space-y-2"
          >
            <p className="text-sm font-bold text-text">{t('Chưa xác định link đã được tạo chưa')}</p>
            <p className="text-sm text-text-secondary">
              {linkErrorText ?? t('Kết nối bị gián đoạn. Kiểm tra trạng thái trước khi tạo link mới.')}
            </p>
          </div>
          <button
            type="button"
            onClick={onReadbackOutcome}
            className="min-h-[44px] px-5 rounded-lg bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-sm font-semibold cursor-pointer"
          >
            {t('Kiểm tra trạng thái')}
          </button>
        </div>
      )}

      {/* Expired or Revoked */}
      {linkPhase === 'expired' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-text">
                send
              </span>
              <h2 className="text-lg font-bold text-text">{t('Link đã hết hạn')}</h2>
            </div>
            <NotificationStatusBadge variant="expired" />
          </div>
          <p className="text-sm text-text-secondary">
            {t('Link cũ không còn hiệu lực. Bạn cần chủ động tạo link mới.')}
          </p>
          <div>
            <button
              type="button"
              onClick={onStartLink}
              className="min-h-[44px] px-5 rounded-lg bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-sm font-semibold cursor-pointer"
            >
              {t('Tạo link mới')}
            </button>
          </div>
          <p className="text-xs text-text-secondary">
            {t('Tạo link mới không tự xác nhận Telegram và không bật đăng ký khu vực.')}
          </p>
        </div>
      )}

      {/* Issued (deepLink live in memory) OR Lost-link (after refresh before Candidate) */}
      {(linkPhase === 'issued' || linkPhase === 'lost-link') && intentState?.status !== 'CANDIDATE' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-text">
                send
              </span>
              <h2 className="text-lg font-bold text-text">
                {linkPhase === 'lost-link' ? t('Trình duyệt không còn giữ link cũ') : t('Mở bot để tiếp tục')}
              </h2>
            </div>
            <NotificationStatusBadge variant="issued" />
          </div>

          {linkPhase === 'issued' && isSafeTelegramDeepLink(transientDeepLink) ? (
            <>
              <p className="text-sm text-text-secondary">
                {t('Mở bot, bấm Start rồi quay lại trang này để xác nhận.')}
              </p>

              {intentState && (
                <div className="flex items-center gap-2 text-sm text-text-secondary">
                  <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                    schedule
                  </span>
                  <span>
                    {t('Liên kết có hiệu lực đến {0} · giờ của bạn', [
                      formatIntentExpiryTime(intentState.expiresAt, getLocale()),
                    ])}
                  </span>
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                <a
                  href={transientDeepLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-5 rounded-lg bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                    open_in_new
                  </span>
                  <span>{t('Mở bot Telegram')}</span>
                </a>
                <button
                  type="button"
                  onClick={onCheckLinkNow}
                  className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-text text-sm font-semibold cursor-pointer"
                >
                  {t('Tôi đã bấm Start')}
                </button>
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-status-warning-border bg-status-warning-bg p-4 text-sm text-text">
              {t('Trình duyệt không còn giữ link đã tạo trước đó. Tạo link mới nếu bạn chưa bấm Start trong Telegram.')}
            </div>
          )}

          {linkErrorText && (
            <p role="status" className="text-sm text-status-warning font-medium">
              {linkErrorText}
            </p>
          )}

          {pollPausedError && (
            <p role="alert" className="text-sm text-status-error">
              {t('Tạm dừng kiểm tra tự động do mất kết nối. Hãy bấm Kiểm tra hoặc Tôi đã bấm Start.')}
            </p>
          )}

          <hr className="border-border" />

          <p className="text-sm text-text-secondary">
            {t('Đang chờ Telegram ghi nhận. Liên kết chưa bật nhận cảnh báo.')}
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onStartLink}
              className="min-h-[44px] px-4 rounded-lg text-brand-primary hover:bg-surface-hover text-sm font-semibold cursor-pointer"
            >
              {t('Tạo link mới')}
            </button>
            {linkPhase === 'lost-link' && intentState?.intentId && (
              <button
                type="button"
                onClick={onCheckLinkNow}
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-text text-sm font-semibold cursor-pointer"
              >
                {t('Tôi đã bấm Start')}
              </button>
            )}
          </div>

          <p className="text-xs text-text-secondary">
            {t('Link mới thay link chờ trước đó. Không chuyển tiếp link cho người khác.')}
          </p>
        </div>
      )}

      {/* Candidate / Confirming / Confirm-Unknown */}
      {(linkPhase === 'candidate' || linkPhase === 'confirming' || linkPhase === 'confirm-unknown') && intentState && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-text">
                send
              </span>
              <h2 className="text-lg font-bold text-text">{t('Xác nhận Telegram của bạn')}</h2>
            </div>
            <NotificationStatusBadge variant="candidate" />
          </div>

          <p className="text-sm text-text-secondary">
            {t('Bạn vừa bấm Start trên tài khoản Telegram này?')}
          </p>

          <div className="rounded-xl border border-border bg-bg p-4 flex items-center gap-2.5 text-sm font-semibold text-text">
            <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-text-secondary">
              send
            </span>
            <span>
              {intentState.maskedTelegramLabel
                ? `${t('Telegram')} · ${intentState.maskedTelegramLabel}`
                : t('Tài khoản Telegram đã ghi nhận Start')}
            </span>
          </div>

          {isReplacement ? (
            <div className="rounded-xl border border-status-warning-border bg-status-warning-bg p-4 flex items-start gap-2.5">
              <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-status-warning shrink-0 mt-0.5">
                warning
              </span>
              <div className="space-y-0.5 text-sm">
                <p className="font-semibold text-text">{t('Bạn đang đổi Telegram đã liên kết')}</p>
                <p className="text-text-secondary">
                  {t('Xác nhận sẽ thay liên kết hiện tại. Các lựa chọn khu vực vẫn được giữ, không gửi bù cảnh báo cũ.')}
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-status-info-border bg-status-info-bg p-4 flex items-start gap-2.5">
              <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-status-info shrink-0 mt-0.5">
                info
              </span>
              <div className="space-y-0.5 text-sm">
                <p className="font-semibold text-text">{t('Chỉ xác nhận yêu cầu do bạn vừa thực hiện')}</p>
                <p className="text-text-secondary">
                  {t('Nếu không phải bạn, tạo link mới và không xác nhận ứng viên này.')}
                </p>
              </div>
            </div>
          )}

          {linkPhase === 'confirm-unknown' && (
            <div
              role="alert"
              className="rounded-xl border border-status-warning-border bg-status-warning-bg p-4 space-y-3"
            >
              <p className="text-sm font-bold text-text">{t('Chưa xác định xác nhận liên kết đã hoàn tất chưa')}</p>
              <p className="text-sm text-text-secondary">
                {linkErrorText ?? t('Kiểm tra trạng thái trước khi thao tác lại.')}
              </p>
              <button
                type="button"
                onClick={onReadbackOutcome}
                className="min-h-[44px] px-4 rounded-lg bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-sm font-semibold cursor-pointer"
              >
                {t('Kiểm tra trạng thái')}
              </button>
            </div>
          )}

          {linkErrorText && linkPhase === 'candidate' && (
            <p role="alert" className="text-sm text-status-error">
              {linkErrorText}
            </p>
          )}

          <label className="min-h-[44px] flex items-center gap-3 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={consentChecked}
              disabled={linkPhase === 'confirming'}
              onChange={e =>
                setConsentedIntentId(
                  e.target.checked && intentState?.intentId ? intentState.intentId : null
                )
              }
              className="h-5 w-5 rounded border-border-strong text-brand-primary focus:ring-2 focus:ring-brand-primary cursor-pointer"
            />
            <span className="text-sm font-medium text-text">
              {t('Tôi xác nhận đây là Telegram của mình')}
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!consentChecked || linkPhase === 'confirming'}
              onClick={onConfirmLink}
              className="min-h-[44px] px-5 rounded-lg bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold cursor-pointer transition-colors"
            >
              {linkPhase === 'confirming' ? t('Đang xác nhận...') : t('Xác nhận liên kết')}
            </button>
            <button
              type="button"
              disabled={linkPhase === 'confirming'}
              onClick={() => {
                setConsentedIntentId(null);
                onStartLink();
              }}
              className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover disabled:opacity-50 text-text text-sm font-semibold cursor-pointer"
            >
              {t('Tạo link mới')}
            </button>
          </div>

          <p className="text-xs text-text-secondary">
            {t('Chưa bật nhận cảnh báo trước khi xác nhận.')}
          </p>
        </div>
      )}

      {/* Initial UNLINKED / Creating */}
      {(linkPhase === 'idle' || linkPhase === 'creating') && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-text">
                send
              </span>
              <h2 className="text-lg font-bold text-text">{t('Liên kết Telegram')}</h2>
            </div>
            <NotificationStatusBadge variant="unlinked" />
          </div>

          <p className="text-sm text-text-secondary">
            {t('Nhận cảnh báo riêng cho từng khu vực bạn chọn.')}
          </p>

          <ol className="space-y-3.5">
            <li className="flex items-start gap-3">
              <span className="w-7 h-7 rounded-md bg-bg border border-border text-brand-primary text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                1
              </span>
              <div className="text-sm">
                <p className="font-semibold text-text">{t('Mở bot Telegram')}</p>
                <p className="text-text-secondary">{t('Dùng liên kết được tạo từ tài khoản DuriCare của bạn.')}</p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="w-7 h-7 rounded-md bg-bg border border-border text-brand-primary text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                2
              </span>
              <div className="text-sm">
                <p className="font-semibold text-text">{t('Bấm Start trong Telegram')}</p>
                <p className="text-text-secondary">{t('Bot ghi nhận yêu cầu, chưa bật nhận cảnh báo.')}</p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="w-7 h-7 rounded-md bg-bg border border-border text-brand-primary text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                3
              </span>
              <div className="text-sm">
                <p className="font-semibold text-text">{t('Quay lại DuriCare xác nhận')}</p>
                <p className="text-text-secondary">{t('Sau đó chọn từng khu vực muốn nhận tin.')}</p>
              </div>
            </li>
          </ol>

          {linkErrorText && (
            <p role="alert" className="text-sm text-status-error">
              {linkErrorText}
            </p>
          )}

          <div>
            <button
              type="button"
              disabled={linkPhase === 'creating'}
              onClick={onStartLink}
              className="min-h-[44px] px-5 rounded-lg bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {linkPhase === 'creating' && (
                <span aria-hidden="true" className="material-symbols-outlined text-[18px] animate-spin">
                  progress_activity
                </span>
              )}
              <span>{linkPhase === 'creating' ? t('Đang tạo link...') : t('Liên kết Telegram')}</span>
            </button>
          </div>

          <p className="text-xs text-text-secondary">
            {t('Không gửi email hoặc mật khẩu cho bot.')}
          </p>
        </div>
      )}
    </section>
  );
}
