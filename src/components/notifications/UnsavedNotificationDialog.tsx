import { useEffect, useRef } from 'react';
import { t } from '../../i18n';

export interface UnsavedNotificationDialogProps {
  open: boolean;
  onStay: () => void;
  onDiscardAndLeave: () => void;
}

export function UnsavedNotificationDialog({
  open,
  onStay,
  onDiscardAndLeave,
}: UnsavedNotificationDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="unsaved-nf-title"
      onCancel={e => {
        e.preventDefault();
        onStay();
      }}
      onClick={e => {
        if (e.target === dialogRef.current) {
          onStay();
        }
      }}
      className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border border-border bg-surface p-0 text-text shadow-2xl backdrop:bg-black/55"
    >
      <div className="p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id="unsaved-nf-title" className="text-lg font-bold text-text">
            {t('Bạn có lựa chọn chưa lưu')}
          </h2>
          <button
            type="button"
            onClick={onStay}
            aria-label={t('Đóng')}
            className="min-h-[44px] min-w-[44px] -mt-2 -mr-2 rounded-lg inline-flex items-center justify-center text-text-secondary hover:text-text hover:bg-surface-hover cursor-pointer"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <p className="text-sm text-text-secondary leading-relaxed">
          {t('Một hoặc nhiều khu vực đang có thay đổi chưa được lưu lên hệ thống. Nếu chuyển sang mục khác ngay, thay đổi nháp đó sẽ không được áp dụng.')}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={onStay}
            className="min-h-[44px] px-4 rounded-lg bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-sm font-semibold cursor-pointer"
          >
            {t('Ở lại để lưu')}
          </button>
          <button
            type="button"
            onClick={onDiscardAndLeave}
            className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-text text-sm font-semibold cursor-pointer"
          >
            {t('Bỏ thay đổi')}
          </button>
        </div>
      </div>
    </dialog>
  );
}
