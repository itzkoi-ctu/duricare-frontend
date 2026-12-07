import { t } from '../../i18n';
import type { CareApiErrorInfo, PendingCareOperation } from '../../types/carePlan';
import { CareNoticeBanner, CareTechnicalDetails } from './CareCommon';

export function CareRecoveryPanel({
  zoneCode,
  pendingOperation,
  apiError,
  isMutating,
  onReadback,
  onReplaySameUuid,
  onReloadContext,
  onDismissConflict,
  onDeferView,
  onReturnToForm,
}: {
  zoneCode: string;
  pendingOperation: PendingCareOperation;
  apiError: CareApiErrorInfo | null;
  isMutating: boolean;
  onReadback: () => Promise<unknown>;
  onReplaySameUuid: () => Promise<unknown>;
  onReloadContext: () => Promise<void>;
  onDismissConflict?: () => void;
  onDeferView?: () => void;
  onReturnToForm?: () => void;
}) {
  const isNotFound = pendingOperation.status === 'READBACK_NOT_FOUND';
  const is503 = pendingOperation.status === 'VALIDATION_UNAVAILABLE';
  const isConflict = pendingOperation.status === 'CONFLICT';

  const bannerTone: 'warning' | 'error' = isConflict ? 'error' : 'warning';
  const title = isConflict
    ? t('Xung đột phiên bản (409) — nội dung nhập của bạn vẫn được giữ nguyên')
    : is503
    ? t('Dịch vụ thẩm định / lưu trữ tạm thời gián đoạn (503)')
    : isNotFound
    ? t('Chưa tìm thấy biên nhận lệnh trên máy chủ (404)')
    : t('Chưa thể xác nhận kết quả thao tác');

  const description = isConflict
    ? pendingOperation.lastErrorMessage ??
      t('Dữ liệu trên máy chủ đã thay đổi. Không tự động ghi đè; hãy tải lại ngữ cảnh mới để đối chiếu.')
    : is503
    ? t(
        'Máy chủ trả 503 khi kiểm tra/lưu trữ và chưa thể khẳng định chắc chắn kết quả ghi nhận. Hãy kiểm tra kết quả (readback) hoặc thử lại đúng mã thao tác cũ.'
      )
    : isNotFound
    ? t(
        'Tra cứu biên nhận trả về 404 (not_found): máy chủ chưa trả biên nhận cho mã thao tác này, nhưng không thể suy ra chắc chắn lệnh trước chưa từng chạm tới máy chủ. Vui lòng kiểm tra lại hoặc thử lại đúng mã thao tác cũ; không tạo mã mới để tránh trùng lặp.'
      )
    : t('Kết nối bị gián đoạn. Thao tác đã gửi có thể vẫn đang chạy hoặc đã hoàn tất.');

  return (
    <section className="space-y-4 max-w-4xl">
      <CareNoticeBanner
        tone={bannerTone}
        role="alert"
        icon={isConflict ? 'sync_problem' : 'pending_actions'}
        title={title}
        description={description}
      />

      {apiError && apiError.code !== pendingOperation.lastErrorCode && (
        <CareNoticeBanner
          tone="error"
          role="alert"
          icon="error"
          title={t('Thông báo từ máy chủ')}
          description={apiError.message}
        />
      )}

      <div className="rounded-2xl border border-border bg-surface p-5 sm:p-6 shadow-xs space-y-4">
        <h3 className="text-lg font-bold text-text">{t('Nội dung đã gửi được giữ nguyên')}</h3>

        <dl className="divide-y divide-border/70 text-sm">
          <div className="py-2.5 flex items-center justify-between gap-3">
            <dt className="text-text-secondary">{t('Thao tác')}</dt>
            <dd className="font-bold text-text">{pendingOperation.summary}</dd>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-3">
            <dt className="text-text-secondary">{t('Khu vực')}</dt>
            <dd className="font-bold text-text">{zoneCode}</dd>
          </div>
          {isConflict && (
            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-text-secondary">{t('Đối chiếu phiên bản')}</dt>
              <dd className="font-mono text-xs text-status-error">
                {t('Đã gửi: v{0} · Máy chủ hiện tại: {1}', [
                  pendingOperation.clientVersionSent ?? '?',
                  pendingOperation.serverExpectedVersion ?? t('mới hơn'),
                ])}
              </dd>
            </div>
          )}
        </dl>

        <p className="text-sm text-text-secondary">
          {isConflict
            ? t('Phiên bản máy chủ đã thay đổi trước khi thao tác này được áp dụng. Bạn có thể đóng thông báo xung đột hoặc tải lại ngữ cảnh mới nhất.')
            : t(
                'Khóa bảo vệ chống gửi trùng đang bật: các thao tác mới đang bị khóa cho đến khi kiểm tra lại (readback) hoặc thử lại đúng mã thao tác cũ hoàn tất.'
              )}
        </p>

        <CareTechnicalDetails
          items={[
            { label: 'operationId', value: pendingOperation.operationId },
            { label: 'requestHash (CCP-CANON-1)', value: pendingOperation.requestHash },
            { label: 'kind', value: pendingOperation.kind },
            { label: 'status', value: pendingOperation.status },
            { label: 'errorCode', value: pendingOperation.lastErrorCode ?? undefined },
          ]}
        />

        <div className="pt-2 border-t border-border flex flex-wrap justify-end gap-3">
          {isConflict ? (
            <>
              {onDismissConflict && (
                <button
                  type="button"
                  onClick={onDismissConflict}
                  className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                >
                  {t('Đóng xung đột (giữ biểu mẫu)')}
                </button>
              )}
              <button
                type="button"
                disabled={isMutating}
                onClick={() => void onReloadContext()}
                className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold cursor-pointer"
              >
                {t('Tải lại ngữ cảnh mới nhất')}
              </button>
            </>
          ) : (
            <>
              {onReturnToForm && (
                <button
                  type="button"
                  onClick={onReturnToForm}
                  className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                >
                  {t('Quay lại biểu mẫu (giữ khóa chờ)')}
                </button>
              )}
              {onDeferView && (
                <button
                  type="button"
                  onClick={onDeferView}
                  className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                >
                  {t('Xem lại lịch (giữ khóa chờ)')}
                </button>
              )}
              <button
                type="button"
                disabled={isMutating}
                onClick={() => void onReadback()}
                className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold cursor-pointer"
              >
                {t('Kiểm tra kết quả')}
              </button>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => void onReplaySameUuid()}
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
              >
                {t('Thử lại đúng thao tác cũ')}
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
