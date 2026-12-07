import { Link } from 'react-router-dom';
import { t } from '../../i18n';
import type {
  CapabilitiesView,
  CareApiErrorInfo,
  ReminderPreferenceView,
} from '../../types/carePlan';
import { CareBadge, CareNoticeBanner, CareTechnicalDetails } from './CareCommon';

export function CareReminderPreferenceCard({
  zoneCode,
  farmId,
  preference,
  telegramLinked,
  capabilities,
  isMutating,
  serverError,
  initialUnknown = false,
  onToggleReminder,
}: {
  zoneCode: string;
  farmId: string;
  preference: ReminderPreferenceView | null;
  telegramLinked: boolean | null;
  capabilities: CapabilitiesView | null;
  isMutating: boolean;
  serverError: CareApiErrorInfo | null;
  initialUnknown?: boolean;
  onToggleReminder: (nextEnabled: boolean, expectedVersion: string) => Promise<{ ok: boolean }>;
}) {
  const unknownState = initialUnknown || preference === null;
  const isUnlinked = telegramLinked === false;
  const globalGateOff = capabilities ? !capabilities.remindersEnabled : false;
  const enabled = preference?.careReminders ?? false;

  return (
    <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6 shadow-xs max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-text">{t('Nhắc lịch chăm sóc riêng cho khu vực {0}', [zoneCode])}</h2>
          <p className="text-sm text-text-secondary">
            {t('Tùy chọn nhắc lịch độc lập với kênh cảnh báo sự cố nông trại.')}
          </p>
        </div>
        {!unknownState && (
          <CareBadge tone={enabled ? 'success' : 'neutral'}>
            {enabled ? t('Đang bật nhắc lịch') : t('Đang tắt (mặc định)')}
          </CareBadge>
        )}
      </div>

      {unknownState && (
        <CareNoticeBanner
          tone="warning"
          icon="help"
          title={t('Chưa đọc được trạng thái đăng ký nhắc lịch từ máy chủ')}
          description={t('Không suy đoán trạng thái bật/tắt khi không thể tải cấu hình. Vui lòng thử tải lại trước khi thay đổi.')}
        />
      )}

      {isUnlinked && (
        <CareNoticeBanner
          tone="warning"
          icon="link_off"
          title={t('Tài khoản chưa liên kết Telegram')}
          description={t(
            'Bạn vẫn có thể lưu ý định nhận nhắc lịch cho khu vực này, nhưng tin nhắn Telegram chỉ được gửi sau khi bạn hoàn tất liên kết Telegram cá nhân.'
          )}
        >
          <Link
            to={`/settings/notifications?farmId=${encodeURIComponent(farmId)}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold underline mt-1"
          >
            <span>{t('Mở Cài đặt thông báo để liên kết Telegram')}</span>
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
              arrow_forward
            </span>
          </Link>
        </CareNoticeBanner>
      )}

      {globalGateOff && (
        <CareNoticeBanner
          tone="info"
          icon="notifications_paused"
          title={t('Cổng gửi nhắc lịch hệ thống đang tắt')}
          description={t('Bạn vẫn có thể bật trước đăng ký khu vực; worker gửi nhắc sẽ hoạt động khi quản trị bật cờ kích hoạt.')}
        />
      )}

      {serverError && (
        <CareNoticeBanner
          tone="error"
          role="alert"
          icon="error"
          title={t('Không thể cập nhật tùy chọn nhắc lịch')}
          description={serverError.message}
        />
      )}

      {!unknownState && preference && (
        <div className="rounded-xl border border-border bg-bg/40 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-xl">
            <p className="text-sm font-bold text-text">{t('Nhận nhắc lịch việc chăm sóc qua Telegram')}</p>
            <p className="text-xs text-text-secondary">
              {t('Chỉ gửi nhắc các công việc SCHEDULED do bạn tự bật theo dõi. Việc bật cảnh báo khẩn cấp không tự động bật mục này.')}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            disabled={isMutating}
            onClick={() => void onToggleReminder(!enabled, preference.version)}
            className={`min-h-[44px] px-5 rounded-lg text-sm font-semibold cursor-pointer transition-colors ${
              enabled
                ? 'bg-status-success text-white hover:opacity-90'
                : 'border border-border bg-surface text-text hover:bg-surface-hover'
            }`}
          >
            {isMutating
              ? t('Đang lưu...')
              : enabled
              ? t('Đang BẬT — Nhấn để tắt')
              : t('Đang TẮT — Nhấn để bật')}
          </button>
        </div>
      )}

      <CareNoticeBanner
        tone="info"
        icon="verified_user"
        title={t('Tách biệt hoàn toàn khỏi luồng Cảnh báo sự cố')}
        description={t(
          'Cảnh báo độ ẩm đất/khí hậu cấu hình tại "Nhận thông báo" không thay thế và không tự kích hoạt nhắc lịch chăm sóc cây.'
        )}
      />

      {preference && (
        <CareTechnicalDetails
          items={[
            { label: 'zoneId', value: preference.zoneId },
            { label: 'subscriptionVersion', value: preference.version },
            {
              label: 'telegramLinked',
              value:
                telegramLinked === null ? 'UNKNOWN' : telegramLinked ? 'ACTIVE' : 'NOT_LINKED',
            },
          ]}
        />
      )}
    </section>
  );
}
