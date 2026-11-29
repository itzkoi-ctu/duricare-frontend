import { useState } from 'react';
import { t } from '../../i18n';
import { useLanguage } from '../../i18n/useLanguage';
import type { OriginDeclaration, OriginReviewStatus } from '../../types/governance';
import {
  AUTHOR_STATE_CONFIG,
  ORIGIN_CLASS_CONFIG,
  ORIGIN_REVIEW_STATUS_CONFIG,
  normalizeOriginText,
} from '../../utils/originValidation';

interface OriginSummaryCardProps {
  origin?: OriginDeclaration | null;
  originHash?: string | null;
  originReviewStatus?: OriginReviewStatus | null;
  currentReviewerUserId?: number | null;
  showPrivateEvidence?: boolean;
  compact?: boolean;
}

export default function OriginSummaryCard({
  origin,
  originHash,
  originReviewStatus = 'LEGACY',
  currentReviewerUserId = null,
  showPrivateEvidence = true,
  compact = false,
}: OriginSummaryCardProps) {
  useLanguage();
  const [copiedHash, setCopiedHash] = useState(false);

  const reviewStatusKey: OriginReviewStatus =
    originReviewStatus === 'DRAFT' ||
    originReviewStatus === 'REVIEWED' ||
    originReviewStatus === 'LEGACY'
      ? originReviewStatus
      : 'LEGACY';
  const reviewStatusCfg = ORIGIN_REVIEW_STATUS_CONFIG[reviewStatusKey];

  const handleCopyHash = async () => {
    if (!originHash) return;
    try {
      await navigator.clipboard?.writeText(originHash);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 1800);
    } catch {
      // Ignore clipboard permission errors in restricted browser environments
    }
  };

  const hasConflictOfInterest =
    typeof currentReviewerUserId === 'number' &&
    typeof origin?.originalExpertUserId === 'number' &&
    currentReviewerUserId === origin.originalExpertUserId;

  if (!origin) {
    return (
      <section className="bg-surface border border-border rounded-xl p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border">
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="material-symbols-outlined text-[#1F5CA9] dark:text-blue text-xl">
              verified_user
            </span>
            <h3 className="text-sm font-bold text-text">
              {t('Xuất xứ & Quyền hiển thị tác giả')}
            </h3>
          </div>
          <span
            className={`inline-flex items-center h-6 px-2.5 rounded-[6px] text-xs font-medium whitespace-nowrap shrink-0 ${reviewStatusCfg.badgeClass}`}
          >
            {t(reviewStatusCfg.label)}
          </span>
        </div>

        <div className="rounded-xl border border-border bg-bg/70 p-3.5 text-xs text-gray leading-relaxed">
          {t(
            'Hồ sơ này chưa có bản ghi khai báo xuất xứ (origin). Cần bổ sung đầy đủ thông tin xuất xứ ở bản nháp trước khi gửi thẩm định hoặc xuất bản RAG.'
          )}
        </div>
      </section>
    );
  }

  const classCfg =
    ORIGIN_CLASS_CONFIG[origin.originClass] ?? ORIGIN_CLASS_CONFIG.UNDETERMINED;
  const authorCfg =
    AUTHOR_STATE_CONFIG[origin.authorState] ?? AUTHOR_STATE_CONFIG.UNKNOWN;
  const publicAuthor = normalizeOriginText(origin.publicAuthorName);

  return (
    <section className="bg-surface border border-border rounded-xl p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border">
        <div className="flex items-center gap-2 min-w-0">
          <span aria-hidden="true" className="material-symbols-outlined text-[#1F5CA9] dark:text-blue text-xl shrink-0">
            verified_user
          </span>
          <h3 className="text-sm font-bold text-text truncate">
            {t('Xuất xứ & Quyền hiển thị tác giả')}
          </h3>
        </div>
        <span
          className={`inline-flex items-center h-6 px-2.5 rounded-[6px] text-xs font-medium whitespace-nowrap shrink-0 ${reviewStatusCfg.badgeClass}`}
        >
          {t(reviewStatusCfg.label)}
        </span>
      </div>

      {hasConflictOfInterest && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 dark:bg-red-950/35 dark:border-red-800 p-3.5 text-xs text-red-800 dark:text-red-200 flex items-start gap-2.5"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-base text-red-600 shrink-0 mt-0.5">
            gpp_bad
          </span>
          <div>
            <p className="font-bold">
              {t('Cảnh báo xung đột lợi ích (HTTP 403)')}
            </p>
            <p className="mt-0.5 leading-relaxed">
              {t('Tài khoản của bạn trùng với chuyên gia gốc (ID #{0}) được khai báo cho nguồn này nên không thể tự thẩm định.', [origin.originalExpertUserId])}
            </p>
          </div>
        </div>
      )}

      {/* Primary attributes grid - QA fix: strict flex-col gap-1.5 + whitespace-nowrap badges */}
      <div className={`grid grid-cols-1 ${compact ? '' : 'sm:grid-cols-2'} gap-3`}>
        <div className="rounded-xl border border-border bg-bg/50 p-3 flex flex-col gap-1.5">
          <span className="text-[11px] font-medium text-gray">
            {t('Lớp nguồn gốc (originClass)')}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center h-6 px-2.5 rounded-[6px] text-xs font-medium whitespace-nowrap shrink-0 ${classCfg.badgeClass}`}
            >
              {t(classCfg.label)}
            </span>
            <span className="font-mono text-[11px] text-gray">{origin.originClass}</span>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-bg/50 p-3 flex flex-col gap-1.5">
          <span className="text-[11px] font-medium text-gray">
            {t('Trạng thái công bố tên (authorState)')}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center h-6 px-2.5 rounded-[6px] text-xs font-medium whitespace-nowrap shrink-0 ${authorCfg.badgeClass}`}
            >
              <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full mr-1.5 ${authorCfg.dotClass}`} />
              {t(authorCfg.label)}
            </span>
            <span className="font-mono text-[11px] text-gray">{origin.authorState}</span>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-bg/50 p-3 flex flex-col gap-1">
          <span className="text-[11px] font-medium text-gray">
            {t('Tên tác giả công khai (publicAuthorName)')}
          </span>
          <span className="text-xs font-semibold text-text break-words">
            {origin.authorState === 'NAMED'
              ? publicAuthor || '—'
              : t('Không hiển thị tên tác giả công khai')}
          </span>
        </div>

        <div className="rounded-xl border border-border bg-bg/50 p-3 flex flex-col gap-1">
          <span className="text-[11px] font-medium text-gray">
            {t('Cam kết & Quyền công khai')}
          </span>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`inline-flex items-center h-6 px-2 rounded-[6px] text-[11px] font-medium whitespace-nowrap shrink-0 ${
                origin.declarationConfirmed
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                  : 'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
              }`}
            >
              {origin.declarationConfirmed ? t('Đã xác nhận trung thực') : t('Chưa tích xác nhận')}
            </span>
            {origin.authorState === 'NAMED' && (
              <span
                className={`inline-flex items-center h-6 px-2 rounded-[6px] text-[11px] font-medium whitespace-nowrap shrink-0 ${
                  origin.displayAuthorized
                    ? 'bg-blue-50 text-[#1F5CA9] border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800'
                    : 'bg-red-50 text-red-700 border border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800'
                }`}
              >
                {origin.displayAuthorized ? t('Đã cấp quyền hiển thị') : t('Chưa cấp quyền hiển thị')}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Private governance evidence (ADMIN / EXPERT internal view only) */}
      {showPrivateEvidence && (
        <div className="rounded-xl border border-border bg-bg/70 p-3.5 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-text flex items-center gap-1.5">
              <span aria-hidden="true" className="material-symbols-outlined text-sm text-amber-600">
                lock
              </span>
              {t('Bằng chứng quản trị nội bộ (không đưa ra RAG công khai)')}
            </span>
            {origin.originalExpertUserId !== null && (
              <span className="font-mono text-[11px] text-gray">
                originalExpertUserId: #{origin.originalExpertUserId}
              </span>
            )}
          </div>

          <div>
            <span className="text-[11px] font-medium text-gray block">
              {t('Bằng chứng tạo lập / sở hữu nguồn:')}
            </span>
            <p className="text-xs text-text whitespace-pre-wrap break-words mt-0.5">
              {normalizeOriginText(origin.authorshipEvidence) || '—'}
            </p>
          </div>

          {origin.authorState === 'NAMED' && (
            <div>
              <span className="text-[11px] font-medium text-gray block">
                {t('Bằng chứng quyền công bố tên:')}
              </span>
              <p className="text-xs text-text whitespace-pre-wrap break-words mt-0.5">
                {normalizeOriginText(origin.displayAuthorizationEvidence) || '—'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Origin Hash Row */}
      <div className="rounded-xl border border-slate-800 bg-slate-900 text-slate-100 px-3.5 py-2.5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
            {t('Mã băm xuất xứ (originHash · DURI-ORIGIN-1)')}
          </span>
          <span className="font-mono text-xs text-emerald-300 break-all" title={originHash || undefined}>
            {originHash || t('Chưa có mã băm (thiếu thông tin xuất xứ hợp lệ)')}
          </span>
        </div>
        {originHash && (
          <button
            type="button"
            onClick={handleCopyHash}
            aria-label={t('Sao chép originHash')}
            className="min-w-11 min-h-11 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-sm">
              {copiedHash ? 'check' : 'content_copy'}
            </span>
            {copiedHash ? t('Đã chép') : t('Sao chép')}
          </button>
        )}
      </div>
    </section>
  );
}
