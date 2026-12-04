/**
 * UI-A01: KiaEntryCard
 * Matches states-desktop--kia-entry & states-mobile--kia-entry 1:1.
 * Primary "+ Thêm đoạn thủ công" unchanged, secondary "Gợi ý bằng AI",
 * readable status badge (AI tắt / Sẵn sàng / Đang kiểm tra / Còn N lượt),
 * explicit notice that upload/open never auto-calls AI, and non-blocking manual flow when AI unavailable.
 */

import { t } from '../../../../i18n';
import type { AiCapabilities, ParsedAiError } from '../../../../types/importAi';
import {
  KIA_BADGE_BASE,
  KIA_BTN_PRIMARY,
  KIA_BTN_SECONDARY,
} from './KiaAccessibleModal';
import {
  KiaAlertTriangleIcon,
  KiaPlusIcon,
  KiaSparkleIcon,
} from './KiaIcons';

interface KiaEntryCardProps {
  filename: string;
  aiCapabilities: AiCapabilities | null;
  loadingCapabilities: boolean;
  loadingSourceMap: boolean;
  capabilitiesError: ParsedAiError | null;
  hasActiveJob: boolean;
  hasReadySuggestions: boolean;
  disabled: boolean;
  onAddManualChunk: () => void;
  onTriggerAiSuggest: () => void;
}

export default function KiaEntryCard({
  filename,
  aiCapabilities,
  loadingCapabilities,
  loadingSourceMap,
  capabilitiesError,
  hasActiveJob,
  hasReadySuggestions,
  disabled,
  onAddManualChunk,
  onTriggerAiSuggest,
}: KiaEntryCardProps) {
  const isReady =
    !loadingCapabilities &&
    !capabilitiesError &&
    aiCapabilities?.enabled === true &&
    aiCapabilities.readiness === 'READY';

  const isDisabledOrOff =
    (!loadingCapabilities &&
      (aiCapabilities?.enabled === false ||
        aiCapabilities?.readiness === 'DISABLED' ||
        aiCapabilities?.readiness === 'UNAVAILABLE' ||
        capabilitiesError !== null)) ||
    false;

  const badgeLabel = loadingCapabilities
    ? t('Đang kiểm tra...')
    : isReady
    ? hasReadySuggestions
      ? t('Có kết quả gợi ý AI')
      : hasActiveJob
      ? t('Đang xử lý AI')
      : t('Gợi ý AI sẵn sàng')
    : t('AI tắt');

  return (
    <section
      className="space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-4 md:p-5 dark:border-[#334155] dark:bg-[#1E293B]"
      data-testid="kia-entry-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E2E8F0] pb-3 dark:border-[#334155]">
        <div className="min-w-0">
          <h3 className="text-base font-bold text-[#14213D] dark:text-[#F8FAFC]">
            {t('Trình nhập tri thức')}
          </h3>
          <p className="mt-0.5 truncate text-xs text-[#64748B] dark:text-[#CBD5E1]" title={filename}>
            {t('Tài liệu:')} {filename}
          </p>
        </div>

        <span
          className={`${KIA_BADGE_BASE} border ${
            isReady
              ? 'border-[#BFDBFE] bg-[#EFF4FF] text-[#1F5CA9] dark:border-[#334155] dark:bg-[#243B5E] dark:text-[#93C5FD]'
              : 'border-[#E2E8F0] bg-[#F1F5F9] text-[#475569] dark:border-[#334155] dark:bg-[#18263C] dark:text-[#CBD5E1]'
          }`}
          data-testid="kia-entry-status-badge"
        >
          {badgeLabel}
        </span>
      </div>

      {/* Primary manual action first; Secondary AI action beside it */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onAddManualChunk}
          disabled={disabled}
          className={KIA_BTN_PRIMARY}
          data-testid="kia-entry-add-manual-btn"
        >
          <KiaPlusIcon className="h-4 w-4" />
          <span>{t('Thêm đoạn thủ công')}</span>
        </button>

        <button
          type="button"
          onClick={onTriggerAiSuggest}
          disabled={disabled || loadingCapabilities || loadingSourceMap || (!isReady && !hasActiveJob && !hasReadySuggestions)}
          className={KIA_BTN_SECONDARY}
          data-testid="kia-entry-ai-suggest-btn"
        >
          <KiaSparkleIcon className="h-4 w-4" />
          <span>
            {loadingSourceMap
              ? t('Đang nạp phạm vi...')
              : hasReadySuggestions
              ? t('Xem kết quả gợi ý AI')
              : hasActiveJob
              ? t('Xem tiến trình AI')
              : t('Gợi ý bằng AI')}
          </span>
        </button>

        {isReady && aiCapabilities && (
          <span className="text-xs text-[#64748B] dark:text-[#CBD5E1]">
            {t('Còn {0} lượt xem trước này · {1} lượt hôm nay', [
              aiCapabilities.limits.remainingPreviewJobs,
              aiCapabilities.limits.remainingActorDayJobs,
            ])}
          </span>
        )}
      </div>

      {/* Non-blocking status notice matching kia-entry */}
      {isDisabledOrOff ? (
        <div
          className="flex items-start gap-2.5 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-3.5 text-xs text-[#92400E] dark:border-[#854D0E] dark:bg-[#3A2B15] dark:text-[#FDE68A]"
          data-testid="kia-entry-unavailable-banner"
        >
          <KiaAlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">
              {capabilitiesError?.message || t('Gợi ý AI chưa khả dụng. Bạn vẫn nhập thủ công được.')}
            </p>
            <p className="mt-0.5">{t('Tải tệp không tự động gọi AI.')}</p>
          </div>
        </div>
      ) : (
        <p className="text-xs text-[#64748B] dark:text-[#CBD5E1]">
          {t('Tải tệp không tự động gọi AI.')}
        </p>
      )}
    </section>
  );
}
