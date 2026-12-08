import { useState } from 'react';
import { t, getLocale } from '../../i18n';
import { GROWTH_STAGE_LABELS, type GrowthStage } from '../../types/zone';
import type {
  CareApiErrorInfo,
  CarePlanDetail,
  CarePlanHeadRow,
  CareRuleSummary,
  CycleRow,
  NutrientsDecimal,
} from '../../types/carePlan';
import { normalizeCareText, validateCareText } from '../../utils/carePlanCanonical';
import {
  computeBudgetProjection,
  formatDecimalDisplay,
  formatIsoDateDisplay,
  ZERO_NUTRIENTS,
} from '../../utils/carePlanDecimal';
import {
  CareBadge,
  CareEvidenceDisclosure,
  CareModalDialog,
  CareNoticeBanner,
  CareStepper,
  CareTechnicalDetails,
  type StepKey,
} from './CareCommon';

export function CareDraftReviewAndAccept({
  planDetail,
  replacedPlanDetail = null,
  activePlans,
  cycle,
  rules,
  completedTotal,
  reservedTotal,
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
  activePlans: CarePlanHeadRow[];
  cycle: CycleRow | null;
  rules: CareRuleSummary[];
  completedTotal: NutrientsDecimal | null;
  reservedTotal: NutrientsDecimal | null;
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
  const activeOtherPlan =
    activePlans.find(
      (p) => p.state === 'ACTIVE' && p.id !== head.id && p.cycle_id === targetCycleId
    ) ?? null;
  const matchedRule = snap.ruleRevisionId
    ? rules.find((r) => r.ruleRevisionId === snap.ruleRevisionId) ?? null
    : null;
  const ceiling = cycle?.document?.ceilingTotal ?? null;
  const candidateNutrients = snap.reservationTotal ?? ZERO_NUTRIENTS;

  const oldPlanTasks =
    activeOtherPlan && replacedPlanDetail && replacedPlanDetail.head.id === activeOtherPlan.id
      ? replacedPlanDetail.tasks
      : null;

  const projection = computeBudgetProjection({
    numeric: snap.numeric,
    completedTotal,
    reservedTotal,
    candidateNutrients,
    ceilingTotal: ceiling,
    replacingOldPlanId: activeOtherPlan?.id ?? null,
    cycleId: targetCycleId,
    oldPlanTasks,
    directReservedExcludingOldPlan: activeOtherPlan
      ? cycle?.document?.reservedExcludingPlan?.[activeOtherPlan.id] ?? null
      : null,
    directReleasedByOldPlan: activeOtherPlan
      ? cycle?.document?.reservedByPlan?.[activeOtherPlan.id] ?? null
      : null,
    unknownLedgerOverride: initialUnknownBudget,
  });

  const {
    hasKnownLedger,
    ceilingValid,
    releaseBasisResolved,
    releasedByOldPlan,
    projectedTotal: projectedCompletedPlusReserved,
    overCeiling: numericOverCeiling,
  } = projection;

  // R5 / R5b: Block numeric activation/supersede whenever cycle ceiling, ledger, or replacement release basis is missing, unconfirmed, or over-budget
  const numericEligibilityBlocked = Boolean(
    snap.numeric &&
      (!ceilingValid ||
        !hasKnownLedger ||
        !releaseBasisResolved ||
        !snap.profile.homogeneousConfirmed ||
        numericOverCeiling)
  );

  const canActivate = reviewedConfirmed && !isMutating && !numericEligibilityBlocked;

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
    if (!activeOtherPlan || numericEligibilityBlocked || !reviewedConfirmed || isMutating) return;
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
                    : t('Bản nháp · chưa tạo công việc')}
                </p>
                <h2 className="text-xl font-bold text-text">{snap.title}</h2>
                <p className="text-sm text-text-secondary">
                  {formatIsoDateDisplay(snap.windowStart)} – {formatIsoDateDisplay(snap.windowEnd)} ·{' '}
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
                <h3 className="text-sm font-bold text-text">{t('Danh sách công việc trong bản nháp')}</h3>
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

          {/* Budget section for numeric or unknown ledger notice */}
          {snap.numeric && (
            <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6 shadow-xs space-y-4">
              <h3 className="text-lg font-bold text-text">{t('Ngân sách chu kỳ — g chất dinh dưỡng / toàn khu')}</h3>

              {!hasKnownLedger || !releaseBasisResolved || initialUnknownBudget ? (
                <CareNoticeBanner
                  tone="warning"
                  icon="help"
                  title={t('Chưa đủ số liệu tổng hợp ngân sách chu kỳ từ máy chủ')}
                  description={
                    !releaseBasisResolved && activeOtherPlan
                      ? t(
                          'Chưa xác định được phần dinh dưỡng còn SCHEDULED sẽ được giải phóng từ kế hoạch đang hiệu lực bị thay thế. Không tự trừ tổng lịch sử khi thiếu dữ liệu từng công việc.'
                        )
                      : t(
                          'Không suy đoán hoặc hiển thị con số giả cho phần đã ghi nhận/đã dành khi phản hồi chưa cung cấp đầy đủ.'
                        )
                  }
                />
              ) : (
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-bg/70 text-xs text-text-secondary border-b border-border">
                      <tr>
                        <th className="py-2.5 px-3"></th>
                        <th className="py-2.5 px-3 text-right">{t('Đã ghi nhận')}</th>
                        <th className="py-2.5 px-3 text-right">{t('Đã dành')}</th>
                        {activeOtherPlan && (
                          <th className="py-2.5 px-3 text-right">{t('Giải phóng kế hoạch cũ (-)')}</th>
                        )}
                        <th className="py-2.5 px-3 text-right">{t('Thêm mới')}</th>
                        <th className="py-2.5 px-3 text-right">
                          {activeOtherPlan ? t('Dự kiến sau thay thế') : t('Dự kiến sau duyệt')}
                        </th>
                        <th className="py-2.5 px-3 text-right">{t('Giới hạn')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {(['N', 'P2O5', 'K2O'] as const).map((k) => {
                        const label = k === 'P2O5' ? 'P₂O₅' : k === 'K2O' ? 'K₂O' : 'N';
                        return (
                          <tr key={k}>
                            <td className="py-2.5 px-3 font-semibold text-text">{label}</td>
                            <td className="py-2.5 px-3 text-right text-text">
                              {formatDecimalDisplay(completedTotal?.[k], locale)} g
                            </td>
                            <td className="py-2.5 px-3 text-right text-text">
                              {formatDecimalDisplay(reservedTotal?.[k], locale)} g
                            </td>
                            {activeOtherPlan && (
                              <td className="py-2.5 px-3 text-right font-medium text-status-success">
                                -{formatDecimalDisplay(releasedByOldPlan[k], locale)} g
                              </td>
                            )}
                            <td className="py-2.5 px-3 text-right font-semibold text-brand-primary">
                              {formatDecimalDisplay(candidateNutrients[k], locale)} g
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold text-text">
                              {formatDecimalDisplay(projectedCompletedPlusReserved?.[k], locale)} g
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold text-text">
                              {ceiling ? `${formatDecimalDisplay(ceiling[k], locale)} g` : t('Chưa có giới hạn')}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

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
                  tone="warning"
                  icon="block"
                  title={
                    numericOverCeiling
                      ? t('Tổng dinh dưỡng dự kiến vượt ngưỡng trần chu kỳ')
                      : t('Chưa thể kích hoạt kế hoạch bón phân định lượng')
                  }
                  description={
                    numericOverCeiling
                      ? activeOtherPlan
                        ? t(
                            'Tổng đã ghi nhận + phần đã dành được giữ lại (sau khi giải phóng các việc còn SCHEDULED của kế hoạch cũ) + bản nháp mới vượt giới hạn chu kỳ.'
                          )
                        : t(
                            'Tổng đã ghi nhận + đã dành + bản nháp mới vượt giới hạn chu kỳ. Hãy chỉnh sửa liều lượng hoặc hủy kế hoạch cũ trước.'
                          )
                      : t(
                          'Thiếu ngưỡng giới hạn chu kỳ (ceiling), số liệu ngân sách hợp lệ hoặc thông tin phần giữ chỗ sẽ giải phóng từ máy chủ. Kế hoạch kiểm tra thủ công vẫn kích hoạt độc lập.'
                        )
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
                  {t('Thông tin đã lưu trong bản nháp')}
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
          <div className="rounded-xl border border-dashed border-border p-3 text-xs">
            {t('{0} công việc · {1} – {2}', [
              String(snap.tasks.length),
              formatIsoDateDisplay(snap.windowStart),
              formatIsoDateDisplay(snap.windowEnd),
            ])}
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
        <p className="text-sm text-text">
          {t('Kế hoạch cũ:')} <span className="font-mono text-xs">{activeOtherPlan?.id}</span>
        </p>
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
            disabled={!canActivate}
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
