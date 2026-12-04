/**
 * UI-A03: KiaConsentModal
 * Matches forms-desktop--kia-consent & forms-mobile--kia-consent 1:1.
 * Shows DeepSeek provider, selected range, closed-by-default exact sent text disclosure,
 * and unchecked consent checkbox gating submit.
 */

import { useState } from 'react';
import { t } from '../../../../i18n';
import type { ComputedScopeMetrics } from '../../../../utils/importAiCanon';
import KiaAccessibleModal, {
  KIA_BADGE_BASE,
  KIA_BTN_PRIMARY,
  KIA_BTN_SECONDARY,
} from './KiaAccessibleModal';
import { KiaChevronDownIcon, KiaShieldIcon } from './KiaIcons';

interface KiaConsentModalProps {
  isOpen: boolean;
  onBack: () => void;
  onClose: () => void;
  onConfirmSubmit: () => void;
  submitting: boolean;
  providerName: string;
  scopeMetrics: ComputedScopeMetrics;
}

export default function KiaConsentModal({
  isOpen,
  onBack,
  onClose,
  onConfirmSubmit,
  submitting,
  providerName,
  scopeMetrics,
}: KiaConsentModalProps) {
  const [consented, setConsented] = useState(false);

  return (
    <KiaAccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      closeDisabled={submitting}
      titleId="kia-consent-modal-title"
      title={t('Xác nhận gửi văn bản cho AI')}
      testId="kia-consent-modal"
      badge={
        <span
          className={`${KIA_BADGE_BASE} border border-[#E2E8F0] bg-[#EFF4FF] text-[#1F5CA9] dark:border-[#334155] dark:bg-[#243B5E] dark:text-[#93C5FD]`}
        >
          {t('Bước 2 / 3')}
        </span>
      }
      footer={
        <>
          <button
            type="button"
            onClick={onBack}
            disabled={submitting}
            className={KIA_BTN_SECONDARY}
            data-testid="kia-consent-back-btn"
          >
            {t('Quay lại')}
          </button>
          <button
            type="button"
            onClick={onConfirmSubmit}
            disabled={!consented || submitting || !scopeMetrics.valid}
            className={KIA_BTN_PRIMARY}
            data-testid="kia-consent-submit-btn"
          >
            {submitting ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent dark:border-[#0F172A] dark:border-t-transparent" />
                <span>{t('Đang gửi yêu cầu...')}</span>
              </>
            ) : (
              <span>{t('Gửi và nhận gợi ý')}</span>
            )}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Provider & Selected Scope Summary */}
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E2E8F0] bg-[#EFF4FF] p-4 sm:grid-cols-2 dark:border-[#334155] dark:bg-[#20324F]">
          <div>
            <span className="block text-xs text-[#64748B] dark:text-[#CBD5E1]">
              {t('Nhà cung cấp xử lý')}
            </span>
            <strong className="mt-0.5 block text-sm font-bold text-[#14213D] dark:text-[#F8FAFC]">
              {providerName === 'DEEPSEEK' ? 'DeepSeek' : providerName}
            </strong>
          </div>
          <div>
            <span className="block text-xs text-[#64748B] dark:text-[#CBD5E1]">
              {t('Phạm vi đã chọn')}
            </span>
            <strong className="mt-0.5 block text-sm font-bold text-[#14213D] dark:text-[#F8FAFC]">
              {t('{0} khối ({1} ký tự)', [
                scopeMetrics.blockCount.toLocaleString(),
                scopeMetrics.utf16Units.toLocaleString(),
              ])}
            </strong>
          </div>
        </div>

        {/* Exact text sent — closed disclosure by default */}
        <details className="group rounded-xl border border-[#E2E8F0] bg-white dark:border-[#334155] dark:bg-[#1E293B]">
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 text-sm font-semibold text-[#1F5CA9] select-none focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#0072A8] focus-visible:outline-offset-[3px] dark:text-[#93C5FD]">
            <span>{t('Xem chính xác văn bản sẽ gửi')}</span>
            <KiaChevronDownIcon className="h-4 w-4 transition-transform group-open:rotate-180" />
          </summary>
          <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] p-4 dark:border-[#334155] dark:bg-[#0F172A]">
            <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-[#14213D] select-text dark:text-[#F8FAFC]">
              {scopeMetrics.exactText}
            </pre>
            {scopeMetrics.unselectedUtf16 > 0 && (
              <p className="mt-2 border-t border-[#E2E8F0] pt-2 text-xs text-[#64748B] dark:border-[#334155] dark:text-[#CBD5E1]">
                {t('Không gửi {0} ký tự nằm ngoài phạm vi đã chọn.', [
                  scopeMetrics.unselectedUtf16.toLocaleString(),
                ])}
              </p>
            )}
          </div>
        </details>

        {/* Unchecked explicit consent */}
        <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border border-[#E2E8F0] bg-white p-3.5 hover:bg-[#F8FAFC] dark:border-[#334155] dark:bg-[#1E293B] dark:hover:bg-[#18263C]">
          <input
            type="checkbox"
            checked={consented}
            onChange={e => setConsented(e.target.checked)}
            disabled={submitting}
            data-testid="kia-consent-checkbox"
            className="mt-1 h-4 w-4 shrink-0 accent-[#1F5CA9]"
          />
          <span className="text-sm leading-relaxed text-[#14213D] dark:text-[#F8FAFC]">
            {t('Tôi đồng ý gửi phần văn bản đã chọn đến DeepSeek để gợi ý trích đoạn.')}
          </span>
        </label>

        {/* Privacy boundary assurance */}
        <div className="flex items-start gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#EFF4FF]/60 p-3.5 text-xs text-[#64748B] dark:border-[#334155] dark:bg-[#20324F] dark:text-[#CBD5E1]">
          <KiaShieldIcon className="mt-0.5 h-5 w-5 shrink-0 text-[#1F5CA9] dark:text-[#60A5FA]" />
          <p className="leading-relaxed">
            {t('Chỉ gửi phạm vi này; metadata riêng tư và ghi chú thẩm định không gửi; AI không tự tạo bản nháp hay xuất bản.')}
          </p>
        </div>
      </div>
    </KiaAccessibleModal>
  );
}
