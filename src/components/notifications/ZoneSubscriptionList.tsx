import { Link } from 'react-router-dom';
import type { NotificationFarmOption } from '../../hooks/useNotificationSettings';
import type { TelegramBindingStatus, ZoneSubscriptionRowModel } from '../../types/notification';
import { t } from '../../i18n';
import { ZoneSubscriptionRow } from './ZoneSubscriptionRow';

export interface ZoneSubscriptionListProps {
  userRole: 'ADMIN' | 'OWNER' | 'EXPERT' | null;
  telegramStatus: TelegramBindingStatus;
  farms: NotificationFarmOption[];
  selectedFarmId: string | null;
  searchQuery: string;
  rows: ZoneSubscriptionRowModel[];
  filteredRows: ZoneSubscriptionRowModel[];
  visibleRows: ZoneSubscriptionRowModel[];
  isLoading: boolean;
  errorText: string | null;
  onFarmChange: (nextFarmId: string) => void;
  onSearchChange: (value: string) => void;
  onLoadMore: () => void;
  onRetryLoad: () => void;
  onToggleZone: (zoneId: string, field: 'hardAlerts' | 'agenticAlerts', checked: boolean) => void;
  onSaveZone: (zoneId: string) => void;
  onInspectZone: (zoneId: string) => void;
}

export function ZoneSubscriptionList({
  userRole,
  telegramStatus,
  farms,
  selectedFarmId,
  searchQuery,
  rows,
  filteredRows,
  visibleRows,
  isLoading,
  errorText,
  onFarmChange,
  onSearchChange,
  onLoadMore,
  onRetryLoad,
  onToggleZone,
  onSaveZone,
  onInspectZone,
}: ZoneSubscriptionListProps) {
  const controlsDisabled = telegramStatus !== 'ACTIVE';
  const selectedFarmName =
    farms.find(f => f.farmId === selectedFarmId)?.name ?? farms[0]?.name ?? t('Vườn của bạn');
  const hasMoreRows = filteredRows.length > visibleRows.length;

  return (
    <section
      aria-label={t('Khu vực nhận thông báo')}
      className="rounded-xl border border-border bg-surface p-4 sm:p-6 space-y-5"
    >
      <div className="space-y-1">
        <h2 className="text-lg font-bold text-text">{t('Khu vực nhận thông báo')}</h2>
        <p className="text-sm text-text-secondary">
          {t('Cảnh báo trong ứng dụng vẫn được giữ nguyên.')}
        </p>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label htmlFor="nf-farm-filter" className="block text-sm font-semibold text-text">
            {t('Vườn')}
          </label>
          {userRole === 'OWNER' ? (
            <>
              <div
                id="nf-farm-filter"
                aria-readonly="true"
                className="min-h-[44px] w-full rounded-lg border border-border bg-bg px-3 flex items-center gap-2 text-[16px] md:text-sm font-medium text-text"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-text-secondary">
                  storefront
                </span>
                <span className="truncate">{selectedFarmName}</span>
              </div>
              <p className="text-xs text-text-secondary">
                {t('Chỉ hiển thị khu vực thuộc vườn của bạn.')}
              </p>
            </>
          ) : (
            <>
              <select
                id="nf-farm-filter"
                value={selectedFarmId ?? ''}
                disabled={farms.length === 0 || isLoading}
                onChange={e => onFarmChange(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-border bg-surface px-3 text-[16px] md:text-sm font-medium text-text focus:outline-none focus:ring-2 focus:ring-brand-primary cursor-pointer"
              >
                {farms.length === 0 && (
                  <option value="">{t('Chưa có vườn')}</option>
                )}
                {farms.map(farm => (
                  <option key={farm.farmId} value={farm.farmId}>
                    {farm.name}
                  </option>
                ))}
              </select>
              <p className="text-xs text-text-secondary">
                {t('Bộ lọc không thay đổi đăng ký ở vườn khác.')}
              </p>
            </>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="nf-zone-search" className="block text-sm font-semibold text-text">
            {t('Tìm trong danh sách đã tải')}
          </label>
          <input
            id="nf-zone-search"
            type="search"
            value={searchQuery}
            onChange={e => onSearchChange(e.target.value)}
            placeholder={t('Tên hoặc mã khu vực')}
            className="min-h-[44px] w-full rounded-lg border border-border bg-surface px-3 text-[16px] md:text-sm text-text placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-brand-primary"
          />
        </div>
      </div>

      {/* Loading */}
      {isLoading && (
        <div className="py-8 flex flex-col items-center justify-center gap-2 text-sm text-text-secondary">
          <span aria-hidden="true" className="material-symbols-outlined text-2xl animate-spin text-brand-primary">
            progress_activity
          </span>
          <span>{t('Đang tải danh sách khu vực...')}</span>
        </div>
      )}

      {/* Incomplete drain / Read Error */}
      {!isLoading && errorText && (
        <div
          role="alert"
          className="rounded-xl border border-status-error-border bg-status-error-bg p-4 space-y-3"
        >
          <p className="text-sm font-semibold text-text">{errorText}</p>
          <button
            type="button"
            onClick={onRetryLoad}
            className="min-h-[44px] px-4 rounded-lg bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-sm font-semibold cursor-pointer"
          >
            {t('Thử lại')}
          </button>
        </div>
      )}

      {/* Empty Farm */}
      {!isLoading && !errorText && rows.length === 0 && (
        <div className="rounded-xl border border-dashed border-border bg-bg p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-text">
            {t('Vườn này chưa có khu vực nào.')}
          </p>
          <p className="text-xs text-text-secondary">
            {t('Khi vườn có khu vực mới, khu vực sẽ hiển thị ở đây với trạng thái tắt mặc định.')}
          </p>
          {userRole === 'ADMIN' && (
            <div>
              <Link
                to="/settings/zones"
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text inline-flex items-center justify-center"
              >
                {t('Quản lý khu vực')}
              </Link>
            </div>
          )}
        </div>
      )}

      {/* Search Empty */}
      {!isLoading && !errorText && rows.length > 0 && filteredRows.length === 0 && (
        <div className="rounded-xl border border-border bg-bg p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-text">
            {t('Không tìm thấy khu vực phù hợp.')}
          </p>
          <button
            type="button"
            onClick={() => onSearchChange('')}
            className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
          >
            {t('Xóa tìm kiếm')}
          </button>
        </div>
      )}

      {/* Desktop Header + Rows */}
      {!isLoading && !errorText && visibleRows.length > 0 && (
        <div>
          <div className="hidden lg:grid lg:grid-cols-[minmax(0,1fr)_140px_140px_210px] gap-4 border-b border-border pb-3 text-xs font-semibold text-text-secondary">
            <div>{t('Khu vực')}</div>
            <div className="text-center">{t('Cảnh báo ngưỡng')}</div>
            <div className="text-center">{t('Nhận định AI')}</div>
            <div className="text-right">{t('Lựa chọn')}</div>
          </div>

          <div className="space-y-3 lg:space-y-0">
            {visibleRows.map(row => (
              <ZoneSubscriptionRow
                key={row.zoneId}
                row={row}
                controlsDisabled={controlsDisabled}
                onToggle={onToggleZone}
                onSave={onSaveZone}
                onInspect={onInspectZone}
              />
            ))}
          </div>

          <div className="pt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-text-secondary">
              {t('Hiển thị {0} / {1} khu vực đã tải', [visibleRows.length, filteredRows.length])}
            </p>
            {hasMoreRows && (
              <button
                type="button"
                onClick={onLoadMore}
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-text text-sm font-semibold cursor-pointer"
              >
                {t('Tải thêm khu vực')}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
