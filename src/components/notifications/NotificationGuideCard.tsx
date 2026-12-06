import { t } from '../../i18n';

export interface NotificationGuideCardProps {
  onOpenBotGuide: () => void;
}

export function NotificationGuideCard({ onOpenBotGuide }: NotificationGuideCardProps) {
  return (
    <aside
      aria-label={t('Hướng dẫn nhận thông báo')}
      className="rounded-xl border border-border bg-surface p-6 space-y-4 h-fit"
    >
      <div className="flex items-start gap-2.5">
        <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-text-secondary shrink-0 mt-0.5">
          info
        </span>
        <h2 className="text-base font-bold text-text leading-snug">
          {t('Hướng dẫn nhận thông báo')}
        </h2>
      </div>

      <div className="space-y-4 text-sm">
        <div className="space-y-1">
          <h3 className="font-semibold text-text">{t('Cảnh báo ngưỡng')}</h3>
          <p className="text-text-secondary leading-relaxed">
            {t('Cảnh báo khi chỉ số vượt ngưỡng đang cấu hình cho khu vực.')}
          </p>
        </div>

        <hr className="border-border" />

        <div className="space-y-1">
          <h3 className="font-semibold text-text">{t('Nhận định AI')}</h3>
          <p className="text-text-secondary leading-relaxed">
            {t('Nhận định bổ sung về tình trạng vườn, không phải lệnh tưới tự động.')}
          </p>
        </div>

        <hr className="border-border" />

        <p className="text-xs text-text-secondary leading-relaxed">
          {t('Chỉ gửi cảnh báo mới sau khi đăng ký. Khu vực mới không tự được chọn.')}
        </p>

        <button
          type="button"
          onClick={onOpenBotGuide}
          className="min-h-[44px] inline-flex items-center text-sm font-semibold text-brand-primary hover:text-brand-primary-hover hover:underline cursor-pointer text-left"
        >
          {t('Cách liên kết Telegram')}
        </button>
      </div>
    </aside>
  );
}
