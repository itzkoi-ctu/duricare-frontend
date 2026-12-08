import { useEffect, useRef, type ReactNode } from 'react';
import { t } from '../../i18n';

export type BadgeTone = 'neutral' | 'info' | 'warning' | 'error' | 'success' | 'primary';

const BADGE_CLASSES: Record<BadgeTone, string> = {
  neutral:
    'bg-status-neutral-bg text-status-neutral border-status-neutral-border',
  info:
    'bg-status-info-bg text-status-info border-status-info-border',
  warning:
    'bg-status-warning-bg text-status-warning border-status-warning-border',
  error:
    'bg-status-error-bg text-status-error border-status-error-border',
  success:
    'bg-status-success-bg text-status-success border-status-success-border',
  primary:
    'bg-[#eff4ff] text-[#1f5ca9] border-[#bfdbfe] dark:bg-[#172c49] dark:text-[#60a5fa] dark:border-[#1f5ca9]/40',
};

export function CareBadge({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 min-h-[26px] h-[26px] px-2.5 rounded-[6px] border text-xs font-semibold leading-none whitespace-nowrap ${BADGE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

const BANNER_CLASSES: Record<Exclude<BadgeTone, 'primary' | 'neutral'>, string> = {
  info: 'bg-status-info-bg border-status-info-border text-[#075985] dark:text-[#bae6fd]',
  warning: 'bg-status-warning-bg border-status-warning-border text-status-warning',
  error: 'bg-status-error-bg border-status-error-border text-status-error',
  success: 'bg-status-success-bg border-status-success-border text-status-success',
};

export function CareNoticeBanner({
  tone,
  title,
  description,
  icon,
  children,
  role = 'status',
}: {
  tone: Exclude<BadgeTone, 'primary' | 'neutral'>;
  title: string;
  description?: string;
  icon?: string;
  children?: ReactNode;
  role?: 'status' | 'alert';
}) {
  return (
    <div
      role={role}
      className={`rounded-xl border px-4 py-3.5 text-sm leading-[1.55] space-y-1.5 ${BANNER_CLASSES[tone]}`}
    >
      <div className="flex items-start gap-2.5">
        {icon && (
          <span aria-hidden="true" className="material-symbols-outlined text-[20px] shrink-0 mt-0.5">
            {icon}
          </span>
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-bold text-sm leading-snug">{title}</p>
          {description && <p className="text-sm opacity-95">{description}</p>}
        </div>
      </div>
      {children && <div className="pt-1">{children}</div>}
    </div>
  );
}

export type StepKey = 'profile' | 'cycle' | 'draft' | 'review';

export function CareStepper({
  activeStep,
  onSelectStep,
}: {
  activeStep: StepKey;
  onSelectStep: (step: StepKey) => void;
}) {
  const steps: Array<{ key: StepKey; label: string }> = [
    { key: 'profile', label: t('1. Hồ sơ') },
    { key: 'cycle', label: t('2. Chu kỳ') },
    { key: 'draft', label: t('3. Bản nháp') },
    { key: 'review', label: t('4. Rà soát') },
  ];

  return (
    <nav aria-label={t('Quy trình lập kế hoạch')} className="flex flex-wrap items-center gap-2">
      {steps.map((step, idx) => {
        const isCurrent = step.key === activeStep;
        return (
          <div key={step.key} className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectStep(step.key)}
              aria-current={isCurrent ? 'step' : undefined}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                isCurrent
                  ? 'border-brand-primary bg-[#eff4ff] dark:bg-[#172c49] text-brand-primary font-semibold shadow-2xs'
                  : 'border-border bg-surface text-text-secondary hover:bg-surface-hover hover:text-text'
              }`}
            >
              {step.label}
            </button>
            {idx < steps.length - 1 && (
              <span aria-hidden="true" className="text-text-muted text-xs select-none">
                ›
              </span>
            )}
          </div>
        );
      })}
    </nav>
  );
}

export function CareTechnicalDetails({
  items,
}: {
  items: Array<{ label: string; value: string | null | undefined }>;
}) {
  const filtered = items.filter((item) => item.value !== null && item.value !== undefined && item.value !== '');
  if (filtered.length === 0) return null;

  return (
    <details className="rounded-xl border border-border bg-bg/60 dark:bg-bg/30 px-4 py-2.5 text-sm">
      <summary className="cursor-pointer font-semibold text-text select-none min-h-[36px] flex items-center justify-between gap-2 list-none">
        <span>{t('Chi tiết kỹ thuật')}</span>
        <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-text-secondary">
          expand_more
        </span>
      </summary>
      <dl className="mt-2 pt-2 border-t border-border/70 space-y-2 text-xs">
        {filtered.map((item) => (
          <div key={item.label} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
            <dt className="text-text-secondary">{item.label}</dt>
            <dd className="font-mono text-text break-all">{item.value}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

export function CareEvidenceDisclosure({
  title,
  items,
}: {
  title: string;
  items: Array<{ title: string; detail?: string }>;
}) {
  return (
    <details className="rounded-xl border border-border bg-bg/60 dark:bg-bg/30 px-4 py-2.5 text-sm">
      <summary className="cursor-pointer font-semibold text-text select-none min-h-[36px] flex items-center justify-between gap-2 list-none">
        <span>{title}</span>
        <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-text-secondary">
          expand_more
        </span>
      </summary>
      <div className="mt-2 pt-2 border-t border-border/70 space-y-2 text-xs text-text-secondary">
        {items.length === 0 ? (
          <p>{t('Chưa có căn cứ đính kèm.')}</p>
        ) : (
          <ul className="space-y-1.5 list-disc pl-4">
            {items.map((ref, idx) => (
              <li key={idx} className="break-words">
                <span className="font-medium text-text">{ref.title}</span>
                {ref.detail ? ` — ${ref.detail}` : ''}
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

export function CareModalDialog({
  open,
  title,
  description,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    document.body.classList.add('modal-open');
    const timer = setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 20);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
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
          if (document.activeElement === first || !dialogRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !dialogRef.current.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.classList.remove('modal-open');
      if (previousFocusRef.current && previousFocusRef.current.isConnected) {
        previousFocusRef.current.focus();
      }
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ccp-modal-title"
    >
      <div
        ref={dialogRef}
        className="w-full max-w-lg rounded-2xl border border-border bg-surface shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-border">
          <div className="space-y-1">
            <h2 id="ccp-modal-title" className="text-lg font-bold text-text">
              {title}
            </h2>
            {description && <p className="text-sm text-text-secondary">{description}</p>}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={t('Đóng')}
            className="min-h-[44px] min-w-[44px] rounded-lg border border-border bg-surface hover:bg-surface-hover text-text flex items-center justify-center cursor-pointer"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
              close
            </span>
          </button>
        </div>
        <div className="p-5 overflow-y-auto space-y-4">{children}</div>
      </div>
    </div>
  );
}
