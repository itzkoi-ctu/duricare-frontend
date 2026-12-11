import { useState } from 'react';
import { t } from '../../i18n';
import { GROWTH_STAGE_LABELS, type GrowthStage } from '../../types/zone';
import type {
  CareApiErrorInfo,
  CarePlanHeadRow,
  CareRuleSummary,
  CareTaskRow,
  CycleRow,
  ProfileRevisionRow,
  TaskEligibility,
} from '../../types/carePlan';
import { normalizeCareText, validateCareText } from '../../utils/carePlanCanonical';
import {
  formatInstantHoChiMinh,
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
  CareTechnicalDetails,
} from './CareCommon';

const TASK_STATE_BADGE: Record<CareTaskRow['state'], { label: string; tone: 'primary' | 'success' | 'warning' | 'neutral' }> = {
  SCHEDULED: { label: 'Đã lên lịch', tone: 'primary' },
  COMPLETED: { label: 'Đã thực hiện', tone: 'success' },
  SKIPPED: { label: 'Đã bỏ qua', tone: 'warning' },
  CANCELLED: { label: 'Đã hủy', tone: 'neutral' },
};

const ELIGIBILITY_BADGE: Record<TaskEligibility['state'], { label: string; tone: 'warning' | 'error' | 'neutral' | 'success' }> = {
  REVIEW_REQUIRED: { label: 'Cần rà soát thực địa', tone: 'warning' },
  HOLD: { label: 'Tạm giữ chưa thực hiện', tone: 'error' },
  UNASSESSED: { label: 'Chưa đến hạn', tone: 'neutral' },
  READY: { label: 'Đủ điều kiện', tone: 'success' },
  ELIGIBLE: { label: 'Đủ điều kiện', tone: 'success' },
};

export function CareCalendarView({
  zones,
  selectedZoneId,
  onSelectZone,
  dateWindowDays,
  onChangeDateWindowDays,
  dateFrom,
  dateTo,
  profile,
  cycle,
  plans,
  tasks,
  tasksHasMore,
  rules,
  ruleClassification: providedRuleClassification,
  selectedTask,
  eligibilityByTaskId,
  activeTab,
  isMutating,
  serverError,
  initialRuleWithdrawn = false,
  initialTaskModal = null,
  onChangeTab,
  onSelectTask,
  onInspectEligibility,
  onLoadMoreTasks,
  onOpenPlanDetail,
  onOpenProfile,
  onOpenCycle,
  onOpenCreatePlan,
  onOpenFertilizer,
  onOpenAiPropose,
  onOpenAiRequestFromRule,
  onRetryRuleDetails,
  onOpenExecutionChain,
  onOpenCompleteTask,
  onOpenCorrectExecution,
  onRescheduleTask,
  onSkipTask,
}: {
  zones: Array<{ id: number; code: string; name: string | null }>;
  selectedZoneId: string;
  onSelectZone: (zoneId: string) => void;
  dateWindowDays: 30 | 60 | 89;
  onChangeDateWindowDays: (days: 30 | 60 | 89) => void;
  dateFrom: string;
  dateTo: string;
  profile: ProfileRevisionRow | null;
  cycle: CycleRow | null;
  plans: CarePlanHeadRow[];
  tasks: CareTaskRow[];
  tasksHasMore: boolean;
  rules: CareRuleSummary[];
  ruleClassification?: CareRuleClassification;
  selectedTask: CareTaskRow | null;
  eligibilityByTaskId: Record<string, TaskEligibility>;
  activeTab: 'scheduled' | 'history' | 'drafts' | 'daily';
  isMutating: boolean;
  serverError: CareApiErrorInfo | null;
  initialRuleWithdrawn?: boolean;
  initialTaskModal?: 'reschedule' | 'skip' | null;
  onChangeTab: (tab: 'scheduled' | 'history' | 'drafts' | 'daily') => void;
  onSelectTask: (task: CareTaskRow) => void;
  onInspectEligibility: (taskId: string) => Promise<TaskEligibility | null>;
  onLoadMoreTasks: () => void;
  onOpenPlanDetail: (planId: string) => void;
  onOpenProfile: () => void;
  onOpenCycle: () => void;
  onOpenCreatePlan: () => void;
  onOpenFertilizer?: () => void;
  onOpenAiPropose?: () => void;
  onOpenAiRequestFromRule?: () => void;
  onRetryRuleDetails?: () => void;
  onOpenExecutionChain?: (task: CareTaskRow) => void;
  onOpenCompleteTask: (task: CareTaskRow) => void;
  onOpenCorrectExecution: (task: CareTaskRow) => void;
  onRescheduleTask: (task: CareTaskRow, newDate: string, reason: string) => Promise<{ ok: boolean }>;
  onSkipTask: (task: CareTaskRow, reason: string) => Promise<{ ok: boolean }>;
}) {
  const today = todayHoChiMinhDate();
  const [rescheduleOpen, setRescheduleOpen] = useState(initialTaskModal === 'reschedule');
  const [skipOpen, setSkipOpen] = useState(initialTaskModal === 'skip');
  const [newScheduledDate, setNewScheduledDate] = useState(
    selectedTask?.scheduled_date ?? today
  );
  const [mutationReason, setMutationReason] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  const scheduledTasks = tasks.filter((item) => item.state === 'SCHEDULED');
  const historyTasks = tasks.filter((item) => item.state !== 'SCHEDULED');
  const draftPlans = plans.filter((p) => p.state === 'DRAFT');

  const todayTasks = scheduledTasks.filter((item) => item.scheduled_date === today);
  const upcomingTasks = scheduledTasks.filter((item) => item.scheduled_date > today);
  const pastDueTasks = scheduledTasks.filter((item) => item.scheduled_date < today);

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
  const withdrawnRule =
    initialRuleWithdrawn ||
    ruleClassification.hasWithdrawnSummary ||
    rules.some((r) => r.reviewState === 'WITHDRAWN');

  // Group scheduled tasks into Today, Tomorrow/Next, and Overdue/Past cleanly
  const groupedScheduled: Array<{ key: string; heading: string; items: CareTaskRow[] }> = [];
  if (todayTasks.length > 0) {
    groupedScheduled.push({
      key: 'today',
      heading: `${t('Hôm nay')} · ${formatIsoDateDisplay(today)}`,
      items: todayTasks,
    });
  }
  if (pastDueTasks.length > 0) {
    groupedScheduled.push({
      key: 'pastdue',
      heading: t('Đã quá ngày dự kiến'),
      items: pastDueTasks,
    });
  }
  if (upcomingTasks.length > 0) {
    groupedScheduled.push({
      key: 'upcoming',
      heading: t('Sắp tới trong khung lịch'),
      items: upcomingTasks,
    });
  }

  const activeEligibility = selectedTask ? eligibilityByTaskId[selectedTask.id] ?? null : null;

  const handleConfirmReschedule = async () => {
    if (!selectedTask) return;
    setModalError(null);
    if (!isValidIsoDate(newScheduledDate) || newScheduledDate < today) {
      setModalError(t('Ngày mới phải từ hôm nay trở đi và nằm trong chu kỳ hiện tại.'));
      return;
    }
    let reason: string;
    try {
      reason = validateCareText(normalizeCareText(mutationReason), 'reason', 2000);
    } catch {
      setModalError(t('Vui lòng nhập lý do dời lịch.'));
      return;
    }
    const res = await onRescheduleTask(selectedTask, newScheduledDate, reason);
    if (res.ok) {
      setRescheduleOpen(false);
      setMutationReason('');
    }
  };

  const handleConfirmSkip = async () => {
    if (!selectedTask) return;
    setModalError(null);
    let reason: string;
    try {
      reason = validateCareText(normalizeCareText(mutationReason), 'reason', 2000);
    } catch {
      setModalError(t('Vui lòng nhập lý do bỏ qua công việc.'));
      return;
    }
    const res = await onSkipTask(selectedTask, reason);
    if (res.ok) {
      setSkipOpen(false);
      setMutationReason('');
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Toolbar & Filters (hidden inside focused Daily Task Detail screen) */}
      {activeTab !== 'daily' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="tablist" aria-label={t('Chế độ xem Lịch chăm sóc')} className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'scheduled', label: t('Việc dự kiến') },
                  { id: 'history', label: t('Đã thực hiện') },
                  { id: 'drafts', label: t('Bản nháp') },
                ] as const
              ).map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={selected}
                    onClick={() => onChangeTab(tab.id)}
                    className={`min-h-[42px] px-4 rounded-lg border text-sm transition-colors cursor-pointer whitespace-nowrap ${
                      selected
                        ? 'border-brand-primary bg-surface text-brand-primary font-semibold shadow-2xs'
                        : 'border-border bg-surface text-text-secondary hover:bg-surface-hover hover:text-text font-medium'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenCreatePlan}
                className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-text text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>+</span>
                <span>{t('Tạo thủ công')}</span>
              </button>
              {onOpenAiPropose && (
                <button
                  type="button"
                  onClick={onOpenAiPropose}
                  className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                    auto_awesome
                  </span>
                  <span>{t('Nhờ AI đề xuất')}</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-text-secondary">{t('Khoảng ngày')}</span>
              <select
                value={String(dateWindowDays)}
                onChange={(e) => onChangeDateWindowDays(Number(e.target.value) as 30 | 60 | 89)}
                className="min-h-[44px] px-3.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm font-medium text-text block"
              >
                <option value="30">
                  {formatIsoDateDisplay(dateFrom)} – {formatIsoDateDisplay(dateTo)} (30 {t('ngày')})
                </option>
                <option value="60">60 {t('ngày tới')}</option>
                <option value="89">90 {t('ngày tới (tối đa)')}</option>
              </select>
            </label>

            {zones.length > 0 && (
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-text-secondary">{t('Khu vực')}</span>
                <select
                  value={selectedZoneId}
                  onChange={(e) => onSelectZone(e.target.value)}
                  className="min-h-[44px] px-3.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm font-medium text-text block"
                >
                  {zones.map((z) => (
                    <option key={z.id} value={String(z.id)}>
                      {z.name ? `${z.name} (${z.code})` : z.code}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </>
      )}

      {cycle && cycle.history_epoch !== cycle.reconciled_epoch && (
        <CareNoticeBanner
          tone="warning"
          icon="history"
          title={t('Có nhật ký chăm sóc thông thường mới chưa đối soát')}
          description={t(
            'Hệ thống phát hiện lịch sử khu vực đã thay đổi (epoch {0} > đã đối soát {1}). Hãy kiểm tra và xác nhận lại các lần bón đầu chu kỳ trước khi lên lịch bón mới.',
            [cycle.history_epoch, cycle.reconciled_epoch]
          )}
        />
      )}

      {withdrawnRule && (
        <CareNoticeBanner
          tone="warning"
          icon="rule_folder"
          title={t('Có quy tắc đã bị thu hồi hoặc hết hiệu lực')}
          description={t(
            'Các lần đã thực hiện trước đây vẫn giữ nguyên trong nhật ký lịch sử. Quy tắc đã thu hồi không thể dùng để lập đợt bón mới.'
          )}
        />
      )}

      {serverError && (
        <CareNoticeBanner
          tone="error"
          role="alert"
          icon="error"
          title={t('Không thể xử lý thao tác trên công việc')}
          description={serverError.message}
        />
      )}

      {/* Daily Detail View (CC-UI10) vs Calendar Lists */}
      {activeTab === 'daily' && selectedTask ? (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_330px] gap-5 items-start">
          <div className="space-y-4">
            <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onChangeTab('scheduled')}
                  className="min-h-[40px] px-3 rounded-lg border border-border bg-bg hover:bg-surface-hover text-xs font-semibold text-text cursor-pointer"
                >
                  ← {t('Quay lại Lịch')}
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <CareBadge tone={TASK_STATE_BADGE[selectedTask.state].tone}>
                    {t(TASK_STATE_BADGE[selectedTask.state].label)}
                  </CareBadge>
                  {activeEligibility && (
                    <CareBadge tone={ELIGIBILITY_BADGE[activeEligibility.state].tone}>
                      {t(ELIGIBILITY_BADGE[activeEligibility.state].label)}
                    </CareBadge>
                  )}
                </div>
              </div>

              <h2 className="text-xl font-bold text-text">{selectedTask.approved_payload.title}</h2>

              {selectedTask.scheduled_date < today && selectedTask.state === 'SCHEDULED' && (
                <CareNoticeBanner
                  tone="warning"
                  icon="event_busy"
                  title={t('Công việc đã quá ngày dự kiến ban đầu ({0})', [formatIsoDateDisplay(selectedTask.scheduled_date)])}
                  description={t('Bạn có thể dời lịch sang ngày mới hoặc ghi nhận thực tế nếu việc đã hoàn thành.')}
                />
              )}

              <dl className="divide-y divide-border/70 text-sm">
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-text-secondary">{t('Ngày dự kiến')}</dt>
                  <dd className="font-bold text-text tabular-nums">{formatIsoDateDisplay(selectedTask.scheduled_date)}</dd>
                </div>
                {activeEligibility && (
                  <>
                    <div className="py-2.5 flex items-center justify-between gap-3">
                      <dt className="text-text-secondary">{t('Kiểm tra điều kiện lúc')}</dt>
                      <dd className="font-semibold text-text">{formatInstantHoChiMinh(activeEligibility.asOf)}</dd>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-3">
                      <dt className="text-text-secondary">{t('Hiệu lực đánh giá đến')}</dt>
                      <dd className="font-semibold text-text">{formatInstantHoChiMinh(activeEligibility.expiresAt)}</dd>
                    </div>
                  </>
                )}
              </dl>

              <p className="text-xs text-text-secondary">
                {t('Kiểm tra điều kiện chỉ đánh giá ngữ cảnh hiện tại; không tự dời lịch hoặc đánh dấu hoàn thành.')}
              </p>

              {activeEligibility ? (
                <CareNoticeBanner
                  tone={activeEligibility.state === 'HOLD' ? 'error' : 'warning'}
                  icon={activeEligibility.state === 'HOLD' ? 'pause_circle' : 'visibility'}
                  title={
                    activeEligibility.state === 'HOLD'
                      ? t('Tạm giữ — chưa thể xác nhận thực hiện tự động')
                      : t('Chưa đủ bằng chứng điều kiện hiện trường')
                  }
                  description={
                    activeEligibility.reason === 'CCP_HISTORY_UNRECONCILED'
                      ? t('Chu kỳ hiện đang có nhật ký mới chưa đối soát (history_epoch thay đổi).')
                      : activeEligibility.reason === 'CCP_FIELD_CONDITIONS_REQUIRE_REVIEW'
                      ? t('Dữ liệu thời tiết chưa gắn trực tiếp vào bước kiểm tra này và telemetry mô phỏng không thay thế quan sát thực tế.')
                      : activeEligibility.reason
                  }
                />
              ) : (
                <button
                  type="button"
                  onClick={() => void onInspectEligibility(selectedTask.id)}
                  className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-brand-primary cursor-pointer"
                >
                  {t('Kiểm tra điều kiện hôm nay')}
                </button>
              )}

              <CareTechnicalDetails
                items={[
                  { label: 'taskId', value: selectedTask.id },
                  { label: 'taskVersion', value: selectedTask.version },
                  { label: 'scheduleGeneration', value: selectedTask.schedule_generation },
                  { label: 'eligibilityState', value: activeEligibility?.state },
                  { label: 'eligibilityReason', value: activeEligibility?.reason },
                ]}
              />

              {selectedTask.state === 'SCHEDULED' && (
                <div className="pt-2 border-t border-border flex flex-wrap justify-between gap-3">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setModalError(null);
                        setNewScheduledDate(
                          selectedTask.scheduled_date >= today ? selectedTask.scheduled_date : today
                        );
                        setRescheduleOpen(true);
                      }}
                      className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                    >
                      {t('Dời lịch')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setModalError(null);
                        setSkipOpen(true);
                      }}
                      className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text-secondary cursor-pointer"
                    >
                      {t('Bỏ qua')}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenCompleteTask(selectedTask)}
                    className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold cursor-pointer"
                  >
                    {t('Ghi nhận thực tế đã làm')}
                  </button>
                </div>
              )}

              {selectedTask.state === 'COMPLETED' && (
                <div className="pt-2 border-t border-border flex flex-wrap justify-end gap-2">
                  {onOpenExecutionChain && (
                    <button
                      type="button"
                      onClick={() => onOpenExecutionChain(selectedTask)}
                      className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                    >
                      {t('Xem chuỗi hiệu chỉnh')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenCorrectExecution(selectedTask)}
                    className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-brand-primary cursor-pointer"
                  >
                    {t('Cải chính bản ghi thực hiện')}
                  </button>
                </div>
              )}
            </section>
          </div>

          <aside className="space-y-4">
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-3">
              <h3 className="text-base font-bold text-text">{t('Hồ sơ khu vực')}</h3>
              {profile ? (
                <dl className="divide-y divide-border/70 text-sm">
                  <div className="py-2 flex items-center justify-between gap-2">
                    <dt className="text-text-secondary">{t('Số cây thực tế')}</dt>
                    <dd className="font-bold text-text">{profile.snapshot.treeCount}</dd>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <dt className="text-text-secondary">{t('Giống / Ngày trồng')}</dt>
                    <dd className="font-semibold text-text">
                      {profile.snapshot.variety} · {formatIsoDateDisplay(profile.snapshot.plantingDate)}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="text-sm text-text-secondary">{t('Chưa có hồ sơ khu vực.')}</p>
              )}
            </div>
          </aside>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_330px] gap-5 items-start">
          {/* MAIN CALENDAR / HISTORY / DRAFTS COLUMN */}
          <div className="space-y-4">
            {/* Summary strip */}
            <div className="rounded-xl border border-border bg-surface px-4 py-3 flex flex-wrap items-center gap-6 text-sm">
              <span>
                {t('Hôm nay')} <strong className="text-text ml-1">{todayTasks.length}</strong>
              </span>
              <span>
                {t('Sắp tới')} <strong className="text-text ml-1">{upcomingTasks.length}</strong>
              </span>
              <span>
                {t('Bản nháp')} <strong className="text-text ml-1">{draftPlans.length}</strong>
              </span>
            </div>

            {activeTab === 'scheduled' && (
              <>
                {groupedScheduled.length === 0 ? (
                  <div className="rounded-2xl border border-border bg-surface p-8 text-center space-y-3">
                    <span aria-hidden="true" className="material-symbols-outlined text-4xl text-brand-primary">
                      event_note
                    </span>
                    <h3 className="text-base font-bold text-text">{t('Không có việc dự kiến trong khoảng ngày này')}</h3>
                    <p className="text-sm text-text-secondary">
                      {t('Nhấn "+ Tạo kế hoạch" để lập lịch kiểm tra hoặc bón phân mới.')}
                    </p>
                  </div>
                ) : (
                  groupedScheduled.map((group) => (
                    <section key={group.key} className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-3">
                      <h3 className="text-base font-bold text-text">{group.heading}</h3>
                      <div className="space-y-3">
                        {group.items.map((item) => (
                          <article
                            key={item.id}
                            className="rounded-xl border border-border bg-bg/30 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <span
                                aria-hidden="true"
                                className="w-10 h-10 rounded-lg bg-[#eff4ff] dark:bg-[#172c49] text-brand-primary flex items-center justify-center shrink-0 overflow-hidden"
                              >
                                <span className="material-symbols-outlined text-[20px]">
                                  {item.approved_payload.kind === 'FERTILIZE' ? 'compost' : 'water_drop'}
                                </span>
                              </span>
                              <div className="min-w-0 space-y-0.5">
                                <p className="font-bold text-sm text-text truncate">
                                  {item.approved_payload.title}
                                </p>
                                <p className="text-xs text-text-secondary">
                                  {formatIsoDateDisplay(item.scheduled_date)}
                                  {item.approved_payload.simulationOnly ? ` · ${t('Mô phỏng / kiểm thử')}` : ''}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0">
                              <CareBadge tone={TASK_STATE_BADGE[item.state].tone}>
                                {t(TASK_STATE_BADGE[item.state].label)}
                              </CareBadge>
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectTask(item);
                                  void onInspectEligibility(item.id);
                                }}
                                className="min-h-[40px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                              >
                                {t('Mở chi tiết')}
                              </button>
                            </div>
                          </article>
                        ))}
                      </div>
                    </section>
                  ))
                )}

                {tasksHasMore && (
                  <div className="rounded-xl border border-border bg-surface px-4 py-3 flex items-center justify-between gap-3">
                    <span className="text-xs text-text-secondary">{t('Còn công việc ở trang sau')}</span>
                    <button
                      type="button"
                      onClick={onLoadMoreTasks}
                      className="min-h-[40px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                    >
                      {t('Tải thêm')}
                    </button>
                  </div>
                )}

                <CareNoticeBanner
                  tone="info"
                  icon="fact_check"
                  title={t('Lịch dự kiến chưa phải công việc đã làm')}
                  description={t(
                    'Chỉ bản ghi thực tế do người dùng xác nhận mới xuất hiện trong lịch sử thực hiện.'
                  )}
                />
              </>
            )}

            {activeTab === 'history' && (
              <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-3">
                <h3 className="text-base font-bold text-text">{t('Lịch sử đã thực hiện / bỏ qua')}</h3>
                {historyTasks.length === 0 ? (
                  <p className="text-sm text-text-secondary">{t('Chưa có bản ghi thực hiện hoặc bỏ qua nào trong khoảng thời gian này.')}</p>
                ) : (
                  <div className="space-y-3">
                    {historyTasks.map((item) => (
                      <article
                        key={item.id}
                        className="rounded-xl border border-border bg-bg/30 p-4 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-bold text-sm text-text">{item.approved_payload.title}</p>
                            <CareBadge tone={TASK_STATE_BADGE[item.state].tone}>
                              {t(TASK_STATE_BADGE[item.state].label)}
                            </CareBadge>
                          </div>
                          <p className="text-xs text-text-secondary">
                            {t('Ngày dự kiến:')} {formatIsoDateDisplay(item.scheduled_date)}
                          </p>
                        </div>
                        {item.state === 'COMPLETED' && (
                          <div className="flex flex-wrap items-center gap-2">
                            {onOpenExecutionChain && (
                              <button
                                type="button"
                                onClick={() => onOpenExecutionChain(item)}
                                className="min-h-[44px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                              >
                                {t('Xem chuỗi hiệu chỉnh')}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenCorrectExecution(item)}
                              className="min-h-[44px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-brand-primary cursor-pointer"
                            >
                              {t('Cải chính')}
                            </button>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}

            {activeTab === 'drafts' && (
              <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-3">
                <h3 className="text-base font-bold text-text">{t('Danh sách kế hoạch & bản nháp')}</h3>
                {plans.length === 0 ? (
                  <p className="text-sm text-text-secondary">{t('Chưa có kế hoạch nào trong khu vực.')}</p>
                ) : (
                  <div className="space-y-3">
                    {plans.map((p) => (
                      <article
                        key={p.id}
                        className="rounded-xl border border-border bg-bg/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <p className="font-mono text-xs text-text">{p.id}</p>
                          <p className="text-xs text-text-secondary">
                            {t('Phiên bản {0}', [p.version])}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <CareBadge tone={p.state === 'ACTIVE' ? 'success' : p.state === 'DRAFT' ? 'info' : 'neutral'}>
                            {p.state}
                          </CareBadge>
                          <button
                            type="button"
                            onClick={() => onOpenPlanDetail(p.id)}
                            className="min-h-[40px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                          >
                            {t('Mở rà soát')}
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>

          {/* RIGHT RAIL */}
          <aside className="space-y-4">
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-3">
              <h3 className="text-base font-bold text-text">{t('Hồ sơ khu vực')}</h3>
              {profile ? (
                <dl className="divide-y divide-border/70 text-sm">
                  <div className="py-2 flex items-center justify-between gap-2">
                    <dt className="text-text-secondary">{t('Số cây thực tế')}</dt>
                    <dd className="font-bold text-text">{profile.snapshot.treeCount}</dd>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <dt className="text-text-secondary">{t('Giống / Ngày trồng')}</dt>
                    <dd className="font-semibold text-text">
                      {profile.snapshot.variety} · {formatIsoDateDisplay(profile.snapshot.plantingDate)}
                    </dd>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <dt className="text-text-secondary">{t('Giai đoạn xác nhận')}</dt>
                    <dd className="font-semibold text-text">
                      {t(GROWTH_STAGE_LABELS[profile.snapshot.growthStage as GrowthStage] ?? profile.snapshot.growthStage)}
                    </dd>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <dt className="text-text-secondary">{t('Lô đồng nhất')}</dt>
                    <dd className="font-semibold text-text">
                      {profile.snapshot.homogeneousConfirmed ? t('Đã xác nhận') : t('Chưa xác nhận')}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="text-sm text-text-secondary">{t('Chưa thiết lập hồ sơ khu vực.')}</p>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={onOpenProfile}
                  className="min-h-[40px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                >
                  {t('Xem hồ sơ')}
                </button>
                <button
                  type="button"
                  onClick={onOpenCycle}
                  className="min-h-[40px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                >
                  {t('Chu kỳ')}
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-3">
              <h3 className="text-base font-bold text-text">{t('Tư vấn lượng phân')}</h3>
              {ruleClassification.kind === 'fixed_legacy_rule' ? (
                <>
                  <CareBadge tone="success">{t('Có công thức hợp lệ')}</CareBadge>
                  <p className="text-sm text-text-secondary">
                    {t('Có thể chọn quy tắc đã duyệt để lập bản nháp định lượng.')}
                  </p>
                  <button
                    type="button"
                    onClick={onOpenFertilizer ?? onOpenCreatePlan}
                    className="min-h-[44px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                  >
                    {t('Lập lịch bón phân')}
                  </button>
                </>
              ) : ruleClassification.kind === 'variable_envelope' ? (
                <>
                  <CareBadge tone="info">{t('Đã có khung liều thẩm định')}</CareBadge>
                  <p className="text-sm text-text-secondary">
                    {t('Đã có khung liều thẩm định; dùng luồng AI để lập đề xuất trong khung')}
                  </p>
                  <p className="text-xs text-text-muted">
                    {t('Chế độ thủ công hiện chỉ hỗ trợ công thức sự kiện cố định (CCP-RULE-1).')}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {(onOpenAiRequestFromRule ?? onOpenAiPropose) && (
                      <button
                        type="button"
                        onClick={onOpenAiRequestFromRule ?? onOpenAiPropose}
                        className="min-h-[44px] px-4 rounded-lg bg-brand-primary hover:bg-brand-primary-hover text-white text-sm font-semibold cursor-pointer"
                      >
                        {t('Mở form đề xuất AI')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onOpenFertilizer ?? onOpenCreatePlan}
                      className="min-h-[44px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                    >
                      {t('Xem điều kiện thủ công')}
                    </button>
                  </div>
                </>
              ) : ruleClassification.kind === 'loading' ? (
                <>
                  <CareBadge tone="info">{t('Đang tải chi tiết khung liều')}</CareBadge>
                  <p className="text-sm text-text-secondary">
                    {t('Hệ thống đang tải chi tiết quy tắc đã duyệt để phân loại định lượng.')}
                  </p>
                  <button
                    type="button"
                    onClick={onOpenFertilizer ?? onOpenCreatePlan}
                    className="min-h-[44px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                  >
                    {t('Xem điều kiện thủ công')}
                  </button>
                </>
              ) : ruleClassification.kind === 'error' ? (
                <>
                  <CareBadge tone="warning">{t('Chưa xác minh được khung liều')}</CareBadge>
                  <p className="text-sm text-text-secondary">
                    {t('Không tải được chi tiết khung liều đã duyệt. Vui lòng thử tải lại để kiểm chứng.')}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {onRetryRuleDetails && (
                      <button
                        type="button"
                        onClick={onRetryRuleDetails}
                        className="min-h-[44px] px-4 rounded-lg border border-brand-primary bg-surface hover:bg-surface-hover text-brand-primary text-sm font-semibold cursor-pointer"
                      >
                        {t('Thử tải lại chi tiết')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onOpenCreatePlan}
                      className="min-h-[44px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                    >
                      {t('Lập việc kiểm tra thủ công')}
                    </button>
                  </div>
                </>
              ) : ruleClassification.kind === 'unsupported_schema' ? (
                <>
                  <CareBadge tone="warning">{t('Định dạng khung chưa hỗ trợ')}</CareBadge>
                  <p className="text-sm text-text-secondary">
                    {t('Khung liều đã duyệt sử dụng định dạng chưa hỗ trợ trên biểu mẫu thủ công.')}
                  </p>
                  <button
                    type="button"
                    onClick={onOpenFertilizer ?? onOpenCreatePlan}
                    className="min-h-[44px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                  >
                    {t('Xem điều kiện thủ công')}
                  </button>
                </>
              ) : (
                <>
                  <CareBadge tone="warning">
                    {ruleClassification.kind === 'not_applicable'
                      ? t('Khung liều chưa áp dụng cho khu vực/ngày')
                      : t('Chưa có công thức đủ điều kiện')}
                  </CareBadge>
                  <p className="text-sm text-text-secondary">
                    {ruleClassification.kind === 'not_applicable'
                      ? t('Quy tắc đã duyệt chưa khớp hồ sơ hiện tại hoặc đã hết hiệu lực cho ngày áp dụng.')
                      : t('Bạn vẫn có thể lên lịch kiểm tra thủ công sau khi xác nhận hồ sơ và chu kỳ.')}
                  </p>
                  <button
                    type="button"
                    onClick={onOpenFertilizer ?? onOpenCreatePlan}
                    className="min-h-[44px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                  >
                    {t('Xem điều kiện còn thiếu')}
                  </button>
                </>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* RESCHEDULE MODAL (CC-UI11) */}
      <CareModalDialog
        open={rescheduleOpen}
        title={t('Dời lịch công việc')}
        description={t('Chỉ cập nhật công việc dự kiến chưa thực hiện. Không phát sinh ghi nhận đã làm.')}
        onClose={() => setRescheduleOpen(false)}
      >
        {modalError && <CareNoticeBanner tone="error" role="alert" title={modalError} />}
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold text-text">{t('Ngày dự kiến mới')} *</span>
          <input
            type="date"
            value={newScheduledDate}
            min={today}
            onChange={(e) => setNewScheduledDate(e.target.value)}
            className="w-full min-h-[44px] px-3.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
          />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold text-text">{t('Lý do dời lịch')} *</span>
          <textarea
            rows={3}
            value={mutationReason}
            onChange={(e) => setMutationReason(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
          />
        </label>
        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={() => setRescheduleOpen(false)}
            className="min-h-[44px] px-4 rounded-lg border border-border bg-surface text-sm font-semibold text-text cursor-pointer"
          >
            {t('Hủy')}
          </button>
          <button
            type="button"
            disabled={isMutating}
            onClick={handleConfirmReschedule}
            className="min-h-[44px] px-5 rounded-lg bg-brand-primary text-white text-sm font-semibold cursor-pointer"
          >
            {t('Xác nhận dời lịch')}
          </button>
        </div>
      </CareModalDialog>

      {/* SKIP MODAL (CC-UI11) */}
      <CareModalDialog
        open={skipOpen}
        title={t('Bỏ qua công việc')}
        description={t('Công việc chuyển sang trạng thái Đã bỏ qua và nhả phần dinh dưỡng đã dành (nếu có).')}
        onClose={() => setSkipOpen(false)}
      >
        {modalError && <CareNoticeBanner tone="error" role="alert" title={modalError} />}
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold text-text">{t('Lý do bỏ qua')} *</span>
          <textarea
            rows={3}
            value={mutationReason}
            onChange={(e) => setMutationReason(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text"
          />
        </label>
        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={() => setSkipOpen(false)}
            className="min-h-[44px] px-4 rounded-lg border border-border bg-surface text-sm font-semibold text-text cursor-pointer"
          >
            {t('Hủy')}
          </button>
          <button
            type="button"
            disabled={isMutating}
            onClick={handleConfirmSkip}
            className="min-h-[44px] px-5 rounded-lg bg-status-warning text-white text-sm font-semibold cursor-pointer"
          >
            {t('Xác nhận bỏ qua')}
          </button>
        </div>
      </CareModalDialog>
    </div>
  );
}
