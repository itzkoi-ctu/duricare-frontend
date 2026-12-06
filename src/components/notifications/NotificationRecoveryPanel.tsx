import type { ZoneSubscriptionRowModel } from '../../types/notification';
import { t } from '../../i18n';

export interface NotificationRecoveryPanelProps {
  zone: ZoneSubscriptionRowModel;
  errorText: string | null;
  isReadingBack?: boolean;
  onReadback: (zoneId: string) => void;
  onResubmit: (zoneId: string) => void;
  onAcceptServer: (zoneId: string) => void;
  onDefer: (zoneId: string) => void;
}

function OnOffLabel({ enabled }: { enabled: boolean }) {
  return (
    <span className="font-bold text-text">
      {enabled ? t('Bật') : t('Tắt')}
    </span>
  );
}

export function NotificationRecoveryPanel({
  zone,
  errorText,
  isReadingBack = false,
  onReadback,
  onResubmit,
  onAcceptServer,
  onDefer,
}: NotificationRecoveryPanelProps) {
  const draft = zone.submittedDraft ?? {
    hardAlerts: zone.draftHardAlerts,
    agenticAlerts: zone.draftAgenticAlerts,
  };
  const compareRight = zone.previousSaved ?? {
    hardAlerts: zone.savedHardAlerts,
    agenticAlerts: zone.savedAgenticAlerts,
  };

  return (
    <section
      aria-label={t('Kiểm tra lựa chọn khu vực')}
      className="rounded-xl border border-border bg-surface p-6 space-y-5"
    >
      <div className="space-y-1">
        <h2 className="text-lg font-bold text-text">
          {t('Kiểm tra lựa chọn cho {0}', [zone.zoneName])}
        </h2>
        <p className="text-sm text-text-secondary break-words">
          {zone.farmName ? `${zone.farmName} · ${zone.zoneCode}` : zone.zoneCode}
        </p>
      </div>

      {/* Conflict before or after fresh readback */}
      {(zone.syncStatus === 'conflict' || zone.syncStatus === 'conflict-loaded') && (
        <div className="rounded-xl border border-border bg-bg/40 p-5 space-y-4">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-text">
              {t('Lựa chọn đã thay đổi ở phiên khác')}
            </h3>
            <p className="text-sm text-text-secondary">
              {t('Đối chiếu {0} trước khi áp dụng lựa chọn của bạn.', [zone.zoneName])}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl border border-border bg-surface p-4 space-y-2.5">
              <h4 className="text-sm font-bold text-text">{t('Bạn vừa chọn')}</h4>
              <div className="flex items-center justify-between text-sm">
                <span className="text-text-secondary">{t('Cảnh báo ngưỡng')}</span>
                <OnOffLabel enabled={draft.hardAlerts} />
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-text-secondary">{t('Nhận định AI')}</span>
                <OnOffLabel enabled={draft.agenticAlerts} />
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface p-4 space-y-2.5">
              <h4 className="text-sm font-bold text-text">
                {zone.syncStatus === 'conflict-loaded'
                  ? t('Hiện tại trên hệ thống')
                  : t('Trạng thái đã biết trước đó')}
              </h4>
              <div className="flex items-center justify-between text-sm">
                <span className="text-text-secondary">{t('Cảnh báo ngưỡng')}</span>
                <OnOffLabel enabled={compareRight.hardAlerts} />
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-text-secondary">{t('Nhận định AI')}</span>
                <OnOffLabel enabled={compareRight.agenticAlerts} />
              </div>
            </div>
          </div>

          {errorText && (
            <p role="alert" className="text-sm text-status-error">
              {errorText}
            </p>
          )}

          <p className="text-xs text-text-secondary">
            {zone.syncStatus === 'conflict-loaded'
              ? t('Đã tải trạng thái mới. Chỉ lưu lại nếu bạn vẫn muốn áp dụng lựa chọn ở cột bên trái.')
              : t('Lựa chọn chưa được gửi lại. Tải trạng thái mới trước khi quyết định.')}
          </p>

          <div className="flex flex-wrap gap-3">
            {zone.syncStatus === 'conflict' ? (
              <button
                type="button"
                disabled={isReadingBack}
                onClick={() => onReadback(zone.zoneId)}
                className="min-h-[44px] px-5 rounded-lg bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {isReadingBack ? t('Đang kiểm tra...') : t('Tải trạng thái mới')}
              </button>
            ) : (
              <button
                type="button"
                disabled={isReadingBack}
                onClick={() => onResubmit(zone.zoneId)}
                className="min-h-[44px] px-5 rounded-lg bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {t('Lưu lại lựa chọn của tôi')}
              </button>
            )}

            <button
              type="button"
              disabled={isReadingBack}
              onClick={() => onAcceptServer(zone.zoneId)}
              className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover disabled:opacity-60 text-text text-sm font-semibold cursor-pointer"
            >
              {t('Dùng lựa chọn trên hệ thống')}
            </button>
          </div>
        </div>
      )}

      {/* Timeout / Network Unknown Outcome */}
      {zone.syncStatus === 'unknown' && (
        <>
          <div
            role="alert"
            className="rounded-xl border border-status-warning-border bg-status-warning-bg p-4 space-y-3"
          >
            <div className="flex items-start gap-2.5">
              <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-status-warning shrink-0 mt-0.5">
                warning
              </span>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-text">
                  {t('Chưa xác định lựa chọn đã lưu chưa')}
                </h3>
                <p className="text-sm text-text-secondary">
                  {t('Kết nối bị gián đoạn. Kiểm tra trạng thái trước khi lưu lại. Lựa chọn của bạn vẫn được giữ để đối chiếu.')}
                </p>
              </div>
            </div>

            {errorText && (
              <p className="text-sm text-status-error pl-0 sm:pl-7">{errorText}</p>
            )}

            <div className="flex flex-wrap gap-2.5 pl-0 sm:pl-7">
              <button
                type="button"
                disabled={isReadingBack}
                onClick={() => onReadback(zone.zoneId)}
                className="min-h-[44px] px-5 rounded-lg bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {isReadingBack ? t('Đang kiểm tra...') : t('Kiểm tra trạng thái')}
              </button>
              <button
                type="button"
                disabled={isReadingBack}
                onClick={() => onDefer(zone.zoneId)}
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover disabled:opacity-60 text-text text-sm font-semibold cursor-pointer"
              >
                {t('Để sau')}
              </button>
            </div>
          </div>

          <div className="space-y-2 text-sm">
            <h3 className="font-bold text-text">{t('Lựa chọn bạn vừa gửi')}</h3>
            <p className="text-text-secondary">
              {t('Cảnh báo ngưỡng')}: <OnOffLabel enabled={draft.hardAlerts} />
            </p>
            <p className="text-text-secondary">
              {t('Nhận định AI')}: <OnOffLabel enabled={draft.agenticAlerts} />
            </p>
            <p className="text-xs text-text-secondary pt-1">
              {t('Đây là bản lựa chọn để đối chiếu, chưa phải xác nhận đã lưu.')}
            </p>
          </div>
        </>
      )}

      {/* Deterministic Save Rejection */}
      {zone.syncStatus === 'save-error' && (
        <>
          <div
            role="alert"
            className="rounded-xl border border-status-error-border bg-status-error-bg p-4 space-y-3"
          >
            <div className="flex items-start gap-2.5">
              <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-status-error shrink-0 mt-0.5">
                warning
              </span>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-text">
                  {t('Chưa lưu được lựa chọn cho {0}', [zone.zoneName])}
                </h3>
                <p className="text-sm text-text-secondary">
                  {errorText ?? t('Hệ thống chưa nhận thay đổi này. Lựa chọn trên màn hình vẫn được giữ.')}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 pl-0 sm:pl-7">
              <button
                type="button"
                onClick={() => onResubmit(zone.zoneId)}
                className="min-h-[44px] px-5 rounded-lg bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-sm font-semibold cursor-pointer"
              >
                {t('Thử lưu lại')}
              </button>
              <button
                type="button"
                onClick={() => onDefer(zone.zoneId)}
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-text text-sm font-semibold cursor-pointer"
              >
                {t('Quay lại danh sách')}
              </button>
            </div>
          </div>

          <div className="space-y-2 text-sm">
            <h3 className="font-bold text-text">{t('Lựa chọn bạn vừa gửi')}</h3>
            <p className="text-text-secondary">
              {t('Cảnh báo ngưỡng')}: <OnOffLabel enabled={draft.hardAlerts} />
            </p>
            <p className="text-text-secondary">
              {t('Nhận định AI')}: <OnOffLabel enabled={draft.agenticAlerts} />
            </p>
            <p className="text-xs text-text-secondary pt-1">
              {t('Đây là bản lựa chọn để đối chiếu, chưa phải xác nhận đã lưu.')}
            </p>
          </div>
        </>
      )}
    </section>
  );
}
