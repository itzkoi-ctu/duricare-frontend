import { useEffect, useRef, type RefObject } from 'react';
import type { DisconnectPhase } from '../../types/notification';
import { t } from '../../i18n';

export interface DisconnectTelegramDialogProps {
  phase: DisconnectPhase;
  errorText: string | null;
  isCheckingStatus?: boolean;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
  onCancel: () => void;
  onConfirmDisconnect: () => void;
  onReadbackStatus: () => void;
}

export function DisconnectTelegramDialog({
  phase,
  errorText,
  isCheckingStatus = false,
  returnFocusRef,
  onCancel,
  onConfirmDisconnect,
  onReadbackStatus,
}: DisconnectTelegramDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const isOpen =
    phase === 'confirm-open' ||
    phase === 'disconnecting' ||
    phase === 'disconnect-unknown';

  const isBusy = phase === 'disconnecting' || isCheckingStatus;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
      returnFocusRef.current?.focus();
    }
  }, [isOpen, returnFocusRef]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="disconnect-tg-title"
      onCancel={e => {
        if (isBusy) {
          e.preventDefault();
          return;
        }
        e.preventDefault();
        onCancel();
      }}
      onClick={e => {
        if (!isBusy && e.target === dialogRef.current) {
          onCancel();
        }
      }}
      className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border border-border bg-surface p-0 text-text shadow-2xl backdrop:bg-black/55"
    >
      <div className="p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id="disconnect-tg-title" className="text-lg font-bold text-text">
            {t('Ngắt liên kết Telegram?')}
          </h2>
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            aria-label={t('Đóng')}
            className="min-h-[44px] min-w-[44px] -mt-2 -mr-2 rounded-lg inline-flex items-center justify-center text-text-secondary hover:text-text hover:bg-surface-hover disabled:opacity-50 cursor-pointer"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <p className="text-sm text-text-secondary leading-relaxed">
          {t('Ngừng gửi cảnh báo cá nhân và tắt toàn bộ lựa chọn khu vực của bạn.')}
        </p>

        <div className="rounded-xl border border-status-info-border bg-status-info-bg p-4 flex items-start gap-2.5 text-sm">
          <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-status-info shrink-0 mt-0.5">
            info
          </span>
          <span className="font-semibold text-text">
            {t('Cảnh báo trong ứng dụng vẫn được giữ nguyên')}
          </span>
        </div>

        {phase === 'confirm-open' && errorText && (
          <div
            role="alert"
            className="rounded-xl border border-status-warning-border bg-status-warning-bg p-4 text-sm text-text"
          >
            <p className="font-semibold">{errorText}</p>
          </div>
        )}

        {phase === 'disconnect-unknown' && (
          <div
            role="alert"
            className="rounded-xl border border-status-warning-border bg-status-warning-bg p-4 text-sm text-text space-y-1"
          >
            <p className="font-bold">{t('Chưa xác định ngắt liên kết thành công chưa')}</p>
            <p className="text-text-secondary">
              {errorText ?? t('Vui lòng kiểm tra trạng thái hiện tại trước khi thử lại.')}
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover disabled:opacity-50 text-text text-sm font-semibold cursor-pointer"
          >
            {t('Quay lại')}
          </button>

          {phase === 'disconnect-unknown' ? (
            <button
              type="button"
              disabled={isCheckingStatus}
              onClick={onReadbackStatus}
              className="min-h-[44px] px-4 rounded-lg bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {isCheckingStatus && (
                <span aria-hidden="true" className="material-symbols-outlined text-[18px] animate-spin">
                  progress_activity
                </span>
              )}
              <span>{isCheckingStatus ? t('Đang kiểm tra...') : t('Kiểm tra trạng thái')}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={onConfirmDisconnect}
              className="min-h-[44px] px-4 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] dark:bg-[#F87171] dark:hover:bg-[#FCA5A5] disabled:opacity-60 text-white dark:text-[#0F172A] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {isBusy && (
                <span aria-hidden="true" className="material-symbols-outlined text-[18px] animate-spin">
                  progress_activity
                </span>
              )}
              <span>{isBusy ? t('Đang ngắt...') : t('Ngắt liên kết')}</span>
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
