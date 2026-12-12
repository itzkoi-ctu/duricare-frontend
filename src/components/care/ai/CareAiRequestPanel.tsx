import { useRef, useState, type FormEvent } from 'react';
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
  computeCycleAiWindowDefaults,
  formatIsoDateDisplay,
  isValidIsoDate,
  todayHoChiMinhDate,
  validateCareAiDateRange,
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
  initialDraft = null,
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
  initialDraft?: {
    objective: string;
    windowStart?: string;
    windowEnd?: string;
    windowDaysHint?: number | null;
    requestedKinds?: CareTaskKind[];
  } | null;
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
  const fromDateInputRef = useRef<HTMLInputElement | null>(null);
  const initialHintDays =
    typeof initialDraft?.windowDaysHint === 'number' &&
    Number.isInteger(initialDraft.windowDaysHint) &&
    initialDraft.windowDaysHint >= 1 &&
    initialDraft.windowDaysHint <= 30
      ? initialDraft.windowDaysHint
      : null;
  const todayIso = initialStartDate ?? todayHoChiMinhDate();
  const [objective, setObjective] = useState(
    initialDraft?.objective ??
      t('Lập kế hoạch chăm sóc cho nhóm cây kiến thiết cơ bản trong hai tuần.')
  );
  const [windowStartOverride, setWindowStartOverride] = useState<string | null>(
    initialStartDate ?? initialDraft?.windowStart ?? null
  );
  const [windowEndOverride, setWindowEndOverride] = useState<string | null>(
    initialEndDate ??
      initialDraft?.windowEnd ??
      (initialInvalid ? addDaysIsoDate(todayIso, 31) : null)
  );
  const [selectedKinds, setSelectedKinds] = useState<CareTaskKind[]>(
    initialDraft?.requestedKinds?.length
      ? [...initialDraft.requestedKinds]
      : ['FERTILIZE', 'IRRIGATION_CHECK', 'INSPECT']
  );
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
  const cycleStartDate = context?.cycle?.start_date ?? null;
  const cycleEndDate = context?.cycle?.end_date ?? null;
  const cycleDefaults = computeCycleAiWindowDefaults({
    todayIso,
    cycleStartDate,
    cycleEndDate,
  });
  const hintedDefaultEnd =
    initialHintDays !== null
      ? addDaysIsoDate(cycleDefaults.defaultStart, initialHintDays - 1)
      : cycleDefaults.defaultEnd;
  const windowStart = windowStartOverride ?? cycleDefaults.defaultStart;
  const windowEnd = windowEndOverride ?? hintedDefaultEnd;
  const dateValidation = validateCareAiDateRange({
    windowStart,
    windowEnd,
    todayIso,
    cycleStartDate,
    cycleEndDate,
  });
  const hintConflictsCycle = Boolean(
    initialHintDays !== null &&
      windowEndOverride === null &&
      dateValidation.lastInclusiveCycleDate &&
      hintedDefaultEnd > dateValidation.lastInclusiveCycleDate
  );

  const startFieldError = (() => {
    switch (dateValidation.startIssue) {
      case 'INVALID_START':
        return t('Ngày bắt đầu không hợp lệ.');
      case 'START_IN_PAST':
        return t('Ngày bắt đầu không được ở quá khứ.');
      case 'START_BEFORE_CYCLE':
        return t('Từ ngày phải từ ngày bắt đầu chu kỳ ({0}) trở đi.', [
          formatIsoDateDisplay(cycleStartDate),
        ]);
      case 'START_AFTER_CYCLE_END':
        return t('Từ ngày phải trước ngày kết thúc chu kỳ (áp dụng đến hết {0}).', [
          formatIsoDateDisplay(dateValidation.lastInclusiveCycleDate),
        ]);
      default:
        return null;
    }
  })();

  const endFieldError = (() => {
    switch (dateValidation.endIssue) {
      case 'INVALID_END':
        return t('Ngày kết thúc không hợp lệ.');
      case 'END_BEFORE_START':
        return t('Đến ngày phải bằng hoặc sau Từ ngày.');
      case 'END_AFTER_CYCLE_END':
        return t('Đến ngày phải trước ngày kết thúc chu kỳ (áp dụng đến hết {0}).', [
          formatIsoDateDisplay(dateValidation.lastInclusiveCycleDate),
        ]);
      case 'RANGE_TOO_LONG':
        return t('Chọn khoảng không quá 30 ngày (tối thiểu 1 ngày, theo giờ UTC+7).');
      default:
        return null;
    }
  })();

  const cycleReadyForAi = !profileMissing && !cycleMissing && !cycleUnreconciled;
  const noValidCycleDaysRemaining =
    cycleReadyForAi && dateValidation.noValidDatesRemaining;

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

    if (noValidCycleDaysRemaining) {
      setValidationError(
        t(
          'Chu kỳ hiện tại không còn ngày hợp lệ từ hôm nay ({0}). Vui lòng đối soát hoặc mở chu kỳ chăm sóc mới.',
          [formatIsoDateDisplay(todayIso)]
        )
      );
      return;
    }

    if (!dateValidation.valid) {
      setValidationError(
        startFieldError ??
          endFieldError ??
          t('Khoảng ngày yêu cầu chưa hợp lệ với chu kỳ hiện tại.')
      );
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

      {noValidCycleDaysRemaining && (
        <CareNoticeBanner
          tone="warning"
          role="alert"
          icon="event_busy"
          title={t('Chu kỳ hiện tại không còn ngày hợp lệ để lập đề xuất AI')}
          description={t(
            'Chu kỳ áp dụng đến hết {0}, không còn ngày hợp lệ từ hôm nay ({1}). Vui lòng đối soát hoặc mở chu kỳ chăm sóc phù hợp trước khi gửi yêu cầu.',
            [
              formatIsoDateDisplay(dateValidation.lastInclusiveCycleDate),
              formatIsoDateDisplay(todayIso),
            ]
          )}
        >
          <div className="flex flex-wrap gap-2 mt-1">
            <button
              type="button"
              onClick={onGoCycle}
              className="min-h-[44px] px-4 rounded-lg bg-brand-primary text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              {t('Đối soát / mở chu kỳ')}
            </button>
          </div>
        </CareNoticeBanner>
      )}

      {serverError && (
        <CareNoticeBanner
          tone={serverError.code === 'CCPA_SCHEMA_NOT_READY' ? 'warning' : 'error'}
          role="alert"
          icon={serverError.code === 'CCPA_SCHEMA_NOT_READY' ? 'warning' : 'error'}
          title={
            serverError.code === 'CCPA_SCHEMA_NOT_READY'
              ? t('Chưa thể hoàn tất kiểm tra đề xuất')
              : t('Không thể gửi yêu cầu AI')
          }
          description={serverError.message}
        >
          {serverError.code === 'CCPA_SCHEMA_NOT_READY' && (
            <details className="mt-2 rounded-xl border border-border bg-bg/60 dark:bg-bg/30 px-4 py-2 text-xs">
              <summary className="cursor-pointer font-semibold text-text select-none min-h-[44px] flex items-center justify-between gap-2 list-none">
                <span>{t('Chi tiết hỗ trợ')}</span>
                <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-text-secondary">
                  expand_more
                </span>
              </summary>
              <div className="mt-2 pt-2 border-t border-border/70 font-mono text-[11px] text-text-secondary space-y-1">
                <p>{serverError.code}</p>
                <p className="font-sans">
                  {t('Không hiển thị lỗi SQL, nội dung thô của nhà cung cấp hoặc thông tin bí mật.')}
                </p>
              </div>
            </details>
          )}
          {serverError.code === 'CCPA_WINDOW_OUTSIDE_CYCLE' ? (
            <div className="flex flex-wrap gap-2 mt-1">
              <button
                type="button"
                onClick={() => fromDateInputRef.current?.focus()}
                className="min-h-[44px] px-4 rounded-lg bg-brand-primary text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                {t('Sửa yêu cầu')}
              </button>
            </div>
          ) : (serverError.code === 'CCPA_BUDGET_EXHAUSTED' ||
              serverError.code === 'CCPA_BUSY' ||
              serverError.status === 429) &&
            existingUnexpiredProposal &&
            onOpenExistingProposal ? (
            <div className="flex flex-wrap gap-2 mt-1">
              <button
                type="button"
                onClick={onOpenExistingProposal}
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-xs sm:text-sm font-semibold text-text cursor-pointer"
              >
                {t('Mở đề xuất còn hạn')}
              </button>
            </div>
          ) : null}
        </CareNoticeBanner>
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
                  ref={fromDateInputRef}
                  id="ai-from-date"
                  type="date"
                  value={windowStart}
                  min={dateValidation.minStart}
                  max={dateValidation.lastInclusiveCycleDate ?? undefined}
                  aria-invalid={Boolean(startFieldError)}
                  aria-describedby={startFieldError ? 'ai-from-date-error' : undefined}
                  onChange={(e) => {
                    setWindowStartOverride(e.target.value);
                    setValidationError(null);
                  }}
                  className={`w-full min-h-[44px] px-3 rounded-lg border bg-surface text-[16px] sm:text-sm text-text ${
                    startFieldError ? 'border-status-error' : 'border-border'
                  }`}
                />
                {startFieldError && (
                  <p id="ai-from-date-error" role="alert" className="text-xs font-medium text-status-error">
                    {startFieldError}
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <label htmlFor="ai-to-date" className="block text-sm font-semibold text-text">
                  {t('Đến ngày')}
                </label>
                <input
                  id="ai-to-date"
                  type="date"
                  value={windowEnd}
                  min={
                    windowStart && isValidIsoDate(windowStart) && windowStart >= dateValidation.minStart
                      ? windowStart
                      : dateValidation.minStart
                  }
                  max={dateValidation.lastInclusiveCycleDate ?? undefined}
                  aria-invalid={Boolean(endFieldError)}
                  aria-describedby={endFieldError ? 'ai-to-date-error' : undefined}
                  onChange={(e) => {
                    setWindowEndOverride(e.target.value);
                    setValidationError(null);
                  }}
                  className={`w-full min-h-[44px] px-3 rounded-lg border bg-surface text-[16px] sm:text-sm text-text ${
                    endFieldError ? 'border-status-error' : 'border-border'
                  }`}
                />
                {endFieldError && (
                  <p id="ai-to-date-error" role="alert" className="text-xs font-medium text-status-error">
                    {endFieldError}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1 text-xs text-text-secondary">
              {dateValidation.lastInclusiveCycleDate && (
                <p data-testid="ai-cycle-last-date" className="font-medium text-text">
                  {t('Chu kỳ áp dụng đến hết {0}', [
                    formatIsoDateDisplay(dateValidation.lastInclusiveCycleDate),
                  ])}
                </p>
              )}
              <p>{t('Ngày theo giờ Việt Nam (UTC+7), bao gồm cả hai ngày.')}</p>
            </div>

            {hintConflictsCycle && dateValidation.lastInclusiveCycleDate && (
              <div data-testid="ai-window-hint-conflict">
                <CareNoticeBanner
                  tone="warning"
                  role="alert"
                  icon="date_range"
                  title={t('Gợi ý {0} ngày vượt quá phạm vi chu kỳ hiện tại', [initialHintDays ?? ''])}
                  description={t(
                    'Chu kỳ hiện tại chỉ áp dụng đến hết {0}. Không tự rút ngắn cửa sổ ngày; hãy rút ngắn ngày kết thúc hoặc đối soát chu kỳ.',
                    [formatIsoDateDisplay(dateValidation.lastInclusiveCycleDate)]
                  )}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setWindowEndOverride(dateValidation.lastInclusiveCycleDate);
                      setValidationError(null);
                    }}
                    className="min-h-[44px] px-4 rounded-lg bg-brand-primary text-white text-xs sm:text-sm font-semibold cursor-pointer mt-1"
                  >
                    {t('Điều chỉnh đến hết chu kỳ ({0})', [
                      formatIsoDateDisplay(dateValidation.lastInclusiveCycleDate),
                    ])}
                  </button>
                </CareNoticeBanner>
              </div>
            )}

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

            <div className="space-y-1 text-xs text-text-secondary">
              <p>
                {t(
                  'Một yêu cầu mới có thể sử dụng dịch vụ AI. Tải lại trạng thái của yêu cầu cũ không tạo lượt gọi mới.'
                )}
              </p>
              {aiCaps?.maxActorJobsPerUtcDay && (
                <p data-testid="ai-utc-quota-note">
                  {t(
                    'Giới hạn mỗi tài khoản tối đa {0} lượt yêu cầu AI mới mỗi ngày theo giờ UTC (cùng giới hạn toàn hệ thống và chỉ một yêu cầu xử lý đồng thời).',
                    [aiCaps.maxActorJobsPerUtcDay]
                  )}
                </p>
              )}
            </div>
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
                disabled={
                  isSubmitting ||
                  !aiReady ||
                  profileMissing ||
                  cycleMissing ||
                  cycleUnreconciled ||
                  noValidCycleDaysRemaining ||
                  !dateValidation.valid
                }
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
