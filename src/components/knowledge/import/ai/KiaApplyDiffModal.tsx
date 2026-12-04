/**
 * UI-D01: KiaApplyDiffModal
 * Matches forms-desktop--kia-apply & forms-mobile--kia-apply 1:1.
 * Shows current draft vs resulting draft preview, APPEND (default) vs REPLACE_SELECTED
 * with explicit named targets and explicit confirmation checkbox.
 */

import { useState } from 'react';
import { t } from '../../../../i18n';
import type { ChunkEditorState } from '../ImportChunkEditor';
import type {
  AiApplyMode,
  AiSuggestion,
  AiSuggestionReviewDraft,
} from '../../../../types/importAi';
import KiaAccessibleModal, {
  KIA_BADGE_BASE,
  KIA_BTN_PRIMARY,
  KIA_BTN_SECONDARY,
} from './KiaAccessibleModal';

interface KiaApplyDiffModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirmApply: (mode: AiApplyMode, targetChunkKeys: string[]) => void;
  applying: boolean;
  existingChunks: ChunkEditorState[];
  selectedSuggestions: Array<{ server: AiSuggestion; draft: AiSuggestionReviewDraft }>;
  applyError: string | null;
}

export default function KiaApplyDiffModal({
  isOpen,
  onClose,
  onConfirmApply,
  applying,
  existingChunks,
  selectedSuggestions,
  applyError,
}: KiaApplyDiffModalProps) {
  const [mode, setMode] = useState<AiApplyMode>('APPEND');
  const [targetKeys, setTargetKeys] = useState<string[]>(() =>
    existingChunks.length > 0 ? [existingChunks[0].chunk.clientChunkKey] : []
  );
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);

  const selectedCount = selectedSuggestions.length;
  const nonEmptyTargets = existingChunks.filter(c => targetKeys.includes(c.chunk.clientChunkKey));

  const resultingCount =
    mode === 'APPEND'
      ? existingChunks.length + selectedCount
      : Math.max(0, existingChunks.length - nonEmptyTargets.length) + selectedCount;

  const isExceeding20 = resultingCount > 20;
  const canConfirm =
    selectedCount > 0 &&
    !isExceeding20 &&
    !applying &&
    (mode === 'APPEND' || (nonEmptyTargets.length > 0 && replaceConfirmed));

  const toggleTarget = (key: string) => {
    setReplaceConfirmed(false);
    setTargetKeys(prev =>
      prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
    );
  };

  const targetSummaryLabel =
    nonEmptyTargets.length > 0
      ? nonEmptyTargets
          .map(
            tgt =>
              `${t('Đoạn')} ${existingChunks.indexOf(tgt) + 1} · ${tgt.chunk.title || t('Chưa đặt tiêu đề')}`
          )
          .join(', ')
      : t('Chưa chọn đoạn mục tiêu');

  return (
    <KiaAccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      closeDisabled={applying}
      titleId="kia-apply-modal-title"
      title={t('Xem trước áp dụng {0} đoạn', [selectedCount])}
      testId="kia-apply-modal"
      badge={
        <span
          className={`${KIA_BADGE_BASE} border border-[#BFDBFE] bg-[#EFF4FF] text-[#1F5CA9] dark:border-[#334155] dark:bg-[#243B5E] dark:text-[#93C5FD]`}
        >
          {t('Xem trước')}
        </span>
      }
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={applying}
            className={KIA_BTN_SECONDARY}
          >
            {t('Quay lại')}
          </button>
          <button
            type="button"
            onClick={() =>
              onConfirmApply(mode, mode === 'REPLACE_SELECTED' ? targetKeys : [])
            }
            disabled={!canConfirm}
            className={KIA_BTN_PRIMARY}
            data-testid="kia-apply-confirm-btn"
          >
            {applying ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent dark:border-[#0F172A] dark:border-t-transparent" />
                <span>{t('Đang áp dụng...')}</span>
              </>
            ) : (
              <span>{t('Áp dụng vào bản nháp')}</span>
            )}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Two-column before vs after comparison */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-[#334155] dark:bg-[#18263C]">
            <p className="mb-2 text-xs font-bold text-[#64748B] dark:text-[#CBD5E1]">
              {t('Bản nháp hiện tại: {0} đoạn', [existingChunks.length])}
            </p>
            <div className="max-h-44 space-y-1.5 overflow-y-auto">
              {existingChunks.map((c, idx) => {
                const markedReplace =
                  mode === 'REPLACE_SELECTED' &&
                  targetKeys.includes(c.chunk.clientChunkKey);
                return (
                  <div
                    key={c.chunk.clientChunkKey}
                    className={`rounded-lg border px-3 py-2 text-xs ${
                      markedReplace
                        ? 'border-[#FCA5A5] bg-[#FEE2E2]/50 text-[#B91C1C] line-through dark:border-[#B91C1C] dark:bg-[#45242C] dark:text-[#FECACA]'
                        : 'border-[#E2E8F0] bg-white text-[#14213D] dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#F8FAFC]'
                    }`}
                  >
                    {t('Đoạn')} {idx + 1} · {c.chunk.title || t('Chưa có tiêu đề')}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF4FF]/60 p-3.5 dark:border-[#334155] dark:bg-[#20324F]">
            <p className="mb-2 text-xs font-bold text-[#1F5CA9] dark:text-[#93C5FD]">
              {t('Sau áp dụng: {0} đoạn', [resultingCount])}
            </p>
            <div className="max-h-44 space-y-1.5 overflow-y-auto">
              {existingChunks
                .filter(
                  c =>
                    mode === 'APPEND' || !targetKeys.includes(c.chunk.clientChunkKey)
                )
                .map((c, idx) => (
                  <div
                    key={c.chunk.clientChunkKey}
                    className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#14213D] dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#F8FAFC]"
                  >
                    {t('Đoạn')} {idx + 1} · {c.chunk.title || t('Chưa có tiêu đề')}
                  </div>
                ))}
              {selectedSuggestions.map((s, sIdx) => (
                <div
                  key={s.server.suggestionId}
                  className="rounded-lg border border-[#1F5CA9] bg-white px-3 py-2 text-xs font-semibold text-[#14213D] dark:border-[#60A5FA] dark:bg-[#1E293B] dark:text-[#F8FAFC]"
                >
                  + {t('Đoạn')} {resultingCount - selectedCount + sIdx + 1} ·{' '}
                  {s.draft.title} (AI)
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Radio 1: APPEND (default) */}
        <label
          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
            mode === 'APPEND'
              ? 'border-[#1F5CA9] bg-[#EFF4FF] dark:border-[#60A5FA] dark:bg-[#20324F]'
              : 'border-[#E2E8F0] bg-white dark:border-[#334155] dark:bg-[#1E293B]'
          }`}
        >
          <input
            type="radio"
            name="kia-apply-mode"
            checked={mode === 'APPEND'}
            onChange={() => {
              setMode('APPEND');
              setReplaceConfirmed(false);
            }}
            data-testid="kia-apply-mode-append"
            className="mt-1 h-4 w-4 shrink-0 accent-[#1F5CA9]"
          />
          <div>
            <strong className="block text-sm font-bold text-[#14213D] dark:text-[#F8FAFC]">
              {t('Thêm vào cuối')}
            </strong>
            <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#CBD5E1]">
              {t('Giữ nguyên {0} đoạn hiện có và nối thêm {1} đoạn gợi ý vào cuối bản nháp.', [
                existingChunks.length,
                selectedCount,
              ])}
            </p>
          </div>
        </label>

        {/* Radio 2: REPLACE_SELECTED (with explicit named target keys + unchecked confirm box) */}
        <div
          className={`rounded-xl border p-4 transition-colors ${
            mode === 'REPLACE_SELECTED'
              ? 'border-[#B91C1C] bg-[#FEE2E2]/30 dark:border-[#B91C1C] dark:bg-[#45242C]/50'
              : 'border-[#E2E8F0] bg-white dark:border-[#334155] dark:bg-[#1E293B]'
          }`}
        >
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="radio"
              name="kia-apply-mode"
              checked={mode === 'REPLACE_SELECTED'}
              onChange={() => setMode('REPLACE_SELECTED')}
              data-testid="kia-apply-mode-replace"
              className="mt-1 h-4 w-4 shrink-0 accent-[#B91C1C]"
            />
            <div className="min-w-0 flex-1">
              <strong className="block text-sm font-bold text-[#B91C1C] dark:text-[#FECACA]">
                {t('Thay các đoạn đã chọn')}
              </strong>
              <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#CBD5E1]">
                {t('Ghi đè trực tiếp lên mục tiêu:')} <strong className="text-[#14213D] dark:text-[#F8FAFC]">{targetSummaryLabel}</strong>
              </p>
            </div>
          </label>

          {mode === 'REPLACE_SELECTED' && (
            <div className="mt-3 space-y-2.5 border-t border-[#FCA5A5]/60 pt-3 dark:border-[#B91C1C]/60">
              <p className="text-xs font-semibold text-[#14213D] dark:text-[#F8FAFC]">
                {t('Chọn chính xác các đoạn hiện có sẽ bị thay thế:')}
              </p>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {existingChunks.map((c, idx) => (
                  <label
                    key={c.chunk.clientChunkKey}
                    className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#14213D] dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#F8FAFC]"
                  >
                    <input
                      type="checkbox"
                      checked={targetKeys.includes(c.chunk.clientChunkKey)}
                      onChange={() => toggleTarget(c.chunk.clientChunkKey)}
                      className="h-4 w-4 accent-[#B91C1C]"
                    />
                    <span className="truncate">
                      {t('Đoạn')} {idx + 1} · {c.chunk.title || t('Chưa đặt tiêu đề')}
                    </span>
                  </label>
                ))}
              </div>

              <label className="flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-lg border border-[#FCA5A5] bg-white p-3 text-xs font-semibold text-[#B91C1C] dark:border-[#B91C1C] dark:bg-[#1E293B] dark:text-[#FECACA]">
                <input
                  type="checkbox"
                  checked={replaceConfirmed}
                  onChange={e => setReplaceConfirmed(e.target.checked)}
                  data-testid="kia-replace-confirm-checkbox"
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#B91C1C]"
                />
                <span>
                  {t('Tôi xác nhận thay thế {0} bằng {1} đoạn mới này.', [
                    targetSummaryLabel,
                    selectedCount,
                  ])}
                </span>
              </label>
            </div>
          )}
        </div>

        {(isExceeding20 || applyError) && (
          <div
            role="alert"
            className="rounded-lg border border-[#FCA5A5] bg-[#FEE2E2]/60 px-3.5 py-2.5 text-xs font-medium text-[#B91C1C] dark:border-[#B91C1C] dark:bg-[#45242C] dark:text-[#FECACA]"
          >
            {applyError ||
              t('Tổng số đoạn sau áp dụng vượt giới hạn 20 đoạn tối đa của một hồ sơ bản nháp.')}
          </div>
        )}
      </div>
    </KiaAccessibleModal>
  );
}
