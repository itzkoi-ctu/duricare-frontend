import { getLocale, t } from '../../../i18n';
import type { CareAiExecutionChainView } from '../../../types/careAiProposal';
import { formatDecimalDisplay, formatInstantHoChiMinh } from '../../../utils/carePlanDecimal';
import { CareBadge, CareNoticeBanner } from '../CareCommon';
import { CareAiStepRibbon, CareAiTechnicalDisclosure } from './CareAiCommon';

export function CareAiExecutionChainPanel({
  chain,
  isFixture = false,
  onBackToReview,
}: {
  chain: CareAiExecutionChainView | null;
  isFixture?: boolean;
  onBackToReview: () => void;
}) {
  const locale = getLocale();

  return (
    <div className="space-y-5">
      <CareAiStepRibbon currentStep={2} />

      <CareNoticeBanner
        tone="info"
        icon="history"
        title={t('Đọc lượng thực tế sau hiệu chỉnh')}
        description={t(
          'Chỉ bản hiệu chỉnh cuối cùng đóng góp vào tổng thực hiện. Kế hoạch cũ không thay thế số đã thực hiện.'
        )}
      />

      <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-text">
            {t('Lịch sử lượng thực tế và hiệu chỉnh')}
          </h2>
          {chain && (
            <span className="text-xs text-text-secondary">
              {t('Cập nhật')}: {formatInstantHoChiMinh(chain.observedAt)}
            </span>
          )}
        </div>

        {!chain || chain.entries.length === 0 ? (
          <p className="text-sm text-text-secondary">
            {t('Công việc này chưa có bản ghi thực hiện hoặc hiệu chỉnh nào.')}
          </p>
        ) : (
          <div
            className="overflow-x-auto rounded-xl border border-border"
            tabIndex={0}
            role="region"
            aria-label={t('Chuỗi hiệu chỉnh')}
          >
            <table className="w-full text-xs sm:text-sm min-w-[420px] border-collapse">
              <thead className="bg-bg/70 text-text-secondary border-b border-border">
                <tr>
                  <th className="py-2.5 px-3 text-left font-medium">{t('Bản ghi')}</th>
                  <th className="py-2.5 px-3 text-right font-medium">{t('Lượng thực tế mỗi cây')}</th>
                  <th className="py-2.5 px-3 text-right font-medium">{t('Số cây')}</th>
                  <th className="py-2.5 px-3 text-right font-medium">{t('Đóng góp N')}</th>
                  <th className="py-2.5 px-3 text-right font-medium">{t('Xác thực thực địa')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70 tabular-nums">
                {chain.entries.map((entry, idx) => {
                  const isEffective = entry.executionId === chain.effectiveExecutionId;
                  const firstProductGrams = entry.actuals.actualProducts?.[0]?.gramsPerTree ?? null;
                  return (
                    <tr
                      key={entry.executionId || idx}
                      className={
                        isEffective
                          ? 'bg-[#eff4ff] dark:bg-[#172c49] text-brand-primary font-semibold'
                          : ''
                      }
                    >
                      <td className="py-2.5 px-3 text-left">
                        <p>
                          {isEffective
                            ? t('Hiệu chỉnh hiện hành')
                            : entry.correctsExecutionId
                            ? t('Bản hiệu chỉnh · Đã thay thế')
                            : t('Ghi nhận gốc · Đã được hiệu chỉnh')}
                        </p>
                        <p className="text-[11px] font-normal text-text-secondary">
                          {formatInstantHoChiMinh(entry.performedAt)}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {firstProductGrams
                          ? `${formatDecimalDisplay(firstProductGrams, locale)} g`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {formatDecimalDisplay(entry.actuals.actualTreeCount, locale)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {isEffective ? `${formatDecimalDisplay(entry.contribution.N, locale)} g` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <CareBadge
                          tone={
                            entry.factualValidation === 'VALIDATED' ? 'success' : 'warning'
                          }
                        >
                          {entry.factualValidation === 'VALIDATED'
                            ? t('Đã xác thực')
                            : t('Báo cáo thực tế; chưa xác minh theo khung')}
                        </CareBadge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <p className="text-xs text-text-secondary">
          {t('Tách biệt với bảng ngân sách ở màn rà soát. Không cộng cả hai bản ghi.')}
        </p>

        {chain && (
          <CareAiTechnicalDisclosure
            proposalId={chain.taskId}
            isFixture={isFixture}
          />
        )}
      </section>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={onBackToReview}
          className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold cursor-pointer"
        >
          {t('Quay lại rà soát')}
        </button>
      </div>
    </div>
  );
}
