import { t } from '../../../i18n';
import { useLanguage } from '../../../i18n/useLanguage';
import type { OriginDeclaration } from '../../../types/governance';
import { buildPublicOriginPreview } from '../../../utils/originValidation';

interface OriginPublicPreviewCardProps {
  origin?: OriginDeclaration | null;
}

export default function OriginPublicPreviewCard({ origin }: OriginPublicPreviewCardProps) {
  useLanguage();
  const preview = buildPublicOriginPreview(origin);

  return (
    <div
      data-testid="origin-public-preview-card"
      className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 p-3.5 space-y-2 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
          <span aria-hidden="true" className="material-symbols-outlined text-base text-emerald-600">
            visibility
          </span>
          {t('Xem trước hiển thị xuất xứ ra RAG công khai')}
        </span>
        <span
          className={`inline-flex items-center h-6 px-2.5 rounded-[6px] text-[11px] font-medium whitespace-nowrap shrink-0 ${
            preview.isPublicNamed
              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-900/50 dark:text-emerald-200 dark:border-emerald-700'
              : 'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
          }`}
        >
          {preview.isPublicNamed ? t('Công khai tên tác giả') : t('Không hiển thị tên tác giả')}
        </span>
      </div>

      <div className="rounded-lg border border-border bg-surface p-3 space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray">
          <span>
            {t('Lớp nguồn gốc:')} <strong className="text-text">{t(preview.originClassLabel)}</strong>
          </span>
          <span className="font-mono">{preview.authorState}</span>
        </div>
        <p className="text-xs font-semibold text-text">
          {preview.isPublicNamed
            ? `${t('Tác giả công khai:')} ${preview.publicAuthorDisplay}`
            : t('Không hiển thị tên tác giả công khai')}
        </p>
        <p className="text-[11px] text-gray leading-relaxed">
          {t(
            'Các bằng chứng quản trị riêng tư và mã chuyên gia nội bộ sẽ được giữ kín hoàn toàn khỏi trích dẫn của nông dân và chủ vườn.'
          )}
        </p>
      </div>
    </div>
  );
}
