import { getLocale, t } from '../../i18n';
import type { CarePlanHeadRow, NutrientsDecimal } from '../../types/carePlan';
import { formatDecimalDisplay, isValidNutrientsDecimal } from '../../utils/carePlanDecimal';
import type { ProspectiveBudgetEvaluation } from '../../utils/prospectiveBudget';
import { CareBadge, CareNoticeBanner } from './CareCommon';

export function CareProspectiveBudgetSection({
  evaluation,
  isLoadingPreview = false,
  onRetryRead,
  onGoCycleReconcile,
  onViewExecutions,
  otherActivePlans = [],
  selectedReplacingPlanId = null,
  onSelectReplacingPlanId,
  candidateLabel,
  isDraftOnly = false,
  fallbackCompletedTotal = null,
  fallbackReservedTotal = null,
  fallbackCeilingTotal = null,
  fallbackNumeric = false,
}: {
  evaluation: ProspectiveBudgetEvaluation;
  isLoadingPreview?: boolean;
  onRetryRead?: () => void;
  onGoCycleReconcile?: () => void;
  onViewExecutions?: () => void;
  otherActivePlans?: CarePlanHeadRow[];
  selectedReplacingPlanId?: string | null;
  onSelectReplacingPlanId?: (planId: string | null) => void;
  candidateLabel?: string;
  isDraftOnly?: boolean;
  fallbackCompletedTotal?: NutrientsDecimal | null;
  fallbackReservedTotal?: NutrientsDecimal | null;
  fallbackCeilingTotal?: NutrientsDecimal | null;
  fallbackNumeric?: boolean;
}) {
  const locale = getLocale();
  const preview = evaluation.preview;
  const totals = evaluation.gateMode === 'ready' ? preview?.totals ?? null : null;
  const showReplacementSelector = Boolean(
    onSelectReplacingPlanId &&
      (otherActivePlans.length > 0 ||
        evaluation.reason === 'CPB_REPLACEMENT_REQUIRED' ||
        evaluation.reason === 'CPB_REPLACEMENT_MISMATCH')
  );

  const hasValidFallbackCompleted = isValidNutrientsDecimal(fallbackCompletedTotal);
  const hasValidFallbackReserved = isValidNutrientsDecimal(fallbackReservedTotal);
  const hasValidFallbackCeiling = isValidNutrientsDecimal(fallbackCeilingTotal);

  const showHistoricalFallback = Boolean(
    !isLoadingPreview &&
      evaluation.gateMode === 'nonnumeric' &&
      fallbackNumeric &&
      evaluation.reason === 'CPB_CANDIDATE_NOT_READY' &&
      hasValidFallbackCompleted &&
      hasValidFallbackReserved
  );

  const renderVal = (val: string | null | undefined, prefix = '') =>
    val === null || val === undefined ? '—' : `${prefix}${formatDecimalDisplay(val, locale)} g`;

  return (
    <section
      data-testid="prospective-budget-section"
      className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base sm:text-lg font-bold text-text">
          {t('Ngân sách dinh dưỡng dự kiến')}
        </h2>
        <div className="flex flex-wrap items-center gap-1.5">
          {evaluation.ceilingBasisLabel && evaluation.gateMode === 'ready' && (
            <CareBadge
              tone={preview?.ceilingBasis === 'UNBOUND_RULE' ? 'info' : 'neutral'}
            >
              {t(evaluation.ceilingBasisLabel)}
            </CareBadge>
          )}
          <CareBadge tone="neutral">{t('g N / P₂O₅ / K₂O cho toàn nhóm cây')}</CareBadge>
        </div>
      </div>

      <p className="text-xs text-text-secondary">
        {t(
          'Bảng dưới tính theo tổng gam nguyên chất N, P₂O₅, K₂O cho toàn nhóm cây; khối lượng sản phẩm phân bón hiển thị riêng ở từng công việc.'
        )}
      </p>

      {showReplacementSelector && onSelectReplacingPlanId && (
        <div className="rounded-xl border border-border bg-bg/50 p-3.5 space-y-2">
          <label
            htmlFor="care-replacement-plan-select"
            className="block text-xs sm:text-sm font-semibold text-text"
          >
            {t('Kế hoạch đang hiệu lực cần thay thế')}
          </label>
          <select
            id="care-replacement-plan-select"
            value={selectedReplacingPlanId ?? ''}
            onChange={(e) => {
              const nextVal = e.target.value.trim();
              onSelectReplacingPlanId(nextVal.length > 0 ? nextVal : null);
            }}
            className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-border bg-surface text-sm text-text"
          >
            <option value="">
              {t('-- Chưa chọn kế hoạch thay thế --')}
            </option>
            {otherActivePlans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {t('Kế hoạch {0} · v{1} (ACTIVE)', [plan.id.slice(0, 8), plan.version])}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-text-secondary">
            {t(
              'Hệ thống chỉ giải phóng phần đã dành từ đúng kế hoạch ACTIVE bạn chọn ở trên sau khi máy chủ đối chiếu phiên bản.'
            )}
          </p>
        </div>
      )}

      {isLoadingPreview && (
        <CareNoticeBanner
          tone="info"
          role="status"
          icon="sync"
          title={t('Đang đối chiếu ngân sách dự kiến từ máy chủ…')}
          description={t('Chưa mở nút xác nhận cho đến khi phản hồi ngân sách mới hoàn tất.')}
        />
      )}

      {!isLoadingPreview && evaluation.gateMode === 'ready' && preview && (
        <CareNoticeBanner
          tone="info"
          icon="fact_check"
          title={t(evaluation.title)}
          description={t(evaluation.description)}
        />
      )}

      {!isLoadingPreview &&
        evaluation.gateMode !== 'ready' &&
        evaluation.gateMode !== 'nonnumeric' && (
          <CareNoticeBanner
            tone={evaluation.gateMode === 'blocked' ? 'warning' : 'error'}
            role="alert"
            icon={evaluation.gateMode === 'blocked' ? 'block' : 'warning'}
            title={t(evaluation.title)}
            description={t(evaluation.description)}
          >
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {evaluation.reason && (
                <span
                  data-testid="prospective-budget-reason-code"
                  className="inline-flex items-center px-2 py-0.5 rounded bg-bg/80 border border-border font-mono text-[11px] text-text-secondary"
                >
                  {evaluation.reason}
                </span>
              )}
              {evaluation.canRetryRead && onRetryRead && (
                <button
                  type="button"
                  onClick={onRetryRead}
                  className="min-h-[44px] px-4 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  {t('Thử đọc lại ngân sách dự kiến')}
                </button>
              )}
              {(evaluation.reason === 'CPB_HISTORY_UNRECONCILED' ||
                evaluation.reason === 'CPB_LEDGER_INCOMPLETE') &&
                onGoCycleReconcile && (
                  <button
                    type="button"
                    onClick={onGoCycleReconcile}
                    className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-text text-xs sm:text-sm font-semibold cursor-pointer"
                  >
                    {t('Đối soát chu kỳ')}
                  </button>
                )}
            </div>
          </CareNoticeBanner>
        )}

      {!isLoadingPreview && totals && preview && (
        <>
          <div
            className="overflow-x-auto rounded-xl border border-border"
            tabIndex={0}
            role="region"
            aria-label={t('Bảng dinh dưỡng cuộn ngang')}
          >
            <table className="w-full text-xs sm:text-sm min-w-[320px] border-collapse">
              <thead className="bg-bg/70 text-text-secondary border-b border-border">
                <tr>
                  <th className="py-2.5 px-3 text-left font-medium">{t('Thành phần')}</th>
                  <th className="py-2.5 px-3 text-right font-medium">N</th>
                  <th className="py-2.5 px-3 text-right font-medium">P₂O₅</th>
                  <th className="py-2.5 px-3 text-right font-medium">K₂O</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70 tabular-nums">
                <tr>
                  <td className="py-2.5 px-3 text-left text-text">{t('Đã dùng')}</td>
                  <td className="py-2.5 px-3 text-right">{renderVal(totals.completedTotal.N)}</td>
                  <td className="py-2.5 px-3 text-right">{renderVal(totals.completedTotal.P2O5)}</td>
                  <td className="py-2.5 px-3 text-right">{renderVal(totals.completedTotal.K2O)}</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 text-left text-text">
                    {t('Đang giữ chỗ trước giải phóng')}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {renderVal(totals.reservedTotalBeforeRelease.N)}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {renderVal(totals.reservedTotalBeforeRelease.P2O5)}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {renderVal(totals.reservedTotalBeforeRelease.K2O)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 text-left text-text">
                    {t('Dự kiến giải phóng')}
                  </td>
                  <td className="py-2.5 px-3 text-right text-status-success">
                    {preview.operation === 'SUPERSEDE'
                      ? renderVal(totals.releasedByReplacedPlan.N, '-')
                      : renderVal(totals.releasedByReplacedPlan.N)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-status-success">
                    {preview.operation === 'SUPERSEDE'
                      ? renderVal(totals.releasedByReplacedPlan.P2O5, '-')
                      : renderVal(totals.releasedByReplacedPlan.P2O5)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-status-success">
                    {preview.operation === 'SUPERSEDE'
                      ? renderVal(totals.releasedByReplacedPlan.K2O, '-')
                      : renderVal(totals.releasedByReplacedPlan.K2O)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 text-left text-text">
                    {t('Giữ chỗ sau giải phóng')}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {renderVal(totals.reservedTotalAfterRelease.N)}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {renderVal(totals.reservedTotalAfterRelease.P2O5)}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {renderVal(totals.reservedTotalAfterRelease.K2O)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 text-left text-text">
                    {candidateLabel ?? (isDraftOnly ? t('Đề xuất này') : t('Bản nháp này'))}
                  </td>
                  <td className="py-2.5 px-3 text-right font-medium text-brand-primary">
                    {renderVal(totals.candidateTotal.N)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-medium text-brand-primary">
                    {renderVal(totals.candidateTotal.P2O5)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-medium text-brand-primary">
                    {renderVal(totals.candidateTotal.K2O)}
                  </td>
                </tr>
                <tr className="bg-[#eff4ff] dark:bg-[#172c49] text-brand-primary font-semibold">
                  <td className="py-2.5 px-3 text-left">{t('Tổng dự kiến')}</td>
                  <td className="py-2.5 px-3 text-right">{renderVal(totals.projectedTotal.N)}</td>
                  <td className="py-2.5 px-3 text-right">{renderVal(totals.projectedTotal.P2O5)}</td>
                  <td className="py-2.5 px-3 text-right">{renderVal(totals.projectedTotal.K2O)}</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 text-left font-medium text-text">
                    {preview.ceilingBasis === 'UNBOUND_RULE'
                      ? t('Trần dự kiến theo khung đã thẩm định')
                      : t('Trần đã gắn chu kỳ')}
                  </td>
                  <td className="py-2.5 px-3 text-right font-semibold text-text">
                    {renderVal(totals.ceilingTotal.N)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-semibold text-text">
                    {renderVal(totals.ceilingTotal.P2O5)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-semibold text-text">
                    {renderVal(totals.ceilingTotal.K2O)}
                  </td>
                </tr>
                {preview.ceilingBasis === 'UNBOUND_RULE' && (
                  <tr>
                    <td className="py-2 px-3 text-left text-text-secondary">
                      {t('Trần đã gắn chu kỳ')}
                    </td>
                    <td colSpan={3} className="py-2 px-3 text-right text-text-secondary">
                      {t('Chưa gắn (chỉ gắn khi kích hoạt lịch)')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <p className="text-xs text-text-secondary">
            {isDraftOnly
              ? t(
                  'Bản nháp chưa giữ ngân sách dinh dưỡng. Số liệu phản ánh phép chiếu tại thời điểm đọc; máy chủ kiểm tra lại khi chuyển sang bản nháp.'
                )
              : preview.operation === 'SUPERSEDE'
              ? t(
                  'Chỉ giải phóng các công việc còn SCHEDULED của kế hoạch ACTIVE được chọn; phần đã thực hiện vẫn tính trong Đã dùng.'
                )
              : t(
                  'Tổng dự kiến bao gồm phần đã dùng, giữ chỗ sau giải phóng và kế hoạch này. Máy chủ kiểm tra lại khi kích hoạt.'
                )}
          </p>
        </>
      )}

      {showHistoricalFallback && fallbackCompletedTotal && fallbackReservedTotal && (
        <div
          className="overflow-x-auto rounded-xl border border-border"
          tabIndex={0}
          role="region"
          aria-label={t('Bảng dinh dưỡng cuộn ngang')}
        >
          <table className="w-full text-xs sm:text-sm min-w-[320px] border-collapse">
            <thead className="bg-bg/70 text-text-secondary border-b border-border">
              <tr>
                <th className="py-2.5 px-3 text-left font-medium">{t('Thành phần')}</th>
                <th className="py-2.5 px-3 text-right font-medium">N</th>
                <th className="py-2.5 px-3 text-right font-medium">P₂O₅</th>
                <th className="py-2.5 px-3 text-right font-medium">K₂O</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70 tabular-nums">
              <tr>
                <td className="py-2.5 px-3 text-left text-text">{t('Đã dùng')}</td>
                <td className="py-2.5 px-3 text-right">{renderVal(fallbackCompletedTotal.N)}</td>
                <td className="py-2.5 px-3 text-right">{renderVal(fallbackCompletedTotal.P2O5)}</td>
                <td className="py-2.5 px-3 text-right">{renderVal(fallbackCompletedTotal.K2O)}</td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 text-left text-text">{t('Đang giữ chỗ')}</td>
                <td className="py-2.5 px-3 text-right">{renderVal(fallbackReservedTotal.N)}</td>
                <td className="py-2.5 px-3 text-right">{renderVal(fallbackReservedTotal.P2O5)}</td>
                <td className="py-2.5 px-3 text-right">{renderVal(fallbackReservedTotal.K2O)}</td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 text-left text-text-secondary">
                  {t('Trần đã gắn chu kỳ')}
                </td>
                <td className="py-2.5 px-3 text-right text-text-secondary">
                  {hasValidFallbackCeiling && fallbackCeilingTotal
                    ? renderVal(fallbackCeilingTotal.N)
                    : '—'}
                </td>
                <td className="py-2.5 px-3 text-right text-text-secondary">
                  {hasValidFallbackCeiling && fallbackCeilingTotal
                    ? renderVal(fallbackCeilingTotal.P2O5)
                    : '—'}
                </td>
                <td className="py-2.5 px-3 text-right text-text-secondary">
                  {hasValidFallbackCeiling && fallbackCeilingTotal
                    ? renderVal(fallbackCeilingTotal.K2O)
                    : '—'}
                </td>
              </tr>
            </tbody>
          </table>
          {!hasValidFallbackCeiling && (
            <p
              data-testid="historical-unknown-ceiling-note"
              className="px-3 py-2 border-t border-border/70 text-xs text-text-secondary bg-bg/40"
            >
              {t('Trần đã gắn chu kỳ hiện chưa xác minh được hoặc chưa có số liệu từ máy chủ (không tự thay dữ liệu thiếu bằng 0).')}
            </p>
          )}
        </div>
      )}

      {onViewExecutions && (
        <button
          type="button"
          onClick={onViewExecutions}
          className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-xs sm:text-sm font-semibold text-text cursor-pointer"
        >
          {t('Xem lần bón và hiệu chỉnh')}
        </button>
      )}
    </section>
  );
}
