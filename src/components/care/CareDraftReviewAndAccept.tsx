import { useEffect, useRef, useState } from 'react';
import { t, getLocale } from '../../i18n';
import { GROWTH_STAGE_LABELS, type GrowthStage } from '../../types/zone';
import type { CareAiExecutionChainView } from '../../types/careAiProposal';
import type {
  CareApiErrorInfo,
  CarePlanDetail,
  CarePlanHeadRow,
  CareRuleSummary,
  CareTaskRow,
  CycleRow,
  NutrientsDecimal,
  ProfileRevisionRow,
} from '../../types/carePlan';
import { normalizeCareText, validateCareText } from '../../utils/carePlanCanonical';
import {
  formatDecimalDisplay,
  formatIsoDateDisplay,
} from '../../utils/carePlanDecimal';
import { evaluateProspectiveBudgetForDraft } from '../../utils/prospectiveBudget';
import {
  CareBadge,
  CareEvidenceDisclosure,
  CareModalDialog,
  CareNoticeBanner,
  CareStepper,
  CareTechnicalDetails,
  type StepKey,
} from './CareCommon';
import { CareProspectiveBudgetSection } from './CareProspectiveBudgetSection';

export function CareDraftReviewAndAccept({
  planDetail,
  replacedPlanDetail = null,
  isLoadingReplacedPlan = false,
  replacedPlanError = null,
  onRetryReplacedPlanRead,
  activePlans,
  workspaceTasks = [],
  tasksHasMore = false,
  onLoadMoreTasks,
  executionChainsByTaskId = {},
  executionChainLoadingIds = {},
  executionChainErrorsByTaskId = {},
  onReadTaskExecution,
  actorId = null,
  profile = null,
  cycle,
  rules,
  completedTotal,
  reservedTotal,
  selectedReplacingPlanId = null,
  onSelectReplacingPlanId,
  isLoadingPreview = false,
  previewReadError = false,
  onRetryPreviewRead,
  onGoCycleReconcile,
  isMutating,
  serverError,
  initialUnknownBudget = false,
  initialAcceptedBanner = false,
  initialModal = null,
  onActivatePlan,
  onSupersedePlan,
  onCancelPlan,
  onEditDraft,
  onOpenCalendar,
  onSelectStep,
  onOpenOriginalAiProposal,
  onRequestNewAiProposal,
}: {
  planDetail: CarePlanDetail | null;
  replacedPlanDetail?: CarePlanDetail | null;
  isLoadingReplacedPlan?: boolean;
  replacedPlanError?: CareApiErrorInfo | null;
  onRetryReplacedPlanRead?: (planId: string) => void;
  activePlans: CarePlanHeadRow[];
  workspaceTasks?: CareTaskRow[];
  tasksHasMore?: boolean;
  onLoadMoreTasks?: () => void;
  executionChainsByTaskId?: Record<string, CareAiExecutionChainView | null>;
  executionChainLoadingIds?: Record<string, boolean>;
  executionChainErrorsByTaskId?: Record<string, CareApiErrorInfo | null>;
  onReadTaskExecution?: (taskId: string) => void;
  actorId?: number | string | null;
  profile?: ProfileRevisionRow | null;
  cycle: CycleRow | null;
  rules: CareRuleSummary[];
  completedTotal: NutrientsDecimal | null;
  reservedTotal: NutrientsDecimal | null;
  selectedReplacingPlanId?: string | null;
  onSelectReplacingPlanId?: (planId: string | null) => void;
  isLoadingPreview?: boolean;
  previewReadError?: boolean;
  onRetryPreviewRead?: () => void;
  onGoCycleReconcile?: () => void;
  isMutating: boolean;
  serverError: CareApiErrorInfo | null;
  initialUnknownBudget?: boolean;
  initialAcceptedBanner?: boolean;
  initialModal?: 'supersede' | 'cancel' | 'activate-confirm' | null;
  onActivatePlan: (planDetail: CarePlanDetail) => Promise<{ ok: boolean }>;
  onSupersedePlan: (oldPlanId: string, newPlanDetail: CarePlanDetail) => Promise<{ ok: boolean }>;
  onCancelPlan: (planId: string, version: string, reason: string) => Promise<{ ok: boolean }>;
  onEditDraft: () => void;
  onOpenCalendar: () => void;
  onSelectStep: (step: StepKey) => void;
  onOpenOriginalAiProposal?: (proposalId: string) => void;
  onRequestNewAiProposal?: () => void;
}) {
  const locale = getLocale();
  const [reviewedConfirmed, setReviewedConfirmed] = useState(
    initialModal === 'activate-confirm'
  );
  const [activateConfirmOpen, setActivateConfirmOpen] = useState(
    initialModal === 'activate-confirm'
  );
  const [activateModalConsent, setActivateModalConsent] = useState(false);
  const [supersedeOpen, setSupersedeOpen] = useState(initialModal === 'supersede');
  const [cancelOpen, setCancelOpen] = useState(initialModal === 'cancel');
  const [cancelReason, setCancelReason] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  const selectedOldHead =
    planDetail && selectedReplacingPlanId
      ? activePlans.find(
          (p) =>
            p.state === 'ACTIVE' &&
            p.id !== planDetail.head.id &&
            p.id.toLowerCase() === selectedReplacingPlanId.toLowerCase()
        ) ?? null
      : planDetail && !planDetail.revision.snapshot.numeric
      ? activePlans.find(
          (p) =>
            p.state === 'ACTIVE' &&
            p.id !== planDetail.head.id &&
            p.cycle_id === (cycle?.id ?? planDetail.head.cycle_id)
        ) ?? null
      : null;

  const targetConsentSig = planDetail
    ? `${planDetail.head.id}:${planDetail.head.version}:${selectedOldHead?.id ?? ''}:${selectedOldHead?.version ?? ''}`
    : '';
  const prevTargetConsentSigRef = useRef(targetConsentSig);
  useEffect(() => {
    const versionMismatchWithLoaded = Boolean(
      selectedOldHead &&
        replacedPlanDetail &&
        replacedPlanDetail.head.id.toLowerCase() === selectedOldHead.id.toLowerCase() &&
        replacedPlanDetail.head.version !== selectedOldHead.version
    );
    if (prevTargetConsentSigRef.current !== targetConsentSig || versionMismatchWithLoaded) {
      prevTargetConsentSigRef.current = targetConsentSig;
      setReviewedConfirmed(false);
      setSupersedeOpen(false);
      setActivateConfirmOpen(false);
      setActivateModalConsent(false);
    }
  }, [targetConsentSig, selectedOldHead, replacedPlanDetail]);

  if (!planDetail) {
    return (
      <section className="rounded-2xl border border-border bg-surface p-6 space-y-4">
        <CareNoticeBanner
          tone="info"
          icon="assignment"
          title={t('Chưa có bản nháp để rà soát')}
          description={t('Hãy tạo bản nháp thủ công hoặc theo quy tắc từ Bước 3 trước khi xác nhận.')}
        />
        <button
          type="button"
          onClick={onEditDraft}
          className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold cursor-pointer"
        >
          {t('Tạo bản nháp mới')}
        </button>
      </section>
    );
  }

  const { head, revision } = planDetail;
  const snap = revision.snapshot;
  const isAiAdoptedDraft = Boolean(snap.aiProposalId || snap.aiContext);
  const targetCycleId = cycle?.id ?? head.cycle_id;
  const otherActivePlansOnCycle = activePlans.filter(
    (p) => p.state === 'ACTIVE' && p.id !== head.id && p.cycle_id === targetCycleId
  );
  const matchedRule = snap.ruleRevisionId
    ? rules.find((r) => r.ruleRevisionId === snap.ruleRevisionId) ?? null
    : null;
  const ceiling = cycle?.document?.ceilingTotal ?? null;

  const rawBudgetEval = evaluateProspectiveBudgetForDraft({
    planDetail,
    actorId,
    farmId: head.farm_id,
    zoneId: head.zone_id,
    profile,
    cycle,
    activePlansOnCycle: activePlans,
    selectedReplacingPlanId,
    replacedPlanDetail,
    readError: previewReadError,
  });

  const budgetEval =
    initialUnknownBudget && rawBudgetEval.isNumeric && head.state === 'DRAFT'
      ? {
          ...rawBudgetEval,
          gateMode: 'blocked' as const,
          canProceed: false,
          canRetryRead: false,
          reason: 'CPB_LEDGER_INCOMPLETE' as const,
          title: 'Chưa đủ tổng dinh dưỡng chu kỳ đầy đủ từ máy chủ',
          description:
            'Không suy đoán hoặc hiển thị con số giả cho phần đã dùng/giữ chỗ khi phản hồi chưa cung cấp đầy đủ.',
          preview: null,
        }
      : rawBudgetEval;

  const verifiedSupersedePlanId = snap.numeric
    ? budgetEval.canProceed && budgetEval.preview?.operation === 'SUPERSEDE'
      ? budgetEval.preview.replacement?.planId ?? null
      : null
    : selectedReplacingPlanId ?? otherActivePlansOnCycle[0]?.id ?? null;

  const activeOtherPlan =
    (verifiedSupersedePlanId
      ? otherActivePlansOnCycle.find(
          (p) => p.id.toLowerCase() === verifiedSupersedePlanId.toLowerCase()
        )
      : null) ??
    (!snap.numeric ? otherActivePlansOnCycle[0] ?? null : null);

  const hasVerifiedReplacedPlanTasks = Boolean(
    activeOtherPlan &&
      !isLoadingReplacedPlan &&
      !replacedPlanError &&
      replacedPlanDetail &&
      replacedPlanDetail.head.id.toLowerCase() === activeOtherPlan.id.toLowerCase() &&
      replacedPlanDetail.head.farm_id === head.farm_id &&
      replacedPlanDetail.head.zone_id === head.zone_id &&
      replacedPlanDetail.head.version === activeOtherPlan.version &&
      replacedPlanDetail.head.state === 'ACTIVE' &&
      (!snap.numeric ||
        !budgetEval.preview?.replacement ||
        (budgetEval.preview.replacement.planId === replacedPlanDetail.head.id.toLowerCase() &&
          budgetEval.preview.replacement.version === replacedPlanDetail.head.version &&
          budgetEval.preview.replacement.draftHash === replacedPlanDetail.revision.draft_hash)) &&
      Array.isArray(replacedPlanDetail.tasks)
  );

  const numericEligibilityBlocked = Boolean(
    snap.numeric && (isLoadingPreview || !budgetEval.canProceed)
  );

  const canActivate =
    head.state === 'DRAFT' &&
    reviewedConfirmed &&
    !isMutating &&
    !isLoadingPreview &&
    !numericEligibilityBlocked;

  const canConfirmSupersede = Boolean(
    canActivate && activeOtherPlan && hasVerifiedReplacedPlanTasks
  );

  const handleConfirmActivate = async () => {
    if (!canActivate) return;
    if (activeOtherPlan) {
      setSupersedeOpen(true);
      return;
    }
    if (isAiAdoptedDraft) {
      setActivateModalConsent(false);
      setActivateConfirmOpen(true);
      return;
    }
    await onActivatePlan(planDetail);
  };

  const handleConfirmSupersede = async () => {
    if (!activeOtherPlan || !canConfirmSupersede) return;
    setModalError(null);
    const res = await onSupersedePlan(activeOtherPlan.id, planDetail);
    if (res.ok) setSupersedeOpen(false);
  };

  const handleConfirmCancel = async () => {
    setModalError(null);
    let reason: string;
    try {
      reason = validateCareText(normalizeCareText(cancelReason), 'reason', 2000);
    } catch {
      setModalError(t('Vui lòng nhập lý do hủy kế hoạch (1–2000 ký tự).'));
      return;
    }
    const res = await onCancelPlan(head.id, head.version, reason);
    if (res.ok) {
      setCancelOpen(false);
      setCancelReason('');
    }
  };

  return (
    <div className="space-y-5">
      <CareStepper activeStep="review" onSelectStep={onSelectStep} />

      {initialAcceptedBanner && (
        <CareNoticeBanner
          tone="success"
          icon="check_circle"
          title={t('Đã kích hoạt kế hoạch chăm sóc')}
          description={t(
            'Công việc dự kiến đã được ghi vào lịch. Chưa có bản ghi đã thực hiện nào cho đến khi người dùng xác nhận thực tế.'
          )}
        >
          <button
            type="button"
            onClick={onOpenCalendar}
            className="min-h-[40px] px-4 rounded-lg bg-brand-primary text-white text-xs font-semibold cursor-pointer mt-1"
          >
            {t('Mở Lịch chăm sóc')}
          </button>
        </CareNoticeBanner>
      )}

      {serverError && (
        <CareNoticeBanner
          tone="error"
          role="alert"
          icon="error"
          title={t('Thao tác với kế hoạch chưa thành công')}
          description={serverError.message}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_330px] gap-5 items-start">
        {/* LEFT COLUMN */}
        <div className="space-y-5">
          <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-text-secondary">
                  {head.state === 'ACTIVE'
                    ? t('Kế hoạch đang hiệu lực')
                    : head.state === 'CANCELLED'
                    ? t('Kế hoạch đã hủy')
                    : t('Bản nháp · chưa tạo công việc')}
                </p>
                <h2 className="text-xl font-bold text-text">{snap.title}</h2>
                <p className="text-sm text-text-secondary">
                  {formatIsoDateDisplay(snap.windowStart)} – {formatIsoDateDisplay(snap.windowEnd)} ·{' '}
                  {t('Phiên bản v{0}', [head.version])} ·{' '}
                  {t('{0} cây thực tế', [snap.profile.treeCount])}
                  {matchedRule ? ` · ${matchedRule.ruleKey} ${t('bản {0}', [matchedRule.version])}` : ''}
                </p>
              </div>
              <CareBadge tone={head.state === 'ACTIVE' ? 'success' : head.state === 'CANCELLED' ? 'neutral' : 'info'}>
                {head.state === 'ACTIVE'
                  ? t('Đang hiệu lực')
                  : head.state === 'CANCELLED'
                  ? t('Đã hủy')
                  : t('Bản nháp')}
              </CareBadge>
            </div>

            {snap.numeric ? (
              <div className="space-y-2">
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-bg/70 text-xs text-text-secondary border-b border-border">
                      <tr>
                        <th className="py-2.5 px-4">{t('Sản phẩm / chất dinh dưỡng')}</th>
                        <th className="py-2.5 px-4 text-right">{t('Mỗi cây / lần')}</th>
                        <th className="py-2.5 px-4 text-right">{t('Toàn khu / lần')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {snap.tasks
                        .filter((task) => task.kind === 'FERTILIZE')
                        .flatMap((task) =>
                          (task.products ?? []).map((prod) => (
                            <tr key={`${task.taskId ?? task.scheduledDate}-${prod.productCode}`}>
                              <td className="py-3 px-4">
                                <p className="font-bold text-text">{prod.productCode}</p>
                                <p className="text-xs text-text-secondary">{t('Khối lượng sản phẩm')}</p>
                              </td>
                              <td className="py-3 px-4 text-right font-semibold text-text">
                                {formatDecimalDisplay(prod.gramsPerTree, locale)} g
                              </td>
                              <td className="py-3 px-4 text-right font-semibold text-text">
                                {formatDecimalDisplay(task.totalProductGrams, locale)} g
                              </td>
                            </tr>
                          ))
                        )}
                      {(['N', 'P2O5', 'K2O'] as const).map((nutrient) => {
                        const firstFert = snap.tasks.find((item) => item.kind === 'FERTILIZE');
                        const perTreeVal = firstFert?.perTreeNutrients?.[nutrient] ?? '0';
                        const totalVal = snap.reservationTotal?.[nutrient] ?? '0';
                        const label =
                          nutrient === 'P2O5' ? 'P₂O₅' : nutrient === 'K2O' ? 'K₂O' : 'N';
                        return (
                          <tr key={nutrient}>
                            <td className="py-2.5 px-4 text-text">
                              {label} · {t('chất dinh dưỡng')}
                            </td>
                            <td className="py-2.5 px-4 text-right font-semibold text-text">
                              {formatDecimalDisplay(perTreeVal, locale)} g
                            </td>
                            <td className="py-2.5 px-4 text-right font-semibold text-text">
                              {formatDecimalDisplay(totalVal, locale)} g
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-text-secondary">
                  {t('Lượng cho một lần bón. Không phải lượng mỗi ngày hoặc toàn năm.')}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-text">
                  {head.state === 'DRAFT'
                    ? t('Danh sách công việc trong bản nháp')
                    : t('Danh sách công việc trong kế hoạch')}
                </h3>
                <ul className="divide-y divide-border rounded-xl border border-border">
                  {snap.tasks.map((task, idx) => (
                    <li key={task.taskId ?? idx} className="p-3.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                      <div>
                        <p className="font-semibold text-text">{task.title}</p>
                        {task.note && <p className="text-xs text-text-secondary">{task.note}</p>}
                      </div>
                      <span className="text-xs font-medium text-text-secondary tabular-nums">
                        {formatIsoDateDisplay(task.scheduledDate)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Budget section for numeric plans */}
          {snap.numeric && (
            <CareProspectiveBudgetSection
              evaluation={budgetEval}
              isLoadingPreview={isLoadingPreview}
              onRetryRead={onRetryPreviewRead}
              onGoCycleReconcile={onGoCycleReconcile}
              otherActivePlans={head.state === 'DRAFT' ? otherActivePlansOnCycle : []}
              selectedReplacingPlanId={selectedReplacingPlanId}
              onSelectReplacingPlanId={head.state === 'DRAFT' ? onSelectReplacingPlanId : undefined}
              candidateLabel={head.state === 'DRAFT' ? t('Bản nháp này') : t('Kế hoạch này')}
              fallbackCompletedTotal={completedTotal}
              fallbackReservedTotal={reservedTotal}
              fallbackCeilingTotal={ceiling}
              fallbackNumeric={snap.numeric}
            />
          )}

          {head.state !== 'DRAFT' && workspaceTasks.length > 0 && (() => {
            const currentScheduledTasks = workspaceTasks.filter(
              (item) =>
                item.plan_id.toLowerCase() === head.id.toLowerCase() && item.state === 'SCHEDULED'
            );
            const completedHistoryTasks = workspaceTasks.filter(
              (item) => item.state === 'COMPLETED'
            );
            const cancelledTasks = workspaceTasks.filter(
              (item) => item.state === 'CANCELLED'
            );
            if (
              currentScheduledTasks.length === 0 &&
              completedHistoryTasks.length === 0 &&
              cancelledTasks.length === 0
            ) {
              return null;
            }
            return (
              <section
                data-testid="active-plan-execution-summary"
                className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-text">
                    {t('Trạng thái công việc & lịch sử thực hiện từ máy chủ')}
                  </h3>
                  <CareBadge tone={head.state === 'ACTIVE' ? 'success' : 'neutral'}>
                    {t('Chưa tự ghi nhận đã bón')}
                  </CareBadge>
                </div>

                {tasksHasMore && (
                  <div
                    data-testid="workspace-tasks-partial-notice"
                    className="rounded-xl border border-dashed border-border bg-bg/50 px-3 py-2 text-xs text-text-secondary flex flex-wrap items-center justify-between gap-2"
                  >
                    <span>
                      {t(
                        'Đang hiển thị trang hiện tại của danh sách công việc trong cửa sổ ngày (có thể chưa gồm toàn bộ lịch sử trên máy chủ).'
                      )}
                    </span>
                    {onLoadMoreTasks && (
                      <button
                        type="button"
                        data-testid="btn-load-more-workspace-tasks"
                        onClick={onLoadMoreTasks}
                        className="min-h-[44px] px-3 rounded-lg border border-border bg-surface hover:bg-surface-hover text-xs font-semibold text-text cursor-pointer"
                      >
                        {t('Tải thêm công việc')}
                      </button>
                    )}
                  </div>
                )}

                {currentScheduledTasks.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-text-secondary">
                      {t('Công việc dự kiến của kế hoạch hiện hành ({0})', [
                        String(currentScheduledTasks.length),
                      ])}
                    </p>
                    <ul className="divide-y divide-border rounded-xl border border-border">
                      {currentScheduledTasks.map((taskItem) => {
                        const scheduledNutrients =
                          taskItem.reservation ?? taskItem.approved_payload?.reservation ?? null;
                        return (
                          <li
                            key={taskItem.id}
                            data-testid={`active-scheduled-task-${taskItem.id}`}
                            className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
                          >
                            <div>
                              <p className="font-semibold text-text">
                                {taskItem.approved_payload?.title ?? taskItem.id}
                              </p>
                              <p className="text-xs text-text-secondary">
                                {formatIsoDateDisplay(taskItem.scheduled_date)}
                                {taskItem.approved_payload?.totalProductGrams
                                  ? ` · ${formatDecimalDisplay(taskItem.approved_payload.totalProductGrams, locale)} g`
                                  : ''}
                                {scheduledNutrients
                                  ? ` · N ${formatDecimalDisplay(scheduledNutrients.N, locale)} / P₂O₅ ${formatDecimalDisplay(scheduledNutrients.P2O5, locale)} / K₂O ${formatDecimalDisplay(scheduledNutrients.K2O, locale)} g`
                                  : ''}
                              </p>
                            </div>
                            <CareBadge tone="info">{t('Dự kiến (SCHEDULED)')}</CareBadge>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {completedHistoryTasks.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-text-secondary">
                      {t('Công việc COMPLETED trong lát cắt đang xem ({0})', [
                        String(completedHistoryTasks.length),
                      ])}
                    </p>
                    <ul className="divide-y divide-border rounded-xl border border-border">
                      {completedHistoryTasks.map((taskItem) => {
                        const chain = executionChainsByTaskId?.[taskItem.id] ?? null;
                        const chainLoading = Boolean(executionChainLoadingIds?.[taskItem.id]);
                        const chainError = executionChainErrorsByTaskId?.[taskItem.id] ?? null;
                        const effectiveLeaf =
                          chain && chain.effectiveExecutionId
                            ? chain.entries.find(
                                (entry) => entry.executionId === chain.effectiveExecutionId
                              ) ?? null
                            : null;
                        const actualProducts = effectiveLeaf?.actuals.actualProducts ?? [];

                        return (
                          <li
                            key={taskItem.id}
                            data-testid={`preserved-completed-task-${taskItem.id}`}
                            className="p-3 flex flex-col gap-2 text-xs sm:text-sm"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <p className="font-semibold text-text">
                                  {taskItem.approved_payload?.title ?? taskItem.id}
                                </p>
                                <p className="text-xs text-text-secondary">
                                  {t('Ngày dự kiến')}: {formatIsoDateDisplay(taskItem.scheduled_date)}
                                  {effectiveLeaf?.performedAt
                                    ? ` · ${t('Thực hiện')}: ${formatIsoDateDisplay(
                                        effectiveLeaf.performedAt.slice(0, 10)
                                      )}`
                                    : ''}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {effectiveLeaf?.correctsExecutionId && (
                                  <CareBadge tone="info">{t('Hiệu chỉnh hiện hành')}</CareBadge>
                                )}
                                <CareBadge tone="success">
                                  {t('Đã hoàn thành (COMPLETED)')}
                                </CareBadge>
                              </div>
                            </div>

                            {effectiveLeaf ? (
                              <div
                                data-testid={`completed-actual-details-${taskItem.id}`}
                                className="rounded-lg bg-bg/60 border border-border/70 p-2.5 text-xs space-y-1.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-semibold text-text">
                                    {t('Đóng góp thực tế toàn khu:')}{' '}
                                    N {formatDecimalDisplay(effectiveLeaf.contribution.N, locale)} / P₂O₅{' '}
                                    {formatDecimalDisplay(effectiveLeaf.contribution.P2O5, locale)} / K₂O{' '}
                                    {formatDecimalDisplay(effectiveLeaf.contribution.K2O, locale)} g
                                  </span>
                                  <CareBadge
                                    tone={
                                      effectiveLeaf.factualValidation === 'VALIDATED'
                                        ? 'success'
                                        : 'warning'
                                    }
                                  >
                                    {effectiveLeaf.factualValidation === 'VALIDATED'
                                      ? t('Đã xác thực')
                                      : t('Báo cáo thực tế; chưa xác minh theo khung')}
                                  </CareBadge>
                                </div>
                                <p className="text-text-secondary">
                                  {t('Số cây thực tế')}:{' '}
                                  {formatDecimalDisplay(effectiveLeaf.actuals.actualTreeCount, locale)}
                                  {' · '}
                                  {actualProducts.length > 0
                                    ? `${t('Sản phẩm thực tế (mỗi cây/lần)')}: ${actualProducts
                                        .map(
                                          (prod) =>
                                            `${prod.productCode} ${formatDecimalDisplay(
                                              prod.gramsPerTree,
                                              locale
                                            )} g/${t('cây')}`
                                        )
                                        .join(', ')}`
                                    : t('Chưa có chi tiết sản phẩm thực tế trong bản ghi.')}
                                </p>
                              </div>
                            ) : (
                              <div
                                data-testid={`completed-actual-unloaded-${taskItem.id}`}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-bg/50 border border-dashed border-border p-2.5 text-xs text-text-secondary"
                              >
                                <span>
                                  {chainLoading
                                    ? t('Đang đọc lượng thực tế từ máy chủ…')
                                    : chainError
                                    ? chainError.message
                                    : chain
                                    ? t('Chưa có bản ghi thực hiện hiệu hành trong chuỗi thực hiện.')
                                    : t(
                                        'Chưa tải lượng thực tế đã bón (danh sách công việc không kèm chi tiết thực hiện).'
                                      )}
                                </span>
                                {onReadTaskExecution && !chainLoading && (
                                  <button
                                    type="button"
                                    data-testid={`btn-read-task-actual-${taskItem.id}`}
                                    onClick={() => onReadTaskExecution(taskItem.id)}
                                    className="min-h-[44px] px-3 rounded-lg border border-border bg-surface hover:bg-surface-hover font-semibold text-text cursor-pointer"
                                  >
                                    {chainError
                                      ? t('Thử đọc lại lượng thực tế')
                                      : t('Đọc lượng thực tế đã bón')}
                                  </button>
                                )}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {cancelledTasks.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-text-secondary">
                      {t('Công việc dự kiến cũ đã hủy ({0})', [String(cancelledTasks.length)])}
                    </p>
                    <ul className="divide-y divide-border rounded-xl border border-border opacity-85">
                      {cancelledTasks.map((taskItem) => (
                        <li
                          key={taskItem.id}
                          data-testid={`superseded-cancelled-task-${taskItem.id}`}
                          className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
                        >
                          <div>
                            <p className="font-semibold text-text">
                              {taskItem.approved_payload?.title ?? taskItem.id}
                            </p>
                            <p className="text-xs text-text-secondary">
                              {formatIsoDateDisplay(taskItem.scheduled_date)}
                            </p>
                          </div>
                          <CareBadge tone="neutral">{t('Đã hủy (CANCELLED)')}</CareBadge>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            );
          })()}

          {/* Evidence & technical disclosures BEFORE acceptance checkbox (policy invariant) */}
          <div className="space-y-3">
            <CareEvidenceDisclosure
              title={t('Xem căn cứ áp dụng')}
              items={[
                ...(snap.profile.evidenceRefs ?? []).map((ref) => ({
                  title: t('Căn cứ hồ sơ khu vực'),
                  detail: ref,
                })),
                ...(matchedRule?.sourceReferences ?? []).map((sr) => ({
                  title: sr.title,
                  detail: sr.citation,
                })),
              ]}
            />
            <CareTechnicalDetails
              items={[
                { label: 'planId', value: head.id },
                { label: 'planVersion', value: head.version },
                { label: 'draftHash', value: revision.draft_hash },
                { label: 'profileHash', value: snap.profileHash },
                { label: 'treesHash', value: snap.treesHash },
                { label: 'contextHistoryEpoch', value: snap.contextHistoryEpoch },
                { label: 'aiProposalId', value: snap.aiProposalId },
                { label: 'aiResultHash', value: snap.aiResultHash },
              ]}
            />
          </div>

          {/* Acceptance / Cancel Actions AFTER evidence */}
          {head.state === 'DRAFT' && (
            <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-4">
              {numericEligibilityBlocked && (
                <CareNoticeBanner
                  tone={budgetEval.gateMode === 'blocked' ? 'warning' : 'error'}
                  icon="block"
                  title={
                    isLoadingPreview
                      ? t('Đang kiểm tra ngân sách dự kiến từ máy chủ…')
                      : t(budgetEval.title)
                  }
                  description={
                    isLoadingPreview
                      ? t('Chưa thể kích hoạt hoặc thay thế cho đến khi nhận phản hồi ngân sách mới.')
                      : t(budgetEval.description)
                  }
                />
              )}

              <label className="flex items-start gap-3 p-3 rounded-xl border border-border bg-bg/50 cursor-pointer min-h-[44px]">
                <input
                  type="checkbox"
                  checked={reviewedConfirmed}
                  onChange={(e) => setReviewedConfirmed(e.target.checked)}
                  className="mt-0.5 w-5 h-5 accent-brand-primary shrink-0 cursor-pointer"
                />
                <span className="text-sm font-medium text-text leading-snug">
                  {t('Tôi đã rà soát toàn bộ thông số hồ sơ, danh sách công việc và căn cứ áp dụng trước khi kích hoạt.')}
                </span>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setCancelOpen(true)}
                  className="min-h-[44px] px-4 rounded-lg border border-status-error-border bg-status-error-bg text-status-error text-sm font-semibold cursor-pointer"
                >
                  {t('Hủy bản nháp')}
                </button>
                <div className="flex flex-wrap gap-3">
                  {isAiAdoptedDraft ? (
                    onRequestNewAiProposal && (
                      <button
                        type="button"
                        onClick={onRequestNewAiProposal}
                        className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                      >
                        {t('Nhờ AI đề xuất lại')}
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={onEditDraft}
                      className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                    >
                      {t('Chỉnh sửa bản nháp')}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!canActivate}
                    onClick={handleConfirmActivate}
                    className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                  >
                    {activeOtherPlan
                      ? t('Thay thế kế hoạch đang hiệu lực')
                      : otherActivePlansOnCycle.length > 0 && snap.numeric
                      ? t('Chọn kế hoạch để thay thế trước')
                      : isAiAdoptedDraft
                      ? t('Rà soát và kích hoạt')
                      : t('Xác nhận kích hoạt kế hoạch')}
                  </button>
                </div>
              </div>
            </section>
          )}

          {head.state === 'ACTIVE' && (
            <div className="flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={() => setCancelOpen(true)}
                className="min-h-[44px] px-4 rounded-lg border border-status-error-border bg-status-error-bg text-status-error text-sm font-semibold cursor-pointer"
              >
                {t('Hủy kế hoạch đang chạy')}
              </button>
              <button
                type="button"
                onClick={onOpenCalendar}
                className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold cursor-pointer"
              >
                {t('Xem trên Lịch chăm sóc')}
              </button>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN */}
        <aside className="space-y-4">
          <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-3">
            <h3 className="text-base font-bold text-text">{t('Hồ sơ và căn cứ')}</h3>
            <dl className="divide-y divide-border/70 text-sm">
              <div className="py-2 flex items-center justify-between gap-2">
                <dt className="text-text-secondary">{t('Số cây thực tế')}</dt>
                <dd className="font-bold text-text">{snap.profile.treeCount}</dd>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <dt className="text-text-secondary">{t('Giống / Ngày trồng')}</dt>
                <dd className="font-semibold text-text">
                  {snap.profile.variety} · {formatIsoDateDisplay(snap.profile.plantingDate)}
                </dd>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <dt className="text-text-secondary">{t('Giai đoạn xác nhận')}</dt>
                <dd className="font-semibold text-text">
                  {t(GROWTH_STAGE_LABELS[snap.profile.growthStage as GrowthStage] ?? snap.profile.growthStage)}
                </dd>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <dt className="text-text-secondary">{t('Lô đồng nhất')}</dt>
                <dd className="font-semibold text-text">
                  {snap.profile.homogeneousConfirmed ? t('Đã xác nhận') : t('Chưa xác nhận')}
                </dd>
              </div>
            </dl>
          </div>

          {isAiAdoptedDraft && (
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-text">
                  {head.state === 'DRAFT'
                    ? t('Thông tin đã lưu trong bản nháp')
                    : t('Nguồn gốc từ đề xuất AI')}
                </h3>
                <CareBadge tone="info">{t('Từ đề xuất AI')}</CareBadge>
              </div>
              <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                {t(
                  'Liều lượng, ngày, tham chiếu nguồn và dấu kiểm tra đã được lưu. Bản nháp không giữ nguyên văn mục tiêu, dữ liệu cảm biến hoặc đoạn nguồn của lượt AI.'
                )}
              </p>
              <p className="text-xs text-text-secondary">
                {t(
                  'Chỉ xem lại ngữ cảnh AI khi đề xuất gốc còn được lưu và bạn vẫn có quyền truy cập.'
                )}
              </p>
              {snap.aiProposalId && onOpenOriginalAiProposal && (
                <button
                  type="button"
                  onClick={() => onOpenOriginalAiProposal(snap.aiProposalId!)}
                  className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-xs sm:text-sm font-semibold text-text cursor-pointer"
                >
                  {t('Đọc lại đề xuất AI gốc')}
                </button>
              )}
            </div>
          )}

          <CareNoticeBanner
            tone="info"
            icon="verified"
            title={t('Sau khi xác nhận')}
            description={t(
              'Tạo công việc dự kiến và dành ngân sách. Chưa ghi nhận đã bón; chưa bật nhắc Telegram.'
            )}
          />
        </aside>
      </div>

      {/* AI DRAFT ACTIVATE CONFIRM MODAL */}
      <CareModalDialog
        open={activateConfirmOpen}
        title={t('Kích hoạt lịch chăm sóc?')}
        description={t(
          'Hệ thống kiểm tra lại bản nháp, nguồn, hồ sơ và ngân sách hiện tại trước khi tạo công việc.'
        )}
        onClose={() => setActivateConfirmOpen(false)}
      >
        <div className="space-y-4 text-sm text-text-secondary">
          <div className="rounded-xl border border-dashed border-border p-3 text-xs space-y-1">
            <p>
              {t('{0} công việc · {1} – {2}', [
                String(snap.tasks.length),
                formatIsoDateDisplay(snap.windowStart),
                formatIsoDateDisplay(snap.windowEnd),
              ])}
            </p>
            {budgetEval.preview?.totals && budgetEval.ceilingBasisLabel && (
              <p className="text-text-secondary">
                {t(budgetEval.ceilingBasisLabel)} · N{' '}
                {formatDecimalDisplay(budgetEval.preview.totals.projectedTotal.N, locale)} /{' '}
                {formatDecimalDisplay(budgetEval.preview.totals.ceilingTotal.N, locale)} g
              </p>
            )}
          </div>
          <p>{t('Không tự bật nhắc Telegram và không gửi lệnh bơm.')}</p>
          <label className="min-h-[44px] flex items-center gap-2.5 text-sm text-text cursor-pointer">
            <input
              type="checkbox"
              checked={activateModalConsent}
              onChange={(e) => setActivateModalConsent(e.target.checked)}
              className="w-5 h-5 accent-brand-primary shrink-0"
            />
            <span>{t('Tôi đã kiểm tra và đồng ý kích hoạt lịch này')}</span>
          </label>
          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setActivateConfirmOpen(false)}
              className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
            >
              {t('Xem lại')}
            </button>
            <button
              type="button"
              disabled={!activateModalConsent || isMutating || !canActivate}
              onClick={async () => {
                const res = await onActivatePlan(planDetail);
                if (res.ok) setActivateConfirmOpen(false);
              }}
              className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              {t('Kích hoạt lịch')}
            </button>
          </div>
        </div>
      </CareModalDialog>

      {/* SUPERSEDE MODAL */}
      <CareModalDialog
        open={supersedeOpen}
        title={t('Thay thế kế hoạch đang hiệu lực')}
        description={t(
          'Khu vực đang có kế hoạch hoạt động. Kích hoạt bản nháp mới sẽ hủy các việc còn SCHEDULED của kế hoạch cũ và chuyển sang kế hoạch mới một cách nguyên tử.'
        )}
        onClose={() => setSupersedeOpen(false)}
      >
        <div className="space-y-2 text-sm text-text">
          <p>
            {t('Kế hoạch cũ:')} <span className="font-mono text-xs">{activeOtherPlan?.id}</span>
            {activeOtherPlan?.version ? ` (v${activeOtherPlan.version})` : ''}
          </p>
          {budgetEval.preview?.totals && budgetEval.preview.operation === 'SUPERSEDE' && (
            <div className="rounded-xl border border-dashed border-border p-3 text-xs text-text-secondary space-y-1">
              <p>
                {t('Giải phóng N/P₂O₅/K₂O:')}{' '}
                {formatDecimalDisplay(budgetEval.preview.totals.releasedByReplacedPlan.N, locale)} /{' '}
                {formatDecimalDisplay(budgetEval.preview.totals.releasedByReplacedPlan.P2O5, locale)} /{' '}
                {formatDecimalDisplay(budgetEval.preview.totals.releasedByReplacedPlan.K2O, locale)} g
              </p>
              <p>
                {t('Tổng dự kiến N/P₂O₅/K₂O:')}{' '}
                {formatDecimalDisplay(budgetEval.preview.totals.projectedTotal.N, locale)} /{' '}
                {formatDecimalDisplay(budgetEval.preview.totals.projectedTotal.P2O5, locale)} /{' '}
                {formatDecimalDisplay(budgetEval.preview.totals.projectedTotal.K2O, locale)} g
              </p>
            </div>
          )}
          {activeOtherPlan && (() => {
            if (!hasVerifiedReplacedPlanTasks || !replacedPlanDetail) {
              return (
                <div
                  data-testid="supersede-tasks-unavailable"
                  className="rounded-xl border border-status-error-border bg-status-error-bg p-3 text-xs space-y-2 text-text"
                >
                  <p className="font-semibold text-status-error">
                    {isLoadingReplacedPlan
                      ? t('Đang tải danh sách công việc đầy đủ của kế hoạch cũ…')
                      : t('Chưa đọc hoặc chưa đối chiếu được danh sách công việc đầy đủ của kế hoạch cũ.')}
                  </p>
                  {replacedPlanError && (
                    <p className="text-text-secondary">{replacedPlanError.message}</p>
                  )}
                  <p className="text-text-secondary">
                    {t(
                      'Không suy đoán là không có công việc bị ảnh hưởng khi thiếu dữ liệu kế hoạch cũ đầy đủ.'
                    )}
                  </p>
                  {!isLoadingReplacedPlan && onRetryReplacedPlanRead && (
                    <button
                      type="button"
                      data-testid="btn-retry-replaced-plan-read"
                      onClick={() => onRetryReplacedPlanRead(activeOtherPlan.id)}
                      className="min-h-[44px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-xs font-semibold text-text cursor-pointer"
                    >
                      {t('Đọc lại danh sách công việc kế hoạch cũ')}
                    </button>
                  )}
                </div>
              );
            }
            const affectedScheduled = replacedPlanDetail.tasks.filter(
              (item) => item.state === 'SCHEDULED'
            );
            const preservedCompleted = replacedPlanDetail.tasks.filter(
              (item) => item.state === 'COMPLETED'
            );
            return (
              <div
                data-testid="supersede-affected-tasks"
                className="rounded-xl border border-border bg-bg/60 p-3 text-xs space-y-2"
              >
                <p className="font-semibold text-text">
                  {t('Công việc SCHEDULED thuộc kế hoạch cũ sẽ bị hủy ({0}):', [
                    String(affectedScheduled.length),
                  ])}
                </p>
                {affectedScheduled.length > 0 ? (
                  <ul className="list-disc pl-4 space-y-1 text-text-secondary">
                    {affectedScheduled.map((item) => (
                      <li key={item.id}>
                        {formatIsoDateDisplay(item.scheduled_date)} ·{' '}
                        {item.approved_payload?.title ?? item.id}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-text-secondary">
                    {t('Kế hoạch cũ hoàn chỉnh không có công việc SCHEDULED nào cần hủy.')}
                  </p>
                )}
                <p className="text-text-secondary">
                  {t('Công việc đã hoàn thành trên kế hoạch cũ này được giữ nguyên: {0} lượt.', [
                    String(preservedCompleted.length),
                  ])}
                </p>
              </div>
            );
          })()}
        </div>
        <div className="flex flex-wrap justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={() => setSupersedeOpen(false)}
            className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
          >
            {t('Giữ kế hoạch cũ')}
          </button>
          <button
            type="button"
            disabled={!canConfirmSupersede}
            onClick={handleConfirmSupersede}
            className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
          >
            {t('Xác nhận thay thế')}
          </button>
        </div>
      </CareModalDialog>

      {/* CANCEL PLAN MODAL */}
      <CareModalDialog
        open={cancelOpen}
        title={t('Hủy kế hoạch chăm sóc')}
        description={t('Các công việc chưa thực hiện sẽ chuyển sang Đã hủy và nhả phần ngân sách đã dành.')}
        onClose={() => setCancelOpen(false)}
      >
        {modalError && (
          <CareNoticeBanner tone="error" role="alert" title={modalError} />
        )}
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold text-text">{t('Lý do hủy')} *</span>
          <textarea
            rows={3}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder={t('Ví dụ: Thay đổi kế hoạch chăm sóc do thời tiết bất thường')}
            className="w-full px-3.5 py-2.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
          />
        </label>
        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={() => setCancelOpen(false)}
            className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
          >
            {t('Quay lại')}
          </button>
          <button
            type="button"
            disabled={isMutating}
            onClick={handleConfirmCancel}
            className="min-h-[44px] px-5 rounded-lg bg-status-error text-white text-sm font-semibold cursor-pointer"
          >
            {t('Xác nhận hủy kế hoạch')}
          </button>
        </div>
      </CareModalDialog>
    </div>
  );
}
