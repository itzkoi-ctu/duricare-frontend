import { t } from '../../i18n';

export type NotificationBadgeVariant =
  | 'unlinked'
  | 'issued'
  | 'candidate'
  | 'active'
  | 'blocked'
  | 'relink'
  | 'expired'
  | 'dirty'
  | 'saving'
  | 'checkNeeded';

const VARIANT_CLASSES: Record<NotificationBadgeVariant, string> = {
  unlinked: 'bg-status-neutral-bg text-status-neutral border-status-neutral-border',
  issued: 'bg-status-warning-bg text-status-warning border-status-warning-border',
  candidate: 'bg-status-warning-bg text-status-warning border-status-warning-border',
  active: 'bg-status-success-bg text-status-success border-status-success-border',
  blocked: 'bg-status-error-bg text-status-error border-status-error-border',
  relink: 'bg-status-warning-bg text-status-warning border-status-warning-border',
  expired: 'bg-status-warning-bg text-status-warning border-status-warning-border',
  dirty: 'bg-[#EFF4FF] text-brand-primary border-brand-primary/30 dark:bg-brand-primary/15',
  saving: 'bg-surface-hover text-text-secondary border-border',
  checkNeeded: 'bg-status-warning-bg text-status-warning border-status-warning-border',
};

const VARIANT_LABEL: Record<NotificationBadgeVariant, string> = {
  unlinked: 'Chưa liên kết',
  issued: 'Chờ bấm Start',
  candidate: 'Chờ xác nhận',
  active: 'Đã liên kết',
  blocked: 'Bot bị chặn',
  relink: 'Cần liên kết lại',
  expired: 'Hết hạn',
  dirty: 'Chưa lưu',
  saving: 'Đang lưu',
  checkNeeded: 'Chờ kiểm tra',
};

export interface NotificationStatusBadgeProps {
  variant: NotificationBadgeVariant;
}

export function NotificationStatusBadge({ variant }: NotificationStatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 h-[26px] min-h-[26px] px-2.5 rounded-[6px] border text-xs font-semibold whitespace-nowrap select-none ${VARIANT_CLASSES[variant]}`}
    >
      {variant === 'active' && (
        <span aria-hidden="true" className="material-symbols-outlined text-[14px] leading-none">
          check_circle
        </span>
      )}
      <span>{t(VARIANT_LABEL[variant])}</span>
    </span>
  );
}
