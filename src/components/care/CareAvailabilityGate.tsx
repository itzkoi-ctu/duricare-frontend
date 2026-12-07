import { Link } from 'react-router-dom';
import { t } from '../../i18n';
import type { CareApiErrorInfo } from '../../types/carePlan';
import type { CareWorkspaceStatus } from '../../hooks/useCarePlanWorkspace';
import { CareNoticeBanner } from './CareCommon';

export function CareAvailabilityGate({
  status,
  apiError,
  onRetry,
  onStartProfile,
}: {
  status: CareWorkspaceStatus;
  apiError: CareApiErrorInfo | null;
  onRetry: () => void;
  onStartProfile?: () => void;
}) {
  if (status === 'loading') {
    return (
      <div
        role="status"
        aria-busy="true"
        className="rounded-2xl border border-border bg-surface p-8 flex flex-col items-center justify-center gap-3 min-h-[260px]"
      >
        <div className="w-8 h-8 border-3 border-brand-primary/30 border-t-brand-primary rounded-full animate-spin motion-reduce:hidden" />
        <p className="text-sm font-medium text-text">{t('Đang tải dữ liệu Lịch chăm sóc...')}</p>
        <p className="text-xs text-text-secondary">{t('Đang đồng bộ khả năng hệ thống và ngữ cảnh khu vực.')}</p>
      </div>
    );
  }

  if (status === 'feature_off') {
    return (
      <section className="rounded-2xl border border-border bg-surface p-6 max-w-3xl space-y-4">
        <CareNoticeBanner
          tone="info"
          icon="toggle_off"
          title={t('Tính năng Lịch chăm sóc đang tạm tắt')}
          description={t(
            'Quản trị viên hệ thống chưa bật cờ kích hoạt (CCP_DISABLED). Dữ liệu cũ và nhật ký chăm sóc thông thường vẫn được giữ nguyên.'
          )}
        />
        <div className="flex flex-wrap gap-3">
          <Link
            to="/"
            className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-medium text-text inline-flex items-center gap-2"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
              arrow_back
            </span>
            <span>{t('Về Tổng quan')}</span>
          </Link>
        </div>
      </section>
    );
  }

  if (status === 'forbidden') {
    return (
      <section role="alert" className="rounded-2xl border border-border bg-surface p-6 max-w-3xl space-y-4">
        <CareNoticeBanner
          tone="error"
          role="alert"
          icon="lock"
          title={t('Bạn không có quyền truy cập Lịch chăm sóc')}
          description={
            apiError?.message ??
            t('Chức năng Lịch chăm sóc chỉ áp dụng cho Quản trị viên (ADMIN) hoặc Chủ vườn (OWNER) thuộc đúng nông trại.')
          }
        />
        <div>
          <Link
            to="/"
            className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-medium text-text inline-flex items-center gap-2"
          >
            <span>{t('Quay lại trang chính')}</span>
          </Link>
        </div>
      </section>
    );
  }

  if (status === 'session_expired') {
    return (
      <section role="alert" className="rounded-2xl border border-border bg-surface p-6 max-w-3xl space-y-4">
        <CareNoticeBanner
          tone="error"
          role="alert"
          icon="account_circle_off"
          title={t('Phiên đăng nhập đã hết hạn')}
          description={t('Vui lòng đăng nhập lại để tiếp tục thao tác. Dữ liệu cục bộ thuộc phiên cũ không được giữ lại sau khi thu hồi.')}
        />
        <div>
          <Link
            to="/login"
            className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold inline-flex items-center gap-2"
          >
            <span>{t('Đăng nhập lại')}</span>
          </Link>
        </div>
      </section>
    );
  }

  if (status === 'load_error') {
    return (
      <section role="alert" className="rounded-2xl border border-border bg-surface p-6 max-w-3xl space-y-4">
        <CareNoticeBanner
          tone="error"
          role="alert"
          icon="cloud_off"
          title={t('Không thể tải Lịch chăm sóc')}
          description={apiError?.message ?? t('Kết nối máy chủ bị gián đoạn hoặc dịch vụ tạm thời chưa sẵn sàng.')}
        />
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold cursor-pointer inline-flex items-center gap-2"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
              refresh
            </span>
            <span>{t('Thử tải lại')}</span>
          </button>
        </div>
      </section>
    );
  }

  // Empty gate helper if used inline when zone has no profile & no plans yet
  return (
    <section className="rounded-2xl border border-border bg-surface p-6 space-y-4">
      <div className="space-y-1.5">
        <h2 className="text-lg font-bold text-text">{t('Chưa có kế hoạch chăm sóc nào')}</h2>
        <p className="text-sm text-text-secondary">
          {t('Bắt đầu bằng việc xác nhận hồ sơ cây thực tế trong khu vực và đối soát lịch sử chu kỳ trước khi lên lịch.')}
        </p>
      </div>
      {onStartProfile && (
        <div>
          <button
            type="button"
            onClick={onStartProfile}
            className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold cursor-pointer"
          >
            {t('Thiết lập hồ sơ khu vực')}
          </button>
        </div>
      )}
    </section>
  );
}
