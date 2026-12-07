import { useState, type FormEvent } from 'react';
import { t, getLocale } from '../../i18n';
import type {
  CareApiErrorInfo,
  CareTaskRow,
  FertilizerProductInput,
} from '../../types/carePlan';
import { normalizeCareText, validateCareText } from '../../utils/carePlanCanonical';
import {
  computeProductsDose,
  formatDecimalDisplay,
  fractionToPercentString,
  isCanonicalPositiveAmount,
  isCanonicalPositiveTreeCount,
  normalizePercentInputToFraction,
} from '../../utils/carePlanDecimal';
import { CareBadge, CareNoticeBanner } from './CareCommon';

interface ActualProductRow {
  productCode: string;
  gramsPerTree: string;
  nPercent: string;
  p2o5Percent: string;
  k2oPercent: string;
  labelEvidence: string;
}

function defaultLocalDatetime(): string {
  // Represent local date/time cleanly as YYYY-MM-DDTHH:mm in Asia/Ho_Chi_Minh
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return fmt.format(now).replace(' ', 'T');
}

function localHoChiMinhDatetimeToIsoUtc(localValue: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(localValue)) return null;
  const parsed = new Date(`${localValue}:00+07:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function CareExecutionAndCorrection({
  task,
  mode,
  isMutating,
  serverError,
  initialOverBudget = false,
  initialReportedNotValidated = false,
  onSubmitCompletion,
  onCancel,
}: {
  task: CareTaskRow;
  mode: 'complete' | 'correct';
  isMutating: boolean;
  serverError: CareApiErrorInfo | null;
  initialOverBudget?: boolean;
  initialReportedNotValidated?: boolean;
  onSubmitCompletion: (
    kind: 'COMPLETE_TASK' | 'CORRECT_EXECUTION',
    payload: Record<string, unknown>,
    summary: string
  ) => Promise<{ ok: boolean }>;
  onCancel: () => void;
}) {
  const locale = getLocale();
  const isFertilizer = task.approved_payload.kind === 'FERTILIZE';
  const latestExec = task.executions?.[task.executions.length - 1] ?? null;

  const initialSeedProducts =
    mode === 'correct' && latestExec?.actualProducts?.length
      ? latestExec.actualProducts
      : task.approved_payload.products ?? [];

  const [performedLocal, setPerformedLocal] = useState(defaultLocalDatetime);
  const [actualTreeCount, setActualTreeCount] = useState(
    mode === 'correct' && latestExec
      ? latestExec.actualTreeCount
      : task.approved_payload.treeCount ?? ''
  );
  const [products, setProducts] = useState<ActualProductRow[]>(() =>
    isFertilizer
      ? initialSeedProducts.map((p) => ({
          productCode: p.productCode,
          gramsPerTree: p.gramsPerTree,
          nPercent: fractionToPercentString(p.fractions.N),
          p2o5Percent: fractionToPercentString(p.fractions.P2O5),
          k2oPercent: fractionToPercentString(p.fractions.K2O),
          labelEvidence: p.labelEvidence,
        }))
      : []
  );
  const [note, setNote] = useState(mode === 'correct' ? latestExec?.note ?? '' : '');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  let previewDose: ReturnType<typeof computeProductsDose> | null = null;
  if (isFertilizer && products.length > 0 && isCanonicalPositiveTreeCount(actualTreeCount.trim())) {
    try {
      const converted: FertilizerProductInput[] = products.map((row) => ({
        productCode: row.productCode || 'SP',
        gramsPerTree: row.gramsPerTree.trim(),
        fractions: {
          N: normalizePercentInputToFraction(row.nPercent || '0') ?? '0',
          P2O5: normalizePercentInputToFraction(row.p2o5Percent || '0') ?? '0',
          K2O: normalizePercentInputToFraction(row.k2oPercent || '0') ?? '0',
        },
        labelEvidence: row.labelEvidence || 'Nhãn bao bì',
      }));
      previewDose = computeProductsDose(converted, actualTreeCount.trim());
    } catch {
      previewDose = null;
    }
  }

  const updateProduct = (idx: number, patch: Partial<ActualProductRow>) => {
    setProducts((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const performedAtIso = localHoChiMinhDatetimeToIsoUtc(performedLocal);
    if (!performedAtIso || new Date(performedAtIso).getTime() > Date.now()) {
      setFormError(t('Thời điểm thực hiện không hợp lệ hoặc vượt quá thời điểm hiện tại.'));
      return;
    }

    if (!isCanonicalPositiveTreeCount(actualTreeCount.trim())) {
      setFormError(t('Số cây thực tế đã thực hiện phải là số nguyên dương (1–100.000).'));
      return;
    }

    let cleanNote: string | null = null;
    if (note.trim().length > 0) {
      cleanNote = validateCareText(normalizeCareText(note), 'note', 2000);
    }

    let actualProducts: FertilizerProductInput[] = [];
    if (isFertilizer) {
      if (products.length === 0) {
        setFormError(t('Công việc bón phân phải ghi nhận ít nhất một sản phẩm thực tế đã bón.'));
        return;
      }
      for (let i = 0; i < products.length; i += 1) {
        const row = products[i];
        if (!isCanonicalPositiveAmount(row.gramsPerTree.trim())) {
          setFormError(t('Sản phẩm #{0}: lượng g/cây phải lớn hơn 0.', [i + 1]));
          return;
        }
        const nF = normalizePercentInputToFraction(row.nPercent || '0');
        const pF = normalizePercentInputToFraction(row.p2o5Percent || '0');
        const kF = normalizePercentInputToFraction(row.k2oPercent || '0');
        if (!nF || !pF || !kF) {
          setFormError(t('Sản phẩm #{0}: phần trăm N / P2O5 / K2O không hợp lệ.', [i + 1]));
          return;
        }
        let code: string;
        let evidence: string;
        try {
          code = validateCareText(normalizeCareText(row.productCode), 'productCode', 160);
          evidence = validateCareText(normalizeCareText(row.labelEvidence), 'labelEvidence', 2000);
        } catch {
          setFormError(t('Sản phẩm #{0}: thiếu tên phân hoặc thông tin nhãn bao bì.', [i + 1]));
          return;
        }
        actualProducts.push({
          productCode: code,
          gramsPerTree: row.gramsPerTree.trim(),
          fractions: { N: nF, P2O5: pF, K2O: kF },
          labelEvidence: evidence,
        });
      }
    }

    if (mode === 'correct') {
      if (!latestExec) {
        setFormError(t('Không tìm thấy bản ghi thực hiện gốc để cải chính.'));
        return;
      }
      let cleanReason: string;
      try {
        cleanReason = validateCareText(normalizeCareText(reason), 'reason', 2000);
      } catch {
        setFormError(t('Vui lòng nhập lý do cải chính bản ghi.'));
        return;
      }
      await onSubmitCompletion(
        'CORRECT_EXECUTION',
        {
          executionId: latestExec.id,
          expectedCycleVersion: '1', // overidden accurately by page wrapper using current cycle.version
          performedAt: performedAtIso,
          actualTreeCount: actualTreeCount.trim(),
          actualProducts,
          note: cleanNote,
          reason: cleanReason,
        },
        t('Cải chính công việc: {0}', [task.approved_payload.title])
      );
      return;
    }

    await onSubmitCompletion(
      'COMPLETE_TASK',
      {
        taskId: task.id,
        expectedTaskVersion: task.version,
        expectedCycleVersion: '1', // overridden by page wrapper using current cycle.version
        performedAt: performedAtIso,
        actualTreeCount: actualTreeCount.trim(),
        actualProducts,
        note: cleanNote,
      },
      t('Ghi nhận thực tế: {0}', [task.approved_payload.title])
    );
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-2xl border border-border bg-surface p-5 sm:p-6 shadow-xs max-w-4xl space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-text">
          {mode === 'correct'
            ? t('Cải chính bản ghi thực hiện')
            : isFertilizer
            ? t('Ghi nhận bón phân thực tế')
            : t('Ghi nhận kiểm tra thực tế')}
        </h2>
        <CareBadge tone={mode === 'correct' ? 'warning' : 'info'}>
          {mode === 'correct' ? t('Ghi thêm bản ghi cải chính (không xóa lịch sử cũ)') : t('Ghi nhận sự thật thực tế')}
        </CareBadge>
      </div>

      {!isFertilizer ? (
        <CareNoticeBanner
          tone="info"
          icon="fact_check"
          title={t('Ghi nhận việc kiểm tra thực sự đã làm')}
          description={t('Không tính hoặc nhập sản phẩm phân cho công việc kiểm tra này.')}
        />
      ) : (
        <CareNoticeBanner
          tone={initialOverBudget || initialReportedNotValidated ? 'warning' : 'info'}
          icon="science"
          title={
            initialOverBudget
              ? t('Ghi nhận trung thực lượng đã bón (kể cả khi vượt ngưỡng trần chu kỳ)')
              : initialReportedNotValidated
              ? t('Khác công thức dự kiến — sẽ gắn nhãn tự khai báo cần rà soát')
              : t('Nhập đúng lượng sản phẩm đã bón ngoài vườn')
          }
          description={
            initialOverBudget
              ? t('Hệ thống vẫn lưu sự thật đã bón và chuyển trạng thái chu kỳ sang Cần đối soát (NEEDS_REVIEW).')
              : initialReportedNotValidated
              ? t('Khi sản phẩm hoặc liều lượng khác với công thức đã duyệt, bản ghi được đánh dấu REPORTED_NOT_VALIDATED.')
              : mode === 'correct'
              ? t('Cải chính sẽ cộng gộp chính xác bằng hiệu số, tuyệt đối không nhân đôi lần ghi nhận cũ.')
              : t('Hệ thống không chặn ghi nhận sự thật; sự sai khác sẽ kích hoạt cờ rà soát chu kỳ.')
          }
        />
      )}

      {(formError || serverError) && (
        <CareNoticeBanner
          tone="error"
          role="alert"
          icon="error"
          title={t('Không thể lưu ghi nhận thực tế')}
          description={formError ?? serverError?.message}
        />
      )}

      <div className="space-y-4">
        <p className="text-base font-bold text-text">{task.approved_payload.title}</p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-text">
              {isFertilizer ? t('Thời điểm đã bón (UTC+7)') : t('Thời điểm đã kiểm tra (UTC+7)')} *
            </span>
            <input
              type="datetime-local"
              value={performedLocal}
              onChange={(e) => setPerformedLocal(e.target.value)}
              className="w-full min-h-[44px] h-11 px-3.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-text">
              {isFertilizer ? t('Số cây đã bón thực tế') : t('Số cây đã kiểm tra')} *
            </span>
            <input
              type="text"
              inputMode="numeric"
              value={actualTreeCount}
              onChange={(e) => setActualTreeCount(e.target.value)}
              className="w-full min-h-[44px] h-11 px-3.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
            />
          </label>
        </div>

        {isFertilizer && (
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-text">{t('Sản phẩm đã sử dụng')}</h3>
            {products.map((row, idx) => (
              <div key={idx} className="rounded-xl border border-border bg-bg/40 p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-text-secondary">{t('Tên / mã sản phẩm')} *</span>
                    <input
                      type="text"
                      value={row.productCode}
                      onChange={(e) => updateProduct(idx, { productCode: e.target.value })}
                      className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-text-secondary">{t('Khối lượng g / cây')} *</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={row.gramsPerTree}
                      onChange={(e) => updateProduct(idx, { gramsPerTree: e.target.value })}
                      className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-text-secondary">% N</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={row.nPercent}
                      onChange={(e) => updateProduct(idx, { nPercent: e.target.value })}
                      className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-text-secondary">% P₂O₅</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={row.p2o5Percent}
                      onChange={(e) => updateProduct(idx, { p2o5Percent: e.target.value })}
                      className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-text-secondary">% K₂O</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={row.k2oPercent}
                      onChange={(e) => updateProduct(idx, { k2oPercent: e.target.value })}
                      className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-text-secondary">{t('Thông tin nhãn bao bì')} *</span>
                  <input
                    type="text"
                    value={row.labelEvidence}
                    onChange={(e) => updateProduct(idx, { labelEvidence: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                  />
                </label>
              </div>
            ))}

            {previewDose && (
              <div className="rounded-xl border border-border bg-bg/50 px-4 py-3 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-text">{t('Quy đổi dinh dưỡng toàn khu lần này:')}</span>
                <span className="font-mono text-text">
                  N {formatDecimalDisplay(previewDose.total.N, locale)}g · P₂O₅ {formatDecimalDisplay(previewDose.total.P2O5, locale)}g · K₂O {formatDecimalDisplay(previewDose.total.K2O, locale)}g
                </span>
              </div>
            )}
          </div>
        )}

        {mode === 'correct' && (
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-text">{t('Lý do cải chính')} *</span>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t('Ví dụ: Nhập nhầm số lượng cây thực tế...')}
              className="w-full min-h-[44px] h-11 px-3.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
            />
          </label>
        )}

        <label className="block space-y-1.5">
          <span className="text-sm font-semibold text-text">
            {isFertilizer ? t('Ghi chú thực địa (tùy chọn)') : t('Kết quả kiểm tra / ghi chú')}
          </span>
          <textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
          />
        </label>
      </div>

      <div className="pt-2 border-t border-border flex flex-wrap justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
        >
          {t('Quay lại')}
        </button>
        <button
          type="submit"
          disabled={isMutating}
          className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
        >
          {isMutating
            ? t('Đang ghi nhận...')
            : mode === 'correct'
            ? t('Xác nhận cải chính')
            : t('Xác nhận ghi nhận thực tế')}
        </button>
      </div>
    </form>
  );
}
