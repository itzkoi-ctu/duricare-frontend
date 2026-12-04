/**
 * UI-F01, UI-F02, and Two-Tab CAS Conflict Modals:
 * - KiaStorageConsentModal (forms--kia-storage)
 * - KiaLeaveGuardModal (forms--kia-leave)
 * - KiaCasConflictModal (states--kia-conflict)
 */

import { useState } from 'react';
import { t } from '../../../../i18n';
import type { CasConflictInfo } from '../../../../types/importAi';
import KiaAccessibleModal, {
  KIA_BADGE_BASE,
  KIA_BTN_DANGER,
  KIA_BTN_PRIMARY,
  KIA_BTN_SECONDARY,
} from './KiaAccessibleModal';
import { KiaAlertTriangleIcon, KiaRefreshIcon } from './KiaIcons';

/* ─── UI-F01: Browser Storage Opt-In / Memory-Only Warning Modal ─── */

interface KiaStorageConsentModalProps {
  isOpen: boolean;
  storageUnavailableReason: string | null;
  onAcceptMemoryOnly: () => void;
  onOptInLocalStorage: () => void;
  onClose: () => void;
}

export function KiaStorageConsentModal({
  isOpen,
  storageUnavailableReason,
  onAcceptMemoryOnly,
  onOptInLocalStorage,
  onClose,
}: KiaStorageConsentModalProps) {
  const [trustedDeviceChecked, setTrustedDeviceChecked] = useState(false);

  return (
    <KiaAccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      titleId="kia-storage-modal-title"
      title={t('Lưu bản nháp trên thiết bị này?')}
      testId="kia-storage-modal"
      badge={
        <span
          className={`${KIA_BADGE_BASE} border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] dark:border-[#334155] dark:bg-[#18263C] dark:text-[#CBD5E1]`}
        >
          {t('Quyền riêng tư')}
        </span>
      }
      footer={
        <>
          <button
            type="button"
            onClick={onAcceptMemoryOnly}
            className={KIA_BTN_SECONDARY}
            data-testid="kia-storage-memory-only-btn"
          >
            {t('Chỉ dùng trong phiên này')}
          </button>
          <button
            type="button"
            onClick={onOptInLocalStorage}
            disabled={!trustedDeviceChecked || Boolean(storageUnavailableReason)}
            className={KIA_BTN_PRIMARY}
            data-testid="kia-storage-optin-btn"
          >
            {t('Đồng ý lưu cục bộ')}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-[#64748B] dark:text-[#CBD5E1]">
          {t('Dữ liệu bản nháp chỉ lưu tạm trong trình duyệt cục bộ cho đến khi hết hạn xem trước. Không sử dụng trên máy tính công cộng hoặc thiết bị dùng chung nếu chưa đăng xuất.')}
        </p>

        <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border border-[#E2E8F0] bg-white p-3.5 dark:border-[#334155] dark:bg-[#18263C]">
          <input
            type="checkbox"
            checked={trustedDeviceChecked}
            onChange={e => setTrustedDeviceChecked(e.target.checked)}
            disabled={Boolean(storageUnavailableReason)}
            data-testid="kia-storage-device-checkbox"
            className="mt-1 h-4 w-4 shrink-0 accent-[#1F5CA9]"
          />
          <span className="text-sm text-[#14213D] dark:text-[#F8FAFC]">
            {t('Tôi hiểu dữ liệu sẽ lưu trên trình duyệt này và đây là thiết bị làm việc riêng của tôi.')}
          </span>
        </label>

        {/* Storage error / memory-only explicit warning bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FCA5A5] bg-[#FEE2E2]/40 px-4 py-3 dark:border-[#B91C1C] dark:bg-[#45242C]">
          <div className="flex items-center gap-2 text-xs font-medium text-[#B91C1C] dark:text-[#FECACA]">
            <KiaAlertTriangleIcon className="h-4 w-4 shrink-0" />
            <span>
              {storageUnavailableReason ||
                t('Nội dung chưa được lưu; tải lại trang có thể làm mất thay đổi')}
            </span>
          </div>
          <button
            type="button"
            onClick={onAcceptMemoryOnly}
            className={KIA_BTN_DANGER}
            data-testid="kia-storage-accept-memory-bar-btn"
          >
            {t('Chấp nhận chỉ dùng trong bộ nhớ')}
          </button>
        </div>
      </div>
    </KiaAccessibleModal>
  );
}

/* ─── UI-F02: Leave / Reload / Navigation Guard Modal ─── */

interface KiaLeaveGuardModalProps {
  isOpen: boolean;
  hasActiveAiJob: boolean;
  isMemoryOnly: boolean;
  onStay: () => void;
  onLeave: () => void;
}

export function KiaLeaveGuardModal({
  isOpen,
  hasActiveAiJob,
  isMemoryOnly,
  onStay,
  onLeave,
}: KiaLeaveGuardModalProps) {
  return (
    <KiaAccessibleModal
      isOpen={isOpen}
      onClose={onStay}
      titleId="kia-leave-modal-title"
      title={t('Rời màn hình rà soát?')}
      testId="kia-leave-modal"
      badge={
        <span
          className={`${KIA_BADGE_BASE} border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] dark:border-[#334155] dark:bg-[#18263C] dark:text-[#CBD5E1]`}
        >
          {t('Xác nhận điều hướng')}
        </span>
      }
      footer={
        <>
          <button
            type="button"
            onClick={onStay}
            className={KIA_BTN_SECONDARY}
            data-testid="kia-leave-stay-btn"
          >
            {t('Ở lại')}
          </button>
          <button
            type="button"
            onClick={onLeave}
            className={KIA_BTN_PRIMARY}
            data-testid="kia-leave-confirm-btn"
          >
            {t('Rời màn hình')}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-[#64748B] dark:text-[#CBD5E1]">
          {isMemoryOnly
            ? t('Các nội dung chưa lưu trong bộ nhớ tạm có thể bị mất khi rời trang.')
            : t('Các nội dung chưa lưu trong phiên rà soát hiện tại sẽ được giữ lại nếu bạn đã bật lưu cục bộ, hoặc có thể bị mất nếu chỉ dùng trong bộ nhớ tạm.')}
        </p>

        {hasActiveAiJob && (
          <div className="flex items-start gap-2.5 rounded-xl border border-[#BFDBFE] bg-[#EFF4FF] p-3.5 text-xs text-[#14213D] dark:border-[#334155] dark:bg-[#20324F] dark:text-[#F8FAFC]">
            <KiaRefreshIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#1F5CA9] dark:text-[#60A5FA]" />
            <p>
              <strong>{t('Nếu đang có yêu cầu xử lý:')}</strong>{' '}
              {t('Tác vụ có thể tiếp tục. Mở lại phiên nhập để kiểm tra kết quả.')}
            </p>
          </div>
        )}
      </div>
    </KiaAccessibleModal>
  );
}

/* ─── Two-Tab CAS Conflict Modal (states--kia-conflict) ─── */

interface KiaCasConflictModalProps {
  conflict: CasConflictInfo | null;
  onViewCurrentSaved: () => void;
  onDismissKeepLocal: () => void;
}

export function KiaCasConflictModal({
  conflict,
  onViewCurrentSaved,
  onDismissKeepLocal,
}: KiaCasConflictModalProps) {
  const [copied, setCopied] = useState(false);

  if (!conflict) return null;

  const unsavedChunks = conflict.unsavedLocalPayload.chunks;
  const savedChunks = conflict.persistedBuffer?.payload.chunks || [];

  const handleCopyUnsaved = async () => {
    const summaryText = unsavedChunks
      .map(
        (c, i) =>
          `[${i + 1}] ${c.title}\nTopic: ${c.topic || '-'}\n${c.content}`
      )
      .join('\n\n---\n\n');
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <KiaAccessibleModal
      isOpen
      onClose={onDismissKeepLocal}
      titleId="kia-conflict-modal-title"
      title={t('Bản nháp đã thay đổi ở tab khác')}
      testId="kia-cas-conflict-modal"
      badge={
        <span
          className={`${KIA_BADGE_BASE} border border-[#FCD34D] bg-[#FFFBEB] text-[#92400E] dark:border-[#854D0E] dark:bg-[#3A2B15] dark:text-[#FDE68A]`}
        >
          {t('Xung đột 409')}
        </span>
      }
    >
      <div className="space-y-4">
        {(conflict.scopeClosed || !conflict.persistedScope?.writable) && (
          <div
            className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#451A1A] dark:text-[#FECACA]"
            data-testid="kia-conflict-scope-closed-notice"
          >
            {t('Phạm vi lưu cục bộ đã bị đóng sau khi đăng xuất hoặc đổi phiên. Nội dung chưa lưu được giữ trong bộ nhớ tạm; cần xác thực lại trước khi ghi mới.')}
          </div>
        )}
        {conflict.mutationConflict && (
          <div className="rounded-xl border border-[#FCD34D] bg-[#FFFBEB] px-3.5 py-2.5 text-xs font-medium text-[#92400E] dark:border-[#854D0E] dark:bg-[#3A2B15] dark:text-[#FDE68A]">
            {t('Phát hiện mã thao tác trùng với nội dung thay đổi khác. Đã chặn ghi đè để bảo toàn tính toàn vẹn.')}
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-[#334155] dark:bg-[#18263C]">
            <p className="mb-1 text-xs font-bold text-[#64748B] dark:text-[#CBD5E1]">
              {t('Thay đổi chưa lưu của bạn')} ({unsavedChunks.length} {t('đoạn')})
            </p>
            <p className="text-sm text-[#14213D] dark:text-[#F8FAFC]">
              {unsavedChunks[0]?.content?.slice(0, 140) || unsavedChunks[0]?.title || '—'}
            </p>
          </div>

          <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF4FF]/70 p-3.5 dark:border-[#334155] dark:bg-[#20324F]">
            <p className="mb-1 text-xs font-bold text-[#1F5CA9] dark:text-[#93C5FD]">
              {t('Bản đã lưu hiện tại')} ({savedChunks.length} {t('đoạn')})
            </p>
            <p className="text-sm text-[#14213D] dark:text-[#F8FAFC]">
              {savedChunks[0]?.content?.slice(0, 140) || savedChunks[0]?.title || '—'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onViewCurrentSaved}
            className={KIA_BTN_PRIMARY}
            data-testid="kia-conflict-view-current-btn"
          >
            {t('Xem bản hiện tại')}
          </button>
          <button
            type="button"
            onClick={handleCopyUnsaved}
            className={KIA_BTN_SECONDARY}
            data-testid="kia-conflict-copy-unsaved-btn"
          >
            {copied ? t('Đã sao chép') : t('Sao chép phần chưa lưu')}
          </button>
        </div>

        <p className="text-xs text-[#64748B] dark:text-[#CBD5E1]">
          {t('Không tự động gộp hoặc ghi đè. Phải đọc lại bản hiện tại trước khi thử lưu lại.')}
        </p>
      </div>
    </KiaAccessibleModal>
  );
}
