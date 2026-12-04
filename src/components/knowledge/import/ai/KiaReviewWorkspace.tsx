/**
 * UI-C01, UI-C02, UI-C03, UI-C04: KiaReviewWorkspace
 * Matches desktop--main-desktop, desktop--main-desktop-reviewed, mobile-suggestions, mobile-source,
 * states--kia-invalid & states--kia-details 1:1.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../../../i18n';
import { useLanguage } from '../../../../i18n/useLanguage';
import type { Extraction, FileInfo, GrowthStage, Topic } from '../../../../types/import';
import type {
  AiJobView,
  AiResult,
  AiSourceMap,
  AiSuggestion,
  AiSuggestionReviewDraft,
} from '../../../../types/importAi';
import { evaluateSuggestionApplyEligibility } from '../../../../utils/importAiCanon';
import { GROWTH_STAGE_CONFIG, TOPIC_CONFIG } from '../../../../utils/governanceStatus';
import {
  KIA_BADGE_BASE,
  KIA_BTN_PRIMARY,
  KIA_BTN_SECONDARY,
} from './KiaAccessibleModal';
import {
  KiaChevronDownIcon,
  KiaClockIcon,
  KiaDocumentIcon,
  KiaInfoIcon,
  KiaSlidersIcon,
} from './KiaIcons';

interface KiaReviewWorkspaceProps {
  file: FileInfo;
  extraction: Extraction;
  expiresAt: string;
  sourceMap: AiSourceMap | null;
  jobView: AiJobView;
  result: AiResult;
  reviewDrafts: Record<string, AiSuggestionReviewDraft>;
  selectedSuggestions: Array<{ server: AiSuggestion; draft: AiSuggestionReviewDraft }>;
  existingChunkCount: number;
  reviewFilter: 'ALL' | 'UNREVIEWED' | 'SELECTED';
  onReviewFilterChange: (filter: 'ALL' | 'UNREVIEWED' | 'SELECTED') => void;
  onUpdateDraft: (suggestionId: string, patch: Partial<AiSuggestionReviewDraft>) => void;
  onSelectAllEligible: () => void;
  onClearSelected: () => void;
  onChangeScope: () => void;
  onContinueManual: () => void;
  onPreviewApply: () => void;
}

const FLAG_LABELS: Record<string, string> = {
  CONDITIONS_REVIEW: 'Cần kiểm tra điều kiện áp dụng',
  UNITS_REVIEW: 'Cần kiểm tra đơn vị đo lường',
  TABLE_REVIEW: 'Bảng biểu — đối chiếu cấu trúc gốc',
  EXTRACTION_REVIEW: 'Rà soát chất lượng trích xuất',
  STAGE_UNCERTAIN: 'Chưa chắc giai đoạn',
  TOPIC_UNCERTAIN: 'Chưa xác định chủ đề',
  CONTINUATION_REVIEW: 'Nội dung trải qua nhiều phân đoạn/trang',
  HEADER_FOOTER_REVIEW: 'Kiểm tra đầu trang/chân trang',
};

export default function KiaReviewWorkspace({
  file,
  extraction,
  expiresAt,
  sourceMap,
  result,
  reviewDrafts,
  selectedSuggestions,
  existingChunkCount,
  reviewFilter,
  onReviewFilterChange,
  onUpdateDraft,
  onSelectAllEligible,
  onClearSelected,
  onChangeScope,
  onContinueManual,
  onPreviewApply,
}: KiaReviewWorkspaceProps) {
  useLanguage();
  const [mobileTab, setMobileTab] = useState<'SUGGESTIONS' | 'SOURCE'>('SUGGESTIONS');
  const [activeSuggestionId, setActiveSuggestionId] = useState<string | null>(
    result.suggestions[0]?.suggestionId ?? null
  );
  // First suggestion expanded by default, others collapsed (matches approved review rule)
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() =>
    result.suggestions[0] ? { [result.suggestions[0].suggestionId]: true } : {}
  );
  const [pageFilter, setPageFilter] = useState<string>('ALL');
  const [liveStatus, setLiveStatus] = useState<string>('');

  const blockRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (result.suggestions[0]) {
      setActiveSuggestionId(result.suggestions[0].suggestionId);
      setExpandedIds({ [result.suggestions[0].suggestionId]: true });
    }
  }, [result]);

  const diffMs = Date.parse(expiresAt) - Date.now();
  const remainingMinutes = Number.isNaN(diffMs) ? 0 : Math.max(0, Math.floor(diffMs / 60000));
  const expiryLabel = diffMs <= 0 ? t('Đã hết hạn') : t('Còn {0} phút', [remainingMinutes]);

  // Scoped blocks shown in Source pane
  const scopedBlocks = useMemo(() => {
    if (!sourceMap) return [];
    const lo = sourceMap.blocks.findIndex(b => b.id === result.coverage.selectedFirstBlockId);
    const hi = sourceMap.blocks.findIndex(b => b.id === result.coverage.selectedLastBlockId);
    if (lo < 0 || hi < 0 || lo > hi) return sourceMap.blocks;
    return sourceMap.blocks.slice(lo, hi + 1);
  }, [sourceMap, result.coverage]);

  const unselectableBlocked = useMemo(
    () => (sourceMap ? sourceMap.blocks.filter(b => !b.selectable) : []),
    [sourceMap]
  );

  // Build available page options from segments of scoped blocks
  const pageOptions = useMemo(() => {
    const pages = new Set<number>();
    for (const blk of scopedBlocks) {
      const seg = extraction.segments[blk.segmentId];
      if (seg?.locator.pageStart != null) pages.add(seg.locator.pageStart);
    }
    return Array.from(pages).sort((a, b) => a - b);
  }, [scopedBlocks, extraction.segments]);

  const visibleSourceBlocks = useMemo(() => {
    if (pageFilter === 'ALL') return scopedBlocks;
    const targetPage = Number(pageFilter);
    return scopedBlocks.filter(blk => {
      const seg = extraction.segments[blk.segmentId];
      return seg?.locator.pageStart === targetPage;
    });
  }, [scopedBlocks, pageFilter, extraction.segments]);

  const activeHighlightSpans = useMemo(() => {
    if (!activeSuggestionId) return [];
    const found = result.suggestions.find(s => s.suggestionId === activeSuggestionId);
    return found?.selectedSpans ?? [];
  }, [activeSuggestionId, result.suggestions]);

  const isBlockHighlighted = (blockSegmentId: number, blockStart: number, blockEnd: number) => {
    return activeHighlightSpans.some(
      sp => sp.segmentId === blockSegmentId && sp.start < blockEnd && sp.end > blockStart
    );
  };

  const handleViewInSource = (sug: AiSuggestion) => {
    setActiveSuggestionId(sug.suggestionId);
    setPageFilter('ALL');
    setMobileTab('SOURCE');

    const matchingBlock = scopedBlocks.find(blk =>
      sug.selectedSpans.some(
        sp => sp.segmentId === blk.segmentId && sp.start < blk.end && sp.end > blk.start
      )
    );
    window.setTimeout(() => {
      if (matchingBlock && blockRefs.current[matchingBlock.id]) {
        blockRefs.current[matchingBlock.id]?.scrollIntoView({
          behavior: 'auto',
          block: 'center',
        });
      }
      setLiveStatus(
        t('Đang đối chiếu {0} tại vị trí {1}.', [sug.title || t('gợi ý'), sug.locator || '—'])
      );
    }, 30);
  };

  const filteredSuggestions = useMemo(() => {
    return result.suggestions.filter(s => {
      const d = reviewDrafts[s.suggestionId];
      if (!d) return false;
      if (reviewFilter === 'UNREVIEWED') return !d.reviewed;
      if (reviewFilter === 'SELECTED') return d.selected;
      return true;
    });
  }, [result.suggestions, reviewDrafts, reviewFilter]);

  const eligibleReviewedCount = useMemo(() => {
    return result.suggestions.filter(s => {
      const d = reviewDrafts[s.suggestionId];
      return d && evaluateSuggestionApplyEligibility(s, d).eligible;
    }).length;
  }, [result.suggestions, reviewDrafts]);

  const selectedCount = selectedSuggestions.length;
  const maxRemainingSlots = Math.max(0, 20 - existingChunkCount);

  const firstOrd = scopedBlocks[0]?.ordinal != null ? scopedBlocks[0].ordinal + 1 : 1;
  const lastOrd =
    scopedBlocks[scopedBlocks.length - 1]?.ordinal != null
      ? scopedBlocks[scopedBlocks.length - 1].ordinal + 1
      : scopedBlocks.length;
  const sourceHeaderSummary =
    pageOptions.length === 1
      ? `${t('Trang PDF')} ${pageOptions[0]} · ${t('Khối')} ${firstOrd}–${lastOrd}`
      : pageOptions.length > 1
      ? `${t('Trang PDF')} ${pageOptions[0]}–${pageOptions[pageOptions.length - 1]} · ${t('Khối')} ${firstOrd}–${lastOrd}`
      : `${t('Khối')} ${firstOrd}–${lastOrd}`;

  const activeSugForContext = useMemo(
    () => result.suggestions.find(s => s.suggestionId === activeSuggestionId) || result.suggestions[0] || null,
    [result.suggestions, activeSuggestionId]
  );

  return (
    <section className="space-y-3 pb-44 lg:pb-0" data-testid="kia-review-workspace">
      <div className="sr-only" aria-live="polite">
        {liveStatus}
      </div>

      {/* Desktop Top Title Row (hidden on small mobile where compact mobile title takes over) */}
      <div className="hidden flex-wrap items-center justify-between gap-3 lg:flex">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-[24px] leading-[30px] font-bold text-[#14213D] dark:text-[#F8FAFC]">
            {t('Nhập tài liệu')}
          </h2>
          <span
            className={`${KIA_BADGE_BASE} border border-[#BFDBFE] bg-[#EFF4FF] text-[#1F5CA9] dark:border-[#334155] dark:bg-[#243B5E] dark:text-[#93C5FD]`}
          >
            {t('Bước 2/3 · Rà soát')}
          </span>
        </div>

        <button
          type="button"
          onClick={onChangeScope}
          className={KIA_BTN_SECONDARY}
          data-testid="kia-change-scope-btn"
        >
          <KiaSlidersIcon className="h-4 w-4" />
          <span>{t('Chọn lại phạm vi')}</span>
        </button>
      </div>

      {/* Mobile Compact Header Row */}
      <div className="space-y-2 lg:hidden">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[20px] leading-[28px] font-bold text-[#14213D] dark:text-[#F8FAFC]">
            {t('Rà soát gợi ý')}
          </h2>
          <button
            type="button"
            onClick={onChangeScope}
            className={`${KIA_BTN_SECONDARY} px-3 text-xs`}
            data-testid="kia-mobile-change-scope-btn"
          >
            <KiaSlidersIcon className="h-4 w-4" />
            <span>{t('Chọn lại phạm vi')}</span>
          </button>
        </div>
      </div>

      {/* Active File + AI Status Summary Card */}
      <div className="flex flex-col gap-2 rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-[#334155] dark:bg-[#1E293B]">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#EFF4FF] text-[#1F5CA9] dark:border-[#334155] dark:bg-[#243B5E] dark:text-[#60A5FA]">
            <KiaDocumentIcon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <strong
                className="truncate text-sm font-bold text-[#14213D] dark:text-[#F8FAFC]"
                title={file.displayName}
              >
                {file.displayName}
              </strong>
              <span className="text-xs text-[#64748B] dark:text-[#CBD5E1]">
                {extraction.counters.pages !== null
                  ? `· PDF ${extraction.counters.pages} ${t('trang')}`
                  : `· ${extraction.parser}`}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <span
            className={`${KIA_BADGE_BASE} border border-[#BFDBFE] bg-[#EFF4FF] text-[#1F5CA9] dark:border-[#334155] dark:bg-[#243B5E] dark:text-[#93C5FD]`}
          >
            {selectedCount > 0
              ? t('Gợi ý AI · {0} đã chọn', [selectedCount])
              : t('Gợi ý AI · Cần rà soát')}
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] dark:text-[#CBD5E1]">
            <KiaClockIcon className="h-4 w-4" />
            <span>{expiryLabel}</span>
          </span>
        </div>
      </div>

      {/* Info Notice Banner */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#BFDBFE] bg-[#EFF4FF]/70 px-4 py-3 text-sm text-[#14213D] dark:border-[#334155] dark:bg-[#20324F] dark:text-[#F8FAFC]">
        <KiaInfoIcon className="mt-0.5 h-5 w-5 shrink-0 text-[#1F5CA9] dark:text-[#60A5FA]" />
        <p>
          {t('AI gợi ý cách chia đoạn; nội dung trích giữ nguyên từ tài liệu. Bạn kiểm tra trước khi tạo bản nháp.')}
        </p>
      </div>

      {/* Mobile Tablist (Suggestions / Source text) */}
      <div
        role="tablist"
        aria-label={t('Chế độ xem rà soát gợi ý')}
        className="grid grid-cols-2 border-b border-[#E2E8F0] lg:hidden dark:border-[#334155]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'SUGGESTIONS'}
          onClick={() => setMobileTab('SUGGESTIONS')}
          className={`min-h-[44px] border-b-2 px-3 py-2 text-sm font-semibold transition-colors ${
            mobileTab === 'SUGGESTIONS'
              ? 'border-[#1F5CA9] text-[#1F5CA9] dark:border-[#60A5FA] dark:text-[#60A5FA]'
              : 'border-transparent text-[#64748B] dark:text-[#CBD5E1]'
          }`}
          data-testid="kia-tab-suggestions"
        >
          {t('Gợi ý')} ({result.suggestions.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'SOURCE'}
          onClick={() => setMobileTab('SOURCE')}
          className={`min-h-[44px] border-b-2 px-3 py-2 text-sm font-semibold transition-colors ${
            mobileTab === 'SOURCE'
              ? 'border-[#1F5CA9] text-[#1F5CA9] dark:border-[#60A5FA] dark:text-[#60A5FA]'
              : 'border-transparent text-[#64748B] dark:text-[#CBD5E1]'
          }`}
          data-testid="kia-tab-source"
        >
          {t('Văn bản nguồn')}
        </button>
      </div>

      {/* Main 50/50 Split Comparison Container */}
      <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white dark:border-[#334155] dark:bg-[#1E293B]">
        <div className="grid grid-cols-1 lg:grid-cols-2 lg:divide-x lg:divide-[#E2E8F0] dark:lg:divide-[#334155]">
          {/* LEFT PANE: Read-only Source Text + Source Context Disclosure (UI-C01 & UI-C04) */}
          <div
            className={`${mobileTab === 'SOURCE' ? 'block' : 'hidden lg:flex lg:flex-col'}`}
            data-testid="kia-source-pane"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-3 dark:border-[#334155]">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-[#14213D] dark:text-[#F8FAFC]">
                  {t('Văn bản nguồn')}
                </h3>
                <span
                  className={`${KIA_BADGE_BASE} border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] dark:border-[#334155] dark:bg-[#18263C] dark:text-[#CBD5E1]`}
                >
                  {sourceHeaderSummary}
                </span>
              </div>

              {pageOptions.length > 0 && (
                <select
                  aria-label={t('Lọc theo trang PDF')}
                  value={pageFilter}
                  onChange={e => setPageFilter(e.target.value)}
                  className="min-h-[44px] rounded-lg border border-[#E2E8F0] bg-white px-3 text-[16px] text-[#14213D] md:text-xs dark:border-[#475569] dark:bg-[#0F172A] dark:text-[#F8FAFC]"
                >
                  <option value="ALL">{t('Tất cả trang')}</option>
                  {pageOptions.map(pg => (
                    <option key={pg} value={String(pg)}>
                      {t('Trang')} {pg}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="max-h-[480px] lg:h-[480px] space-y-3 overflow-y-auto bg-[#F8FAFC]/50 p-4 select-text dark:bg-[#0F172A]/30">
              {visibleSourceBlocks.map(blk => {
                const highlighted = isBlockHighlighted(blk.segmentId, blk.start, blk.end);
                const textSlice = extraction.text.slice(blk.start, blk.end);
                return (
                  <div
                    key={blk.id}
                    ref={el => {
                      blockRefs.current[blk.id] = el;
                    }}
                    data-highlighted={highlighted ? 'true' : 'false'}
                    className={
                      highlighted
                        ? 'rounded-lg border border-[#E2E8F0] border-l-4 border-l-[#1F5CA9] bg-[#EFF4FF] p-3.5 text-sm leading-[22px] font-medium text-[#14213D] whitespace-pre-wrap break-words transition-colors dark:border-[#334155] dark:border-l-[#60A5FA] dark:bg-[#20324F] dark:text-[#F8FAFC]'
                        : 'rounded-lg border border-[#E2E8F0] bg-white p-3 text-sm leading-[22px] text-[#475569] whitespace-pre-wrap break-words transition-colors dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#CBD5E1]'
                    }
                  >
                    <div className="mb-1 flex items-center justify-between gap-2 text-[11px] font-mono text-[#64748B] dark:text-[#94A3B8]">
                      <span>
                        {t('Khối')} #{blk.ordinal + 1}
                      </span>
                      {!blk.selectable && (
                        <span className="rounded bg-[#FEE2E2] px-1.5 py-0.5 text-[#B91C1C] dark:bg-[#45242C] dark:text-[#FECACA]">
                          {t('Bị chặn')}
                        </span>
                      )}
                    </div>
                    {textSlice}
                  </div>
                );
              })}

              {result.coverage.unselectedDocumentUtf16 > 0 && (
                <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs text-[#64748B] dark:border-[#475569] dark:bg-[#18263C] dark:text-[#CBD5E1]">
                  {t('Phần văn bản ngoài phạm vi đã chọn ({0} ký tự) không được gửi tới AI.', [
                    result.coverage.unselectedDocumentUtf16.toLocaleString(),
                  ])}
                </div>
              )}

              {/* UI-C04: Closed disclosure by default for Source Context & PDF Page vs Printed Page notice */}
              <details className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] dark:border-[#334155] dark:bg-[#18263C]">
                <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2 text-xs font-semibold text-[#14213D] dark:text-[#F8FAFC]">
                  <span>{t('Ngữ cảnh nguồn')}</span>
                  <KiaChevronDownIcon className="h-4 w-4" />
                </summary>
                <div className="space-y-2 border-t border-[#E2E8F0] px-3.5 py-3 text-xs text-[#64748B] dark:border-[#334155] dark:text-[#CBD5E1]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>{t('Tệp nguồn:')}</span>
                    <strong className="break-all text-[#14213D] dark:text-[#F8FAFC]">
                      {file.displayName}
                    </strong>
                  </div>
                  {activeSugForContext && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>{t('Vị trí trích xuất:')}</span>
                      <span className={`${KIA_BADGE_BASE} border border-[#E2E8F0] bg-white text-[#1F5CA9] dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#93C5FD]`}>
                        {activeSugForContext.locator} · {t('Trang in chưa xác minh')}
                      </span>
                    </div>
                  )}
                  <p>
                    {t('Số trang PDF là số thứ tự trang vật lý trong tệp, không tự động gán là số trang in. Tài liệu scan, nhiều cột hoặc bảng biểu cần đối chiếu thủ công.')}
                  </p>
                </div>
              </details>
            </div>
          </div>

          {/* RIGHT PANE: Suggestion Review Cards (UI-C01 & UI-C02) */}
          <div
            className={`${mobileTab === 'SUGGESTIONS' ? 'block' : 'hidden lg:flex lg:flex-col'}`}
            data-testid="kia-suggestions-pane"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-3 dark:border-[#334155]">
              <div className="min-w-0">
                <span className="text-sm font-bold text-[#14213D] dark:text-[#F8FAFC]">
                  {t('Gợi ý trích đoạn ({0})', [result.suggestions.length])}
                </span>
                <span className="ml-2 text-xs text-[#64748B] dark:text-[#CBD5E1]">
                  {t('Chỉ chọn được đoạn đã rà soát')}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {eligibleReviewedCount > 0 && (
                  <button
                    type="button"
                    onClick={selectedCount > 0 ? onClearSelected : onSelectAllEligible}
                    className="min-h-[44px] rounded-lg px-2.5 text-xs font-semibold text-[#1F5CA9] hover:bg-[#EFF4FF] dark:text-[#60A5FA] dark:hover:bg-[#243B5E]"
                    data-testid="kia-bulk-select-btn"
                  >
                    {selectedCount > 0 ? t('Bỏ chọn') : t('Chọn đoạn đã rà soát')}
                  </button>
                )}

                <select
                  aria-label={t('Lọc danh sách gợi ý')}
                  value={reviewFilter}
                  onChange={e =>
                    onReviewFilterChange(e.target.value as 'ALL' | 'UNREVIEWED' | 'SELECTED')
                  }
                  className="min-h-[44px] rounded-lg border border-[#E2E8F0] bg-white px-3 text-[16px] text-[#14213D] md:text-xs dark:border-[#475569] dark:bg-[#0F172A] dark:text-[#F8FAFC]"
                >
                  <option value="ALL">{t('Tất cả')}</option>
                  <option value="UNREVIEWED">{t('Chưa rà soát')}</option>
                  <option value="SELECTED">{t('Đã chọn')}</option>
                </select>
              </div>
            </div>

            <div className="max-h-[540px] lg:h-[480px] space-y-2.5 overflow-y-auto bg-[#F8FAFC]/50 p-3.5 dark:bg-[#0F172A]/30">
              {filteredSuggestions.length === 0 ? (
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 text-center text-xs text-[#64748B] dark:border-[#334155] dark:bg-[#18263C] dark:text-[#CBD5E1]">
                  {t('Không có gợi ý nào khớp bộ lọc hiện tại.')}
                </div>
              ) : (
                filteredSuggestions.map((sug, idx) => {
                  const draft = reviewDrafts[sug.suggestionId];
                  if (!draft) return null;
                  const eligibility = evaluateSuggestionApplyEligibility(sug, draft);
                  const isExpanded = Boolean(expandedIds[sug.suggestionId]);
                  const atSlotCap = !draft.selected && selectedCount >= maxRemainingSlots;
                  const canToggleSelect = eligibility.eligible && !atSlotCap;

                  return (
                    <div
                      key={sug.suggestionId}
                      className={`rounded-xl border transition-colors ${
                        activeSuggestionId === sug.suggestionId
                          ? 'border-[#1F5CA9] bg-white dark:border-[#60A5FA] dark:bg-[#1E293B]'
                          : 'border-[#E2E8F0] bg-white dark:border-[#334155] dark:bg-[#1E293B]'
                      }`}
                      data-testid={`kia-suggestion-card-${idx}`}
                    >
                      {/* Card Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2">
                        <div className="flex items-center gap-2.5">
                          <label className="inline-flex min-h-[44px] lg:min-h-[32px] items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={draft.selected}
                              disabled={!canToggleSelect}
                              onChange={e =>
                                onUpdateDraft(sug.suggestionId, { selected: e.target.checked })
                              }
                              aria-label={`${t('Chọn')} ${t('Gợi ý')} ${idx + 1}`}
                              data-testid={`kia-select-suggestion-${idx}`}
                              className="h-4 w-4 accent-[#1F5CA9]"
                            />
                            <span className="text-sm font-bold text-[#14213D] dark:text-[#F8FAFC]">
                              {t('Gợi ý {0}', [idx + 1])}
                            </span>
                          </label>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`${KIA_BADGE_BASE} border ${
                              !draft.topic
                                ? 'border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C] dark:border-[#B91C1C] dark:bg-[#45242C] dark:text-[#FECACA]'
                                : draft.reviewed
                                ? 'border-[#BFDBFE] bg-[#EFF4FF] text-[#1F5CA9] dark:border-[#334155] dark:bg-[#243B5E] dark:text-[#93C5FD]'
                                : 'border-[#E2E8F0] bg-[#F1F5F9] text-[#475569] dark:border-[#334155] dark:bg-[#18263C] dark:text-[#CBD5E1]'
                            }`}
                          >
                            {!draft.topic
                              ? t('Cần chọn chủ đề')
                              : draft.reviewed
                              ? t('Đã rà soát')
                              : t('Chưa rà soát')}
                          </span>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedIds(prev => ({
                                ...prev,
                                [sug.suggestionId]: !isExpanded,
                              }))
                            }
                            aria-expanded={isExpanded}
                            aria-label={isExpanded ? t('Thu gọn') : t('Mở rộng')}
                            className="inline-flex min-h-[44px] min-w-[44px] lg:min-h-[32px] lg:min-w-[32px] items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] dark:text-[#CBD5E1] dark:hover:bg-[#334155]"
                          >
                            <KiaChevronDownIcon
                              className={`h-4 w-4 transition-transform ${
                                isExpanded ? 'rotate-180' : ''
                              }`}
                            />
                          </button>
                        </div>
                      </div>

                      {/* Expanded Card Body */}
                      {isExpanded && (
                        <div className="space-y-2 border-t border-[#E2E8F0] px-3.5 py-2.5 dark:border-[#334155]">
                          {/* Read-only exact excerpt box */}
                          <div className="rounded-lg border border-[#BFDBFE] bg-[#EFF4FF]/60 px-3 py-2 text-sm leading-[20px] text-[#14213D] select-text whitespace-pre-wrap break-words dark:border-[#334155] dark:bg-[#20324F] dark:text-[#F8FAFC]">
                            {sug.originalExcerpt}
                          </div>

                          {/* Flags notice (if any non-trivial flags present) */}
                          {sug.reviewFlags.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {sug.reviewFlags.map(flag => (
                                <span
                                  key={flag}
                                  className={`${KIA_BADGE_BASE} border border-[#FCD34D] bg-[#FFFBEB] text-[#92400E] dark:border-[#854D0E] dark:bg-[#3A2B15] dark:text-[#FDE68A]`}
                                >
                                  {t(FLAG_LABELS[flag] || flag)}
                                </span>
                              ))}
                            </div>
                          )}

                          {/* Title input (<=200) */}
                          <div>
                            <label
                              htmlFor={`kia-sug-title-${sug.suggestionId}`}
                              className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#CBD5E1]"
                            >
                              {t('Tiêu đề đoạn tri thức')}
                            </label>
                            <input
                              id={`kia-sug-title-${sug.suggestionId}`}
                              type="text"
                              value={draft.title}
                              maxLength={200}
                              onChange={e =>
                                onUpdateDraft(sug.suggestionId, { title: e.target.value })
                              }
                              className="min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-[16px] text-[#14213D] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#0072A8] focus-visible:outline-offset-[3px] md:text-sm dark:border-[#475569] dark:bg-[#0F172A] dark:text-[#F8FAFC]"
                            />
                          </div>

                          {/* Topic & Stage */}
                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            <div>
                              <label
                                htmlFor={`kia-sug-topic-${sug.suggestionId}`}
                                className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#CBD5E1]"
                              >
                                {t('Chủ đề')} <span className="text-[#B91C1C]">*</span>
                              </label>
                              <select
                                id={`kia-sug-topic-${sug.suggestionId}`}
                                value={draft.topic || ''}
                                onChange={e =>
                                  onUpdateDraft(sug.suggestionId, {
                                    topic: (e.target.value as Topic) || null,
                                  })
                                }
                                className={`min-h-[44px] w-full rounded-lg border bg-white px-3 text-[16px] text-[#14213D] md:text-sm dark:bg-[#0F172A] dark:text-[#F8FAFC] ${
                                  !draft.topic
                                    ? 'border-[#B91C1C] dark:border-[#F87171]'
                                    : 'border-[#E2E8F0] dark:border-[#475569]'
                                }`}
                              >
                                <option value="">{t('-- Chọn chủ đề --')}</option>
                                {Object.entries(TOPIC_CONFIG).map(([k, lbl]) => (
                                  <option key={k} value={k}>
                                    {t(String(lbl))}
                                  </option>
                                ))}
                              </select>
                              {!draft.topic && (
                                <p className="mt-1 text-xs font-medium text-[#B91C1C] dark:text-[#FECACA]">
                                  {t('Chọn chủ đề trước khi áp dụng')}
                                </p>
                              )}
                            </div>

                            <div>
                              <label
                                htmlFor={`kia-sug-stage-${sug.suggestionId}`}
                                className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#CBD5E1]"
                              >
                                {t('Giai đoạn sinh trưởng')}
                              </label>
                              <select
                                id={`kia-sug-stage-${sug.suggestionId}`}
                                value={draft.stage || ''}
                                onChange={e =>
                                  onUpdateDraft(sug.suggestionId, {
                                    stage: (e.target.value as GrowthStage) || null,
                                  })
                                }
                                className="min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-[16px] text-[#14213D] md:text-sm dark:border-[#475569] dark:bg-[#0F172A] dark:text-[#F8FAFC]"
                              >
                                <option value="">{t('Chưa xác định')}</option>
                                {Object.entries(GROWTH_STAGE_CONFIG).map(([k, lbl]) => (
                                  <option key={k} value={k}>
                                    {t(String(lbl))}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          {/* AI short rationale */}
                          <p className="text-xs text-[#64748B] dark:text-[#CBD5E1]">
                            {sug.rationale}
                          </p>

                          {/* Optional Human Notes (collapsed by default; keeps old editor maxLength 4000) */}
                          <details className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] dark:border-[#334155] dark:bg-[#18263C]">
                            <summary className="flex min-h-[44px] lg:min-h-[34px] cursor-pointer list-none items-center justify-between px-3 py-1.5 text-xs font-medium text-[#64748B] dark:text-[#CBD5E1]">
                              <span>{t('Ghi chú áp dụng & đơn vị đo lường (tùy chọn)')}</span>
                              <KiaChevronDownIcon className="h-4 w-4" />
                            </summary>
                            <div className="grid grid-cols-1 gap-2.5 border-t border-[#E2E8F0] p-3 sm:grid-cols-2 dark:border-[#334155]">
                              <div>
                                <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#CBD5E1]">
                                  {t('Ghi chú phạm vi áp dụng')}
                                </label>
                                <textarea
                                  rows={2}
                                  maxLength={4000}
                                  value={draft.applicabilityNotes || ''}
                                  onChange={e =>
                                    onUpdateDraft(sug.suggestionId, {
                                      applicabilityNotes: e.target.value || null,
                                    })
                                  }
                                  className="w-full rounded-lg border border-[#E2E8F0] bg-white p-2 text-[16px] text-[#14213D] md:text-xs dark:border-[#475569] dark:bg-[#0F172A] dark:text-[#F8FAFC]"
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#CBD5E1]">
                                  {t('Ghi chú đơn vị đo lường')}
                                </label>
                                <textarea
                                  rows={2}
                                  maxLength={4000}
                                  value={draft.measurementNotes || ''}
                                  onChange={e =>
                                    onUpdateDraft(sug.suggestionId, {
                                      measurementNotes: e.target.value || null,
                                    })
                                  }
                                  className="w-full rounded-lg border border-[#E2E8F0] bg-white p-2 text-[16px] text-[#14213D] md:text-xs dark:border-[#475569] dark:bg-[#0F172A] dark:text-[#F8FAFC]"
                                />
                              </div>
                            </div>
                          </details>

                          {/* Footer inside card: Reviewed checkbox + View location link */}
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-2 dark:border-[#334155]">
                            <label className="inline-flex min-h-[44px] lg:min-h-[32px] cursor-pointer items-center gap-2 text-xs font-semibold text-[#14213D] dark:text-[#F8FAFC]">
                              <input
                                type="checkbox"
                                checked={draft.reviewed}
                                onChange={e =>
                                  onUpdateDraft(sug.suggestionId, {
                                    reviewed: e.target.checked,
                                  })
                                }
                                data-testid={`kia-review-checkbox-${idx}`}
                                className="h-4 w-4 accent-[#1F5CA9]"
                              />
                              <span>{t('Tôi đã đối chiếu với văn bản nguồn')}</span>
                            </label>

                            <button
                              type="button"
                              onClick={() => handleViewInSource(sug)}
                              className="min-h-[44px] lg:min-h-[32px] rounded-lg px-2.5 text-xs font-semibold text-[#1F5CA9] hover:bg-[#EFF4FF] dark:text-[#60A5FA] dark:hover:bg-[#243B5E]"
                              data-testid={`kia-view-in-source-${idx}`}
                            >
                              {t('Xem vị trí trong tài liệu')}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}

              {/* Blocked Blocks Notice (DOCX_CELL / >8000 UTF-16) */}
              {unselectableBlocked.length > 0 && (
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs dark:border-[#334155] dark:bg-[#18263C]">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-[#14213D] dark:text-[#F8FAFC]">
                      {t('Khối không thể chọn tự động')} ({unselectableBlocked.length})
                    </strong>
                    <span className={`${KIA_BADGE_BASE} border border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C] dark:border-[#B91C1C] dark:bg-[#45242C] dark:text-[#FECACA]`}>
                      {t('Bị chặn')}
                    </span>
                  </div>
                  <p className="mt-1 text-[#64748B] dark:text-[#CBD5E1]">
                    {t('Khối này chưa đủ điều kiện chọn tự động. Bạn có thể nhập thủ công và kiểm tra nguồn.')}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Desktop Workspace Action Footer */}
        <footer className="hidden items-center justify-between gap-3 border-t border-[#E2E8F0] bg-white px-5 py-3.5 lg:flex dark:border-[#334155] dark:bg-[#1E293B]">
          <div className="flex items-center gap-3 text-sm font-medium text-[#64748B] dark:text-[#CBD5E1]">
            <span data-testid="kia-selected-count">
              {selectedCount === 1
                ? t('1 đoạn đã chọn')
                : t('{0} đoạn đã chọn', [selectedCount])}
            </span>
            {selectedCount > maxRemainingSlots && (
              <span className="text-xs font-semibold text-[#B91C1C] dark:text-[#FECACA]">
                {t('Tối đa 20 đoạn trong một hồ sơ bản nháp.')}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onContinueManual}
              className={KIA_BTN_SECONDARY}
              data-testid="kia-continue-manual-btn"
            >
              {t('Tiếp tục nhập thủ công')}
            </button>
            <button
              type="button"
              onClick={onPreviewApply}
              disabled={selectedCount === 0 || selectedCount > maxRemainingSlots}
              className={KIA_BTN_PRIMARY}
              data-testid="kia-preview-apply-btn"
            >
              {t('Xem trước áp dụng')}
            </button>
          </div>
        </footer>
      </div>

      {/* Mobile Sticky Action Footer strictly ABOVE 64px bottom navigation */}
      <div
        className="fixed right-0 bottom-[64px] left-0 z-30 border-t border-[#E2E8F0] bg-white px-4 py-3 pb-[calc(12px+env(safe-area-inset-bottom))] shadow-[0_-2px_10px_rgba(15,23,42,0.06)] lg:hidden dark:border-[#334155] dark:bg-[#1E293B]"
        data-testid="kia-mobile-sticky-footer"
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B] dark:text-[#CBD5E1]">
            <span>
              {selectedCount === 1
                ? t('1 đoạn đã chọn')
                : t('{0} đoạn đã chọn', [selectedCount])}
            </span>
          </div>
          <button
            type="button"
            onClick={onPreviewApply}
            disabled={selectedCount === 0 || selectedCount > maxRemainingSlots}
            className={`${KIA_BTN_PRIMARY} w-full`}
            data-testid="kia-mobile-preview-apply-btn"
          >
            {t('Xem trước áp dụng')}
          </button>
          <button
            type="button"
            onClick={onContinueManual}
            className="flex min-h-[44px] w-full items-center justify-center rounded-lg text-sm font-semibold text-[#1F5CA9] hover:bg-[#EFF4FF] dark:text-[#60A5FA] dark:hover:bg-[#243B5E]"
            data-testid="kia-mobile-continue-manual-btn"
          >
            {t('Nhập thủ công')}
          </button>
        </div>
      </div>
    </section>
  );
}
