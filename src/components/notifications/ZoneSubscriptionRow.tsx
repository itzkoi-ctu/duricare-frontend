import { GROWTH_STAGE_LABELS, type GrowthStage } from '../../types/zone';
import type { ZoneSubscriptionRowModel } from '../../types/notification';
import { t } from '../../i18n';
import { NotificationStatusBadge } from './NotificationStatusBadge';

export interface ZoneSubscriptionRowProps {
  row: ZoneSubscriptionRowModel;
  controlsDisabled: boolean;
  onToggle: (zoneId: string, field: 'hardAlerts' | 'agenticAlerts', checked: boolean) => void;
  onSave: (zoneId: string) => void;
  onInspect: (zoneId: string) => void;
}

export function ZoneSubscriptionRow({
  row,
  controlsDisabled,
  onToggle,
  onSave,
  onInspect,
}: ZoneSubscriptionRowProps) {
  const stageLabel =
    row.growthStage && row.growthStage in GROWTH_STAGE_LABELS
      ? t(GROWTH_STAGE_LABELS[row.growthStage as GrowthStage])
      : null;

  const isSaving = row.syncStatus === 'saving';
  const isUnresolved =
    row.syncStatus === 'unknown' ||
    row.syncStatus === 'conflict' ||
    row.syncStatus === 'conflict-loaded';
  const isDirty = row.syncStatus === 'dirty' || row.syncStatus === 'save-error';
  const checkboxDisabled = controlsDisabled || isSaving || isUnresolved;

  return (
    <div
      data-zone-id={row.zoneId}
      className="rounded-xl border border-border bg-surface p-4 lg:rounded-none lg:border-0 lg:border-b lg:border-border lg:px-0 lg:py-4 lg:grid lg:grid-cols-[minmax(0,1fr)_140px_140px_210px] lg:items-center gap-3 lg:gap-4"
    >
      {/* Zone Identity */}
      <div className="min-w-0 space-y-0.5">
        <p className="text-sm font-bold text-text break-words">
          {stageLabel ? `${row.zoneName} · ${stageLabel}` : row.zoneName}
        </p>
        <p className="text-xs text-text-secondary break-words">{row.zoneCode}</p>
      </div>

      {/* Hard Alerts Toggle */}
      <div className="flex items-center justify-between lg:justify-center border-t border-border pt-2.5 mt-2.5 lg:border-0 lg:pt-0 lg:mt-0">
        <span className="text-sm font-medium text-text lg:hidden">
          {t('Cảnh báo ngưỡng')}
        </span>
        <label className="min-h-[44px] min-w-[44px] inline-flex items-center justify-end lg:justify-center cursor-pointer">
          <input
            type="checkbox"
            checked={row.draftHardAlerts}
            disabled={checkboxDisabled}
            aria-label={`${t('Cảnh báo ngưỡng')} · ${row.zoneName}`}
            onChange={e => onToggle(row.zoneId, 'hardAlerts', e.target.checked)}
            className="w-5 h-5 rounded border-border-strong accent-brand-primary focus:ring-2 focus:ring-brand-primary cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          />
        </label>
      </div>

      {/* Agentic Alerts Toggle */}
      <div className="flex items-center justify-between lg:justify-center border-t border-border pt-2.5 lg:border-0 lg:pt-0">
        <span className="text-sm font-medium text-text lg:hidden">
          {t('Nhận định AI')}
        </span>
        <label className="min-h-[44px] min-w-[44px] inline-flex items-center justify-end lg:justify-center cursor-pointer">
          <input
            type="checkbox"
            checked={row.draftAgenticAlerts}
            disabled={checkboxDisabled}
            aria-label={`${t('Nhận định AI')} · ${row.zoneName}`}
            onChange={e => onToggle(row.zoneId, 'agenticAlerts', e.target.checked)}
            className="w-5 h-5 rounded border-border-strong accent-brand-primary focus:ring-2 focus:ring-brand-primary cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          />
        </label>
      </div>

      {/* Per-zone Save / Sync Status */}
      <div className="flex flex-col items-stretch lg:items-end justify-center gap-2 pt-2 lg:pt-0">
        {isSaving && (
          <div className="flex flex-col items-stretch lg:items-end gap-1.5">
            <div className="self-start lg:self-end">
              <NotificationStatusBadge variant="saving" />
            </div>
            <button
              type="button"
              disabled
              className="min-h-[44px] px-4 rounded-lg bg-[#1F5CA9] dark:bg-[#2563EB] text-white text-sm font-semibold opacity-70 cursor-not-allowed inline-flex items-center justify-center gap-2"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px] animate-spin">
                progress_activity
              </span>
              <span>{t('Đang lưu...')}</span>
            </button>
          </div>
        )}

        {isUnresolved && !isSaving && (
          <div className="flex flex-col items-stretch lg:items-end gap-1.5">
            <div className="self-start lg:self-end">
              <NotificationStatusBadge variant="checkNeeded" />
            </div>
            <button
              type="button"
              disabled={controlsDisabled}
              onClick={() => onInspect(row.zoneId)}
              className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover disabled:opacity-50 text-text text-sm font-semibold cursor-pointer transition-colors whitespace-nowrap"
            >
              {t('Kiểm tra trạng thái')}
            </button>
          </div>
        )}

        {isDirty && !isSaving && !isUnresolved && (
          <div className="flex flex-col items-stretch lg:items-end gap-1.5">
            <div className="self-start lg:self-end">
              <NotificationStatusBadge variant="dirty" />
            </div>
            <button
              type="button"
              disabled={controlsDisabled}
              onClick={() => onSave(row.zoneId)}
              className="min-h-[44px] px-4 rounded-lg bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer transition-colors whitespace-nowrap"
            >
              {t('Lưu lựa chọn')}
            </button>
          </div>
        )}

        {!isDirty && !isSaving && !isUnresolved && (
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-text-secondary justify-start lg:justify-end min-h-[32px]">
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
              check
            </span>
            <span>{t('Đã lưu')}</span>
          </div>
        )}
      </div>
    </div>
  );
}
