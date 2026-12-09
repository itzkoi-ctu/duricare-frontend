import { useState } from 'react';
import { t } from '../../../i18n';
import type { CareApiErrorInfo, OperationReceipt } from '../../../types/carePlan';
import type { CareAiActiveMutation, PendingCareAiOperation } from '../../../types/careAiProposal';
import { CareBadge, CareModalDialog, CareNoticeBanner } from '../CareCommon';
import { CareAiStepRibbon, CareAiTechnicalDisclosure } from './CareAiCommon';

export function CareAiRecoveryPanel({
  pendingOp,
  historicalReceipt,
  draftReadError,
  unknownProviderAttempt = false,
  isSubmitting = false,
  activeMutation = null,
  aiError,
  isFixture = false,
  onReadback,
  onReplayExact,
  onRetryDraftRead,
  onDiscardConflict,
  onDefer,
}: {
  pendingOp: PendingCareAiOperation | null;
  historicalReceipt: OperationReceipt | null;
  draftReadError: CareApiErrorInfo | null;
  unknownProviderAttempt?: boolean;
  isSubmitting?: boolean;
  activeMutation?: CareAiActiveMutation | null;
  aiError: CareApiErrorInfo | null;
  isFixture?: boolean;
  onReadback: () => Promise<unknown>;
  onReplayExact: () => Promise<unknown>;
  onRetryDraftRead: () => Promise<unknown>;
  onDiscardConflict: () => void;
  onDefer: () => void;
}) {
  const [replayModalOpen, setReplayModalOpen] = useState(false);

  // Case 1: historical receipt exists from ADOPT_AI_PROPOSAL, but reading live draft detail failed (historic503)
  if (historicalReceipt && draftReadError) {
    const planId =
      typeof historicalReceipt.result?.planId === 'string'
        ? historicalReceipt.result.planId
        : undefined;
    return (
      <div className="space-y-4">
        <CareAiStepRibbon currentStep={3} />
        <CareNoticeBanner
          tone="warning"
          role="alert"
          icon="history"
          title={t('Receipt xác nhận đã tạo bản nháp trước đó')}
          description={t(
            'Chưa tải được trạng thái mới nhất. Không thể kết luận bản nháp vẫn còn hiệu lực hoặc chưa được kích hoạt.'
          )}
        />
        <section className="rounded-2xl border border-border bg-surface p-6 max-w-3xl mx-auto space-y-4">
          <CareBadge tone="warning">{t('Cần kiểm tra trạng thái')}</CareBadge>
          <h2 className="text-xl font-bold text-text">{t('Thao tác đã hoàn tất trong lịch sử')}</h2>
          <p className="text-sm text-text-secondary">
            {t('Khóa tiếp nhận lại và kích hoạt cho đến khi đọc được trạng thái hiện tại.')}
          </p>
          <CareAiTechnicalDisclosure
            operationId={historicalReceipt.operationId}
            planId={planId}
            isFixture={isFixture}
          />
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void onRetryDraftRead()}
              className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? t('Đang tải…') : t('Tải trạng thái hiện tại')}
            </button>
            <button
              type="button"
              disabled
              className="min-h-[44px] px-4 rounded-lg border border-border bg-surface text-sm font-semibold text-text-secondary opacity-50 cursor-not-allowed"
            >
              {t('Kích hoạt')}
            </button>
            <button
              type="button"
              onClick={onDefer}
              className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
            >
              {t('Để sau')}
            </button>
          </div>
        </section>
      </div>
    );
  }

  // Case 2: Backend returned UNKNOWN state for AI provider execution attempt
  if (unknownProviderAttempt && !pendingOp) {
    return (
      <div className="space-y-4">
        <CareAiStepRibbon currentStep={2} />
        <section className="rounded-2xl border border-border bg-surface p-6 max-w-3xl mx-auto space-y-4">
          <CareBadge tone="warning">{t('Cần kiểm tra trạng thái')}</CareBadge>
          <h2 className="text-xl font-bold text-text">{t('Lượt AI chưa rõ kết quả')}</h2>
          <p className="text-sm text-text-secondary">
            {t(
              'Hệ thống đã ghi nhận lượt gọi nhưng không xác nhận được kết quả. Không tự chạy lại. Kiểm tra lịch sử hoặc quay về lịch chăm sóc.'
            )}
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={onDefer}
              className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold cursor-pointer"
            >
              {t('Về lịch chăm sóc')}
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (!pendingOp) return null;

  const isRead404 = pendingOp.status === 'READBACK_NOT_FOUND';
  const isConflict = pendingOp.status === 'CONFLICT';
  const isAdopt = pendingOp.kind === 'ADOPT_AI_PROPOSAL';
  const isCancel = pendingOp.kind === 'AI_CANCEL';
  const step: 1 | 2 | 3 = isAdopt ? 3 : isCancel ? 2 : 1;

  const heading = isConflict
    ? t('Xung đột mã yêu cầu hoặc trạng thái đã thay đổi')
    : isAdopt
    ? t('Chưa rõ bản nháp đã được tạo chưa')
    : isCancel
    ? t('Chưa xác nhận được kết quả hủy')
    : isRead404
    ? t('Chưa tìm thấy yêu cầu này')
    : t('Chưa xác nhận được yêu cầu đã gửi');

  const description = isConflict
    ? pendingOp.lastErrorMessage ??
      t('Mã thao tác đã dùng cho nội dung khác hoặc dữ liệu trên máy chủ đã thay đổi.')
    : isAdopt
    ? t(
        'Không bấm tạo bản nháp lần nữa. Kiểm tra receipt của đúng thao tác đã gửi; chưa kích hoạt công việc.'
      )
    : isCancel
    ? t(
        'Giữ nguyên mã đề xuất. Đọc lại trạng thái để biết đã hủy, còn xử lý hay đã tiếp nhận; không gửi hủy liên tục.'
      )
    : t(
        'Mất kết nối không chứng minh thao tác thất bại. Giữ nguyên mã và nội dung; đọc lại trước khi quyết định gửi lại cùng yêu cầu.'
      );

  const primaryLabel = isAdopt
    ? t('Kiểm tra kết quả tạo bản nháp')
    : isCancel
    ? t('Kiểm tra trạng thái đề xuất')
    : t('Kiểm tra trạng thái');

  const activeErrorCode = aiError?.code ?? pendingOp.lastErrorCode ?? null;
  const isSchemaNotReady = activeErrorCode === 'CCPA_SCHEMA_NOT_READY';
  const activeErrorMessage =
    aiError?.message ??
    (isSchemaNotReady
      ? t(
          'Dịch vụ gặp sự cố khi kiểm tra hoặc lưu đề xuất. Chưa tạo lịch mới. Giữ nguyên nội dung và mã yêu cầu nếu đã gửi.'
        )
      : pendingOp.lastErrorMessage) ??
    null;

  return (
    <div className="space-y-4">
      <CareAiStepRibbon currentStep={step} />

      <section className="rounded-2xl border border-border bg-surface p-6 max-w-3xl mx-auto space-y-4">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="w-11 h-11 rounded-xl border border-border bg-[#eff4ff] dark:bg-[#172c49] text-brand-primary flex items-center justify-center shrink-0"
          >
            <span className="material-symbols-outlined text-[24px]">
              {isConflict ? 'warning' : 'sync'}
            </span>
          </span>
          <div>
            <CareBadge tone={isConflict ? 'error' : 'warning'}>
              {isConflict ? t('Cần đối chiếu') : t('Cần kiểm tra trạng thái')}
            </CareBadge>
          </div>
        </div>

        <h2 className="text-xl font-bold text-text">{heading}</h2>
        <p className="text-sm text-text-secondary">{description}</p>

        {isRead404 && (
          <CareNoticeBanner
            tone="warning"
            role="status"
            icon="info"
            title={t('404 không chứng minh chưa ghi nhận')}
            description={t('Không tạo mã yêu cầu mới hoặc gọi AI lại tự động.')}
          />
        )}

        {!isRead404 && activeErrorMessage && (
          <CareNoticeBanner
            tone={isSchemaNotReady ? 'warning' : 'error'}
            role="alert"
            icon={isSchemaNotReady ? 'warning' : 'error'}
            title={
              isSchemaNotReady
                ? t('Chưa thể hoàn tất kiểm tra đề xuất')
                : t('Thông báo từ máy chủ')
            }
            description={activeErrorMessage}
          />
        )}

        <CareAiTechnicalDisclosure
          proposalId={pendingOp.proposalId}
          operationId={pendingOp.operationId}
          planId={pendingOp.planId}
          contextHash={pendingOp.requestHash}
          safeErrorCode={activeErrorCode}
          isFixture={isFixture}
        />

        <div className="flex flex-wrap gap-3 pt-2">
          {isConflict ? (
            <>
              <button
                type="button"
                onClick={onDiscardConflict}
                className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold cursor-pointer"
              >
                {t('Đóng xung đột và chuẩn bị lại')}
              </button>
              <button
                type="button"
                onClick={onDefer}
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
              >
                {t('Về lịch chăm sóc')}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void onReadback()}
                className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting &&
                activeMutation?.operationId === pendingOp.operationId &&
                activeMutation?.kind === 'AI_READBACK'
                  ? t('Đang kiểm tra…')
                  : primaryLabel}
              </button>

              {isRead404 && (pendingOp.kind === 'AI_ADMIT' || pendingOp.kind === 'ADOPT_AI_PROPOSAL') && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setReplayModalOpen(true)}
                  className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text disabled:opacity-50 cursor-pointer"
                >
                  {t('Gửi lại đúng yêu cầu cũ')}
                </button>
              )}

              <button
                type="button"
                onClick={onDefer}
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
              >
                {t('Để sau')}
              </button>
            </>
          )}
        </div>
      </section>

      <CareModalDialog
        open={replayModalOpen}
        title={t('Gửi lại cùng yêu cầu đã lưu?')}
        onClose={() => setReplayModalOpen(false)}
      >
        <div className="space-y-4">
          <CareNoticeBanner
            tone="warning"
            icon="info"
            title={t('Giữ nguyên mã và nội dung')}
            description={t(
              'Nếu đã tiếp nhận, server trả yêu cầu cũ. Không thay UUID hoặc tự tạo lượt khác.'
            )}
          />
          <p className="text-sm text-text-secondary">
            {t('Đây là thao tác chủ động sau đọc lại 404, không phải tự động thử lại nền.')}
          </p>
          <div className="flex flex-wrap justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setReplayModalOpen(false)}
              className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
            >
              {t('Xem lại')}
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={async () => {
                setReplayModalOpen(false);
                await onReplayExact();
              }}
              className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              {t('Gửi lại đúng yêu cầu cũ')}
            </button>
          </div>
        </div>
      </CareModalDialog>
    </div>
  );
}
