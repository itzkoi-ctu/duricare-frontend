/**
 * UI-A02: KiaScopeSelectorModal
 * Matches forms-desktop--kia-scope & forms-mobile--kia-scope 1:1.
 * Allows selecting Whole document (only when all blocks selectable & within limits) or a Continuous block interval.
 */

import { useMemo, useRef, useState } from 'react';
import { t } from '../../../../i18n';
import type { Extraction } from '../../../../types/import';
import type { AiCapabilities, AiSelectionRange, AiSourceMap } from '../../../../types/importAi';
import { evaluateBlockSelection } from '../../../../utils/importAiCanon';
import KiaAccessibleModal, {
  KIA_BADGE_BASE,
  KIA_BTN_PRIMARY,
  KIA_BTN_SECONDARY,
} from './KiaAccessibleModal';
import { KiaErrorCircleIcon, KiaInfoIcon } from './KiaIcons';

interface KiaScopeSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onContinue: () => void;
  sourceMap: AiSourceMap;
  extraction: Extraction;
  capabilities: AiCapabilities;
  selectionRange: AiSelectionRange | null;
  onSelectionChange: (range: AiSelectionRange) => void;
}

export default function KiaScopeSelectorModal({
  isOpen,
  onClose,
  onContinue,
  sourceMap,
  extraction,
  capabilities,
  selectionRange,
  onSelectionChange,
}: KiaScopeSelectorModalProps) {
  const firstSelectRef = useRef<HTMLSelectElement>(null);
  const lastSelectRef = useRef<HTMLSelectElement>(null);
  const [submitAttempted, setSubmitAttempted] = useState(false);

  const wholeDocRange = useMemo<AiSelectionRange | null>(() => {
    if (sourceMap.blocks.length === 0) return null;
    return {
      firstBlockId: sourceMap.blocks[0].id,
      lastBlockId: sourceMap.blocks[sourceMap.blocks.length - 1].id,
    };
  }, [sourceMap]);

  const wholeDocEval = useMemo(() => {
    if (!wholeDocRange) return null;
    return evaluateBlockSelection(sourceMap, extraction, wholeDocRange, capabilities.limits);
  }, [sourceMap, extraction, wholeDocRange, capabilities.limits]);

  const wholeDocFits =
    Boolean(wholeDocEval?.valid) && sourceMap.blocks.every(b => b.selectable);

  const isWholeSelected =
    wholeDocFits &&
    Boolean(
      selectionRange &&
        wholeDocRange &&
        selectionRange.firstBlockId === wholeDocRange.firstBlockId &&
        selectionRange.lastBlockId === wholeDocRange.lastBlockId
    );

  const [mode, setMode] = useState<'WHOLE' | 'RANGE'>(isWholeSelected ? 'WHOLE' : 'RANGE');

  const currentEval = useMemo(
    () => evaluateBlockSelection(sourceMap, extraction, selectionRange, capabilities.limits),
    [sourceMap, extraction, selectionRange, capabilities.limits]
  );

  const formatBlockOptionLabel = (idx: number) => {
    const blk = sourceMap.blocks[idx];
    const seg = extraction.segments[blk.segmentId];
    const loc = seg?.locator;
    let locText = '';
    if (loc?.kind === 'PDF_PAGE' && loc.pageStart != null) {
      locText = loc.pageEnd && loc.pageEnd !== loc.pageStart
        ? `${t('Trang PDF')} ${loc.pageStart}–${loc.pageEnd}`
        : `${t('Trang PDF')} ${loc.pageStart}`;
    } else if (loc?.display) {
      locText = loc.display;
    } else {
      locText = `${t('Đoạn')} ${blk.segmentId + 1}`;
    }
    const blockedTag = !blk.selectable ? ` · ${t('Bị chặn')}` : '';
    return `${blk.ordinal + 1} · ${locText}${blockedTag}`;
  };

  const inlineError = useMemo(() => {
    if (currentEval.valid) return null;
    switch (currentEval.reasonCode) {
      case 'INVALID_ORDER':
        return t('Khối kết thúc phải lớn hơn hoặc bằng khối bắt đầu.');
      case 'UNSELECTABLE_BLOCK':
        return t('Khoảng chọn chứa khối không thể chọn tự động (khối quá dài >8.000 ký tự hoặc ô bảng DOCX). Vui lòng chọn khoảng khác hoặc nhập thủ công.');
      case 'EXCEEDS_BLOCKS':
        return t('Số khối đã chọn vượt ngưỡng tối đa {0} khối cho mỗi lần gửi.', [capabilities.limits.selectionBlocks]);
      case 'EXCEEDS_UTF16':
        return t('Độ dài văn bản đã chọn vượt ngưỡng tối đa {0} ký tự UTF-16.', [capabilities.limits.selectionUtf16.toLocaleString()]);
      case 'EXCEEDS_MESSAGE_UTF8':
        return t('Dung lượng thông điệp gửi AI vượt giới hạn an toàn cho phép.');
      default:
        return t('Vui lòng chọn một khoảng khối liên tục hợp lệ.');
    }
  }, [currentEval, capabilities.limits]);

  const handleModeSelect = (nextMode: 'WHOLE' | 'RANGE') => {
    if (nextMode === 'WHOLE') {
      if (!wholeDocFits || !wholeDocRange) return;
      setMode('WHOLE');
      onSelectionChange(wholeDocRange);
    } else {
      setMode('RANGE');
    }
  };

  const handleSubmitContinue = () => {
    setSubmitAttempted(true);
    if (!currentEval.valid) {
      if (currentEval.reasonCode === 'INVALID_ORDER') {
        lastSelectRef.current?.focus();
      } else {
        firstSelectRef.current?.focus();
      }
      return;
    }
    onContinue();
  };

  const totalBlocks = sourceMap.blocks.length;
  const totalUtf16 = extraction.text.length;

  return (
    <KiaAccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      titleId="kia-scope-modal-title"
      title={t('Chọn phạm vi gợi ý')}
      testId="kia-scope-modal"
      badge={
        <span
          className={`${KIA_BADGE_BASE} border border-[#E2E8F0] bg-[#EFF4FF] text-[#1F5CA9] dark:border-[#334155] dark:bg-[#243B5E] dark:text-[#93C5FD]`}
        >
          {t('Bước 1 / 3')}
        </span>
      }
      footer={
        <>
          <button type="button" onClick={onClose} className={KIA_BTN_SECONDARY}>
            {t('Quay lại')}
          </button>
          <button
            type="button"
            onClick={handleSubmitContinue}
            className={KIA_BTN_PRIMARY}
            data-testid="kia-scope-continue-btn"
          >
            {t('Tiếp tục')}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Option 1: Whole document */}
        <label
          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
            !wholeDocFits
              ? 'cursor-not-allowed border-[#E2E8F0] bg-[#F8FAFC] opacity-85 dark:border-[#334155] dark:bg-[#18263C]'
              : mode === 'WHOLE'
              ? 'border-[#1F5CA9] bg-[#EFF4FF] dark:border-[#60A5FA] dark:bg-[#20324F]'
              : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] dark:border-[#334155] dark:bg-[#1E293B]'
          }`}
        >
          <input
            type="radio"
            name="kia-scope-mode"
            checked={mode === 'WHOLE'}
            disabled={!wholeDocFits}
            onChange={() => handleModeSelect('WHOLE')}
            className="mt-1 h-4 w-4 shrink-0 accent-[#1F5CA9]"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#14213D] dark:text-[#F8FAFC]">
                {t('Toàn bộ tài liệu')}
              </span>
              {!wholeDocFits && (
                <span
                  className={`${KIA_BADGE_BASE} border border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C] dark:border-[#B91C1C] dark:bg-[#45242C] dark:text-[#FECACA]`}
                >
                  {t('vượt quá giới hạn')}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[#64748B] dark:text-[#CBD5E1]">
              {wholeDocFits
                ? t('Tài liệu có {0} khối ({1} ký tự), nằm trong giới hạn mỗi lần gợi ý.', [
                    totalBlocks.toLocaleString(),
                    totalUtf16.toLocaleString(),
                  ])
                : t('Tài liệu có {0} khối ({1} ký tự), vượt ngưỡng tối đa {2} khối / {3} ký tự hoặc có khối bị chặn cho mỗi lần gợi ý.', [
                    totalBlocks.toLocaleString(),
                    totalUtf16.toLocaleString(),
                    capabilities.limits.selectionBlocks.toLocaleString(),
                    capabilities.limits.selectionUtf16.toLocaleString(),
                  ])}
            </p>
          </div>
        </label>

        {/* Option 2: Continuous block interval */}
        <label
          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
            mode === 'RANGE'
              ? 'border-[#1F5CA9] bg-[#EFF4FF] dark:border-[#60A5FA] dark:bg-[#20324F]'
              : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] dark:border-[#334155] dark:bg-[#1E293B]'
          }`}
        >
          <input
            type="radio"
            name="kia-scope-mode"
            checked={mode === 'RANGE'}
            onChange={() => handleModeSelect('RANGE')}
            className="mt-1 h-4 w-4 shrink-0 accent-[#1F5CA9]"
          />
          <div className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-[#14213D] dark:text-[#F8FAFC]">
              {t('Một khoảng liên tục')}
            </span>
            <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#CBD5E1]">
              {t('Chọn khối bắt đầu và kết thúc để trích xuất.')}
            </p>
          </div>
        </label>

        {/* Block interval pickers */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div>
            <label
              htmlFor="kia-scope-first-block"
              className="mb-1.5 block text-xs font-semibold text-[#14213D] dark:text-[#F8FAFC]"
            >
              {t('Khối bắt đầu')}
            </label>
            <select
              ref={firstSelectRef}
              id="kia-scope-first-block"
              value={selectionRange?.firstBlockId || ''}
              onChange={e => {
                setMode('RANGE');
                onSelectionChange({
                  firstBlockId: e.target.value,
                  lastBlockId: selectionRange?.lastBlockId || e.target.value,
                });
              }}
              aria-invalid={!currentEval.valid && submitAttempted}
              className="min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-[16px] text-[#14213D] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#0072A8] focus-visible:outline-offset-[3px] md:text-sm dark:border-[#475569] dark:bg-[#0F172A] dark:text-[#F8FAFC]"
            >
              {sourceMap.blocks.map((b, i) => (
                <option key={b.id} value={b.id}>
                  {formatBlockOptionLabel(i)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="kia-scope-last-block"
              className="mb-1.5 block text-xs font-semibold text-[#14213D] dark:text-[#F8FAFC]"
            >
              {t('Khối kết thúc')}
            </label>
            <select
              ref={lastSelectRef}
              id="kia-scope-last-block"
              value={selectionRange?.lastBlockId || ''}
              onChange={e => {
                setMode('RANGE');
                onSelectionChange({
                  firstBlockId: selectionRange?.firstBlockId || e.target.value,
                  lastBlockId: e.target.value,
                });
              }}
              aria-invalid={!currentEval.valid && submitAttempted}
              className={`min-h-[44px] w-full rounded-lg border bg-white px-3 text-[16px] text-[#14213D] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#0072A8] focus-visible:outline-offset-[3px] md:text-sm dark:bg-[#0F172A] dark:text-[#F8FAFC] ${
                !currentEval.valid
                  ? 'border-[#B91C1C] dark:border-[#F87171]'
                  : 'border-[#E2E8F0] dark:border-[#475569]'
              }`}
            >
              {sourceMap.blocks.map((b, i) => (
                <option key={b.id} value={b.id}>
                  {formatBlockOptionLabel(i)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Inline Validation Error */}
        {inlineError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-[#FCA5A5] bg-[#FEE2E2]/60 px-3 py-2.5 text-xs text-[#B91C1C] dark:border-[#B91C1C] dark:bg-[#45242C] dark:text-[#FECACA]"
          >
            <KiaErrorCircleIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{inlineError}</span>
          </div>
        )}

        {/* Selected scope metrics + preview */}
        <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] dark:border-[#334155] dark:bg-[#18263C]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-white px-3.5 py-2.5 dark:border-[#334155] dark:bg-[#1E293B]">
            <span
              className={`${KIA_BADGE_BASE} border border-[#E2E8F0] bg-[#EFF4FF] text-[#1F5CA9] dark:border-[#334155] dark:bg-[#243B5E] dark:text-[#93C5FD]`}
            >
              {t('{0} khối · {1} / {2} ký tự', [
                currentEval.blockCount.toLocaleString(),
                currentEval.utf16Units.toLocaleString(),
                capabilities.limits.selectionUtf16.toLocaleString(),
              ])}
            </span>
            <span className="text-xs font-medium text-[#64748B] dark:text-[#CBD5E1]">
              {t('Tối đa {0} khối', [capabilities.limits.selectionBlocks])}
            </span>
          </div>

          <div className="max-h-48 space-y-2 overflow-y-auto px-4 py-3 text-xs leading-relaxed text-[#14213D] select-text dark:text-[#F8FAFC]">
            {currentEval.selectedBlocks.length > 0 ? (
              currentEval.selectedBlocks.map(blk => (
                <p key={blk.id} className="whitespace-pre-wrap break-words">
                  <span className="mr-1.5 font-mono text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                    [{t('Khối')} {blk.ordinal + 1}]
                  </span>
                  {extraction.text.slice(blk.start, blk.end).trim()}
                </p>
              ))
            ) : (
              <p className="text-[#64748B] dark:text-[#CBD5E1]">
                {t('Chọn phạm vi khối hợp lệ để xem trước nội dung gửi AI.')}
              </p>
            )}
          </div>

          {currentEval.unselectedUtf16 > 0 && (
            <div className="border-t border-[#E2E8F0] bg-[#FFFBEB] px-3.5 py-2 text-xs text-[#92400E] dark:border-[#854D0E] dark:bg-[#3A2B15] dark:text-[#FDE68A]">
              {t('Phần nằm ngoài phạm vi sẽ không được AI xử lý: {0} ký tự ở đầu tài liệu, {1} ký tự ở cuối tài liệu.', [
                currentEval.omittedRangesDescription.beforeUtf16.toLocaleString(),
                currentEval.omittedRangesDescription.afterUtf16.toLocaleString(),
              ])}
            </div>
          )}
        </div>

        {/* Unselectable / review notice */}
        <div className="flex items-start gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#EFF4FF]/60 p-3.5 text-xs text-[#14213D] dark:border-[#334155] dark:bg-[#20324F] dark:text-[#CBD5E1]">
          <KiaInfoIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#1F5CA9] dark:text-[#60A5FA]" />
          <p>
            {t('Các khối không thể chọn sẽ không được gửi. Tài liệu scan, bảng biểu và bố cục phức tạp cần được rà soát lại.')}
          </p>
        </div>
      </div>
    </KiaAccessibleModal>
  );
}
