/**
 * UI-B01, UI-B02, UI-B03, UI-E01, UI-E02, UI-E03, UI-E04, UI-F03: KiaJobStatusModal
 * Handles Wait/Poll, Before/After Dispatch Cancel Confirmation, Admission Unknown,
 * Outcome Unknown, No Suggestions, Provider Error, Expired/Stale/Tombstone, and Permission states.
 */

import { useEffect, useState } from 'react';
import { t } from '../../../../i18n';
import { formatTimeRemaining } from '../../../../utils/importUtils';
import {
  isAiTombstoneView,
  type AiJobResponse,
  type AiJobView,
  type ParsedAiError,
  type PendingOperationRecord,
} from '../../../../types/importAi';
import type { AiWorkflowStage } from '../../../../hooks/useImportAiSuggestions';
import KiaAccessibleModal, {
  KIA_BADGE_BASE,
  KIA_BTN_DANGER,
  KIA_BTN_PRIMARY,
  KIA_BTN_SECONDARY,
} from './KiaAccessibleModal';
import {
  KiaAlertTriangleIcon,
  KiaChevronDownIcon,
  KiaInfoIcon,
  KiaPlusIcon,
} from './KiaIcons';

interface KiaJobStatusModalProps {
  workflowStage: AiWorkflowStage;
  sessionExpiresAt: string;
  pendingOp: PendingOperationRecord | null;
  jobView: AiJobResponse | null;
  jobError: ParsedAiError | null;
  capabilitiesError: ParsedAiError | null;
  sourceMapError: ParsedAiError | null;
  submitting: boolean;
  cancelling: boolean;
  admissionLookupCheckedOnce: boolean;
  lastLookupWas404: boolean;
  pollStoppedByLimit: boolean;
  onCloseToManual: () => void;
  onCheckStatus: () => void;
  onResendSameRequest: () => void;
  onConfirmCancel: () => void;
  onReuploadNewSession: () => void;
  onCompareSourceAgain: () => void;
  onCheckAvailability: () => void;
  onReauthSameActor: () => void;
}

function formatElapsed(isoStart: string | undefined): string {
  if (!isoStart) return '00:00';
  const start = Date.parse(isoStart);
  if (Number.isNaN(start)) return '00:00';
  const totalSec = Math.max(0, Math.floor((Date.now() - start) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function KiaJobStatusModal({
  workflowStage,
  sessionExpiresAt,
  pendingOp,
  jobView,
  jobError,
  capabilitiesError,
  sourceMapError,
  submitting,
  cancelling,
  admissionLookupCheckedOnce,
  lastLookupWas404,
  pollStoppedByLimit,
  onCloseToManual,
  onCheckStatus,
  onResendSameRequest,
  onConfirmCancel,
  onReuploadNewSession,
  onCompareSourceAgain,
  onCheckAvailability,
  onReauthSameActor,
}: KiaJobStatusModalProps) {
  const [confirmCancelStep, setConfirmCancelStep] = useState<'NONE' | 'BEFORE' | 'AFTER'>('NONE');
  const [elapsedText, setElapsedText] = useState('00:00');

  const isVisibleStage =
    workflowStage === 'WAITING' ||
    workflowStage === 'ADMISSION_UNKNOWN' ||
    workflowStage === 'OUTCOME_UNKNOWN' ||
    workflowStage === 'NO_SUGGESTIONS' ||
    workflowStage === 'ERROR' ||
    workflowStage === 'EXPIRED' ||
    workflowStage === 'STALE' ||
    workflowStage === 'PERMISSION_DENIED';

  const activeJob: AiJobView | null =
    jobView && !isAiTombstoneView(jobView) ? jobView : null;

  useEffect(() => {
    if (!isVisibleStage || workflowStage !== 'WAITING') return;
    const startIso = activeJob?.acceptedAt || pendingOp?.submittedAt;
    setElapsedText(formatElapsed(startIso));
    const id = window.setInterval(() => {
      setElapsedText(formatElapsed(startIso));
    }, 1000);
    return () => window.clearInterval(id);
  }, [isVisibleStage, workflowStage, activeJob?.acceptedAt, pendingOp?.submittedAt]);

  useEffect(() => {
    if (!isVisibleStage) {
      setConfirmCancelStep('NONE');
    }
  }, [isVisibleStage]);

  if (!isVisibleStage) return null;

  // Nested sub-view inside the single-layer modal for Cancel Confirmation (UI-B03)
  if (confirmCancelStep !== 'NONE' && activeJob) {
    const isBefore = confirmCancelStep === 'BEFORE';
    return (
      <KiaAccessibleModal
        isOpen
        onClose={() => !cancelling && setConfirmCancelStep('NONE')}
        closeDisabled={cancelling}
        titleId="kia-cancel-confirm-title"
        title={isBefore ? t('Dừng yêu cầu gợi ý?') : t('Dừng chờ kết quả?')}
        testId={isBefore ? 'kia-cancel-before-modal' : 'kia-cancel-after-modal'}
        badge={
          isBefore ? (
            <span className={`${KIA_BADGE_BASE} border border-[#BFDBFE] bg-[#EFF4FF] text-[#1F5CA9] dark:border-[#334155] dark:bg-[#243B5E] dark:text-[#93C5FD]`}>
              {t('Đang chờ hàng đợi (0 lần thử)')}
            </span>
          ) : (
            <span className={`${KIA_BADGE_BASE} border border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C] dark:border-[#B91C1C] dark:bg-[#45242C] dark:text-[#FECACA]`}>
              {t('Có thể đã gửi đi')}
            </span>
          )
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmCancelStep('NONE')}
              disabled={cancelling}
              className={KIA_BTN_SECONDARY}
            >
              {t('Tiếp tục chờ')}
            </button>
            <button
              type="button"
              onClick={async () => {
                await onConfirmCancel();
                setConfirmCancelStep('NONE');
              }}
              disabled={cancelling}
              className={KIA_BTN_DANGER}
              data-testid="kia-confirm-cancel-action"
            >
              {cancelling ? t('Đang xử lý...') : isBefore ? t('Dừng yêu cầu') : t('Dừng chờ')}
            </button>
          </>
        }
      >
        {isBefore ? (
          <p className="text-sm text-[#14213D] dark:text-[#F8FAFC]">
            {t('Yêu cầu hiện đang ở hàng đợi và chưa gửi đi. Bạn có thể dừng lần thử sắp tới và tiếp tục nhập thủ công ngay lập tức.')}
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex items-start gap-2.5 rounded-xl border border-[#FCA5A5] bg-[#FEE2E2]/40 p-3.5 text-sm text-[#B91C1C] dark:border-[#B91C1C] dark:bg-[#45242C] dark:text-[#FECACA]">
              <KiaInfoIcon className="mt-0.5 h-5 w-5 shrink-0" />
              <p>
                {t('Yêu cầu có thể đã đến DeepSeek. Dừng chờ không xác nhận việc xử lý từ xa đã hủy và không bảo đảm không tính phí.')}
              </p>
            </div>
            <p className="text-xs text-[#64748B] dark:text-[#CBD5E1]">
              {t('Hệ thống sẽ không tự động thử lại sau khi bạn dừng chờ.')}
            </p>
          </div>
        )}
      </KiaAccessibleModal>
    );
  }

  // UI-B01: Waiting / Queued / Running / Retry-wait
  if (workflowStage === 'WAITING') {
    const state = activeJob?.state ?? 'QUEUED';
    const attemptsUsed = activeJob?.progress.attemptsUsed ?? 0;
    const isBeforeDispatch = state === 'QUEUED' && attemptsUsed === 0;
    const expiryInfo = formatTimeRemaining(sessionExpiresAt);

    return (
      <KiaAccessibleModal
        isOpen
        onClose={onCloseToManual}
        titleId="kia-wait-modal-title"
        title={t('Trạng thái xử lý AI')}
        testId="kia-wait-modal"
        hideCloseButton
        badge={
          <button
            type="button"
            onClick={() => setConfirmCancelStep(isBeforeDispatch ? 'BEFORE' : 'AFTER')}
            disabled={state === 'CANCEL_REQUESTED'}
            className={KIA_BTN_SECONDARY}
            data-testid="kia-wait-cancel-btn"
          >
            {t('Hủy')}
          </button>
        }
        footer={
          <button type="button" onClick={onCloseToManual} className={KIA_BTN_SECONDARY}>
            {t('Tiếp tục nhập thủ công')}
          </button>
        }
      >
        <div className="space-y-3" aria-live="polite">
          {/* 3 phase rows matching states-desktop--kia-wait */}
          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-3 ${
              state === 'QUEUED'
                ? 'border-[#1F5CA9] bg-[#EFF4FF] dark:border-[#60A5FA] dark:bg-[#20324F]'
                : 'border-[#E2E8F0] bg-[#F8FAFC] dark:border-[#334155] dark:bg-[#18263C]'
            }`}
          >
            <span className="text-sm font-medium">{t('Đang chờ hàng đợi (Queued)')}</span>
            <span className={`${KIA_BADGE_BASE} border border-[#E2E8F0] bg-white text-[#64748B] dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#CBD5E1]`}>
              {t('Hàng đợi')}
            </span>
          </div>

          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-3 ${
              state === 'RUNNING' || state === 'CANCEL_REQUESTED'
                ? 'border-[#1F5CA9] bg-[#EFF4FF] dark:border-[#60A5FA] dark:bg-[#20324F]'
                : 'border-[#E2E8F0] bg-[#F8FAFC] dark:border-[#334155] dark:bg-[#18263C]'
            }`}
          >
            <span className="text-sm font-medium">{t('Đang xử lý (Running)')}</span>
            <span className={`${KIA_BADGE_BASE} border border-[#93C5FD] bg-white text-[#1F5CA9] dark:border-[#60A5FA] dark:bg-[#243B5E] dark:text-[#93C5FD]`}>
              {state === 'CANCEL_REQUESTED' ? t('Đang dừng') : t('Đang chạy')}
            </span>
          </div>

          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-3 ${
              state === 'RETRY_WAIT'
                ? 'border-[#D97706] bg-[#FFFBEB] dark:border-[#854D0E] dark:bg-[#3A2B15]'
                : 'border-[#E2E8F0] bg-[#F8FAFC] dark:border-[#334155] dark:bg-[#18263C]'
            }`}
          >
            <span className="text-sm font-medium text-[#92400E] dark:text-[#FDE68A]">
              {t('Chờ thử lại (Retry-wait)')}
            </span>
            <span className={`${KIA_BADGE_BASE} border border-[#FCD34D] bg-white text-[#92400E] dark:border-[#854D0E] dark:bg-[#1E293B] dark:text-[#FDE68A]`}>
              {t('Tạm chờ')}
            </span>
          </div>

          {/* Summary key-values (NO fake percentage) */}
          <div className="space-y-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs dark:border-[#334155] dark:bg-[#18263C]">
            <div className="flex justify-between gap-2">
              <span className="text-[#64748B] dark:text-[#CBD5E1]">{t('Trạng thái:')}</span>
              <span className="font-semibold text-[#14213D] dark:text-[#F8FAFC]">
                {state === 'QUEUED'
                  ? t('Đang chờ hàng đợi')
                  : state === 'RETRY_WAIT'
                  ? t('Tạm chờ trước lượt thử kế tiếp')
                  : t('Đang chờ phản hồi DeepSeek')}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#64748B] dark:text-[#CBD5E1]">{t('Thời gian đã trôi qua:')}</span>
              <span className="font-mono font-semibold text-[#14213D] dark:text-[#F8FAFC]">{elapsedText}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#64748B] dark:text-[#CBD5E1]">{t('Hết hạn bản xem trước nguồn:')}</span>
              <span className="font-semibold text-[#14213D] dark:text-[#F8FAFC]">{expiryInfo.text}</span>
            </div>
          </div>

          {pollStoppedByLimit && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-[#FCD34D] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E] dark:border-[#854D0E] dark:bg-[#3A2B15] dark:text-[#FDE68A]">
              <span>{t('Đã đạt giới hạn tự động đọc lại (60 lần). Bạn có thể bấm kiểm tra kết quả thủ công.')}</span>
              <button type="button" onClick={onCheckStatus} className={KIA_BTN_SECONDARY}>
                {t('Kiểm tra kết quả')}
              </button>
            </div>
          )}

          {jobError && (
            <div className="rounded-lg border border-[#FCD34D] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E] dark:border-[#854D0E] dark:bg-[#3A2B15] dark:text-[#FDE68A]">
              {jobError.message}
            </div>
          )}

          <p className="text-xs text-[#64748B] dark:text-[#CBD5E1]">
            {t('Đóng hoặc mở lại hộp thoại không tạo yêu cầu AI mới.')}
          </p>
        </div>
      </KiaAccessibleModal>
    );
  }

  // UI-B02 (1): Admission Unknown (pre-commit POST uncertain / 404 before admission confirmed)
  if (workflowStage === 'ADMISSION_UNKNOWN') {
    return (
      <KiaAccessibleModal
        isOpen
        onClose={onCloseToManual}
        titleId="kia-admission-unknown-title"
        title={t('Chưa xác nhận yêu cầu đã được ghi nhận')}
        testId="kia-admission-unknown-modal"
        badge={
          <span className={`${KIA_BADGE_BASE} border border-[#FCD34D] bg-[#FFFBEB] text-[#92400E] dark:border-[#854D0E] dark:bg-[#3A2B15] dark:text-[#FDE68A]`}>
            {t('Chưa rõ tiếp nhận')}
          </span>
        }
        footer={
          <button type="button" onClick={onCloseToManual} className={KIA_BTN_SECONDARY}>
            {t('Nhập thủ công')}
          </button>
        }
      >
        <div className="space-y-4">
          <div className="space-y-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-sm text-[#14213D] dark:border-[#334155] dark:bg-[#18263C] dark:text-[#F8FAFC]">
            <p>
              {t('Chưa tìm thấy kết quả ngay lúc này chưa có nghĩa là yêu cầu bị từ chối. Hãy kiểm tra lại trạng thái trước khi thao tác tiếp.')}
            </p>
            <p className="text-xs text-[#64748B] dark:text-[#CBD5E1]">
              {t('Chỉ sau khi đọc lại trạng thái từ máy chủ mới cho phép')}{' '}
              <strong className="text-[#14213D] dark:text-[#F8FAFC]">{t('Gửi lại cùng yêu cầu')}</strong>{' '}
              {t('(giữ nguyên yêu cầu ban đầu).')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onCheckStatus}
              disabled={submitting}
              className={KIA_BTN_PRIMARY}
              data-testid="kia-admission-check-btn"
            >
              <KiaPlusIcon className="h-4 w-4" />
              <span>{t('Kiểm tra kết quả')}</span>
            </button>
            <button
              type="button"
              onClick={onResendSameRequest}
              disabled={submitting || !admissionLookupCheckedOnce || !lastLookupWas404}
              className={KIA_BTN_SECONDARY}
              data-testid="kia-admission-resend-btn"
            >
              {t('Gửi lại cùng yêu cầu')}
            </button>
          </div>
        </div>
      </KiaAccessibleModal>
    );
  }

  // UI-B02 (2): Outcome Unknown (post-dispatch timeout/quarantine)
  if (workflowStage === 'OUTCOME_UNKNOWN') {
    const safeOpId = activeJob?.operationId || pendingOp?.operationId || '—';
    return (
      <KiaAccessibleModal
        isOpen
        onClose={onCloseToManual}
        titleId="kia-outcome-unknown-title"
        title={t('Chưa rõ kết quả xử lý AI')}
        testId="kia-outcome-unknown-modal"
        badge={
          <span className={`${KIA_BADGE_BASE} border border-[#FCD34D] bg-[#FFFBEB] text-[#92400E] dark:border-[#854D0E] dark:bg-[#3A2B15] dark:text-[#FDE68A]`}>
            {t('Cần đối chiếu')}
          </span>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-[#14213D] dark:text-[#F8FAFC]">
            {t('Không gửi yêu cầu mới. Cần kiểm tra tác vụ hiện tại.')}
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onCheckStatus}
              disabled={submitting}
              className={KIA_BTN_PRIMARY}
              data-testid="kia-outcome-check-btn"
            >
              {t('Kiểm tra kết quả')}
            </button>
            <button type="button" onClick={onCloseToManual} className={KIA_BTN_SECONDARY}>
              {t('Nhập thủ công')}
            </button>
          </div>

          <details className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] dark:border-[#334155] dark:bg-[#18263C]">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between px-4 py-2.5 text-sm font-medium text-[#14213D] dark:text-[#F8FAFC]">
              <span>{t('Chi tiết hỗ trợ')}</span>
              <KiaChevronDownIcon className="h-4 w-4" />
            </summary>
            <div className="border-t border-[#E2E8F0] px-4 py-3 text-xs text-[#64748B] dark:border-[#334155] dark:text-[#CBD5E1]">
              <p>
                {t('Mã tác vụ đang được giữ nguyên để đối chiếu. Không có nút thử lại nhà cung cấp ở trạng thái này.')}
              </p>
              <p className="mt-1 font-mono text-[11px]">{safeOpId}</p>
            </div>
          </details>
        </div>
      </KiaAccessibleModal>
    );
  }

  // UI-E01: No Suggestions
  if (workflowStage === 'NO_SUGGESTIONS') {
    const cov = activeJob?.result?.coverage;
    return (
      <KiaAccessibleModal
        isOpen
        onClose={onCloseToManual}
        titleId="kia-empty-title"
        title={t('Chưa có gợi ý phù hợp trong phạm vi đã chọn')}
        testId="kia-empty-modal"
        badge={
          <span className={`${KIA_BADGE_BASE} border border-[#E2E8F0] bg-[#EFF4FF] text-[#1F5CA9] dark:border-[#334155] dark:bg-[#243B5E] dark:text-[#93C5FD]`}>
            {cov ? t('{0} khối', [cov.consideredBlocks]) : t('0 gợi ý')}
          </span>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-col items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center dark:border-[#334155] dark:bg-[#18263C]">
            <KiaPlusIcon className="mb-2 h-5 w-5 text-[#64748B]" />
            <p className="text-sm text-[#64748B] dark:text-[#CBD5E1]">
              {t('Chưa có gợi ý phù hợp trong phạm vi đã chọn. Bạn vẫn có thể tiếp tục nhập thủ công.')}
            </p>
            <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
              {t('Hệ thống không tự tạo đoạn văn bản thay thế.')}
            </p>
          </div>
          <div>
            <button type="button" onClick={onCloseToManual} className={KIA_BTN_PRIMARY}>
              {t('Nhập thủ công')}
            </button>
          </div>
        </div>
      </KiaAccessibleModal>
    );
  }

  // UI-E03 / UI-F03: Expired / Consumed (strictly safe metadata only, no old excerpt)
  if (workflowStage === 'EXPIRED') {
    const receipt = jobView && isAiTombstoneView(jobView) ? jobView.receipt : null;
    return (
      <KiaAccessibleModal
        isOpen
        onClose={onCloseToManual}
        titleId="kia-expired-title"
        title={t('Phiên nhập đã hết hạn')}
        testId="kia-expired-modal"
        badge={
          <span className={`${KIA_BADGE_BASE} border border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C] dark:border-[#B91C1C] dark:bg-[#45242C] dark:text-[#FECACA]`}>
            {t('Hết hạn')}
          </span>
        }
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 dark:border-[#334155] dark:bg-[#18263C]">
            <p className="text-xs font-bold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
              {t('Tóm tắt kết quả (Chỉ đọc)')}
            </p>
            <p className="mt-1 text-sm text-[#14213D] dark:text-[#F8FAFC]">
              {t('Nội dung gợi ý không còn được hiển thị sau khi phiên hết hạn.')}
            </p>
            {receipt?.state && (
              <p className="mt-2 text-xs text-[#64748B] dark:text-[#CBD5E1]">
                {t('Trạng thái lịch sử:')} {receipt.state}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={onReuploadNewSession} className={KIA_BTN_PRIMARY}>
              {t('Tải lại tài liệu')}
            </button>
            <button type="button" disabled className={KIA_BTN_SECONDARY}>
              {t('Áp dụng')}
            </button>
          </div>

          <p className="text-xs text-[#64748B] dark:text-[#CBD5E1]">
            {t('Tải lại tài liệu sẽ tạo bản xem trước mới, không gia hạn thời hạn phiên cũ.')}
          </p>
        </div>
      </KiaAccessibleModal>
    );
  }

  // UI-D01 / UI-E03 / UI-F03: Stale Source Context
  if (workflowStage === 'STALE') {
    return (
      <KiaAccessibleModal
        isOpen
        onClose={onCloseToManual}
        titleId="kia-stale-title"
        title={t('Ngữ cảnh tài liệu đã cũ')}
        testId="kia-stale-modal"
        badge={
          <span className={`${KIA_BADGE_BASE} border border-[#FCD34D] bg-[#FFFBEB] text-[#92400E] dark:border-[#854D0E] dark:bg-[#3A2B15] dark:text-[#FDE68A]`}>
            {t('Cần đối chiếu')}
          </span>
        }
      >
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-3.5 text-sm text-[#92400E] dark:border-[#854D0E] dark:bg-[#3A2B15] dark:text-[#FDE68A]">
            <KiaAlertTriangleIcon className="mt-0.5 h-5 w-5 shrink-0" />
            <p>{t('Nội dung đã thay đổi. Hãy đối chiếu lại trước khi áp dụng.')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled className={KIA_BTN_SECONDARY}>
              {t('Áp dụng')}
            </button>
            <button type="button" onClick={onCompareSourceAgain} className={KIA_BTN_SECONDARY}>
              {t('Đối chiếu lại')}
            </button>
            <button type="button" onClick={onCloseToManual} className={KIA_BTN_PRIMARY}>
              {t('Nhập thủ công')}
            </button>
          </div>
        </div>
      </KiaAccessibleModal>
    );
  }

  // UI-E04: Permission / Session Auth State
  if (workflowStage === 'PERMISSION_DENIED') {
    const err = jobError || sourceMapError || capabilitiesError;
    const isSameActorAuthExpired = Boolean(err?.isAuthError);
    return (
      <KiaAccessibleModal
        isOpen
        onClose={onCloseToManual}
        titleId="kia-permission-title"
        title={t('Xác thực quyền truy cập phiên')}
        testId="kia-permission-modal"
        badge={
          <span
            className={`${KIA_BADGE_BASE} border ${
              isSameActorAuthExpired
                ? 'border-[#BFDBFE] bg-[#EFF4FF] text-[#1F5CA9] dark:border-[#334155] dark:bg-[#243B5E] dark:text-[#93C5FD]'
                : 'border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C] dark:border-[#B91C1C] dark:bg-[#45242C] dark:text-[#FECACA]'
            }`}
          >
            {isSameActorAuthExpired ? t('Cùng tài khoản') : t('Khác tài khoản')}
          </span>
        }
      >
        {isSameActorAuthExpired ? (
          <div className="space-y-4">
            <div className="space-y-3 rounded-xl border border-[#BFDBFE] bg-[#EFF4FF] p-4 dark:border-[#334155] dark:bg-[#20324F]">
              <p className="text-sm font-semibold text-[#1F5CA9] dark:text-[#93C5FD]">
                {t('Cùng người dùng hết phiên đăng nhập')}
              </p>
              <button type="button" onClick={onReauthSameActor} className={`${KIA_BTN_PRIMARY} w-full`}>
                {t('Đăng nhập lại để kiểm tra kết quả')}
              </button>
              <p className="text-xs text-[#64748B] dark:text-[#CBD5E1]">
                {t('Không tạo tác vụ AI mới sau khi đăng nhập lại.')}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#FCA5A5] bg-[#FEE2E2]/60 p-4 text-sm text-[#B91C1C] dark:border-[#B91C1C] dark:bg-[#45242C] dark:text-[#FECACA]">
              <p className="font-semibold">{t('Không thể mở phiên nhập này')}</p>
              <p className="mt-1 text-xs">
                {t('Phiên thuộc về tài khoản khác hoặc quyền đã thay đổi. Nội dung trích xuất được ẩn hoàn toàn để bảo mật.')}
              </p>
            </div>
            <button type="button" onClick={onCloseToManual} className={KIA_BTN_SECONDARY}>
              {t('Quay lại')}
            </button>
          </div>
        )}
      </KiaAccessibleModal>
    );
  }

  // UI-E02: Provider / Readiness / Job Failure State
  const effectiveErr = jobError || sourceMapError || capabilitiesError;
  const safeReason = activeJob?.safeReason || effectiveErr?.code || 'ai_provider_unavailable';
  const isService503 = effectiveErr?.status === 503 || safeReason === 'ai_provider_unavailable' || safeReason === 'ai_disabled';

  return (
    <KiaAccessibleModal
      isOpen
      onClose={onCloseToManual}
      titleId="kia-provider-error-title"
      title={t('Lỗi từ nhà cung cấp AI')}
      testId="kia-provider-error-modal"
      badge={
        <span className={`${KIA_BADGE_BASE} border border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C] dark:border-[#B91C1C] dark:bg-[#45242C] dark:text-[#FECACA]`}>
          {t('Cảnh báo dịch vụ')}
        </span>
      }
      footer={
        <>
          {isService503 && (
            <button type="button" onClick={onCheckAvailability} className={KIA_BTN_SECONDARY}>
              {t('Kiểm tra tính khả dụng')}
            </button>
          )}
          <button type="button" onClick={onCloseToManual} className={KIA_BTN_PRIMARY}>
            {t('Nhập thủ công')}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm ${
            safeReason === 'provider_rate_limited' || effectiveErr?.status === 429
              ? 'border-[#FCD34D] bg-[#FFFBEB] text-[#92400E] dark:border-[#854D0E] dark:bg-[#3A2B15] dark:text-[#FDE68A]'
              : 'border-[#FCA5A5] bg-[#FEE2E2]/50 text-[#B91C1C] dark:border-[#B91C1C] dark:bg-[#45242C] dark:text-[#FECACA]'
          }`}
        >
          <span className="font-medium">
            {effectiveErr?.message ||
              (safeReason === 'invalid_output'
                ? t('Đầu ra không hợp lệ (Invalid output)')
                : safeReason === 'job_deadline'
                ? t('Hết lượt thử lại (Exhausted attempt budget)')
                : safeReason === 'provider_rate_limited'
                ? t('Giới hạn tần suất (Rate-limit)')
                : t('Dịch vụ không khả dụng (503)'))}
          </span>
          <span className="shrink-0 text-xs font-semibold">
            {isService503 ? t('Kiểm tra tính khả dụng') : t('Dừng tự động')}
          </span>
        </div>

        <p className="text-xs text-[#64748B] dark:text-[#CBD5E1]">
          {t('Biểu mẫu nhập thủ công vẫn được giữ nguyên.')}
        </p>

        <details className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] dark:border-[#334155] dark:bg-[#18263C]">
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between px-4 py-2.5 text-xs font-semibold text-[#14213D] dark:text-[#F8FAFC]">
            <span>{t('Chi tiết hỗ trợ')}</span>
            <KiaChevronDownIcon className="h-4 w-4" />
          </summary>
          <div className="border-t border-[#E2E8F0] px-4 py-3 text-xs text-[#64748B] dark:border-[#334155] dark:text-[#CBD5E1]">
            <p>{t('Dữ liệu trả về không đúng cấu trúc, đã ẩn lỗi kỹ thuật thô.')}</p>
            <p className="mt-1 font-mono text-[11px]">code: {safeReason}</p>
          </div>
        </details>
      </div>
    </KiaAccessibleModal>
  );
}
