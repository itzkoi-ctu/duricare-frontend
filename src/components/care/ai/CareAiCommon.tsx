import { useState } from 'react';
import { getLocale, t } from '../../../i18n';
import { GROWTH_STAGE_LABELS, type GrowthStage } from '../../../types/zone';
import type {
  CareLedgerSummary,
  CareRuleSummary,
  NutrientsDecimal,
  ProfileSnapshot,
} from '../../../types/carePlan';
import type {
  CareAiEvidenceEntry,
  CareAiInputBasis,
  CareAiUsage,
} from '../../../types/careAiProposal';
import {
  computeBudgetProjection,
  formatDecimalDisplay,
  formatInstantHoChiMinh,
  formatIsoDateDisplay,
  ZERO_NUTRIENTS,
} from '../../../utils/carePlanDecimal';
import { CareBadge, CareModalDialog, CareNoticeBanner } from '../CareCommon';

export type CareAiStepIndex = 1 | 2 | 3 | 4;

export function CareAiStepRibbon({
  currentStep,
  receiptStep,
  stepNote,
  onSelectStep,
}: {
  currentStep?: CareAiStepIndex;
  receiptStep?: CareAiStepIndex;
  stepNote?: string | null;
  onSelectStep?: (step: CareAiStepIndex) => void;
}) {
  const steps: Array<{ step: CareAiStepIndex; label: string }> = [
    { step: 1, label: t('1. Yêu cầu') },
    { step: 2, label: t('2. Rà soát') },
    { step: 3, label: t('3. Bản nháp') },
    { step: 4, label: t('4. Kích hoạt') },
  ];

  return (
    <nav
      aria-label={t('Các bước lập lịch AI')}
      className="flex flex-wrap items-center gap-1.5 sm:gap-2 my-3"
    >
      {steps.map((item, idx) => {
        const isCurrent = currentStep !== undefined && item.step === currentStep;
        const isReceiptCompleted =
          currentStep === undefined && receiptStep !== undefined && item.step === receiptStep;
        return (
          <div key={item.step} className="flex items-center gap-1.5 sm:gap-2">
            {onSelectStep && currentStep !== undefined && item.step < currentStep ? (
              <button
                type="button"
                onClick={() => onSelectStep(item.step)}
                aria-current={isCurrent ? 'step' : undefined}
                className="min-h-[44px] px-3 py-1.5 rounded-lg border border-border bg-surface text-xs sm:text-sm font-medium text-text-secondary hover:bg-surface-hover hover:text-text cursor-pointer whitespace-nowrap"
              >
                {item.label}
              </button>
            ) : (
              <span
                aria-current={isCurrent ? 'step' : undefined}
                className={`inline-flex items-center min-h-[38px] sm:min-h-[40px] px-3 py-1.5 rounded-lg border text-xs sm:text-sm whitespace-nowrap ${
                  isCurrent
                    ? 'border-brand-primary bg-[#eff4ff] dark:bg-[#172c49] text-brand-primary font-semibold'
                    : isReceiptCompleted
                    ? 'border-status-success-border bg-status-success-bg/60 text-status-success font-semibold'
                    : 'border-border bg-surface text-text-secondary'
                }`}
              >
                {item.label}
              </span>
            )}
            {idx < steps.length - 1 && (
              <span
                aria-hidden="true"
                className="hidden sm:inline text-text-muted text-xs select-none"
              >
                ›
              </span>
            )}
          </div>
        );
      })}
      {stepNote && (
        <p data-testid="care-ai-receipt-step-note" className="w-full text-xs text-text-secondary mt-0.5">
          {stepNote}
        </p>
      )}
    </nav>
  );
}

export function CareAiTechnicalDisclosure({
  proposalId,
  operationId,
  planId,
  contextHash,
  resultHash,
  safeErrorCode,
  modelUsed,
  usage,
  isFixture = false,
}: {
  proposalId?: string | null;
  operationId?: string | null;
  planId?: string | null;
  contextHash?: string | null;
  resultHash?: string | null;
  safeErrorCode?: string | null;
  modelUsed?: string | null;
  usage?: CareAiUsage | null;
  isFixture?: boolean;
}) {
  const tokenText =
    usage && (usage.inputTokens !== null || usage.outputTokens !== null)
      ? `${usage.inputTokens ?? '—'} vào / ${usage.outputTokens ?? '—'} ra`
      : t('Chưa được nhà cung cấp báo cáo');

  return (
    <details
      data-testid="ai-technical"
      className="rounded-xl border border-border bg-bg/60 dark:bg-bg/30 px-4 py-2.5 text-sm mt-3"
    >
      <summary className="cursor-pointer font-semibold text-text select-none min-h-[44px] flex items-center justify-between gap-2 list-none">
        <span>{t('Thông tin kiểm chứng')}</span>
        <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-text-secondary">
          expand_more
        </span>
      </summary>
      <div className="mt-2 pt-2 border-t border-border/70 font-mono text-[11px] leading-relaxed text-text-secondary break-all space-y-1">
        {isFixture && (
          <p className="text-status-warning font-sans font-medium">
            {t('Ví dụ thiết kế — mã không dùng trên hệ thống thật.')}
          </p>
        )}
        {proposalId && <p>proposalId: {proposalId}</p>}
        {operationId && <p>operationId: {operationId}</p>}
        {planId && <p>planId: {planId}</p>}
        {contextHash && <p>contextHash: {contextHash}</p>}
        {resultHash && <p>resultHash: {resultHash}</p>}
        {safeErrorCode && <p>errorCode: {safeErrorCode}</p>}
        <p>
          {t('Múi giờ hiển thị')}: UTC+7
        </p>
        {modelUsed && (
          <p>
            modelUsed: {modelUsed}
          </p>
        )}
        <p>
          {t('Số token')}: {tokenText}
        </p>
      </div>
    </details>
  );
}

export function CareAiNutrientBudgetTable({
  numeric,
  ledger,
  proposalNutrients,
  replacingOldPlanId = null,
  isDraftOnly = true,
  onViewExecutions,
}: {
  numeric: boolean;
  ledger: CareLedgerSummary | null;
  proposalNutrients: NutrientsDecimal;
  replacingOldPlanId?: string | null;
  isDraftOnly?: boolean;
  onViewExecutions?: () => void;
}) {
  const locale = getLocale();
  const isComplete = Boolean(
    ledger &&
      ledger.status === 'COMPLETE' &&
      ledger.completedTotal !== null &&
      ledger.reservedTotal !== null
  );

  const projection = computeBudgetProjection({
    numeric,
    completedTotal: ledger?.completedTotal ?? null,
    reservedTotal: ledger?.reservedTotal ?? null,
    candidateNutrients: proposalNutrients,
    ceilingTotal: ledger?.ceilingTotal ?? null,
    replacingOldPlanId,
    cycleId: ledger?.cycleId ?? null,
    oldPlanTasks: null,
    directReservedExcludingOldPlan:
      replacingOldPlanId && ledger?.reservedByPlan
        ? undefined
        : null,
    directReleasedByOldPlan:
      replacingOldPlanId && ledger?.reservedByPlan
        ? ledger.reservedByPlan[replacingOldPlanId] ?? ZERO_NUTRIENTS
        : null,
    unknownLedgerOverride: !isComplete,
  });

  const renderVal = (val: string | null) =>
    val === null ? '—' : formatDecimalDisplay(val, locale);

  return (
    <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base sm:text-lg font-bold text-text">
          {t('Dinh dưỡng trong chu kỳ')}
        </h2>
        <CareBadge tone="neutral">{t('g toàn khu')}</CareBadge>
      </div>
      <p className="text-xs text-text-secondary">
        {t('Sản phẩm bón và khối lượng dinh dưỡng là hai đại lượng khác nhau.')}
      </p>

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
              <td className="py-2.5 px-3 text-left text-text">{t('Đã thực hiện')}</td>
              <td className="py-2.5 px-3 text-right">{isComplete ? renderVal(ledger?.completedTotal?.N ?? null) : '—'}</td>
              <td className="py-2.5 px-3 text-right">{isComplete ? renderVal(ledger?.completedTotal?.P2O5 ?? null) : '—'}</td>
              <td className="py-2.5 px-3 text-right">{isComplete ? renderVal(ledger?.completedTotal?.K2O ?? null) : '—'}</td>
            </tr>
            <tr>
              <td className="py-2.5 px-3 text-left text-text">{t('Đã dành cho lịch khác')}</td>
              <td className="py-2.5 px-3 text-right">{isComplete ? renderVal(projection.effectiveReserved?.N ?? null) : '—'}</td>
              <td className="py-2.5 px-3 text-right">{isComplete ? renderVal(projection.effectiveReserved?.P2O5 ?? null) : '—'}</td>
              <td className="py-2.5 px-3 text-right">{isComplete ? renderVal(projection.effectiveReserved?.K2O ?? null) : '—'}</td>
            </tr>
            <tr>
              <td className="py-2.5 px-3 text-left text-text">{t('Đề xuất này')}</td>
              <td className="py-2.5 px-3 text-right">{renderVal(proposalNutrients.N)}</td>
              <td className="py-2.5 px-3 text-right">{renderVal(proposalNutrients.P2O5)}</td>
              <td className="py-2.5 px-3 text-right">{renderVal(proposalNutrients.K2O)}</td>
            </tr>
            <tr className="bg-[#eff4ff] dark:bg-[#172c49] text-brand-primary font-semibold">
              <td className="py-2.5 px-3 text-left">{t('Sau khi kích hoạt')}</td>
              <td className="py-2.5 px-3 text-right">{isComplete ? renderVal(projection.projectedTotal?.N ?? null) : '—'}</td>
              <td className="py-2.5 px-3 text-right">{isComplete ? renderVal(projection.projectedTotal?.P2O5 ?? null) : '—'}</td>
              <td className="py-2.5 px-3 text-right">{isComplete ? renderVal(projection.projectedTotal?.K2O ?? null) : '—'}</td>
            </tr>
            <tr>
              <td className="py-2.5 px-3 text-left text-text-secondary">{t('Trần chu kỳ')}</td>
              <td className="py-2.5 px-3 text-right text-text-secondary">{renderVal(ledger?.ceilingTotal?.N ?? null)}</td>
              <td className="py-2.5 px-3 text-right text-text-secondary">{renderVal(ledger?.ceilingTotal?.P2O5 ?? null)}</td>
              <td className="py-2.5 px-3 text-right text-text-secondary">{renderVal(ledger?.ceilingTotal?.K2O ?? null)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <p className="text-xs text-text-secondary">
        {!isComplete
          ? t('Chưa có tổng đầy đủ; không thay số thiếu bằng 0.')
          : isDraftOnly
          ? t('Bản nháp chưa giữ ngân sách dinh dưỡng.')
          : t('Tổng dự kiến bao gồm phần đã thực hiện, phần lịch khác và đề xuất này.')}
      </p>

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

export function CareAiInputBasisContent({
  profile,
  basis,
  includeLedgerNote = true,
}: {
  profile: ProfileSnapshot | null;
  basis: Pick<
    CareAiInputBasis,
    'observations' | 'weather' | 'weatherAsOf' | 'observationQuality'
  > | null;
  includeLedgerNote?: boolean;
}) {
  const effectiveProfile = profile;
  const stageLabel = effectiveProfile
    ? GROWTH_STAGE_LABELS[effectiveProfile.growthStage as GrowthStage] ??
      effectiveProfile.growthStage
    : '—';

  const observations = basis?.observations ?? [];
  const weather = basis?.weather ?? null;

  return (
    <div className="space-y-4">
      <dl className="space-y-3 text-sm">
        <div>
          <dt className="text-xs text-text-secondary">{t('Hồ sơ nhóm cây')}</dt>
          <dd className="mt-1 space-y-1">
            {effectiveProfile ? (
              <>
                <p className="font-bold text-text">
                  {t('{0} cây · {1} · {2}', [
                    effectiveProfile.treeCount,
                    effectiveProfile.variety,
                    stageLabel,
                  ])}
                </p>
                <p className="text-xs text-text-secondary">
                  {t('Số cây do người dùng xác nhận; không suy ra từ cây đại diện.')}
                </p>
              </>
            ) : (
              <p className="text-xs text-text-secondary">
                {t('Chưa có hồ sơ nhóm cây đã xác nhận.')}
              </p>
            )}
          </dd>
        </div>

        <div>
          <dt className="text-xs text-text-secondary">{t('Quan trắc gần nhất')}</dt>
          <dd className="mt-1.5 space-y-2.5">
            {observations.length === 0 ? (
              <p className="text-xs text-text-secondary">
                {t('Chưa có bản ghi quan trắc cảm biến được chụp trong ngữ cảnh.')}
              </p>
            ) : (
              observations.map((obs) => (
                <div
                  key={`${obs.handle}-${obs.readingId}`}
                  className="rounded-xl border border-border bg-bg/40 p-3 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-text tabular-nums">
                      {obs.type}: {obs.value} {obs.observedUnit ?? obs.unit ?? ''}
                    </span>
                    <span className="text-xs text-text-secondary">
                      {formatInstantHoChiMinh(obs.observedAt)}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <CareBadge
                      tone={obs.dataBasis === 'SYNTHETIC' || obs.dataBasis === 'SIMULATED' ? 'warning' : 'neutral'}
                    >
                      {obs.dataBasis === 'SYNTHETIC' || obs.dataBasis === 'SIMULATED'
                        ? t('Mô phỏng / {0}', [obs.dataBasis])
                        : obs.dataBasis}
                    </CareBadge>
                    <CareBadge tone="neutral">
                      {obs.identityAssurance === 'ROUTING_ONLY'
                        ? t('Định danh theo định tuyến')
                        : obs.identityAssurance}
                    </CareBadge>
                    {obs.freshness && (
                      <CareBadge tone={obs.freshness.startsWith('STALE') ? 'warning' : 'info'}>
                        {obs.freshness === 'STALE_DESCRIPTIVE_ONLY'
                          ? t('Dữ liệu cũ · chỉ tham khảo')
                          : t('Gần đây · chưa hiệu chuẩn')}
                      </CareBadge>
                    )}
                  </div>
                  {obs.unit !== obs.observedUnit && (
                    <p className="text-xs text-status-warning">
                      {t('Đơn vị cấu hình ({0}) và đơn vị đo ghi nhận ({1}) tách biệt; chưa tự quy đổi.', [
                        obs.unit ?? '—',
                        obs.observedUnit ?? '—',
                      ])}
                    </p>
                  )}
                  {obs.sevenDays && (
                    <p className="text-xs text-text-secondary tabular-nums">
                      {t('7 ngày ({0} điểm, tổng hợp thô đa nguồn): {1}–{2} (TB {3})', [
                        obs.sevenDays.points,
                        obs.sevenDays.minimum ?? '—',
                        obs.sevenDays.maximum ?? '—',
                        obs.sevenDays.mean ?? '—',
                      ])}
                    </p>
                  )}
                  <p className="text-[11px] font-mono text-text-muted">
                    readingId: {obs.readingId} · {obs.handle}
                  </p>
                </div>
              ))
            )}
          </dd>
        </div>
      </dl>

      <CareNoticeBanner
        tone="warning"
        icon="science"
        title={t('Chưa đủ cơ sở hiệu chuẩn')}
        description={t(
          'NPK đất chỉ để tham khảo. Không quy đổi mg/kg đất thành lượng phân cần bón.'
        )}
      />

      <dl className="space-y-3 text-sm">
        <div>
          <dt className="text-xs text-text-secondary">{t('Thời tiết')}</dt>
          <dd className="mt-1 space-y-1">
            {weather ? (
              <>
                <p className="font-medium text-text">
                  {weather.summary?.description
                    ? weather.summary.description
                    : weather.status === 'UNAVAILABLE'
                    ? t('Dự báo thời tiết chưa khả dụng')
                    : t('Dự báo đã lưu · {0}', [weather.coverage ?? weather.status ?? '48h'])}
                </p>
                {basis?.weatherAsOf && (
                  <p className="text-xs text-text-secondary">
                    {t('Chụp dự báo lúc')}: {formatInstantHoChiMinh(basis.weatherAsOf)}
                  </p>
                )}
              </>
            ) : (
              <p className="text-xs text-text-secondary">
                {t('Dự báo đã lưu · Dữ liệu chưa đầy đủ')}
              </p>
            )}
            <p className="text-xs text-text-secondary">
              {t('Mưa dự báo không phải lượng mưa đã đo tại vườn.')}
            </p>
          </dd>
        </div>

        {includeLedgerNote && (
          <div>
            <dt className="text-xs text-text-secondary">{t('Lịch sử và ngân sách')}</dt>
            <dd className="mt-1 text-xs sm:text-sm text-text-secondary">
              {t(
                'Bao gồm nền chu kỳ đã xác nhận, lượng thực tế sau hiệu chỉnh và phần dành cho lịch đang hoạt động.'
              )}
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}

export function CareAiInputAndEvidenceTabs({
  basis,
  evidence,
  matchedRule,
  proposalId,
  contextHash,
  resultHash,
  modelUsed,
  usage,
  isFixture,
  onSelectEvidence,
}: {
  basis: CareAiInputBasis | null;
  evidence: CareAiEvidenceEntry[];
  matchedRule?: CareRuleSummary | null;
  proposalId?: string | null;
  contextHash?: string | null;
  resultHash?: string | null;
  modelUsed?: string | null;
  usage?: CareAiUsage | null;
  isFixture?: boolean;
  onSelectEvidence: (entry: CareAiEvidenceEntry) => void;
}) {
  const [activeTab, setActiveTab] = useState<'input' | 'sources'>('input');

  return (
    <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-4">
      <div role="tablist" aria-label={t('Căn cứ và nguồn đề xuất AI')} className="flex gap-2 border-b border-border pb-1 overflow-x-auto">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'input'}
          onClick={() => setActiveTab('input')}
          className={`min-h-[44px] px-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'input'
              ? 'border-brand-primary text-brand-primary'
              : 'border-transparent text-text-secondary hover:text-text'
          }`}
        >
          {t('Dữ liệu đầu vào')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'sources'}
          onClick={() => setActiveTab('sources')}
          className={`min-h-[44px] px-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'sources'
              ? 'border-brand-primary text-brand-primary'
              : 'border-transparent text-text-secondary hover:text-text'
          }`}
        >
          {t('Nguồn tham khảo')} ({evidence.length})
        </button>
      </div>

      <div role="tabpanel">
        {activeTab === 'input' ? (
          <>
            <CareAiInputBasisContent profile={basis?.profile ?? null} basis={basis} />
            <CareAiTechnicalDisclosure
              proposalId={proposalId}
              contextHash={contextHash}
              resultHash={resultHash}
              modelUsed={modelUsed}
              usage={usage}
              isFixture={isFixture}
            />
          </>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-text-secondary">
              {t('Các đoạn nguồn do hệ thống cung cấp, không lấy tên tài liệu từ lời AI.')}
            </p>
            {evidence.length === 0 ? (
              <p className="text-xs text-text-secondary">
                {t('Không có đoạn nguồn tham khảo khả dụng.')}
              </p>
            ) : (
              <div className="space-y-2.5">
                {evidence.map((entry, idx) => {
                  const refTitle =
                    entry.reference?.title || entry.reference?.sourceName || null;
                  const originLabel =
                    entry.selection === 'REQUIRED_BY_ENVELOPE'
                      ? t('Bắt buộc theo khung liều')
                      : t('Truy xuất theo xếp hạng');
                  return (
                    <button
                      key={entry.handle}
                      type="button"
                      onClick={() => onSelectEvidence(entry)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-border bg-surface hover:bg-surface-hover flex items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-text truncate">
                          {refTitle ? refTitle : `${t('Đoạn nguồn')} ${idx + 1} (${entry.handle})`}
                        </span>
                        <span className="block text-xs text-text-secondary">
                          {originLabel}
                          {entry.reference?.locator ? ` · ${entry.reference.locator}` : ''}
                        </span>
                      </span>
                      <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-text-secondary shrink-0">
                        chevron_right
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {matchedRule && (
              <div className="rounded-xl border border-dashed border-border p-3 text-xs text-text-secondary space-y-1">
                <p className="font-bold text-text">{t('Khung liều áp dụng')}</p>
                <p>
                  {matchedRule.ruleKey} · {t('bản {0}', [matchedRule.version])}
                  {matchedRule.validFrom && matchedRule.validUntil
                    ? ` (${formatIsoDateDisplay(matchedRule.validFrom)} – ${formatIsoDateDisplay(matchedRule.validUntil)})`
                    : ''}
                </p>
                <p>{t('Thẩm định khung không phải thẩm định câu trả lời AI.')}</p>
              </div>
            )}

            <CareAiTechnicalDisclosure
              proposalId={proposalId}
              contextHash={contextHash}
              resultHash={resultHash}
              modelUsed={modelUsed}
              usage={usage}
              isFixture={isFixture}
            />
          </div>
        )}
      </div>
    </section>
  );
}

export function CareAiEvidenceModal({
  entry,
  index,
  proposalId,
  onClose,
}: {
  entry: CareAiEvidenceEntry | null;
  index: number;
  proposalId?: string | null;
  onClose: () => void;
}) {
  if (!entry) return null;
  const ref = entry.reference;
  const docTitle = ref?.title || ref?.sourceName || null;
  const docAuthor = ref?.author || null;
  const originLabel =
    entry.selection === 'REQUIRED_BY_ENVELOPE'
      ? t('Bắt buộc theo khung liều')
      : entry.selection === 'RANKED_RETRIEVAL'
      ? t('Truy xuất theo xếp hạng')
      : entry.selection ?? t('Hệ thống cung cấp');

  return (
    <CareModalDialog
      open={Boolean(entry)}
      title={docTitle ? docTitle : `${t('Đoạn nguồn')} ${index + 1} (${entry.handle})`}
      onClose={onClose}
    >
      <div className="space-y-4">
        <CareBadge tone="info">{t('Căn cứ do hệ thống trả về')}</CareBadge>

        <blockquote className="border-l-4 border-brand-primary bg-[#eff4ff] dark:bg-[#172c49] px-4 py-3 rounded-r-xl text-sm text-text leading-relaxed whitespace-pre-wrap break-words">
          {entry.content}
        </blockquote>

        <dl className="space-y-3 text-sm">
          <div>
            <dt className="text-xs text-text-secondary">{t('Cách chọn')}</dt>
            <dd className="font-semibold text-text mt-0.5">{originLabel}</dd>
          </div>
          <div>
            <dt className="text-xs text-text-secondary">{t('Thông tin tài liệu')}</dt>
            <dd className="text-text mt-0.5">
              {docTitle || docAuthor ? (
                <span>
                  {docTitle ?? '—'}
                  {docAuthor ? ` · ${docAuthor}` : ''}
                </span>
              ) : (
                <span className="text-text-secondary">
                  {t(
                    'Chưa có tên tài liệu hoặc tác giả trong dữ liệu nguồn. Không suy đoán từ câu trả lời AI.'
                  )}
                </span>
              )}
            </dd>
          </div>
          {ref?.locator && (
            <div>
              <dt className="text-xs text-text-secondary">{t('Vị trí đoạn')}</dt>
              <dd className="text-text mt-0.5 break-words">{ref.locator}</dd>
            </div>
          )}
        </dl>

        {ref && (
          <details className="rounded-xl border border-border bg-bg/60 dark:bg-bg/30 px-4 py-2.5 text-xs">
            <summary className="cursor-pointer font-semibold text-text select-none min-h-[40px] flex items-center justify-between gap-2 list-none">
              <span>{t('Mã kiểm chứng nguồn')}</span>
              <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-text-secondary">
                expand_more
              </span>
            </summary>
            <div className="mt-2 pt-2 border-t border-border/70 font-mono text-[11px] text-text-secondary break-all space-y-1">
              {proposalId && <p>proposalId: {proposalId}</p>}
              {ref.publicationId && <p>publicationId: {ref.publicationId}</p>}
              {ref.revisionId && (
                <p>
                  revisionId: {ref.revisionId}
                  {ref.revisionNumber ? ` (rev ${ref.revisionNumber})` : ''}
                </p>
              )}
              {ref.chunkId && <p>chunkId: {ref.chunkId}</p>}
              {ref.manifestHash && <p>manifestHash: {ref.manifestHash}</p>}
              {ref.contentHash && <p>contentHash: {ref.contentHash}</p>}
              {ref.tierPolicyVersion && <p>tierPolicyVersion: {ref.tierPolicyVersion}</p>}
              {ref.fixture && <p>fixture: {String(ref.fixture)}</p>}
            </div>
          </details>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold cursor-pointer"
          >
            {t('Đóng')}
          </button>
        </div>
      </div>
    </CareModalDialog>
  );
}
