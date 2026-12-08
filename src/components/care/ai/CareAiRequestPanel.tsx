import { useState, type FormEvent } from 'react';
import { t } from '../../../i18n';
import type {
  CapabilitiesView,
  CareApiErrorInfo,
  CareTaskKind,
  CareZoneContext,
} from '../../../types/carePlan';
import type { CareAiActiveMutation, CareAiView } from '../../../types/careAiProposal';
import { countUnicodeScalars, normalizeCareText, validateCareText } from '../../../utils/carePlanCanonical';
import {
  addDaysIsoDate,
  daysBetweenIsoDates,
  isValidIsoDate,
  todayHoChiMinhDate,
} from '../../../utils/carePlanDecimal';
import { CareBadge, CareNoticeBanner } from '../CareCommon';
import { CareAiInputBasisContent, CareAiStepRibbon } from './CareAiCommon';

const TASK_KIND_OPTIONS: Array<{ value: CareTaskKind; label: string }> = [
  { value: 'FERTILIZE', label: 'Đề xuất bón phân' },
  { value: 'IRRIGATION_CHECK', label: 'Kiểm tra điều kiện tưới' },
  { value: 'INSPECT', label: 'Kiểm tra tình trạng cây' },
  { value: 'OTHER', label: 'Chăm sóc khác' },
];

export function CareAiRequestPanel({
  capabilities,
  context,
  existingUnexpiredProposal = null,
  isContextLoading = false,
  isSubmitting = false,
  activeMutation = null,
  serverError,
  initialInvalid = false,
  initialStartDate,
  initialEndDate,
  onSubmitRequest,
  onOpenExistingProposal,
  onGoManualPlan,
  onBackToCalendar,
  onGoProfile,
  onGoCycle,
}: {
  capabilities: CapabilitiesView | null;
  context: CareZoneContext | null;
  existingUnexpiredProposal?: CareAiView | null;
  isContextLoading?: boolean;
  isSubmitting?: boolean;
  activeMutation?: CareAiActiveMutation | null;
  serverError: CareApiErrorInfo | null;
  initialInvalid?: boolean;
  initialStartDate?: string;
  initialEndDate?: string;
  onSubmitRequest: (params: {
    windowStart: string;
    windowEnd: string;
    objective: string;
    requestedKinds: CareTaskKind[];
    expectedProfileHash: string;
    expectedCycleVersion: string;
    todayIso: string;
  }) => Promise<unknown>;
  onOpenExistingProposal?: () => void;
  onGoManualPlan: () => void;
  onBackToCalendar: () => void;
  onGoProfile: () => void;
  onGoCycle: () => void;
}) {
  const todayIso = initialStartDate ?? todayHoChiMinhDate();
  const [objective, setObjective] = useState(
    t('Lập kế hoạch chăm sóc cho nhóm cây kiến thiết cơ bản trong hai tuần.')
  );
  const [windowStart, setWindowStart] = useState(initialStartDate ?? todayIso);
  const [windowEnd, setWindowEnd] = useState(
    initialEndDate ??
      (initialInvalid ? addDaysIsoDate(todayIso, 31) : addDaysIsoDate(todayIso, 13))
  );
  const [selectedKinds, setSelectedKinds] = useState<CareTaskKind[]>([
    'FERTILIZE',
    'IRRIGATION_CHECK',
    'INSPECT',
  ]);
  const [validationError, setValidationError] = useState<string | null>(
    initialInvalid
      ? t('Chọn khoảng không quá 30 ngày. Ngày bắt đầu không được ở quá khứ.')
      : null
  );

  if (isContextLoading) {
    return (
      <div className="space-y-4">
        <CareAiStepRibbon currentStep={1} />
        <section className="rounded-2xl border border-border bg-surface p-6 max-w-3xl mx-auto space-y-4">
          <h2 className="text-lg font-bold text-text">{t('Đang tải dữ liệu đầu vào')}</h2>
          <p className="text-sm text-text-secondary">
            {t('Chưa gửi yêu cầu AI. Không điền số 0 vào dữ liệu chưa tải được.')}
          </p>
          <button
            type="button"
            disabled
            className="min-h-[44px] px-5 rounded-lg bg-brand-primary text-white text-sm font-semibold opacity-60 cursor-not-allowed"
          >
            {t('Đang tải…')}
          </button>
        </section>
      </div>
    );
  }

  const aiCaps = capabilities?.aiProposal;
  const aiOff = Boolean(aiCaps && !aiCaps.enabled);
  const aiReady = Boolean(aiCaps?.enabled && aiCaps.newAdmissionReady !== false);

  if (aiOff) {
    return (
      <div className="space-y-4">
        <CareAiStepRibbon currentStep={1} />
        <section className="rounded-2xl border border-border bg-surface p-6 max-w-3xl mx-auto space-y-4">
          <CareBadge tone="neutral">{t('Chưa tạo lịch mới')}</CareBadge>
          <h2 className="text-xl font-bold text-text">{t('Tạo đề xuất AI đang tắt')}</h2>
          <p className="text-sm text-text-secondary">
            {t(
              'Lịch chăm sóc hiện có và lập lịch thủ công vẫn dùng được. Không gửi yêu cầu AI mới từ màn hình này.'
            )}
          </p>
          {existingUnexpiredProposal && onOpenExistingProposal && (
            <CareNoticeBanner
              tone="warning"
              icon="history"
              title={t('Có đề xuất cũ còn hiệu lực')}
              description={t(
                'Đề xuất trước đó vẫn đọc lại được và có thể tạo bản nháp nếu kiểm tra hiện tại đạt yêu cầu.'
              )}
            >
              <button
                type="button"
                onClick={onOpenExistingProposal}
                className="min-h-[44px] px-4 rounded-lg bg-brand-primary text-white text-xs sm:text-sm font-semibold cursor-pointer mt-1"
              >
                {t('Đọc lại đề xuất còn hạn')}
              </button>
            </CareNoticeBanner>
          )}
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={onGoManualPlan}
              className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold cursor-pointer"
            >
              {t('Tiếp tục lập lịch thủ công')}
            </button>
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

  const profileMissing = !context?.profile;
  const cycleMissing = !context?.cycle;
  const cycleUnreconciled = Boolean(
    context?.cycle && context.cycle.history_epoch !== context.cycle.reconciled_epoch
  );

  const normalizedObjective = normalizeCareText(objective);
  const scalarCount = countUnicodeScalars(normalizedObjective);

  const toggleKind = (kind: CareTaskKind) => {
    setValidationError(null);
    setSelectedKinds((prev) =>
      prev.includes(kind) ? prev.filter((item) => item !== kind) : [...prev, kind]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (profileMissing || cycleMissing || cycleUnreconciled || !context?.profile || !context?.cycle) {
      setValidationError(
        t('Cần hồ sơ khu vực và chu kỳ đã đối soát trước khi gửi yêu cầu AI.')
      );
      return;
    }

    if (!isValidIsoDate(windowStart) || !isValidIsoDate(windowEnd)) {
      setValidationError(t('Ngày bắt đầu hoặc kết thúc không hợp lệ.'));
      return;
    }
    if (windowStart < todayIso) {
      setValidationError(t('Ngày bắt đầu không được ở quá khứ.'));
      return;
    }
    const span = daysBetweenIsoDates(windowStart, windowEnd);
    if (span < 0 || span >= 30) {
      setValidationError(t('Chọn khoảng không quá 30 ngày (tối thiểu 1 ngày, theo giờ UTC+7).'));
      return;
    }
    if (scalarCount === 0 || scalarCount > 1000) {
      setValidationError(t('Mục tiêu chăm sóc phải từ 1 đến 1.000 ký tự Unicode hợp lệ.'));
      return;
    }
    try {
      validateCareText(normalizedObjective, 'objective', 2000);
    } catch {
      setValidationError(t('Mục tiêu chăm sóc chứa ký tự điều khiển hoặc mã UTF-16 không hợp lệ.'));
      return;
    }
    if (selectedKinds.length === 0) {
      setValidationError(t('Chọn ít nhất một loại công việc để AI lập đề xuất.'));
      return;
    }

    await onSubmitRequest({
      windowStart,
      windowEnd,
      objective: normalizedObjective,
      requestedKinds: selectedKinds,
      expectedProfileHash: context.profile.snapshot_hash,
      expectedCycleVersion: context.cycle.version,
      todayIso,
    });
  };

  return (
    <div className="space-y-5">
      <CareAiStepRibbon currentStep={1} />

      {(profileMissing || cycleMissing || cycleUnreconciled) && (
        <CareNoticeBanner
          tone="warning"
          role="alert"
          icon="info"
          title={t('Cần hoàn tất hồ sơ và đối soát chu kỳ')}
          description={t(
            'Để gửi yêu cầu AI hợp lệ, khu vực cần có hồ sơ số cây đã xác nhận và chu kỳ đang mở đã đối soát lịch sử.'
          )}
        >
          <div className="flex flex-wrap gap-2 mt-1">
            {profileMissing ? (
              <button
                type="button"
                onClick={onGoProfile}
                className="min-h-[44px] px-4 rounded-lg bg-brand-primary text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                {t('Thiết lập hồ sơ khu vực')}
              </button>
            ) : (
              <button
                type="button"
                onClick={onGoCycle}
                className="min-h-[44px] px-4 rounded-lg bg-brand-primary text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                {t('Đối soát chu kỳ')}
              </button>
            )}
          </div>
        </CareNoticeBanner>
      )}

      {serverError && (
        <CareNoticeBanner
          tone="error"
          role="alert"
          icon="error"
          title={t('Không thể gửi yêu cầu AI')}
          description={serverError.message}
        />
      )}

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.46fr)_minmax(0,1fr)] gap-5 items-start">
          <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-text">{t('Bạn muốn lên kế hoạch gì?')}</h2>
              <CareBadge tone="info">{t('1–30 ngày')}</CareBadge>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="ai-objective" className="block text-sm font-semibold text-text">
                {t('Mục tiêu chăm sóc')}
              </label>
              <textarea
                id="ai-objective"
                rows={3}
                value={objective}
                onChange={(e) => {
                  setObjective(e.target.value);
                  setValidationError(null);
                }}
                aria-invalid={scalarCount === 0 || scalarCount > 1000}
                placeholder={t(
                  'Ví dụ: lập lịch kiểm tra và bón phân cho nhóm cây trong 2 tuần tới'
                )}
                className="w-full min-h-[104px] px-3 py-2.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
              />
              <p className="text-xs text-text-secondary text-right tabular-nums">
                {scalarCount} / 1000
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <label htmlFor="ai-from-date" className="block text-sm font-semibold text-text">
                  {t('Từ ngày')}
                </label>
                <input
                  id="ai-from-date"
                  type="date"
                  value={windowStart}
                  min={todayIso}
                  onChange={(e) => {
                    setWindowStart(e.target.value);
                    setValidationError(null);
                  }}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="ai-to-date" className="block text-sm font-semibold text-text">
                  {t('Đến ngày')}
                </label>
                <input
                  id="ai-to-date"
                  type="date"
                  value={windowEnd}
                  min={windowStart || todayIso}
                  onChange={(e) => {
                    setWindowEnd(e.target.value);
                    setValidationError(null);
                  }}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                />
              </div>
            </div>

            <p className="text-xs text-text-secondary">
              {t('Ngày theo giờ Việt Nam (UTC+7), bao gồm cả hai ngày.')}
            </p>

            {validationError && (
              <CareNoticeBanner
                tone="error"
                role="alert"
                icon="error"
                title={validationError}
              />
            )}

            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-text">{t('Loại công việc')}</legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {TASK_KIND_OPTIONS.map((opt) => {
                  const checked = selectedKinds.includes(opt.value);
                  return (
                    <label
                      key={opt.value}
                      className="min-h-[48px] px-3 py-2 rounded-lg border border-border bg-bg/30 flex items-center gap-2.5 text-sm text-text cursor-pointer hover:bg-surface-hover"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleKind(opt.value)}
                        className="w-5 h-5 accent-brand-primary shrink-0"
                      />
                      <span>{t(opt.label)}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <p className="text-xs text-text-secondary">
              {t(
                'Một yêu cầu mới có thể sử dụng dịch vụ AI. Tải lại trạng thái của yêu cầu cũ không tạo lượt gọi mới.'
              )}
            </p>
          </section>

          <div className="space-y-4">
            <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-text">{t('Căn cứ sẽ được sử dụng')}</h2>
                <CareBadge tone="neutral">{t('Chụp trước khi lập đề xuất')}</CareBadge>
              </div>
              <CareAiInputBasisContent
                profile={context?.profile?.snapshot ?? null}
                basis={{
                  observations: [],
                  weather: null,
                  weatherAsOf: null,
                  observationQuality: null,
                }}
              />
              <p className="rounded-xl border border-dashed border-border p-3 text-xs text-text-secondary">
                {t('Nguồn tri thức được truy xuất sau khi gửi yêu cầu.')}
              </p>
            </section>

            <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-2">
              <h3 className="text-sm font-bold text-text">
                {t('Điều kiện để đề xuất liều lượng')}
              </h3>
              <p className="text-xs text-text-secondary leading-relaxed">
                {t(
                  'Cần nhóm cây đã xác nhận, chu kỳ đã đối soát và đúng một khung liều được thẩm định phù hợp. Thiếu căn cứ sẽ dừng, không tự điền liều lượng.'
                )}
              </p>
            </section>
          </div>
        </div>

        <section
          data-testid="ai-action-footer"
          className="md:sticky md:bottom-0 z-10 rounded-2xl border border-border bg-surface p-4 shadow-sm md:shadow-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <p className="text-xs sm:text-sm font-medium text-text-secondary">
            {t('AI đề xuất · Hệ thống kiểm tra · Bạn quyết định')}
          </p>
          <div className="flex flex-col sm:items-end gap-1">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onBackToCalendar}
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
              >
                {t('Để sau')}
              </button>
              <button
                type="submit"
                disabled={isSubmitting || !aiReady || profileMissing || cycleMissing || cycleUnreconciled}
                className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {isSubmitting && activeMutation?.kind === 'AI_ADMIT'
                  ? t('Đang gửi yêu cầu…')
                  : t('Yêu cầu AI đề xuất')}
              </button>
            </div>
            {isSubmitting && activeMutation && activeMutation.kind !== 'AI_ADMIT' && (
              <p className="text-[11px] font-medium text-text-secondary" role="status">
                {t('Đang có thao tác AI khác đang gửi; tạm khóa thao tác mới trong lúc chờ phản hồi.')}
              </p>
            )}
            <p className="text-[11px] text-text-secondary">
              {t('Không tạo lịch đang hoạt động.')}
            </p>
          </div>
        </section>
      </form>
    </div>
  );
}
