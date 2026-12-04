/**
 * Accessible Single-Layer Modal / Responsive Mobile Sheet
 * - Focuses title or initial target on open
 * - Traps Tab navigation strictly inside dialog
 * - Handles Escape safely and restores focus to trigger on close
 * - Follows TOKENS.json: #FFFFFF / dark:#1E293B, border #E2E8F0 / dark:#334155, r12,
 *   button/input min-h 44px, focus ring #0072A8 3px offset 3px, mobile full-width sticky footer.
 */

import { useEffect, useRef, type ReactNode } from 'react';
import { KiaCloseIcon } from './KiaIcons';
import { t } from '../../../../i18n';

interface KiaAccessibleModalProps {
  isOpen: boolean;
  onClose?: () => void;
  titleId: string;
  title: string;
  badge?: ReactNode;
  closeDisabled?: boolean;
  hideCloseButton?: boolean;
  maxWidthClass?: string;
  children: ReactNode;
  footer?: ReactNode;
  testId?: string;
}

export const KIA_BADGE_BASE =
  'inline-flex h-[26px] min-h-[26px] shrink-0 items-center gap-1 whitespace-nowrap rounded-[6px] px-2 text-xs leading-[18px] font-medium';

export const KIA_BTN_PRIMARY =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#1F5CA9] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#184A88] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#0072A8] focus-visible:outline-offset-[3px] disabled:cursor-not-allowed disabled:opacity-55 dark:bg-[#60A5FA] dark:text-[#0F172A] dark:hover:bg-[#93C5FD] motion-reduce:transition-none';

export const KIA_BTN_SECONDARY =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2.5 text-sm font-semibold text-[#14213D] transition-colors hover:bg-[#F1F5F9] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#0072A8] focus-visible:outline-offset-[3px] disabled:cursor-not-allowed disabled:opacity-55 dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#F8FAFC] dark:hover:bg-[#334155] motion-reduce:transition-none';

export const KIA_BTN_DANGER =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#FCA5A5] bg-white px-4 py-2.5 text-sm font-semibold text-[#B91C1C] transition-colors hover:bg-[#FEE2E2] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#0072A8] focus-visible:outline-offset-[3px] disabled:cursor-not-allowed disabled:opacity-55 dark:border-[#B91C1C] dark:bg-[#1E293B] dark:text-[#FECACA] dark:hover:bg-[#45242C] motion-reduce:transition-none';

export default function KiaAccessibleModal({
  isOpen,
  onClose,
  titleId,
  title,
  badge,
  closeDisabled = false,
  hideCloseButton = false,
  maxWidthClass = 'max-w-[760px]',
  children,
  footer,
  testId,
}: KiaAccessibleModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const timer = window.setTimeout(() => {
      titleRef.current?.focus();
    }, 10);

    return () => {
      window.clearTimeout(timer);
      const prev = previousFocusRef.current;
      if (prev && typeof prev.focus === 'function' && prev.isConnected) {
        prev.focus();
      }
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (onClose && !closeDisabled) {
          e.preventDefault();
          onClose();
        }
        return;
      }
      if (e.key === 'Tab') {
        const panel = panelRef.current;
        if (!panel) return;
        const focusables = panel.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), details summary, [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !panel.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !panel.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, closeDisabled]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/60 p-0 md:items-center md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid={testId}
    >
      <div
        ref={panelRef}
        className={`flex max-h-[100dvh] w-full flex-col overflow-hidden rounded-none border-0 bg-white text-[#14213D] shadow-xl md:max-h-[90dvh] ${maxWidthClass} md:rounded-[12px] md:border md:border-[#E2E8F0] dark:bg-[#1E293B] dark:text-[#F8FAFC] dark:md:border-[#334155]`}
      >
        {/* Modal Header */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white px-4 py-4 md:px-6 dark:border-[#334155] dark:bg-[#1E293B]">
          <h2
            ref={titleRef}
            id={titleId}
            tabIndex={-1}
            className="min-w-0 text-[20px] leading-[28px] font-bold text-[#14213D] outline-none dark:text-[#F8FAFC]"
          >
            {title}
          </h2>
          <div className="flex shrink-0 items-center gap-2">
            {badge}
            {onClose && !hideCloseButton && (
              <button
                type="button"
                onClick={onClose}
                disabled={closeDisabled}
                aria-label={t('Đóng')}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-transparent text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#14213D] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#0072A8] focus-visible:outline-offset-[3px] disabled:opacity-50 dark:text-[#CBD5E1] dark:hover:bg-[#334155] dark:hover:text-[#F8FAFC]"
              >
                <KiaCloseIcon className="w-5 h-5" />
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 text-[14px] leading-[22px] md:px-6 md:py-5">
          {children}
        </div>

        {/* Sticky Footer */}
        {footer && (
          <footer className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-[#E2E8F0] bg-white px-4 py-3.5 pb-[max(14px,env(safe-area-inset-bottom))] md:px-6 dark:border-[#334155] dark:bg-[#1E293B]">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}
