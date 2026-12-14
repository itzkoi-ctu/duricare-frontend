import { useEffect, useState } from 'react';
import { getLocale, t } from '../../../i18n';
import type {
  CapabilitiesView,
  CareApiErrorInfo,
  CareLedgerSummary,
  CareRuleSummary,
  CareTaskKind,
  CycleRow,
  OperationReceipt,
  ProfileRevisionRow,
} from '../../../types/carePlan';
import {
  CARE_AI_ACTIVE_STATES,
  type CareAiActiveMutation,
  type CareAiEvidenceEntry,
  type CareAiView,
} from '../../../types/careAiProposal';
import {
  formatDecimalDisplay,
  formatInstantHoChiMinh,
  formatIsoDateDisplay,
} from '../../../utils/carePlanDecimal';
import {
  checkProposalExpiry,
  evaluateProspectiveBudgetForProposal,
  getRemainingProposalTtlMs,
} from '../../../utils/prospectiveBudget';
import { CareBadge, CareModalDialog, CareNoticeBanner } from '../CareCommon';
import { CareProspectiveBudgetSection } from '../CareProspectiveBudgetSection';
import {
  CareAiEvidenceModal,
  CareAiInputAndEvidenceTabs,
  CareAiStepRibbon,
  CareAiTechnicalDisclosure,
} from './CareAiCommon';

type ModalState = 'cancel-confirm' | 'adopt-confirm' | null;

export function CareAiProposalReviewPanel({
  proposal,
  actorId = null,
  profile = null,
  cycle = null,
  capabilities,
  ledger,
  rules,
  historicalReceipt,
  requestedKinds = null,
  isLoadingProposal = false,
  isReadError = false,
  isSubmitting = false,
  activeMutation = null,
  aiError,
  initialReviewChecked = false,
  initialLedgerUnknown = false,
  initialModal = null,
  initialSelectedEvidenceIndex = null,
  initialCancelRacedAdopted = false,
  canPrepareNewRequest = true,
  isFixture = false,
  onConfirmAdopt,
  onConfirmCancel,
  onRetryProposalRead,
  onOpenAdoptedDraft,
  onViewExecutions,
  onBackToRequest,
  onPrepareNewRequest,
  onSwitchInspectionOnly,
  onGoCycleReconcile,
  onGoManualPlan,
  onBackToCalendar,
}: {
  proposal: CareAiView;
  actorId?: number | string | null;
  profile?: ProfileRevisionRow | null;
  cycle?: CycleRow | null;
  capabilities: CapabilitiesView | null;
  ledger: CareLedgerSummary | null;
  rules: CareRuleSummary[];
  historicalReceipt?: OperationReceipt | null;
  requestedKinds?: CareTaskKind[] | null;
  isLoadingProposal?: boolean;
  isReadError?: boolean;
  isSubmitting?: boolean;
  activeMutation?: CareAiActiveMutation | null;
  aiError: CareApiErrorInfo | null;
  initialReviewChecked?: boolean;
  initialLedgerUnknown?: boolean;
  initialModal?: ModalState | 'adopting';
  initialSelectedEvidenceIndex?: number | null;
  initialCancelRacedAdopted?: boolean;
  canPrepareNewRequest?: boolean;
  isFixture?: boolean;
  onConfirmAdopt: () => Promise<{ ok: boolean }>;
  onConfirmCancel: () => Promise<{ ok: boolean; view?: CareAiView }>;
  onRetryProposalRead?: () => void;
  onOpenAdoptedDraft: () => void;
  onViewExecutions?: () => void;
  onBackToRequest: () => void;
  onPrepareNewRequest: () => void;
  onSwitchInspectionOnly?: () => void;
  onGoCycleReconcile: () => void;
  onGoManualPlan: () => void;
  onBackToCalendar: () => void;
}) {
  const locale = getLocale();
  const [reviewedChecked, setReviewedChecked] = useState(
    initialReviewChecked || initialModal === 'adopt-confirm'
  );
  const [activeModal, setActiveModal] = useState<ModalState>(
    initialModal === 'cancel-confirm' || initialModal === 'adopt-confirm'
      ? initialModal
      : null
  );
  const [adoptConsentChecked, setAdoptConsentChecked] = useState(false);
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());
  const [selectedEvidence, setSelectedEvidence] = useState<{
    entry: CareAiEvidenceEntry;
    index: number;
  } | null>(() => {
    if (
      initialSelectedEvidenceIndex !== null &&
      proposal.result?.evidence[initialSelectedEvidenceIndex]
    ) {
      return {
        entry: proposal.result.evidence[initialSelectedEvidenceIndex],
        index: initialSelectedEvidenceIndex,
      };
    }
    return null;
  });

  const normalizedProposalId = proposal.proposalId.toLowerCase();
  const isSameProposalMutation =
    activeMutation?.proposalId?.toLowerCase() === normalizedProposalId;
  const isAdoptingThisProposal =
    initialModal === 'adopting' ||
    (activeMutation?.kind === 'ADOPT_AI_PROPOSAL' && isSameProposalMutation);
  const isCancellingThisProposal =
    activeMutation?.kind === 'AI_CANCEL' && isSameProposalMutation;
  const isBusyOtherOperation = Boolean(isSubmitting && !isSameProposalMutation);
  const busyOtherNote =
    activeMutation?.kind === 'AI_ADMIT'
      ? t('Đang gửi một yêu cầu tạo đề xuất AI khác; tạm khóa thao tác mới trong lúc chờ phản hồi.')
      : t('Đang có thao tác AI khác đang gửi; tạm khóa thao tác mới trong lúc chờ phản hồi.');

  useEffect(() => {
    if (proposal.state !== 'VALIDATED_DRAFT') return;
    const remainingMs = getRemainingProposalTtlMs(proposal.expiresAt, nowTickMs);
    if (remainingMs === null || remainingMs <= 0) return;
    const delayMs = Math.min(remainingMs, 2147483647);
    const timer = window.setTimeout(() => {
      setNowTickMs(Date.now());
    }, delayMs);
    return () => {
      window.clearTimeout(timer);
    };
  }, [proposal.proposalId, proposal.state, proposal.expiresAt, nowTickMs]);

  const effectiveNowMs = Math.max(nowTickMs, Date.now());

  // 1. Active in-progress phases (ACCEPTED / CAPTURING / GENERATING / VALIDATING) — AI-UI03
  if (CARE_AI_ACTIVE_STATES.has(proposal.state)) {
    const phases: Array<{ key: CareAiView['state']; label: string }> = [
      { key: 'ACCEPTED', label: t('Đã tiếp nhận yêu cầu') },
      { key: 'CAPTURING', label: t('Đang chụp dữ liệu và truy xuất nguồn') },
      { key: 'GENERATING', label: t('AI đang lập đề xuất') },
      { key: 'VALIDATING', label: t('Hệ thống đang kiểm tra liều và ngày') },
    ];
    const currentIndex = phases.findIndex((p) => p.key === proposal.state);

    return (
      <div className="space-y-4">
        <CareAiStepRibbon currentStep={2} />

        <section className="rounded-2xl border border-border bg-surface p-6 max-w-3xl mx-auto space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-bold text-text">{t('Đang xử lý yêu cầu')}</h2>
            <CareBadge tone="info">{t('Chưa có lịch mới')}</CareBadge>
          </div>

          <p className="text-sm text-text-secondary">
            {t('Bạn có thể rời màn hình và quay lại đọc trạng thái. Không cần gửi lại yêu cầu.')}
          </p>

          <ol className="divide-y divide-border border-y border-border">
            {phases.map((phase, idx) => {
              const isCurrent = idx === currentIndex;
              const isDone = idx < currentIndex;
              return (
                <li
                  key={phase.key}
                  className={`py-3.5 flex items-center gap-3 ${
                    isCurrent ? 'text-brand-primary font-semibold' : 'text-text'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-7 h-7 rounded-md border flex items-center justify-center text-xs shrink-0 ${
                      isCurrent
                        ? 'border-brand-primary bg-[#eff4ff] dark:bg-[#172c49] text-brand-primary'
                        : isDone
                        ? 'border-status-success-border bg-status-success-bg text-status-success'
                        : 'border-border bg-bg text-text-secondary'
                    }`}
                  >
                    {isDone ? '✓' : idx + 1}
                  </span>
                  <span className="text-sm">
                    {phase.label}
                    {idx > currentIndex && (
                      <span className="text-xs text-text-secondary font-normal ml-1.5">
                        · {t('Chưa bắt đầu')}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>

          <div className="space-y-1 text-xs text-text-secondary">
            <p>
              {t('Không hiển thị phần trăm tiến độ giả. Thời hạn đề xuất sẽ có sau khi chụp ngữ cảnh.')}
            </p>
            {proposal.capturedAt && (
              <p>
                {t('Đã chụp dữ liệu lúc')}: {formatInstantHoChiMinh(proposal.capturedAt)}
              </p>
            )}
            {proposal.expiresAt && (
              <p>
                {t('Hiệu lực tới')}: {formatInstantHoChiMinh(proposal.expiresAt)}
              </p>
            )}
          </div>

          <CareAiTechnicalDisclosure
            proposalId={proposal.proposalId}
            contextHash={proposal.contextHash}
            isFixture={isFixture}
          />

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={onBackToCalendar}
              className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
            >
              {t('Về lịch chăm sóc')}
            </button>
            <button
              type="button"
              disabled={isSubmitting || isLoadingProposal}
              onClick={() => setActiveModal('cancel-confirm')}
              className="min-h-[44px] px-4 rounded-lg border border-status-error-border text-status-error hover:bg-status-error-bg text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              {isCancellingThisProposal ? t('Đang hủy đề xuất…') : t('Hủy đề xuất')}
            </button>
          </div>
          {isBusyOtherOperation && (
            <p className="text-xs font-medium text-text-secondary" role="status">
              {busyOtherNote}
            </p>
          )}
        </section>

        <CareModalDialog
          open={activeModal === 'cancel-confirm'}
          title={t('Hủy đề xuất này?')}
          onClose={() => setActiveModal(null)}
        >
          <div className="space-y-4 text-sm text-text-secondary">
            <p>
              {t(
                'Hệ thống sẽ yêu cầu hủy. Kết quả trả về trễ không được dùng để tạo bản nháp. Lượt dịch vụ đã bắt đầu có thể vẫn bị tính.'
              )}
            </p>
            <p>{t('Hủy đề xuất không hủy công việc đã kích hoạt trước đó.')}</p>
            <div className="flex flex-wrap justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
              >
                {t('Xem lại')}
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={async () => {
                  setActiveModal(null);
                  await onConfirmCancel();
                }}
                className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                {t('Xác nhận hủy đề xuất')}
              </button>
            </div>
          </div>
        </CareModalDialog>
      </div>
    );
  }

  // 2. Adopting in-flight screen — AI-UI09 (strictly scoped to adopting THIS proposal)
  if (initialModal === 'adopting' || (isAdoptingThisProposal && proposal.state === 'VALIDATED_DRAFT')) {
    return (
      <div className="space-y-4">
        <CareAiStepRibbon currentStep={3} />
        <section className="rounded-2xl border border-border bg-surface p-6 max-w-3xl mx-auto space-y-4">
          <h2 className="text-xl font-bold text-text">{t('Đang tạo bản nháp')}</h2>
          <p className="text-sm text-text-secondary">
            {t('Giữ nguyên thao tác đang gửi. Chưa kích hoạt lịch.')}
          </p>
          <button
            type="button"
            disabled
            className="min-h-[44px] px-5 rounded-lg bg-brand-primary text-white text-sm font-semibold opacity-60 cursor-not-allowed"
          >
            {t('Đang xử lý…')}
          </button>
          <CareAiTechnicalDisclosure
            proposalId={proposal.proposalId}
            contextHash={proposal.contextHash}
            resultHash={proposal.resultHash}
            isFixture={isFixture}
          />
        </section>
      </div>
    );
  }

  // 3. ADOPTED state (including when cancel raced adoption!) — AI-UI09 / FEAI14 / FEAI15
  if (proposal.state === 'ADOPTED') {
    const planIdFromReceipt =
      typeof historicalReceipt?.result?.planId === 'string'
        ? historicalReceipt.result.planId
        : null;
    return (
      <div className="space-y-4">
        <CareAiStepRibbon
          receiptStep={3}
          stepNote={t(
            'Bước 3 đã hoàn tất trong biên nhận tiếp nhận; trạng thái hiện tại của kế hoạch phụ thuộc kết quả đọc mới nhất từ máy chủ.'
          )}
        />
        {initialCancelRacedAdopted && (
          <CareNoticeBanner
            tone="warning"
            role="status"
            icon="info"
            title={t('Đề xuất đã được tiếp nhận trước khi lệnh hủy có hiệu lực')}
            description={t(
              'Kế hoạch từ lần tiếp nhận này đã tồn tại trên hệ thống; hủy đề xuất không tự hủy hoặc xóa kế hoạch đó.'
            )}
          />
        )}
        <section
          data-testid="care-ai-adopted-receipt-card"
          className="rounded-2xl border border-border bg-surface p-6 max-w-3xl mx-auto space-y-4"
        >
          <div className="w-11 h-11 rounded-xl border border-status-success-border bg-status-success-bg text-status-success flex items-center justify-center">
            <span aria-hidden="true" className="material-symbols-outlined text-[24px]">
              check
            </span>
          </div>
          <CareBadge tone="info">{t('Đã tiếp nhận đề xuất')}</CareBadge>
          <h2 className="text-xl font-bold text-text">
            {t('Đề xuất đã được tiếp nhận vào kế hoạch')}
          </h2>
          <p className="text-sm text-text-secondary">
            {t(
              'Đây là biên nhận của bước tiếp nhận. Kế hoạch có thể đã được kích hoạt, thay thế hoặc hủy sau đó. Mở kế hoạch để xem trạng thái hiện tại.'
            )}
          </p>
          <CareAiTechnicalDisclosure
            proposalId={proposal.proposalId}
            operationId={proposal.adoptionOperationId ?? historicalReceipt?.operationId}
            planId={planIdFromReceipt}
            contextHash={proposal.contextHash}
            resultHash={proposal.resultHash}
            isFixture={isFixture}
          />
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              data-testid="btn-open-adopted-plan"
              onClick={onOpenAdoptedDraft}
              className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold cursor-pointer"
            >
              {t('Mở kế hoạch và trạng thái hiện tại')}
            </button>
            {canPrepareNewRequest && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onPrepareNewRequest}
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text disabled:opacity-50 cursor-pointer"
              >
                {t('Chuẩn bị yêu cầu mới')}
              </button>
            )}
            <button
              type="button"
              onClick={onBackToCalendar}
              className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
            >
              {t('Về lịch chăm sóc')}
            </button>
          </div>
        </section>
      </div>
    );
  }

  // 4. Error / Blocked / Terminal non-adoptable states — AI-UI06, AI-UI08 CANCELLED, AI-UI12 EXPIRED
  const isStaleConflict = aiError?.code === 'CCPA_STALE_CONTEXT';
  const isQuotaError = aiError?.code === 'CCPA_BUDGET_EXHAUSTED';
  if (
    isStaleConflict ||
    isQuotaError ||
    proposal.state !== 'VALIDATED_DRAFT'
  ) {
    type ErrorConfig = {
      title: string;
      body: string;
      tone: 'warning' | 'danger' | 'neutral';
      code: string;
      ctaLabel: string;
      onCta: () => void;
    };

    const missingInputsList =
      proposal.result?.missingInputs?.length
        ? proposal.result.missingInputs
        : proposal.result?.candidate?.missingInputs ?? [];

    const hasDoseMissingInputs = missingInputsList.some((item) =>
      /NPK|CALIBRAT|ENVELOPE|DOSE|NUTRIENT|LEDGER|SOIL/i.test(item)
    );
    const explicitlyNonFertilize = Boolean(
      requestedKinds && requestedKinds.length > 0 && !requestedKinds.includes('FERTILIZE')
    );
    const explicitlyFertilize = Boolean(
      requestedKinds?.includes('FERTILIZE') ||
        proposal.result?.normalizedDraft?.numeric === true ||
        hasDoseMissingInputs
    );

    const isServiceFailure =
      proposal.safeErrorCode === 'CCPA_SCHEMA_NOT_READY' &&
      proposal.state !== 'EXPIRED' &&
      proposal.state !== 'CANCELLED';

    const cfg: ErrorConfig = (() => {
      if (isStaleConflict) {
        return {
          title: t('Dữ liệu đã thay đổi so với đề xuất'),
          body: t(
            'Hồ sơ, lịch sử, ngân sách, thời tiết hoặc nguồn đã thay đổi. Đã khóa tạo bản nháp. Tải trạng thái mới trước khi quyết định.'
          ),
          tone: 'warning',
          code: 'CCPA_STALE_CONTEXT',
          ctaLabel: t('Tải dữ liệu hiện tại'),
          onCta: onPrepareNewRequest,
        };
      }
      if (isQuotaError) {
        return {
          title: t('Chưa thể tạo thêm đề xuất mới'),
          body: t(
            'Đã đạt giới hạn lượt hoặc đang có yêu cầu xử lý. Bạn vẫn đọc lại được đề xuất đã có. Số lượt còn lại chưa được API cung cấp.'
          ),
          tone: 'warning',
          code: aiError?.code ?? 'CCPA_BUDGET_EXHAUSTED',
          ctaLabel: t('Về lịch chăm sóc'),
          onCta: onBackToCalendar,
        };
      }
      if (isServiceFailure) {
        return {
          title: t('Chưa thể hoàn tất kiểm tra đề xuất'),
          body: t('Dịch vụ gặp sự cố khi kiểm tra hoặc lưu đề xuất. Chưa tạo lịch mới.'),
          tone: 'warning',
          code: 'CCPA_SCHEMA_NOT_READY',
          ctaLabel: t('Xem lại yêu cầu'),
          onCta: onBackToRequest,
        };
      }
      switch (proposal.state) {
        case 'NEEDS_INPUT':
          if (proposal.safeErrorCode === 'CCPA_WINDOW_OUTSIDE_CYCLE') {
            return {
              title: t('Khoảng ngày yêu cầu nằm ngoài chu kỳ chăm sóc'),
              body: t(
                'Khoảng ngày đã gửi không khớp với chu kỳ chăm sóc (ngày kết thúc chu kỳ là mốc loại trừ). Vui lòng chỉnh lại Từ ngày / Đến ngày trước khi gửi lại.'
              ),
              tone: 'warning',
              code: 'CCPA_WINDOW_OUTSIDE_CYCLE',
              ctaLabel: t('Chỉnh sửa ngày yêu cầu'),
              onCta: onBackToRequest,
            };
          }
          if (explicitlyNonFertilize || !explicitlyFertilize) {
            return {
              title: t('Chưa đủ dữ liệu nền hoặc điều kiện hợp lệ để lập đề xuất'),
              body: t(
                'Hệ thống chưa ghi nhận đủ dữ liệu đầu vào hoặc ngữ cảnh cần thiết cho yêu cầu hiện tại (hồ sơ khu vực, chu kỳ đối soát, khoảng ngày hoặc thông tin nền). Chưa tạo bản nháp mới.'
              ),
              tone: 'warning',
              code: proposal.safeErrorCode ?? 'CCPA_NEEDS_INPUT',
              ctaLabel: t('Xem lại yêu cầu'),
              onCta: onBackToRequest,
            };
          }
          return {
            title: t('Chưa đủ dữ liệu để đề xuất liều'),
            body: t(
              'Khung áp dụng yêu cầu kết quả đo đã xác minh phương pháp/hiệu chuẩn hoặc dữ liệu nền đầy đủ. Dữ liệu hiện có chưa đáp ứng.'
            ),
            tone: 'warning',
            code: proposal.safeErrorCode ?? 'CCPA_NEEDS_INPUT',
            ctaLabel: t('Xem dữ liệu cần bổ sung'),
            onCta: onBackToRequest,
          };
        case 'BLOCKED_RULE':
          return {
            title: t('Chưa có khung liều được thẩm định phù hợp'),
            body: t(
              'Chưa tạo đề xuất liều lượng. Bạn có thể yêu cầu riêng công việc kiểm tra hoặc tiếp tục lập lịch thủ công.'
            ),
            tone: 'warning',
            code: proposal.safeErrorCode ?? 'CCPA_NO_APPROVED_ENVELOPE',
            ctaLabel: t('Điều chỉnh loại công việc'),
            onCta: onBackToRequest,
          };
        case 'BLOCKED_EVIDENCE':
          return {
            title: t('Chưa xác minh được nguồn tri thức'),
            body: t(
              'Nguồn truy xuất không còn hợp lệ hoặc chưa xác minh được. Không dùng nguồn thiếu xuất xứ để tạo liều bón.'
            ),
            tone: 'warning',
            code: proposal.safeErrorCode ?? 'CCPA_EVIDENCE_UNAVAILABLE',
            ctaLabel: t('Về lịch chăm sóc'),
            onCta: onBackToCalendar,
          };
        case 'INVALID_OUTPUT':
          return {
            title: t('Đầu ra AI không đúng cấu trúc'),
            body: t(
              'Lượt này không có bản nháp hợp lệ. Hệ thống không tự sửa bằng lượt gọi AI khác.'
            ),
            tone: 'danger',
            code: proposal.safeErrorCode ?? 'CCPA_INVALID_OUTPUT',
            ctaLabel: t('Về lịch chăm sóc'),
            onCta: onBackToCalendar,
          };
        case 'PROVIDER_FAILED':
          return {
            title: t('Dịch vụ mô hình AI tạm thời không phản hồi'),
            body: t(
              'Kết nối tới nhà cung cấp mô hình AI thất bại hoặc quá thời gian xử lý. Không tự động gọi lại; bạn có thể lập lịch thủ công hoặc tạo yêu cầu mới sau.'
            ),
            tone: 'warning',
            code: proposal.safeErrorCode ?? 'CCPA_PROVIDER_FAILED',
            ctaLabel: t('Tiếp tục lập lịch thủ công'),
            onCta: onGoManualPlan,
          };
        case 'VALIDATION_FAILED':
          return {
            title: t('Đề xuất chưa đạt giới hạn kiểm tra'),
            body: t(
              'Đề xuất không đạt kiểm tra liều lượng, ngày thực hiện, khoảng cách tối thiểu hoặc ngân sách toàn khu. Đây không phải đề xuất có thể tiếp nhận.'
            ),
            tone: 'danger',
            code: proposal.safeErrorCode ?? 'CCPA_VALIDATION_FAILED',
            ctaLabel: t('Xem lại yêu cầu'),
            onCta: onBackToRequest,
          };
        case 'EXPIRED':
          return {
            title: t('Đề xuất đã hết hạn'),
            body: t(
              'Không thể tiếp nhận kết quả cũ. Xem lại dữ liệu hiện tại rồi chủ động gửi một yêu cầu mới nếu cần.'
            ),
            tone: 'warning',
            code: proposal.safeErrorCode ?? 'CCPA_EXPIRED',
            ctaLabel: t('Chuẩn bị yêu cầu mới'),
            onCta: onPrepareNewRequest,
          };
        case 'CANCELLED':
          return {
            title: t('Đề xuất đã hủy'),
            body: t(
              'Kết quả trả về trễ không được tiếp nhận. Hủy đề xuất không tự hủy một bản nháp hoặc lịch đã được tạo trước đó.'
            ),
            tone: 'neutral',
            code: proposal.safeErrorCode ?? 'CANCELLED',
            ctaLabel: t('Về lịch chăm sóc'),
            onCta: onBackToCalendar,
          };
        default:
          return {
            title: t('Lượt AI chưa rõ kết quả'),
            body: t(
              'Hệ thống đã ghi nhận lượt gọi nhưng không xác nhận được kết quả. Không tự chạy lại. Kiểm tra lịch sử hoặc quay về lịch chăm sóc.'
            ),
            tone: 'warning',
            code: proposal.safeErrorCode ?? 'CCPA_PROVIDER_UNKNOWN',
            ctaLabel: t('Về lịch chăm sóc'),
            onCta: onBackToCalendar,
          };
      }
    })();

    return (
      <div className="space-y-4">
        <CareAiStepRibbon currentStep={2} />
        <section className="rounded-2xl border border-border bg-surface p-6 max-w-3xl mx-auto space-y-4">
          <CareBadge tone={cfg.tone === 'danger' ? 'error' : cfg.tone === 'warning' ? 'warning' : 'neutral'}>
            {t('Chưa tạo lịch mới')}
          </CareBadge>
          <h2 className="text-xl font-bold text-text">{cfg.title}</h2>
          <p className="text-sm text-text-secondary">{cfg.body}</p>

          {!isServiceFailure && missingInputsList.length > 0 && (
            <div className="rounded-xl border border-border bg-bg/40 p-3.5 space-y-1.5">
              <p className="text-xs font-bold text-text">{t('Dữ liệu hệ thống ghi nhận còn thiếu:')}</p>
              <ul className="list-disc pl-5 text-xs text-text-secondary space-y-1">
                {missingInputsList.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          <details className="rounded-xl border border-border bg-bg/60 dark:bg-bg/30 px-4 py-2.5 text-xs">
            <summary className="cursor-pointer font-semibold text-text select-none min-h-[40px] flex items-center justify-between gap-2 list-none">
              <span>{t('Chi tiết hỗ trợ')}</span>
              <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-text-secondary">
                expand_more
              </span>
            </summary>
            <div className="mt-2 pt-2 border-t border-border/70 font-mono text-[11px] text-text-secondary space-y-1">
              <p>{cfg.code}</p>
              <p className="font-sans">
                {t('Không hiển thị lỗi SQL, nội dung thô của nhà cung cấp hoặc thông tin bí mật.')}
              </p>
            </div>
          </details>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={cfg.onCta}
              className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold cursor-pointer"
            >
              {cfg.ctaLabel}
            </button>
            {proposal.state === 'BLOCKED_RULE' && onSwitchInspectionOnly && (
              <button
                type="button"
                onClick={onSwitchInspectionOnly}
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
              >
                {t('Chỉ yêu cầu kiểm tra')}
              </button>
            )}
            {isServiceFailure && (
              <button
                type="button"
                onClick={onBackToCalendar}
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
              >
                {t('Về lịch chăm sóc')}
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }

  // 5. VALIDATED_DRAFT review screen — AI-UI04 (+ AI-UI05, AI-UI12 OFF existing, AI-UI13 ledger unknown)
  const result = proposal.result;
  const draft = result?.normalizedDraft ?? null;
  const candidate = result?.candidate ?? null;
  const isRedacted = Boolean(!result || result.redacted);
  const aiDisabled = Boolean(capabilities?.aiProposal && !capabilities.aiProposal.enabled);

  const effectiveProfile = profile ?? null;
  const effectiveCycle = cycle ?? null;
  const _unusedLedger = ledger;
  void _unusedLedger;
  const isNumeric = Boolean(draft?.numeric);

  const rawBudgetEval = evaluateProspectiveBudgetForProposal({
    proposal,
    actorId,
    farmId: proposal.farmId,
    zoneId: proposal.zoneId,
    profile: effectiveProfile,
    cycle: effectiveCycle,
    readError: isReadError,
    nowMs: effectiveNowMs,
  });

  const budgetEval =
    initialLedgerUnknown && rawBudgetEval.isNumeric
      ? {
          ...rawBudgetEval,
          gateMode: 'blocked' as const,
          canProceed: false,
          canRetryRead: false,
          reason: 'CPB_LEDGER_INCOMPLETE' as const,
          title: 'Chưa đủ tổng dinh dưỡng chu kỳ đầy đủ từ máy chủ',
          description:
            'Chu kỳ cần đối soát hoặc dữ liệu vượt giới hạn đọc an toàn. Không cộng tổng theo một trang lịch và không thay dữ liệu thiếu bằng 0.',
          preview: null,
        }
      : rawBudgetEval;

  const expiryStatus = checkProposalExpiry(proposal.expiresAt, effectiveNowMs);
  const expiredGateBlocked = Boolean(
    isNumeric ? expiryStatus.expired : expiryStatus.valid && expiryStatus.expired
  );
  const budgetBlocked = isNumeric && !budgetEval.canProceed;
  const adoptGateBlocked = budgetBlocked || expiredGateBlocked;

  const matchedRule = (() => {
    const revId = draft?.tasks.find((item) => item.ruleRevisionId)?.ruleRevisionId;
    return revId ? rules.find((r) => r.ruleRevisionId === revId) ?? null : null;
  })();

  const canAdopt = Boolean(
    !isRedacted &&
      draft &&
      reviewedChecked &&
      !isLoadingProposal &&
      !adoptGateBlocked &&
      !isSubmitting
  );

  return (
    <div className="space-y-4">
      <CareAiStepRibbon currentStep={2} />

      {aiDisabled && (
        <CareNoticeBanner
          tone="warning"
          icon="info"
          title={t('Đang tắt tạo đề xuất mới')}
          description={t(
            'Đề xuất này còn hạn. Bạn vẫn có thể đọc và tạo bản nháp nếu kiểm tra hiện tại đạt yêu cầu.'
          )}
        />
      )}

      {adoptGateBlocked ? (
        <CareNoticeBanner
          tone={budgetEval.gateMode === 'blocked' || expiredGateBlocked ? 'warning' : 'error'}
          role="alert"
          icon={budgetEval.gateMode === 'blocked' || expiredGateBlocked ? 'block' : 'warning'}
          title={t(budgetEval.title)}
          description={t(budgetEval.description)}
        >
          <div className="flex flex-wrap gap-2 mt-1">
            {budgetEval.canRetryRead && onRetryProposalRead && !isLoadingProposal && (
              <button
                type="button"
                onClick={onRetryProposalRead}
                className="min-h-[44px] px-4 rounded-lg bg-brand-primary text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                {t('Thử đọc lại ngân sách dự kiến')}
              </button>
            )}
            {expiredGateBlocked && canPrepareNewRequest && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onPrepareNewRequest}
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface text-text text-xs sm:text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                {t('Chuẩn bị yêu cầu mới')}
              </button>
            )}
            {(budgetEval.reason === 'CPB_HISTORY_UNRECONCILED' ||
              budgetEval.reason === 'CPB_LEDGER_INCOMPLETE') && (
              <button
                type="button"
                onClick={onGoCycleReconcile}
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface text-text text-xs sm:text-sm font-semibold cursor-pointer"
              >
                {t('Đối soát chu kỳ')}
              </button>
            )}
          </div>
        </CareNoticeBanner>
      ) : (
        <CareNoticeBanner
          tone="info"
          icon="fact_check"
          title={t('Đã kiểm tra giới hạn, cần bạn rà soát')}
          description={t(
            'Hệ thống chưa đánh giá chất lượng diễn giải của AI. Chưa tạo công việc hoặc bật nhắc lịch.'
          )}
        />
      )}

      {aiError && (
        <CareNoticeBanner
          tone="error"
          role="alert"
          icon="error"
          title={t('Không thể tạo bản nháp từ đề xuất')}
          description={aiError.message}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <CareBadge tone="info">{t('Đề xuất AI')}</CareBadge>
          <CareBadge tone="warning">{t('Cần người dùng rà soát')}</CareBadge>
          {result?.checks?.structural === 'PASS' && (
            <CareBadge tone="neutral">{t('Khớp cấu trúc · Chưa đánh giá học thuật')}</CareBadge>
          )}
        </div>
        <div className="text-xs text-text-secondary">
          {proposal.expiresAt && (
            <span>
              {t('Hết hạn lúc')} <b>{formatInstantHoChiMinh(proposal.expiresAt)}</b>
            </span>
          )}
          {proposal.capturedAt && (
            <span className="ml-2">
              · {t('Nguồn được chụp lúc')} {formatInstantHoChiMinh(proposal.capturedAt)}
            </span>
          )}
        </div>
      </div>

      {isRedacted || !draft || !result ? (
        <section className="rounded-2xl border border-border bg-surface p-6 space-y-4">
          <CareBadge tone="neutral">{t('Nội dung chi tiết đã được rút gọn / hết lưu giữ')}</CareBadge>
          <h2 className="text-lg font-bold text-text">
            {t('Nội dung đề xuất gốc không còn khả dụng để xem lại')}
          </h2>
          <p className="text-sm text-text-secondary">
            {t(
              'Hệ thống chỉ giữ lại mã định danh và dấu kiểm chứng bảo mật; không hiển thị đoạn nguồn hoặc văn bản lưu tạm trái phép.'
            )}
          </p>
          <CareAiTechnicalDisclosure
            proposalId={proposal.proposalId}
            contextHash={proposal.contextHash}
            resultHash={proposal.resultHash}
            isFixture={isFixture}
          />
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.46fr)_minmax(0,1fr)] gap-5 items-start">
          <div className="space-y-4">
            <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base sm:text-lg font-bold text-text">
                  {t('Công việc đề xuất')} ({draft.tasks.length})
                </h2>
                <CareBadge tone="info">{t('Chưa vào lịch')}</CareBadge>
              </div>

              <div className="divide-y divide-border">
                {draft.tasks.map((task) => {
                  const candidateTask =
                    candidate?.tasks.find((c) => c.localId === task.localId) ?? null;
                  const firstProduct = task.products?.[0] ?? null;
                  return (
                    <article key={task.localId} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-block px-2.5 py-1 rounded-md text-xs font-semibold bg-[#eff4ff] dark:bg-[#172c49] text-brand-primary">
                          {formatIsoDateDisplay(task.scheduledDate)}
                        </span>
                        <CareBadge tone={task.kind === 'FERTILIZE' ? 'warning' : 'neutral'}>
                          {task.kind === 'FERTILIZE'
                            ? t('Bón phân · Đọc chỉ số máy chủ')
                            : task.kind === 'IRRIGATION_CHECK'
                            ? t('Kiểm tra tưới')
                            : task.kind === 'INSPECT'
                            ? t('Kiểm tra')
                            : t('Khác')}
                        </CareBadge>
                      </div>

                      <h3 className="text-sm sm:text-base font-bold text-text">
                        {firstProduct ? firstProduct.productCode : task.title}
                      </h3>

                      {task.kind === 'FERTILIZE' && firstProduct && (
                        <>
                          <div className="grid grid-cols-3 gap-2 tabular-nums">
                            <div className="rounded-lg border border-border bg-bg/50 p-2.5">
                              <span className="block text-[11px] text-text-secondary">
                                {t('Lượng mỗi cây')}
                              </span>
                              <b className="text-base sm:text-lg text-text">
                                {formatDecimalDisplay(firstProduct.gramsPerTree, locale)} g
                              </b>
                            </div>
                            <div className="rounded-lg border border-border bg-bg/50 p-2.5">
                              <span className="block text-[11px] text-text-secondary">
                                {t('Số cây đã khai báo')}
                              </span>
                              <b className="text-base sm:text-lg text-text">
                                {task.treeCount ?? '—'}
                              </b>
                            </div>
                            <div className="rounded-lg border border-border bg-bg/50 p-2.5">
                              <span className="block text-[11px] text-text-secondary">
                                {t('Sản phẩm toàn khu')}
                              </span>
                              <b className="text-base sm:text-lg text-text">
                                {formatDecimalDisplay(task.totalProductGrams, locale)} g
                              </b>
                            </div>
                          </div>
                          <p className="text-xs text-text-secondary">
                            {t(
                              'AI chọn lượng trong khung đã thẩm định; hệ thống tính tổng dinh dưỡng. Không phải liều bón thực tế.'
                            )}
                          </p>
                        </>
                      )}

                      {task.kind !== 'FERTILIZE' && (
                        <p className="text-xs sm:text-sm text-text-secondary">
                          {task.kind === 'IRRIGATION_CHECK'
                            ? t('Không có lượng nước hoặc thời gian chạy bơm được chỉ định.')
                            : task.note}
                        </p>
                      )}

                      {candidateTask?.reason && (
                        <details className="rounded-xl border border-border bg-bg/60 dark:bg-bg/30 px-3.5 py-2 text-xs">
                          <summary className="cursor-pointer font-semibold text-text select-none min-h-[40px] flex items-center justify-between gap-2 list-none">
                            <span>{t('Lý do AI đề xuất')}</span>
                            <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-text-secondary">
                              expand_more
                            </span>
                          </summary>
                          <div className="pt-2 pb-1 space-y-2 border-t border-border/70">
                            <CareBadge tone="warning">
                              {t('Chưa đánh giá chất lượng nội dung')}
                            </CareBadge>
                            <p className="text-text-secondary whitespace-pre-wrap break-words leading-relaxed">
                              {candidateTask.reason}
                            </p>
                          </div>
                        </details>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>

            {(isNumeric || initialLedgerUnknown) && (
              <CareProspectiveBudgetSection
                evaluation={budgetEval}
                isLoadingPreview={isLoadingProposal}
                onRetryRead={onRetryProposalRead}
                onGoCycleReconcile={onGoCycleReconcile}
                onViewExecutions={onViewExecutions}
                candidateLabel={t('Đề xuất này')}
                isDraftOnly
              />
            )}
          </div>

          <CareAiInputAndEvidenceTabs
            basis={result.inputBasis}
            evidence={result.evidence}
            matchedRule={matchedRule}
            proposalId={proposal.proposalId}
            contextHash={proposal.contextHash}
            resultHash={proposal.resultHash}
            modelUsed={result.modelUsed}
            usage={result.usage}
            isFixture={isFixture}
            onSelectEvidence={(entry) => {
              const index = result.evidence.findIndex((e) => e.handle === entry.handle);
              setSelectedEvidence({ entry, index: index >= 0 ? index : 0 });
            }}
          />
        </div>
      )}

      {!isRedacted && draft && (
        <section
          data-testid="ai-action-footer"
          className="md:sticky md:bottom-0 z-10 rounded-2xl border border-border bg-surface p-4 shadow-sm md:shadow-md flex flex-col md:flex-row md:items-center md:justify-between gap-3"
        >
          <label className="min-h-[44px] flex items-center gap-2.5 text-xs sm:text-sm text-text cursor-pointer">
            <input
              id="ai-review-check"
              type="checkbox"
              checked={reviewedChecked}
              onChange={(e) => setReviewedChecked(e.target.checked)}
              className="w-5 h-5 accent-brand-primary shrink-0"
            />
            <span>{t('Tôi đã đối chiếu liều lượng, ngày và nguồn tham khảo')}</span>
          </label>

          <div className="flex flex-col md:items-end gap-1">
            {isBusyOtherOperation && (
              <p className="text-xs font-medium text-text-secondary" role="status">
                {busyOtherNote}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onBackToRequest}
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
              >
                {t('Quay lại')}
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setActiveModal('cancel-confirm')}
                className="min-h-[44px] px-4 rounded-lg border border-status-error-border text-status-error hover:bg-status-error-bg text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                {isCancellingThisProposal ? t('Đang hủy đề xuất…') : t('Hủy đề xuất')}
              </button>
              <button
                type="button"
                disabled={!canAdopt}
                onClick={() => {
                  setAdoptConsentChecked(false);
                  setActiveModal('adopt-confirm');
                }}
                className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {t('Tạo bản nháp từ đề xuất')}
              </button>
            </div>
            <p className="text-[11px] text-text-secondary">
              {t('Chưa kích hoạt công việc hoặc gửi nhắc lịch.')}
            </p>
          </div>
        </section>
      )}

      {/* Single non-stacked modals */}
      <CareAiEvidenceModal
        entry={selectedEvidence?.entry ?? null}
        index={selectedEvidence?.index ?? 0}
        proposalId={proposal.proposalId}
        onClose={() => setSelectedEvidence(null)}
      />

      <CareModalDialog
        open={activeModal === 'adopt-confirm'}
        title={t('Tạo bản nháp từ đề xuất?')}
        onClose={() => setActiveModal(null)}
      >
        <div className="space-y-4 text-sm text-text-secondary">
          {expiredGateBlocked && (
            <CareNoticeBanner
              tone="warning"
              role="alert"
              icon="block"
              title={t('Đề xuất AI đã hết hạn')}
              description={t(
                'Không thể xác nhận tạo bản nháp khi đã quá thời hạn hiệu lực. Vui lòng đóng hộp thoại để tải lại trạng thái hoặc chuẩn bị yêu cầu mới.'
              )}
            />
          )}
          <p>
            {t(
              'Tiếp nhận đúng liều lượng, ngày và nguồn của kết quả đã rà soát. Bước này chỉ tạo bản nháp mới.'
            )}
          </p>
          <div className="rounded-xl border border-dashed border-border p-3 text-xs">
            {t('Chưa tạo công việc · Chưa giữ ngân sách · Chưa gửi nhắc lịch')}
          </div>
          <label className="min-h-[44px] flex items-center gap-2.5 text-sm text-text cursor-pointer">
            <input
              type="checkbox"
              checked={adoptConsentChecked}
              onChange={(e) => setAdoptConsentChecked(e.target.checked)}
              className="w-5 h-5 accent-brand-primary shrink-0"
            />
            <span>{t('Tôi xác nhận tạo bản nháp từ đúng đề xuất này')}</span>
          </label>
          <div className="flex flex-wrap justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
            >
              {t('Xem lại')}
            </button>
            <button
              type="button"
              disabled={!adoptConsentChecked || isSubmitting || isLoadingProposal || adoptGateBlocked}
              onClick={async () => {
                setActiveModal(null);
                await onConfirmAdopt();
              }}
              className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {t('Tạo bản nháp')}
            </button>
          </div>
        </div>
      </CareModalDialog>

      <CareModalDialog
        open={activeModal === 'cancel-confirm'}
        title={t('Hủy đề xuất này?')}
        onClose={() => setActiveModal(null)}
      >
        <div className="space-y-4 text-sm text-text-secondary">
          <p>
            {t(
              'Hệ thống sẽ yêu cầu hủy. Kết quả trả về trễ không được dùng để tạo bản nháp. Lượt dịch vụ đã bắt đầu có thể vẫn bị tính.'
            )}
          </p>
          <p>{t('Hủy đề xuất không hủy công việc đã kích hoạt trước đó.')}</p>
          <div className="flex flex-wrap justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
            >
              {t('Xem lại')}
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={async () => {
                setActiveModal(null);
                await onConfirmCancel();
              }}
              className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              {t('Xác nhận hủy đề xuất')}
            </button>
          </div>
        </div>
      </CareModalDialog>
    </div>
  );
}
