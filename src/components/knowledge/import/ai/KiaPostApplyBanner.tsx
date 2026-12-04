/**
 * UI-D02: KiaPostApplyBanner
 * Matches forms-desktop--kia-postapply & forms-mobile--kia-postapply 1:1.
 * Shows summary after applying to draft buffer, Undo via CAS mutation,
 * manual vs newly-applied chunk tags, and explicit reminder that reviewConfirmed/origin confirmations were reset.
 */

import { t } from '../../../../i18n';
import type { ChunkEditorState } from '../ImportChunkEditor';
import { KIA_BADGE_BASE, KIA_BTN_SECONDARY } from './KiaAccessibleModal';
import { KiaCheckCircleIcon } from './KiaIcons';

interface KiaPostApplyBannerProps {
  addedCount: number;
  addedChunkKeys: string[];
  chunks: ChunkEditorState[];
  canUndo: boolean;
  undoing: boolean;
  onUndo: () => void;
}

export default function KiaPostApplyBanner({
  addedCount,
  addedChunkKeys,
  chunks,
  canUndo,
  undoing,
  onUndo,
}: KiaPostApplyBannerProps) {
  if (addedCount <= 0 && addedChunkKeys.length === 0) return null;

  const addedSet = new Set(addedChunkKeys);

  return (
    <section
      className="space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-4 md:p-5 dark:border-[#334155] dark:bg-[#1E293B]"
      data-testid="kia-post-apply-banner"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3 dark:border-[#334155]">
        <h3 className="text-base font-bold text-[#14213D] dark:text-[#F8FAFC]">
          {t('Sau khi áp dụng vào bản nháp')}
        </h3>
        <span
          className={`${KIA_BADGE_BASE} border border-[#E2E8F0] bg-[#EFF4FF] text-[#1F5CA9] dark:border-[#334155] dark:bg-[#243B5E] dark:text-[#93C5FD]`}
        >
          {t('{0} đoạn', [chunks.length])}
        </span>
      </div>

      {/* Confirmation Banner with Undo button */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BFDBFE] bg-[#EFF4FF] px-4 py-3 dark:border-[#334155] dark:bg-[#20324F]">
        <div className="flex items-center gap-2.5 text-sm font-semibold text-[#14213D] dark:text-[#F8FAFC]">
          <KiaCheckCircleIcon className="h-5 w-5 shrink-0 text-[#1F5CA9] dark:text-[#60A5FA]" />
          <span>{t('Đã thêm {0} đoạn vào bản nháp trên thiết bị', [addedCount])}</span>
        </div>

        {canUndo && (
          <button
            type="button"
            onClick={onUndo}
            disabled={undoing}
            className={KIA_BTN_SECONDARY}
            data-testid="kia-undo-apply-btn"
          >
            {undoing ? t('Đang hoàn tác...') : t('Hoàn tác')}
          </button>
        )}
      </div>

      {/* Compact chunk index list distinguishing Manual vs Just applied */}
      <div className="divide-y divide-[#E2E8F0] overflow-hidden rounded-xl border border-[#E2E8F0] dark:divide-[#334155] dark:border-[#334155]">
        {chunks.map((c, idx) => {
          const isNew = addedSet.has(c.chunk.clientChunkKey);
          return (
            <div
              key={c.chunk.clientChunkKey}
              className="flex flex-wrap items-center justify-between gap-2 bg-white px-4 py-2.5 text-sm dark:bg-[#1E293B]"
            >
              <span
                className={`min-w-0 truncate ${
                  isNew
                    ? 'font-semibold text-[#1F5CA9] dark:text-[#60A5FA]'
                    : 'text-[#14213D] dark:text-[#F8FAFC]'
                }`}
              >
                {idx + 1}. {c.chunk.title || t('Chưa có tiêu đề')}
              </span>
              <span
                className={`${KIA_BADGE_BASE} border ${
                  isNew
                    ? 'border-[#BFDBFE] bg-[#EFF4FF] text-[#1F5CA9] dark:border-[#334155] dark:bg-[#243B5E] dark:text-[#93C5FD]'
                    : 'border-[#E2E8F0] bg-[#F1F5F9] text-[#475569] dark:border-[#334155] dark:bg-[#18263C] dark:text-[#CBD5E1]'
                }`}
              >
                {isNew ? t('Mới áp dụng') : t('Thủ công')}
              </span>
            </div>
          );
        })}
      </div>

      <p className="text-xs text-[#64748B] dark:text-[#CBD5E1]">
        {t('Nhắc nhở: rà soát lại trước khi xác nhận; biểu mẫu xuất xứ được giữ nguyên nhưng xác nhận đã đặt lại.')}
      </p>
    </section>
  );
}
