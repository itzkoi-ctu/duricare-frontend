import { useEffect, useRef, useState, type FormEvent } from 'react';
import { t, getLocale } from '../../i18n';
import type {
  CareApiErrorInfo,
  CycleBaselineApplication,
  CycleRow,
  FertilizerProductInput,
  ProfileRevisionRow,
} from '../../types/carePlan';
import { createUuidV4, normalizeCareText, validateCareText } from '../../utils/carePlanCanonical';
import {
  addNutrients,
  addOneYearIsoDate,
  computeProductsDose,
  formatDecimalDisplay,
  formatIsoDateDisplay,
  isCanonicalPositiveAmount,
  isCanonicalPositiveTreeCount,
  isValidIsoDate,
  normalizePercentInputToFraction,
  todayHoChiMinhDate,
  ZERO_NUTRIENTS,
} from '../../utils/carePlanDecimal';
import { CareBadge, CareNoticeBanner, CareStepper, CareTechnicalDetails, type StepKey } from './CareCommon';

interface DraftApplicationRow {
  applicationId: string;
  performedDate: string;
  treeCount: string;
  productCode: string;
  gramsPerTree: string;
  nPercent: string;
  p2o5Percent: string;
  k2oPercent: string;
  labelEvidence: string;
  evidenceReference: string;
}

export function CareCycleReconciliation({
  zoneCode,
  profile,
  cycle,
  isMutating,
  serverError,
  initialHistoryMismatch = false,
  initialKnownZero = false,
  onReconcile,
  onBack,
  onSelectStep,
}: {
  zoneCode: string;
  profile: ProfileRevisionRow | null;
  cycle: CycleRow | null;
  isMutating: boolean;
  serverError: CareApiErrorInfo | null;
  initialHistoryMismatch?: boolean;
  initialKnownZero?: boolean;
  onReconcile: (payload: Record<string, unknown>, summary: string) => Promise<{ ok: boolean }>;
  onBack: () => void;
  onSelectStep: (step: StepKey) => void;
}) {
  const locale = getLocale();
  const existingApps = cycle?.document?.baselineApplications ?? [];

  const [startDate, setStartDate] = useState(
    cycle?.start_date ?? todayHoChiMinhDate()
  );
  const [knownNoApplications, setKnownNoApplications] = useState<boolean>(
    initialKnownZero ? true : existingApps.length === 0
  );
  const [applications, setApplications] = useState<DraftApplicationRow[]>(() =>
    existingApps.map((app) => ({
      applicationId: app.applicationId,
      performedDate: app.performedDate,
      treeCount: app.treeCount,
      productCode: app.products[0]?.productCode ?? '',
      gramsPerTree: app.products[0]?.gramsPerTree ?? '',
      nPercent: app.products[0]?.fractions.N ? String(Number(app.products[0].fractions.N) * 100) : '',
      p2o5Percent: app.products[0]?.fractions.P2O5 ? String(Number(app.products[0].fractions.P2O5) * 100) : '',
      k2oPercent: app.products[0]?.fractions.K2O ? String(Number(app.products[0].fractions.K2O) * 100) : '',
      labelEvidence: app.products[0]?.labelEvidence ?? '',
      evidenceReference: app.evidenceReference,
    }))
  );
  const [formError, setFormError] = useState<string | null>(null);
  const hasLocalEditsRef = useRef(false);

  useEffect(() => {
    if (cycle && !initialKnownZero && !hasLocalEditsRef.current) {
      setStartDate(cycle.start_date);
      const hasExisting = (cycle.document?.baselineApplications?.length ?? 0) > 0;
      setKnownNoApplications(!hasExisting);
    }
  }, [cycle, initialKnownZero]);

  const endDate = addOneYearIsoDate(startDate);
  const epochMismatch =
    initialHistoryMismatch ||
    Boolean(cycle && cycle.history_epoch !== cycle.reconciled_epoch) ||
    cycle?.state === 'NEEDS_RECONCILIATION';

  const addApplicationRow = () => {
    hasLocalEditsRef.current = true;
    setKnownNoApplications(false);
    setApplications((prev) => [
      ...prev,
      {
        applicationId: createUuidV4(),
        performedDate: todayHoChiMinhDate(),
        treeCount: profile?.snapshot.treeCount ?? '',
        productCode: '',
        gramsPerTree: '',
        nPercent: '',
        p2o5Percent: '',
        k2oPercent: '',
        labelEvidence: '',
        evidenceReference: '',
      },
    ]);
  };

  const updateRow = (idx: number, patch: Partial<DraftApplicationRow>) => {
    setApplications((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const removeRow = (idx: number) => {
    setApplications((prev) => prev.filter((_, i) => i !== idx));
  };

  let previewTotal = { ...ZERO_NUTRIENTS };
  try {
    if (!knownNoApplications) {
      for (const row of applications) {
        const nF = normalizePercentInputToFraction(row.nPercent || '0');
        const pF = normalizePercentInputToFraction(row.p2o5Percent || '0');
        const kF = normalizePercentInputToFraction(row.k2oPercent || '0');
        if (nF && pF && kF && isCanonicalPositiveAmount(row.gramsPerTree) && isCanonicalPositiveTreeCount(row.treeCount)) {
          const calc = computeProductsDose(
            [
              {
                productCode: row.productCode || 'P',
                gramsPerTree: row.gramsPerTree,
                fractions: { N: nF, P2O5: pF, K2O: kF },
                labelEvidence: row.labelEvidence || 'evidence',
              },
            ],
            row.treeCount
          );
          previewTotal = addNutrients(previewTotal, calc.total);
        }
      }
    }
  } catch {
    // Wait for explicit submit validation
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!profile) {
      setFormError(t('Cần lưu Hồ sơ khu vực trước khi đối soát chu kỳ.'));
      return;
    }
    if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
      setFormError(t('Ngày bắt đầu chu kỳ không hợp lệ.'));
      return;
    }

    const effectiveApplications: CycleBaselineApplication[] = [];
    if (!knownNoApplications) {
      if (applications.length === 0) {
        setFormError(
          t('Vui lòng thêm ít nhất một lần bón đã thực hiện hoặc đánh dấu xác nhận chưa bón lần nào trong chu kỳ.')
        );
        return;
      }
      for (let i = 0; i < applications.length; i += 1) {
        const row = applications[i];
        if (!isValidIsoDate(row.performedDate) || row.performedDate < startDate || row.performedDate >= endDate || row.performedDate > todayHoChiMinhDate()) {
          setFormError(t('Ngày bón ở dòng #{0} phải nằm trong chu kỳ và không vượt quá hôm nay.', [i + 1]));
          return;
        }
        if (!isCanonicalPositiveTreeCount(row.treeCount.trim())) {
          setFormError(t('Số cây thực tế ở dòng #{0} không hợp lệ.', [i + 1]));
          return;
        }
        if (!isCanonicalPositiveAmount(row.gramsPerTree.trim())) {
          setFormError(t('Khối lượng phân (g/cây) ở dòng #{0} phải lớn hơn 0.', [i + 1]));
          return;
        }
        const nF = normalizePercentInputToFraction(row.nPercent || '0');
        const pF = normalizePercentInputToFraction(row.p2o5Percent || '0');
        const kF = normalizePercentInputToFraction(row.k2oPercent || '0');
        if (!nF || !pF || !kF) {
          setFormError(t('Tỷ lệ % N - P2O5 - K2O ở dòng #{0} không hợp lệ.', [i + 1]));
          return;
        }
        let productCode: string;
        let labelEvidence: string;
        let evidenceReference: string;
        try {
          productCode = validateCareText(normalizeCareText(row.productCode), 'productCode', 160);
          labelEvidence = validateCareText(normalizeCareText(row.labelEvidence), 'labelEvidence', 2000);
          evidenceReference = validateCareText(normalizeCareText(row.evidenceReference), 'evidenceReference', 2000);
        } catch {
          setFormError(t('Tên sản phẩm, căn cứ nhãn và ghi chú kiểm chứng ở dòng #{0} không được để trống.', [i + 1]));
          return;
        }
        const product: FertilizerProductInput = {
          productCode,
          gramsPerTree: row.gramsPerTree.trim(),
          fractions: { N: nF, P2O5: pF, K2O: kF },
          labelEvidence,
        };
        effectiveApplications.push({
          applicationId: row.applicationId,
          performedDate: row.performedDate,
          treeCount: row.treeCount.trim(),
          products: [product],
          evidenceReference,
        });
      }
    }

    const res = await onReconcile(
      {
        expectedCycleVersion: cycle?.version ?? '0',
        profileRevisionId: profile.id,
        startDate,
        endDate,
        effectiveApplications,
        knownNoApplications: knownNoApplications && effectiveApplications.length === 0,
        reviewedHistoryEpoch: cycle?.history_epoch ?? '0',
      },
      t('Đối soát chu kỳ khu vực {0}', [zoneCode])
    );
    if (res.ok) {
      hasLocalEditsRef.current = false;
    }
  };

  return (
    <div className="space-y-5">
      <CareStepper activeStep="cycle" onSelectStep={onSelectStep} />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_330px] gap-5 items-start">
        <form
          onSubmit={handleSubmit}
          noValidate
          className="rounded-2xl border border-border bg-surface p-5 sm:p-6 shadow-xs space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-text">{t('Đối soát chu kỳ 1 năm')}</h2>
            {cycle ? (
              <CareBadge tone={epochMismatch ? 'warning' : 'success'}>
                {epochMismatch ? t('Cần đối soát lại') : t('Đang mở')}
              </CareBadge>
            ) : (
              <CareBadge tone="neutral">{t('Chu kỳ mới')}</CareBadge>
            )}
          </div>

          {!profile && (
            <CareNoticeBanner
              tone="warning"
              icon="warning"
              title={t('Chưa có hồ sơ khu vực')}
              description={t('Hãy hoàn tất Bước 1 (Hồ sơ) trước khi xác nhận chu kỳ.')}
            />
          )}

          {epochMismatch && (
            <CareNoticeBanner
              tone="warning"
              icon="history"
              title={t('Có nhật ký chăm sóc thông thường mới chưa đối soát')}
              description={t(
                'Hệ thống phát hiện lịch sử khu vực đã thay đổi (epoch {0} > đã đối soát {1}). Hãy kiểm tra và xác nhận lại các lần bón đầu chu kỳ trước khi lên lịch bón mới.',
                [cycle?.history_epoch ?? '1', cycle?.reconciled_epoch ?? '0']
              )}
            />
          )}

          {(formError || serverError) && (
            <CareNoticeBanner
              tone="error"
              role="alert"
              icon="error"
              title={t('Không thể lưu đối soát chu kỳ')}
              description={formError ?? serverError?.message}
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-text">{t('Ngày bắt đầu chu kỳ')} *</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  hasLocalEditsRef.current = true;
                  setStartDate(e.target.value);
                }}
                disabled={Boolean(cycle)}
                className="w-full min-h-[44px] h-11 px-3.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text disabled:bg-bg disabled:text-text-muted"
              />
            </label>

            <div className="space-y-1.5">
              <span className="text-sm font-semibold text-text">{t('Ngày kết thúc chu kỳ (1 năm)')}</span>
              <div className="min-h-[44px] h-11 px-3.5 rounded-lg border border-border bg-bg flex items-center text-sm text-text">
                {formatIsoDateDisplay(endDate)}
              </div>
            </div>
          </div>

          <label className="flex items-start gap-3 p-3.5 rounded-xl border border-border bg-bg/50 cursor-pointer min-h-[44px]">
            <input
              type="checkbox"
              checked={knownNoApplications}
              onChange={(e) => {
                hasLocalEditsRef.current = true;
                setKnownNoApplications(e.target.checked);
                if (e.target.checked) setApplications([]);
              }}
              className="mt-0.5 w-5 h-5 accent-brand-primary shrink-0 cursor-pointer"
            />
            <span className="text-sm font-medium text-text leading-snug">
              {t('Tôi xác nhận chưa bón phân lần nào trong chu kỳ này (nền tích lũy = 0).')}
            </span>
          </label>

          {!knownNoApplications && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-text">
                  {t('Các lần đã bón đầu chu kỳ (theo N · P₂O₅ · K₂O trên nhãn)')}
                </h3>
                <button
                  type="button"
                  onClick={addApplicationRow}
                  className="min-h-[44px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-brand-primary cursor-pointer"
                >
                  + {t('Thêm lần đã bón')}
                </button>
              </div>

              {applications.map((row, idx) => (
                <div
                  key={row.applicationId}
                  className="rounded-xl border border-border bg-bg/40 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-text">
                      {t('Lần bón #{0}', [idx + 1])}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeRow(idx)}
                      className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-status-error hover:bg-status-error-bg cursor-pointer"
                    >
                      {t('Xóa dòng')}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-text-secondary">{t('Ngày bón')} *</span>
                      <input
                        type="date"
                        value={row.performedDate}
                        onChange={(e) => updateRow(idx, { performedDate: e.target.value })}
                        className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-text-secondary">{t('Số cây thực tế')} *</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={row.treeCount}
                        onChange={(e) => updateRow(idx, { treeCount: e.target.value })}
                        className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-text-secondary">{t('Lượng g / cây')} *</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={row.gramsPerTree}
                        onChange={(e) => updateRow(idx, { gramsPerTree: e.target.value })}
                        placeholder="100"
                        className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <label className="block space-y-1 sm:col-span-1">
                      <span className="text-xs font-semibold text-text-secondary">{t('Tên / mã phân')} *</span>
                      <input
                        type="text"
                        value={row.productCode}
                        onChange={(e) => updateRow(idx, { productCode: e.target.value })}
                        placeholder="NPK 20-10-10"
                        className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-text-secondary">% N</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={row.nPercent}
                        onChange={(e) => updateRow(idx, { nPercent: e.target.value })}
                        placeholder="20"
                        className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-text-secondary">% P₂O₅</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={row.p2o5Percent}
                        onChange={(e) => updateRow(idx, { p2o5Percent: e.target.value })}
                        placeholder="10"
                        className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-text-secondary">% K₂O</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={row.k2oPercent}
                        onChange={(e) => updateRow(idx, { k2oPercent: e.target.value })}
                        placeholder="10"
                        className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-text-secondary">{t('Thông tin nhãn bao bì')} *</span>
                      <input
                        type="text"
                        value={row.labelEvidence}
                        onChange={(e) => updateRow(idx, { labelEvidence: e.target.value })}
                        placeholder={t('Ghi nhãn thực tế: N-P2O5-K2O...')}
                        className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-text-secondary">{t('Căn cứ đối soát')} *</span>
                      <input
                        type="text"
                        value={row.evidenceReference}
                        onChange={(e) => updateRow(idx, { evidenceReference: e.target.value })}
                        placeholder={t('Sổ nhật ký ngày ...')}
                        className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}

          {cycle && (
            <CareTechnicalDetails
              items={[
                { label: 'cycleId', value: cycle.id },
                { label: 'cycleVersion', value: cycle.version },
                { label: 'historyEpoch', value: cycle.history_epoch },
                { label: 'reconciledEpoch', value: cycle.reconciled_epoch },
              ]}
            />
          )}

          <div className="pt-2 border-t border-border flex flex-wrap justify-end gap-3">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
            >
              {t('Quay lại')}
            </button>
            <button
              type="submit"
              disabled={isMutating || !profile}
              className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
            >
              {isMutating ? t('Đang đối soát...') : t('Xác nhận đối soát và tiếp tục')}
            </button>
          </div>
        </form>

        <aside className="space-y-4">
          <CareNoticeBanner
            tone="info"
            icon="science"
            title={t('Phân biệt N · P₂O₅ · K₂O với P, K nguyên tố')}
            description={t(
              'Hệ thống quy đổi phần trăm (%) trên nhãn bao bì sang hệ số thập phân chính xác trên đơn vị N, P₂O₅ và K₂O; không tự suy đổi sang P hay K nguyên tố.'
            )}
          />

          <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-2">
            <h3 className="text-base font-bold text-text">{t('Nền tích lũy đầu chu kỳ')}</h3>
            <dl className="space-y-1.5 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-text-secondary">N ({t('toàn khu')})</dt>
                <dd className="font-semibold text-text">{formatDecimalDisplay(previewTotal.N, locale)} g</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-text-secondary">P₂O₅ ({t('toàn khu')})</dt>
                <dd className="font-semibold text-text">{formatDecimalDisplay(previewTotal.P2O5, locale)} g</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-text-secondary">K₂O ({t('toàn khu')})</dt>
                <dd className="font-semibold text-text">{formatDecimalDisplay(previewTotal.K2O, locale)} g</dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>
    </div>
  );
}
