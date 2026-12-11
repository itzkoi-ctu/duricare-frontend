import { useState, type FormEvent } from 'react';
import { t, getLocale } from '../../i18n';
import type {
  CareApiErrorInfo,
  CarePlanDetail,
  CareRuleEvent,
  CareRuleSummary,
  CareTaskKind,
  CycleRow,
  ProfileRevisionRow,
  ProposedTaskInput,
} from '../../types/carePlan';
import { createUuidV4, normalizeCareText, validateCareText } from '../../utils/carePlanCanonical';
import {
  addDaysIsoDate,
  computeProductsDose,
  daysBetweenIsoDates,
  formatDecimalDisplay,
  formatIsoDateDisplay,
  isValidIsoDate,
  todayHoChiMinhDate,
} from '../../utils/carePlanDecimal';
import {
  classifyCareRules,
  type CareRuleClassification,
} from '../../utils/careRuleClassification';
import {
  CareBadge,
  CareModalDialog,
  CareNoticeBanner,
  CareStepper,
  type StepKey,
} from './CareCommon';

const MANUAL_KINDS: Array<{ value: Exclude<CareTaskKind, 'FERTILIZE'>; label: string }> = [
  { value: 'IRRIGATION_CHECK', label: 'Kiểm tra tưới / độ ẩm' },
  { value: 'INSPECT', label: 'Kiểm tra tán / sâu bệnh' },
  { value: 'OTHER', label: 'Chăm sóc thủ công khác' },
];

export function CareManualPlanEditor({
  zoneCode,
  profile,
  cycle,
  existingDraft,
  isMutating,
  serverError,
  initialInvalid = false,
  initialUnsavedPrompt = false,
  onSaveDraft,
  onCancel,
  onSelectStep,
  onOpenFertilizer,
}: {
  zoneCode: string;
  profile: ProfileRevisionRow | null;
  cycle: CycleRow | null;
  existingDraft: CarePlanDetail | null;
  isMutating: boolean;
  serverError: CareApiErrorInfo | null;
  initialInvalid?: boolean;
  initialUnsavedPrompt?: boolean;
  onSaveDraft: (payload: Record<string, unknown>, summary: string) => Promise<{ ok: boolean }>;
  onCancel: () => void;
  onSelectStep: (step: StepKey) => void;
  onOpenFertilizer: () => void;
}) {
  const today = todayHoChiMinhDate();
  const draftSnap =
    existingDraft?.head.state === 'DRAFT' && !existingDraft.revision.snapshot.numeric
      ? existingDraft.revision.snapshot
      : null;

  const [title, setTitle] = useState(
    draftSnap?.title ?? ''
  );
  const [windowStart, setWindowStart] = useState(
    draftSnap?.windowStart ?? today
  );
  const [windowEnd, setWindowEnd] = useState(
    draftSnap?.windowEnd ?? addDaysIsoDate(today, 29)
  );
  const [tasks, setTasks] = useState<ProposedTaskInput[]>(() =>
    draftSnap?.tasks?.map((item) => ({
      kind: item.kind,
      title: item.title,
      scheduledDate: item.scheduledDate,
      ruleEventId: null,
      note: item.note ?? null,
    })) ?? [
      {
        kind: 'IRRIGATION_CHECK',
        title: '',
        scheduledDate: initialInvalid ? addDaysIsoDate(today, -1) : today,
        ruleEventId: null,
        note: null,
      },
    ]
  );
  const [isDirty, setIsDirty] = useState(initialUnsavedPrompt);
  const [unsavedModalOpen, setUnsavedModalOpen] = useState(initialUnsavedPrompt);
  const [pendingNavAction, setPendingNavAction] = useState<(() => void) | null>(null);
  const [validationError, setValidationError] = useState<string | null>(
    initialInvalid
      ? t('Ngày dự kiến công việc phải từ hôm nay (UTC+7) trở đi và nằm trong khung ngày kế hoạch (tối đa 90 ngày).')
      : null
  );

  const attemptLeave = (action: () => void) => {
    if (isDirty) {
      setPendingNavAction(() => action);
      setUnsavedModalOpen(true);
      return;
    }
    action();
  };

  const addTask = () => {
    setIsDirty(true);
    setTasks((prev) => [
      ...prev,
      {
        kind: 'INSPECT',
        title: '',
        scheduledDate: windowStart || today,
        ruleEventId: null,
        note: null,
      },
    ]);
  };

  const updateTask = (idx: number, patch: Partial<ProposedTaskInput>) => {
    setIsDirty(true);
    setTasks((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const removeTask = (idx: number) => {
    if (tasks.length <= 1) return;
    setIsDirty(true);
    setTasks((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (!profile || !cycle) {
      setValidationError(t('Cần xác nhận Hồ sơ khu vực và Đối soát chu kỳ trước khi lưu bản nháp.'));
      return;
    }

    let normalizedTitle: string;
    try {
      normalizedTitle = validateCareText(normalizeCareText(title), 'title', 160);
    } catch {
      setValidationError(t('Vui lòng nhập tiêu đề bản kế hoạch (1–160 ký tự).'));
      return;
    }

    if (!isValidIsoDate(windowStart) || !isValidIsoDate(windowEnd) || windowStart > windowEnd) {
      setValidationError(t('Khoảng ngày kế hoạch không hợp lệ.'));
      return;
    }
    if (daysBetweenIsoDates(windowStart, windowEnd) >= 90) {
      setValidationError(t('Khung thời gian kế hoạch tối đa 90 ngày lịch (từ ngày bắt đầu đến ngày kết thúc < 90 ngày chênh lệch).'));
      return;
    }
    if (windowStart < cycle.start_date || windowEnd >= cycle.end_date) {
      setValidationError(
        t('Khung ngày kế hoạch phải nằm trọn trong chu kỳ hiện tại ({0} – trước {1}).', [
          formatIsoDateDisplay(cycle.start_date),
          formatIsoDateDisplay(cycle.end_date),
        ])
      );
      return;
    }

    const sanitizedTasks: ProposedTaskInput[] = [];
    for (let i = 0; i < tasks.length; i += 1) {
      const item = tasks[i];
      let itemTitle: string;
      try {
        itemTitle = validateCareText(normalizeCareText(item.title), 'task.title', 160);
      } catch {
        setValidationError(t('Công việc #{0}: vui lòng nhập tên công việc.', [i + 1]));
        return;
      }
      if (!isValidIsoDate(item.scheduledDate) || item.scheduledDate < today || item.scheduledDate < windowStart || item.scheduledDate > windowEnd) {
        setValidationError(
          t('Công việc #{0}: ngày dự kiến không được ở quá khứ (UTC+7) và phải nằm trong khung ngày đã chọn.', [i + 1])
        );
        return;
      }
      let cleanNote: string | null = null;
      if (item.note && normalizeCareText(item.note).length > 0) {
        cleanNote = validateCareText(normalizeCareText(item.note), 'task.note', 2000);
      }
      sanitizedTasks.push({
        kind: item.kind,
        title: itemTitle,
        scheduledDate: item.scheduledDate,
        ruleEventId: null,
        note: cleanNote,
      });
    }

    const res = await onSaveDraft(
      {
        planId: draftSnap ? draftSnap.planId : createUuidV4(),
        expectedPlanVersion: draftSnap && existingDraft ? existingDraft.head.version : '0',
        expectedCycleVersion: cycle.version,
        profileRevisionId: profile.id,
        ruleRevisionId: null,
        title: normalizedTitle,
        windowStart,
        windowEnd,
        proposedTasks: sanitizedTasks,
      },
      t('Lưu bản nháp thủ công khu vực {0}', [zoneCode])
    );
    if (res.ok) {
      setIsDirty(false);
    }
  };

  return (
    <div className="space-y-5">
      <CareStepper
        activeStep="draft"
        onSelectStep={(step) => attemptLeave(() => onSelectStep(step))}
      />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_330px] gap-5 items-start">
        <form
          onSubmit={handleSubmit}
          noValidate
          className="rounded-2xl border border-border bg-surface p-5 sm:p-6 shadow-xs space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-text">{t('Lập lịch kiểm tra / chăm sóc thủ công')}</h2>
            <button
              type="button"
              onClick={() => attemptLeave(onOpenFertilizer)}
              className="min-h-[44px] px-3 rounded-lg border border-border bg-bg hover:bg-surface-hover text-xs font-semibold text-brand-primary cursor-pointer"
            >
              {t('Chuyển sang lập lịch bón phân (nếu có quy tắc)')}
            </button>
          </div>

          {(!profile || !cycle) && (
            <CareNoticeBanner
              tone="warning"
              icon="warning"
              title={t('Thiếu hồ sơ hoặc chu kỳ đã đối soát')}
              description={t('Cần lưu Bước 1 (Hồ sơ) và Bước 2 (Đối soát chu kỳ) trước khi lưu bản nháp.')}
            />
          )}

          {(validationError || serverError) && (
            <CareNoticeBanner
              tone="error"
              role="alert"
              icon="error"
              title={t('Không thể lưu bản nháp')}
              description={validationError ?? serverError?.message}
            />
          )}

          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-text">{t('Tiêu đề kế hoạch')} *</span>
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setIsDirty(true);
                setTitle(e.target.value);
              }}
              placeholder={t('Ví dụ: Lịch kiểm tra ẩm độ định kỳ Khu A')}
              className="w-full min-h-[44px] h-11 px-3.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-text">{t('Từ ngày')} *</span>
              <input
                type="date"
                value={windowStart}
                onChange={(e) => {
                  setIsDirty(true);
                  setWindowStart(e.target.value);
                }}
                className="w-full min-h-[44px] h-11 px-3.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-text">{t('Đến ngày')} *</span>
              <input
                type="date"
                value={windowEnd}
                onChange={(e) => {
                  setIsDirty(true);
                  setWindowEnd(e.target.value);
                }}
                className="w-full min-h-[44px] h-11 px-3.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
              />
            </label>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-text">{t('Danh sách việc dự kiến')}</h3>
              <button
                type="button"
                onClick={addTask}
                className="min-h-[44px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-brand-primary cursor-pointer"
              >
                + {t('Thêm công việc')}
              </button>
            </div>

            {tasks.map((task, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-border bg-bg/40 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-text">{t('Công việc #{0}', [idx + 1])}</span>
                  {tasks.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeTask(idx)}
                      className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-status-error hover:bg-status-error-bg cursor-pointer"
                    >
                      {t('Xóa')}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-text-secondary">{t('Loại công việc')}</span>
                    <select
                      value={task.kind}
                      onChange={(e) => updateTask(idx, { kind: e.target.value as CareTaskKind })}
                      className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                    >
                      {MANUAL_KINDS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {t(opt.label)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1 sm:col-span-1">
                    <span className="text-xs font-semibold text-text-secondary">{t('Ngày dự kiến')} *</span>
                    <input
                      type="date"
                      value={task.scheduledDate}
                      onChange={(e) => updateTask(idx, { scheduledDate: e.target.value })}
                      className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                    />
                  </label>
                  <label className="block space-y-1 sm:col-span-1">
                    <span className="text-xs font-semibold text-text-secondary">{t('Tên công việc')} *</span>
                    <input
                      type="text"
                      value={task.title}
                      onChange={(e) => updateTask(idx, { title: e.target.value })}
                      placeholder={t('Kiểm tra độ ẩm trước khi tưới')}
                      className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-text-secondary">{t('Ghi chú (tùy chọn)')}</span>
                  <input
                    type="text"
                    value={task.note ?? ''}
                    onChange={(e) => updateTask(idx, { note: e.target.value })}
                    placeholder={t('Tiêu chí kiểm tra ngoài vườn...')}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
                  />
                </label>
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-border flex flex-wrap justify-end gap-3">
            <button
              type="button"
              onClick={() => attemptLeave(onCancel)}
              className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
            >
              {t('Quay lại')}
            </button>
            <button
              type="submit"
              disabled={isMutating || !profile || !cycle}
              className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
            >
              {isMutating ? t('Đang lưu...') : t('Lưu bản nháp và rà soát')}
            </button>
          </div>
        </form>

        <aside className="space-y-4">
          <CareNoticeBanner
            tone="info"
            icon="edit_calendar"
            title={t('Bản nháp chưa tạo công việc thật')}
            description={t(
              'Lưu bản nháp chưa giữ ngân sách hoặc phát sinh công việc trên lịch cho đến khi bạn rà soát và xác nhận kích hoạt.'
            )}
          />
        </aside>
      </div>

      <CareModalDialog
        open={unsavedModalOpen}
        title={t('Thay đổi chưa được lưu')}
        description={t('Bạn có chỉnh sửa bản nháp chưa gửi lưu. Nếu rời khỏi màn hình này, dữ liệu vừa nhập sẽ mất.')}
        onClose={() => {
          setUnsavedModalOpen(false);
          setPendingNavAction(null);
        }}
      >
        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={() => {
              setUnsavedModalOpen(false);
              setPendingNavAction(null);
            }}
            className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
          >
            {t('Ở lại tiếp tục sửa')}
          </button>
          <button
            type="button"
            onClick={() => {
              setUnsavedModalOpen(false);
              setIsDirty(false);
              const fn = pendingNavAction ?? onCancel;
              setPendingNavAction(null);
              fn();
            }}
            className="min-h-[44px] px-4 rounded-lg bg-status-error text-white text-sm font-semibold cursor-pointer"
          >
            {t('Bỏ thay đổi và rời đi')}
          </button>
        </div>
      </CareModalDialog>
    </div>
  );
}

export function CareFertilizerPlanEditor({
  zoneCode,
  profile,
  cycle,
  rules,
  ruleClassification: providedRuleClassification,
  isMutating,
  serverError,
  onSaveDraft,
  onGoProfile,
  onGoCycle,
  onSwitchManual,
  onOpenAiRequest,
  onRetryRuleDetails,
  onSelectStep,
}: {
  zoneCode: string;
  profile: ProfileRevisionRow | null;
  cycle: CycleRow | null;
  rules: CareRuleSummary[];
  ruleClassification?: CareRuleClassification;
  isMutating: boolean;
  serverError: CareApiErrorInfo | null;
  onSaveDraft: (payload: Record<string, unknown>, summary: string) => Promise<{ ok: boolean }>;
  onGoProfile: () => void;
  onGoCycle: () => void;
  onSwitchManual: () => void;
  onOpenAiRequest?: () => void;
  onRetryRuleDetails?: () => void;
  onSelectStep: (step: StepKey) => void;
}) {
  const locale = getLocale();
  const today = todayHoChiMinhDate();
  const ruleClassification: CareRuleClassification =
    providedRuleClassification ??
    classifyCareRules({
      summaries: rules,
      detailsById: {},
      detailErrorsById: {},
      isLoadingDetails: false,
      forDate: today,
      isFixture: rules.some((r) => Array.isArray(r.events) && r.events.length > 0),
    });
  const approvedRulesWithEvents =
    ruleClassification.kind === 'fixed_legacy_rule' ? ruleClassification.fixedRules : [];
  const profileReady = Boolean(profile?.snapshot.homogeneousConfirmed);
  const cycleReady = Boolean(
    cycle && cycle.state === 'OPEN' && cycle.history_epoch === cycle.reconciled_epoch
  );
  const blocked =
    !profileReady || !cycleReady || ruleClassification.kind !== 'fixed_legacy_rule';

  const [selectedRuleId, setSelectedRuleId] = useState(
    approvedRulesWithEvents[0]?.ruleRevisionId ?? ''
  );
  const selectedRule =
    approvedRulesWithEvents.find((r) => r.ruleRevisionId === selectedRuleId) ??
    approvedRulesWithEvents[0] ??
    null;

  const [selectedEventId, setSelectedEventId] = useState(
    selectedRule?.events?.[0]?.eventId ?? ''
  );
  const selectedEvent: CareRuleEvent | null =
    selectedRule?.events?.find((ev) => ev.eventId === selectedEventId) ??
    selectedRule?.events?.[0] ??
    null;

  const [planTitle, setPlanTitle] = useState('');
  const [scheduledDate, setScheduledDate] = useState(
    selectedEvent?.windowStart && selectedEvent.windowStart >= today
      ? selectedEvent.windowStart
      : today
  );
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  if (blocked) {
    const isEnvelope = ruleClassification.kind === 'variable_envelope';
    const isLoading = ruleClassification.kind === 'loading';
    const isError = ruleClassification.kind === 'error';
    const isUnsupported = ruleClassification.kind === 'unsupported_schema';
    const isNotApplicable = ruleClassification.kind === 'not_applicable';

    const blockedHeading = isEnvelope && profileReady && cycleReady
      ? t('Khung liều thẩm định sử dụng luồng AI')
      : isLoading
      ? t('Đang tải chi tiết khung liều')
      : t('Chưa đủ căn cứ tính lượng phân');

    const bannerTone = isEnvelope || isLoading ? 'info' : 'warning';
    const bannerIcon = isEnvelope ? 'auto_awesome' : isLoading ? 'hourglass_top' : isError ? 'warning' : 'rule';
    const bannerTitle = isEnvelope
      ? t('Đã có khung liều thẩm định')
      : isLoading
      ? t('Đang tải chi tiết khung liều…')
      : isError
      ? t('Chưa xác minh được chi tiết khung liều')
      : isUnsupported
      ? t('Định dạng khung liều chưa được hỗ trợ')
      : isNotApplicable
      ? t('Khung liều chưa áp dụng hoặc đã hết hiệu lực')
      : t('Chưa đủ điều kiện lập lịch bón định lượng');

    const bannerDescription = isEnvelope
      ? t('Đã có khung liều thẩm định; dùng luồng AI để lập đề xuất trong khung')
      : isLoading
      ? t('Hệ thống đang tải chi tiết quy tắc từ máy chủ theo khu vực và ngày áp dụng. Chưa mở biểu mẫu liều lượng.')
      : isError
      ? ruleClassification.error?.message
        ? `${ruleClassification.error.message} ${t('Không sử dụng lại chi tiết cũ khi đọc lỗi.')}`
        : t('Không tải được chi tiết khung liều để xác minh biểu mẫu thủ công. Bạn có thể thử tải lại chi tiết.')
      : isUnsupported
      ? t('Quy tắc sử dụng cấu trúc schema chưa được hỗ trợ trên biểu mẫu thủ công. Không tự điền hoặc suy đoán liều.')
      : isNotApplicable
      ? t('Quy tắc đã duyệt không khớp hồ sơ hiện tại, đã hết hiệu lực cho ngày áp dụng hoặc thiếu nguồn hợp lệ.')
      : t('Tài liệu tham khảo được xuất bản chưa đồng nghĩa với công thức liều lượng đã được thẩm định.');

    const ruleChecklistText = isLoading
      ? t('Đang tải chi tiết khung liều…')
      : isError
      ? t('Chưa xác minh được chi tiết (lỗi tải)')
      : isEnvelope
      ? t('Đã có khung liều thẩm định ({0})', [
          ruleClassification.envelopeRules.map((r) => r.ruleKey).join(', '),
        ])
      : isUnsupported
      ? t('Định dạng khung liều chưa hỗ trợ trên biểu mẫu thủ công')
      : isNotApplicable
      ? t('Không áp dụng hoặc đã hết hiệu lực cho ngày đang chọn')
      : approvedRulesWithEvents.length > 0
      ? t('Đã có {0} công thức', [approvedRulesWithEvents.length])
      : t('Chưa có công thức thật');

    return (
      <div className="space-y-5">
        <CareStepper activeStep="draft" onSelectStep={onSelectStep} />

        <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6 shadow-xs max-w-4xl space-y-5">
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-text">{blockedHeading}</h2>
            <p className="text-sm text-text-secondary">
              {t('Lên lịch, rà soát và ghi nhận công việc trong khu vực.')}
            </p>
          </div>

          <CareNoticeBanner
            tone={bannerTone}
            icon={bannerIcon}
            title={bannerTitle}
            description={bannerDescription}
          />

          {isEnvelope && ruleClassification.envelopeRules[0] && (
            <p className="text-xs text-text-secondary">
              {t(
                'Chế độ thủ công hiện chỉ hỗ trợ công thức sự kiện cố định (CCP-RULE-1). Khung biến thiên {0} ({1} – {2}) chỉ được lập đề xuất qua luồng AI để hệ thống kiểm tra đầy đủ ràng buộc sản phẩm và dinh dưỡng.',
                [
                  ruleClassification.envelopeRules.map((r) => r.ruleKey).join(', '),
                  formatIsoDateDisplay(ruleClassification.envelopeRules[0].validFrom),
                  formatIsoDateDisplay(ruleClassification.envelopeRules[0].validUntil),
                ]
              )}
            </p>
          )}

          <div className="rounded-xl border border-border bg-bg/40 p-4 space-y-2.5">
            <h3 className="text-base font-bold text-text">{t('Điều kiện cần bổ sung')}</h3>
            <dl className="divide-y divide-border/70 text-sm">
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-text-secondary">{t('Hồ sơ lô đồng nhất')}</dt>
                <dd className="font-semibold text-text">
                  {profileReady ? t('Đã xác nhận ({0} cây)', [profile?.snapshot.treeCount ?? '0']) : t('Xác nhận số cây thực tế')}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-text-secondary">{t('Lịch sử chu kỳ')}</dt>
                <dd className="font-semibold text-text">
                  {cycleReady ? t('Đã đối soát') : t('Đối chiếu đầy đủ')}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-text-secondary">{t('Công thức đúng điều kiện áp dụng')}</dt>
                <dd className="font-semibold text-text">{ruleChecklistText}</dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-text-secondary">{t('Nhãn sản phẩm và căn cứ')}</dt>
                <dd className="font-semibold text-text">{t('Theo yêu cầu công thức')}</dd>
              </div>
            </dl>
          </div>

          <div className="flex flex-wrap gap-3">
            {!profileReady && (
              <button
                type="button"
                onClick={onGoProfile}
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
              >
                {t('Bổ sung hồ sơ')}
              </button>
            )}
            {profileReady && !cycleReady && (
              <button
                type="button"
                onClick={onGoCycle}
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
              >
                {t('Đối soát chu kỳ')}
              </button>
            )}
            {isError && onRetryRuleDetails && (
              <button
                type="button"
                onClick={onRetryRuleDetails}
                className="min-h-[44px] px-4 rounded-lg border border-brand-primary bg-surface hover:bg-surface-hover text-brand-primary text-sm font-semibold cursor-pointer"
              >
                {t('Thử tải lại chi tiết')}
              </button>
            )}
            {isEnvelope && onOpenAiRequest && (
              <button
                type="button"
                onClick={onOpenAiRequest}
                className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold cursor-pointer"
              >
                {t('Dùng luồng AI lập đề xuất')}
              </button>
            )}
            <button
              type="button"
              onClick={onSwitchManual}
              className={`min-h-[44px] px-5 rounded-lg text-sm font-semibold cursor-pointer ${
                isEnvelope
                  ? 'border border-border bg-surface hover:bg-surface-hover text-text'
                  : 'bg-brand-primary hover:bg-brand-primary-hover text-white'
              }`}
            >
              {t('Lập việc kiểm tra thủ công')}
            </button>
          </div>
        </section>
      </div>
    );
  }

  let dosePreview: ReturnType<typeof computeProductsDose> | null = null;
  if (selectedEvent && profile) {
    try {
      dosePreview = computeProductsDose(selectedEvent.products, profile.snapshot.treeCount);
    } catch {
      dosePreview = null;
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!profile || !cycle || !selectedRule || !selectedEvent) return;

    let cleanTitle: string;
    try {
      cleanTitle = validateCareText(
        normalizeCareText(planTitle || selectedEvent.label || `${selectedRule.ruleKey} ${selectedEvent.eventId}`),
        'title',
        160
      );
    } catch {
      setFormError(t('Tiêu đề kế hoạch không hợp lệ.'));
      return;
    }

    if (
      !isValidIsoDate(scheduledDate) ||
      scheduledDate < today ||
      scheduledDate < selectedEvent.windowStart ||
      scheduledDate > selectedEvent.windowEnd
    ) {
      setFormError(
        t('Ngày dự kiến phải từ hôm nay trở đi và nằm trong khung quy tắc ({0} – {1}).', [
          formatIsoDateDisplay(selectedEvent.windowStart),
          formatIsoDateDisplay(selectedEvent.windowEnd),
        ])
      );
      return;
    }

    const windowEnd =
      selectedEvent.windowEnd >= scheduledDate &&
      daysBetweenIsoDates(scheduledDate, selectedEvent.windowEnd) < 90
        ? selectedEvent.windowEnd
        : scheduledDate;

    await onSaveDraft(
      {
        planId: createUuidV4(),
        expectedPlanVersion: '0',
        expectedCycleVersion: cycle.version,
        profileRevisionId: profile.id,
        ruleRevisionId: selectedRule.ruleRevisionId,
        title: cleanTitle,
        windowStart: scheduledDate,
        windowEnd,
        proposedTasks: [
          {
            kind: 'FERTILIZE',
            title: cleanTitle,
            scheduledDate,
            ruleEventId: selectedEvent.eventId,
            note: note.trim() ? normalizeCareText(note) : null,
          },
        ],
      },
      t('Lưu bản nháp bón phân khu vực {0}', [zoneCode])
    );
  };

  return (
    <div className="space-y-5">
      <CareStepper activeStep="draft" onSelectStep={onSelectStep} />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_330px] gap-5 items-start">
        <form
          onSubmit={handleSubmit}
          noValidate
          className="rounded-2xl border border-border bg-surface p-5 sm:p-6 shadow-xs space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-text">{t('Lập lịch bón phân theo quy tắc')}</h2>
            {selectedRule?.simulationOnly && (
              <CareBadge tone="warning">{t('Mô phỏng / kiểm thử')}</CareBadge>
            )}
          </div>

          {selectedRule?.simulationOnly && (
            <CareNoticeBanner
              tone="warning"
              icon="science"
              title={t('Quy tắc minh họa — không dùng để bón thật ngoài vườn')}
              description={t('Chỉ phục vụ duyệt thiết kế hoặc kiểm thử kỹ thuật khi chưa có quy tắc nông học thật.')}
            />
          )}

          {(formError || serverError) && (
            <CareNoticeBanner
              tone="error"
              role="alert"
              icon="error"
              title={t('Không thể tạo bản nháp bón phân')}
              description={formError ?? serverError?.message}
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-text">{t('Quy tắc đã thẩm định')}</span>
              <select
                value={selectedRule?.ruleRevisionId ?? ''}
                onChange={(e) => setSelectedRuleId(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
              >
                {approvedRulesWithEvents.map((r) => (
                  <option key={r.ruleRevisionId} value={r.ruleRevisionId}>
                    {r.ruleKey} · {t('bản {0}', [r.version])}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-text">{t('Đợt bón theo quy tắc')}</span>
              <select
                value={selectedEvent?.eventId ?? ''}
                onChange={(e) => setSelectedEventId(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
              >
                {(selectedRule?.events ?? []).map((ev) => (
                  <option key={ev.eventId} value={ev.eventId}>
                    {ev.label ?? ev.eventId}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-text">{t('Tên công việc / kế hoạch')}</span>
              <input
                type="text"
                value={planTitle}
                onChange={(e) => setPlanTitle(e.target.value)}
                placeholder={selectedEvent?.label ?? ''}
                className="w-full min-h-[44px] px-3.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-text">{t('Ngày bón dự kiến')} *</span>
              <input
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
              />
            </label>
          </div>

          {selectedEvent && dosePreview && (
            <div className="rounded-xl border border-border bg-bg/40 p-4 space-y-3">
              <h3 className="text-sm font-bold text-text">{t('Lượng dự kiến từ quy tắc')}</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-text-secondary border-b border-border">
                    <tr>
                      <th className="py-2 pr-3">{t('Sản phẩm / chất dinh dưỡng')}</th>
                      <th className="py-2 px-3 text-right">{t('Mỗi cây / lần')}</th>
                      <th className="py-2 pl-3 text-right">{t('Toàn khu / lần')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {selectedEvent.products.map((prod) => (
                      <tr key={prod.productCode}>
                        <td className="py-2.5 pr-3">
                          <p className="font-semibold text-text">{prod.productCode}</p>
                          <p className="text-xs text-text-secondary">{prod.labelEvidence}</p>
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-text">
                          {formatDecimalDisplay(prod.gramsPerTree, locale)} g
                        </td>
                        <td className="py-2.5 pl-3 text-right font-semibold text-text">
                          {formatDecimalDisplay(dosePreview?.totalProductGrams, locale)} g
                        </td>
                      </tr>
                    ))}
                    <tr>
                      <td className="py-2 pr-3 text-text">N · {t('chất dinh dưỡng')}</td>
                      <td className="py-2 px-3 text-right text-text">{formatDecimalDisplay(dosePreview.perTree.N, locale)} g</td>
                      <td className="py-2 pl-3 text-right text-text">{formatDecimalDisplay(dosePreview.total.N, locale)} g</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-3 text-text">P₂O₅ · {t('chất dinh dưỡng')}</td>
                      <td className="py-2 px-3 text-right text-text">{formatDecimalDisplay(dosePreview.perTree.P2O5, locale)} g</td>
                      <td className="py-2 pl-3 text-right text-text">{formatDecimalDisplay(dosePreview.total.P2O5, locale)} g</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-3 text-text">K₂O · {t('chất dinh dưỡng')}</td>
                      <td className="py-2 px-3 text-right text-text">{formatDecimalDisplay(dosePreview.perTree.K2O, locale)} g</td>
                      <td className="py-2 pl-3 text-right text-text">{formatDecimalDisplay(dosePreview.total.K2O, locale)} g</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-text-secondary">
                {t('Lượng cho một lần bón. Không phải lượng mỗi ngày hoặc toàn năm.')}
              </p>
            </div>
          )}

          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-text">{t('Ghi chú (tùy chọn)')}</span>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
            />
          </label>

          <div className="pt-2 border-t border-border flex flex-wrap justify-between gap-3">
            <button
              type="button"
              onClick={onSwitchManual}
              className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
            >
              {t('Quay lại lịch thủ công')}
            </button>
            <button
              type="submit"
              disabled={isMutating}
              className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
            >
              {isMutating ? t('Đang lưu...') : t('Lưu bản nháp và rà soát')}
            </button>
          </div>
        </form>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-2">
            <h3 className="text-base font-bold text-text">{t('Ràng buộc quy tắc')}</h3>
            <dl className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-text-secondary">{t('Số cây áp dụng')}</dt>
                <dd className="font-semibold text-text">{profile?.snapshot.treeCount ?? '—'}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-text-secondary">{t('Giãn cách tối thiểu')}</dt>
                <dd className="font-semibold text-text">
                  {selectedEvent ? t('{0} ngày', [selectedEvent.minimumSpacingDays]) : '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-text-secondary">{t('Khung áp dụng')}</dt>
                <dd className="font-semibold text-text">
                  {selectedEvent
                    ? `${formatIsoDateDisplay(selectedEvent.windowStart)} – ${formatIsoDateDisplay(selectedEvent.windowEnd)}`
                    : '—'}
                </dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>
    </div>
  );
}
