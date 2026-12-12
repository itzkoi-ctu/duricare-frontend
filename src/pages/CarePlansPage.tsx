import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLanguage } from '../i18n/useLanguage';
import { t } from '../i18n';
import { useAuth } from '../hooks/useAuth';
import { useOverviewContext } from '../context/OverviewContext';
import { getZones } from '../api/zones';
import type { Zone } from '../types/zone';
import { useCareWorkflowHost } from '../hooks/useCareWorkflowHost';
import type { CareSurfaceStateId } from '../types/carePlan';
import type { CareAiSurfaceStateId } from '../types/careAiProposal';
import { addDaysIsoDate, todayHoChiMinhDate } from '../utils/carePlanDecimal';
import { CareBadge } from '../components/care/CareCommon';
import { CareAvailabilityGate } from '../components/care/CareAvailabilityGate';
import { CareWorkflowHostContent } from '../components/care/CareWorkflowHostContent';
import { CareCalendarView } from '../components/care/CareCalendarView';
import { CareReminderPreferenceCard } from '../components/care/CareReminderPreferenceCard';

const ALL_FIXTURE_STATES = new Set<CareSurfaceStateId>([
  'loading',
  'feature-off',
  'forbidden',
  'load-error',
  'sessionexpired',
  'empty',
  'profile',
  'profile-mixed',
  'profile-invalid',
  'profile-locked',
  'cycle',
  'cycle-history',
  'cycle-knownzero',
  'manual',
  'manual-invalid',
  'unsaved',
  'fertilizer',
  'fertilizer-blocked',
  'review-manual',
  'review',
  'review-unknown',
  'accept',
  'accepted',
  'supersede',
  'cancel',
  'calendar',
  'history',
  'withdrawn',
  'daily',
  'daily-hold',
  'reschedule',
  'skip',
  'historic',
  'actual',
  'actual-fertilizer',
  'actual-overbudget',
  'actual-reported',
  'correction',
  'recovery',
  'recovery404',
  'validation503',
  'conflict',
  'reminders',
  'reminders-unlinked',
  'reminder-unknown',
]);

const ALL_AI_FIXTURE_STATES = new Set<CareAiSurfaceStateId>([
  'entry',
  'request',
  'request-invalid',
  'context-loading',
  'accepted',
  'capturing',
  'generating',
  'validating',
  'review',
  'review-checked',
  'review-inspection',
  'source',
  'needs-input',
  'blocked-rule',
  'blocked-evidence',
  'invalid-output',
  'provider-failed',
  'validation-failed',
  'create-unknown',
  'read404',
  'unknown',
  'adopt-unknown',
  'historic503',
  'cancel-confirm',
  'cancel-unknown',
  'cancelled',
  'adopt-confirm',
  'adopting',
  'adopted',
  'draft',
  'activate-confirm',
  'active',
  'off',
  'off-existing',
  'quota',
  'forbidden',
  'sessionexpired',
  'schema',
  'expired',
  'stale',
  'ledger-unknown',
  'history-chain',
]);

export default function CarePlansPage() {
  useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const { planId: routePlanId, proposalId: routeProposalId } = useParams<{
    planId?: string;
    proposalId?: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { data: overviewData, farms, selectedFarmId } = useOverviewContext();

  // R4: Design fixture overrides only allowed in DEV/test builds — completely excluded from production bundles
  const rawAiFixture = searchParams.get('aiFixture') as CareAiSurfaceStateId | null;
  const aiFixtureState: CareAiSurfaceStateId | null =
    (import.meta.env.DEV || import.meta.env.MODE === 'test') &&
    rawAiFixture &&
    ALL_AI_FIXTURE_STATES.has(rawAiFixture)
      ? rawAiFixture
      : null;

  const rawFixture = searchParams.get('ccpFixture') as CareSurfaceStateId | null;
  const fixtureState: CareSurfaceStateId | null =
    !aiFixtureState &&
    (import.meta.env.DEV || import.meta.env.MODE === 'test') &&
    rawFixture &&
    ALL_FIXTURE_STATES.has(rawFixture)
      ? rawFixture
      : null;
  const anyFixtureActive = Boolean(fixtureState || aiFixtureState);

  const queryFarmId = searchParams.get('farmId');
  const queryZoneId = searchParams.get('zoneId');
  const [rawZones, setRawZones] = useState<Zone[]>([]);

  useEffect(() => {
    if (anyFixtureActive || !user) return;
    let active = true;
    getZones()
      .then((list) => {
        if (active) setRawZones(list);
      })
      .catch(() => {
        // Handled cleanly if no zone lookup matches
      });
    return () => {
      active = false;
    };
  }, [anyFixtureActive, user]);

  const resolvedFarmId = useMemo(() => {
    if (anyFixtureActive) return '4';
    if (queryFarmId && /^[1-9][0-9]*$/.test(queryFarmId)) return queryFarmId;
    if (user?.farmId && user.farmId > 0) return String(user.farmId);
    if (selectedFarmId && selectedFarmId > 0) return String(selectedFarmId);
    if (farms.length > 0 && farms[0].id > 0) return String(farms[0].id);
    if (rawZones.length > 0 && rawZones[0].farmId) return String(rawZones[0].farmId);
    return null;
  }, [anyFixtureActive, queryFarmId, user?.farmId, selectedFarmId, farms, rawZones]);

  const zones = useMemo(() => {
    if (anyFixtureActive) {
      return [{ id: 12, code: 'Khu A', name: 'Khu A' }];
    }
    const filtered = resolvedFarmId
      ? rawZones.filter((z) => String(z.farmId ?? '') === resolvedFarmId)
      : rawZones;
    return filtered.map((z) => ({
      id: z.id,
      code: z.code,
      name: z.name ?? null,
    }));
  }, [anyFixtureActive, rawZones, resolvedFarmId]);

  const resolvedZoneId = useMemo(() => {
    if (anyFixtureActive) return '12';
    if (queryZoneId && /^[1-9][0-9]*$/.test(queryZoneId)) return queryZoneId;
    if (zones.length > 0) return String(zones[0].id);
    return null;
  }, [anyFixtureActive, queryZoneId, zones]);

  const [dateWindowDays, setDateWindowDays] = useState<30 | 60 | 89>(30);
  const dateFrom = useMemo(() => (anyFixtureActive ? '2026-12-07' : todayHoChiMinhDate()), [anyFixtureActive]);
  const dateTo = useMemo(() => addDaysIsoDate(dateFrom, dateWindowDays === 30 ? 29 : dateWindowDays === 60 ? 59 : 89), [dateFrom, dateWindowDays]);
  const isAiRoute = location.pathname.startsWith('/care/ai');

  const buildCareAiUrl = (proposalId?: string | null) => {
    const next = new URLSearchParams(searchParams);
    next.delete('aiState');
    next.delete('fixture');
    if (resolvedFarmId && !next.get('farmId')) next.set('farmId', resolvedFarmId);
    if (resolvedZoneId && !next.get('zoneId')) next.set('zoneId', resolvedZoneId);
    const qs = next.toString();
    const base = proposalId ? `/care/ai/${proposalId}` : '/care/ai';
    return qs ? `${base}?${qs}` : base;
  };

  const host = useCareWorkflowHost({
    actorId: anyFixtureActive ? '1' : user?.id ?? null,
    farmId: resolvedFarmId,
    zoneId: resolvedZoneId,
    mode: 'standalone',
    routePlanId: routePlanId ?? null,
    routeProposalId: routeProposalId ?? null,
    isAiRoute,
    dateWindowDays,
    fixtureState,
    aiFixtureState,
    onSyncProposalRoute: (proposalId) => {
      if (!proposalId) {
        navigate(buildCareAiUrl(null));
        return;
      }
      if (host.normalizedRouteProposalId === proposalId.toLowerCase()) return;
      navigate(buildCareAiUrl(proposalId), {
        replace: Boolean(isAiRoute && !host.normalizedRouteProposalId),
      });
    },
  });

  const {
    workspace,
    aiWorkspace,
    matchingPendingAiOp,
    section,
    setSection,
    setRecoveryOriginSection,
    calendarTab,
    setCalendarTab,
    setSelectedTaskId,
    selectedTask,
    setStatusFlash,
    setReviewSource,
    isRecoveryScreen,
    enterRecovery,
    beginPageAsyncScope,
    beginPageAiViewScope,
    invalidateContextRefresh,
    handleOpenAiFromManual,
    isGateState,
    aiFx,
    activeContext,
    activeRules,
  } = host;

  const activeZoneObj = zones.find((z) => String(z.id) === resolvedZoneId);
  const activeZoneLabel =
    activeContext?.zoneCode ?? activeZoneObj?.name ?? activeZoneObj?.code ?? (resolvedZoneId ? `#${resolvedZoneId}` : '—');
  const activeFarmName =
    anyFixtureActive
      ? t('Vườn minh họa')
      : farms.find((f) => String(f.id) === resolvedFarmId)?.name ??
        overviewData?.farmName ??
        t('Nông trại #{0}', [resolvedFarmId ?? '—']);

  const fx = workspace.fixtureMeta;

  const handleSelectZone = (nextZoneId: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('zoneId', nextZoneId);
    if (resolvedFarmId) next.set('farmId', resolvedFarmId);
    setSearchParams(next, { replace: true });
    setSelectedTaskId(null);
    setRecoveryOriginSection(null);
    host.setCancelRacedState(null);
    host.setAiRequestDraft(null);
    invalidateContextRefresh();
    setSection('calendar');
    setCalendarTab('scheduled');
    if (routePlanId || routeProposalId || isAiRoute) {
      navigate(`/care?${next.toString()}`);
    }
  };

  const pageHeading = (() => {
    if (section === 'ai-request') return t('Yêu cầu đề xuất AI');
    if (section === 'ai-review') return t('Rà soát đề xuất chăm sóc');
    if (section === 'ai-recovery') return t('Khôi phục thao tác đề xuất AI');
    if (section === 'ai-executions') return t('Lịch sử lượng thực tế và hiệu chỉnh');
    if (section === 'profile') return t('Hồ sơ khu vực');
    if (section === 'cycle') return t('Đối soát chu kỳ');
    if (section === 'manual') return t('Lập lịch thủ công');
    if (section === 'fertilizer') {
      return activeRules.some((r) => r.reviewState === 'APPROVED' && r.events?.length)
        ? t('Lập lịch bón phân')
        : t('Chưa đủ căn cứ tính lượng phân');
    }
    if (section === 'review') return t('Rà soát bản nháp');
    if (section === 'actual') {
      return selectedTask?.approved_payload.kind === 'FERTILIZE'
        ? t('Ghi nhận bón phân thực tế')
        : t('Ghi nhận kiểm tra thực tế');
    }
    if (section === 'correction') return t('Cải chính bản ghi thực hiện');
    if (section === 'recovery' && workspace.pendingOperation) return t('Chưa rõ kết quả thao tác');
    if (section === 'reminders') return t('Nhắc lịch chăm sóc');
    if (calendarTab === 'daily') return t('Chi tiết công việc');
    return t('Lịch chăm sóc');
  })();

  return (
    <div className="bg-bg min-h-full">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Page Header */}
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-medium text-text-secondary">
              {t('Quản lý')} / {activeFarmName} / <strong className="text-text font-semibold">{activeZoneLabel}</strong>
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-text tracking-tight">
              {pageHeading}
            </h1>
            <p className="text-sm text-text-secondary">
              {t('Lên lịch, rà soát và ghi nhận công việc trong khu vực.')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(fx?.isDesignFixture || aiFx) && (
              <CareBadge tone="info">{t('Mẫu thiết kế')}</CareBadge>
            )}
            {resolvedZoneId && !isGateState && (
              <>
                {section !== 'calendar' && (
                  <button
                    type="button"
                    onClick={() => {
                      workspace.clearApiError();
                      aiWorkspace.clearAiError();
                      setStatusFlash(null);
                      setSection('calendar');
                      setCalendarTab('scheduled');
                    }}
                    className="min-h-[44px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-xs font-semibold text-text inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                      calendar_month
                    </span>
                    <span>{t('Lịch & Công việc')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    workspace.clearApiError();
                    setStatusFlash(null);
                    setSection('reminders');
                  }}
                  aria-pressed={section === 'reminders'}
                  className={`min-h-[40px] px-3.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    section === 'reminders'
                      ? 'border-brand-primary bg-[#eff4ff] dark:bg-[#172c49] text-brand-primary'
                      : 'border-border bg-surface hover:bg-surface-hover text-text'
                  }`}
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                    notifications_active
                  </span>
                  <span>{t('Nhắc lịch')}</span>
                </button>
                <Link
                  to={`/zones/${encodeURIComponent(workspace.context?.zoneCode ?? activeZoneObj?.code ?? '')}${resolvedFarmId ? `?farmId=${encodeURIComponent(resolvedFarmId)}` : ''}`}
                  className="min-h-[40px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-xs font-semibold text-text inline-flex items-center gap-1.5"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                    yard
                  </span>
                  <span>{t('Chi tiết khu vực')}</span>
                </Link>
              </>
            )}
          </div>
        </header>

        {/* MAIN CONTENT DISPATCH */}
        <CareWorkflowHostContent
          host={host}
          mode="standalone"
          actorId={anyFixtureActive ? '1' : user?.id ?? null}
          resolvedFarmId={resolvedFarmId}
          resolvedZoneId={resolvedZoneId}
          activeZoneLabel={activeZoneLabel}
          anyFixtureActive={anyFixtureActive}
          fixtureState={fixtureState}
          aiFixtureState={aiFixtureState}
          routePlanId={routePlanId ?? null}
          onReturnToCalendarOrClose={() => {
            setSection('calendar');
            setCalendarTab('scheduled');
          }}
          onNavigateAiRoot={() => {
            if (routeProposalId || routePlanId || !isAiRoute) {
              navigate(buildCareAiUrl(null));
            }
          }}
        />
        {!isGateState && resolvedZoneId && !isRecoveryScreen ? (
          section === 'reminders' ? (
          <CareReminderPreferenceCard
            zoneCode={activeZoneLabel}
            farmId={resolvedFarmId ?? '0'}
            preference={workspace.reminderPreference}
            telegramLinked={workspace.telegramLinked}
            capabilities={workspace.capabilities}
            isMutating={workspace.isMutating}
            serverError={workspace.apiError}
            initialUnknown={fx?.initialReminderUnknown}
            onToggleReminder={async (nextEnabled, expectedVersion) => {
              const isStale = beginPageAsyncScope();
              const res = await workspace.submitCommand(
                'SET_REMINDER_PREFERENCE',
                {
                  expectedVersion,
                  careReminders: nextEnabled,
                },
                nextEnabled ? t('Bật nhắc lịch chăm sóc') : t('Tắt nhắc lịch chăm sóc')
              );
              if (isStale()) return { ok: false };
              if (res.ok) {
                setStatusFlash(
                  nextEnabled
                    ? t('Đã bật tùy chọn nhắc lịch chăm sóc cho khu vực này.')
                    : t('Đã tắt nhắc lịch chăm sóc cho khu vực này.')
                );
              } else if (res.uncertain || res.conflict) {
                enterRecovery('reminders');
              }
              return { ok: res.ok };
            }}
          />
        ) : !isRecoveryScreen && !workspace.context?.profile && !workspace.context?.cycle && workspace.plans.length === 0 && fx?.stateId === 'empty' ? (
          <CareAvailabilityGate
            status="ready"
            apiError={null}
            onRetry={() => void workspace.loadWorkspace()}
            onStartProfile={() => setSection('profile')}
          />
        ) : section === 'calendar' ? (
          <CareCalendarView
            zones={zones}
            selectedZoneId={resolvedZoneId}
            onSelectZone={handleSelectZone}
            dateWindowDays={dateWindowDays}
            onChangeDateWindowDays={setDateWindowDays}
            dateFrom={dateFrom}
            dateTo={dateTo}
            profile={workspace.context?.profile ?? null}
            cycle={workspace.context?.cycle ?? null}
            plans={workspace.plans}
            tasks={workspace.tasks}
            tasksHasMore={workspace.tasksHasMore}
            rules={workspace.rules}
            ruleClassification={workspace.ruleClassification}
            selectedTask={selectedTask}
            eligibilityByTaskId={workspace.eligibilityByTaskId}
            activeTab={calendarTab}
            isMutating={workspace.isMutating}
            serverError={workspace.apiError}
            initialRuleWithdrawn={fx?.initialRuleWithdrawn}
            initialTaskModal={fx?.openModal === 'reschedule' || fx?.openModal === 'skip' ? fx.openModal : null}
            onChangeTab={setCalendarTab}
            onSelectTask={(task) => {
              setSelectedTaskId(task.id);
              setCalendarTab('daily');
            }}
            onInspectEligibility={workspace.inspectEligibility}
            onLoadMoreTasks={() => void workspace.loadMoreTasks()}
            onOpenPlanDetail={async (id) => {
              const isStale = beginPageAsyncScope();
              const loaded = await workspace.fetchPlanDetailById(id);
              if (isStale() || !loaded) return;
              setReviewSource({ kind: 'workspace', proposalId: null });
              setSection('review');
            }}
            onOpenProfile={() => setSection('profile')}
            onOpenCycle={() => setSection('cycle')}
            onOpenCreatePlan={() => {
              if (!workspace.context?.profile) setSection('profile');
              else if (!workspace.context?.cycle || workspace.context.cycle.history_epoch !== workspace.context.cycle.reconciled_epoch) setSection('cycle');
              else setSection('manual');
            }}
            onOpenFertilizer={() => {
              setRecoveryOriginSection(null);
              if (!workspace.context?.profile) setSection('profile');
              else if (!workspace.context?.cycle || workspace.context.cycle.history_epoch !== workspace.context.cycle.reconciled_epoch) setSection('cycle');
              else setSection('fertilizer');
            }}
            onOpenAiRequestFromRule={handleOpenAiFromManual}
            onRetryRuleDetails={() => void workspace.retryRuleDetails()}
            onOpenAiPropose={() => {
              workspace.clearApiError();
              aiWorkspace.clearAiError();
              setStatusFlash(null);
              if (matchingPendingAiOp) setSection('ai-recovery');
              else if (
                aiWorkspace.proposal ||
                aiWorkspace.isLoadingProposal ||
                aiWorkspace.knownProposalId
              ) {
                setSection('ai-review');
              } else {
                setSection('ai-request');
              }
            }}
            onOpenExecutionChain={async (task) => {
              const isStale = beginPageAiViewScope();
              const chain = await aiWorkspace.loadTaskExecutionChain(task.id);
              if (isStale() || !chain) return;
              setSection('ai-executions');
            }}
            onOpenCompleteTask={(task) => {
              setSelectedTaskId(task.id);
              setSection('actual');
            }}
            onOpenCorrectExecution={(task) => {
              setSelectedTaskId(task.id);
              setSection('correction');
            }}
            onRescheduleTask={async (task, newDate, reason) => {
              if (!workspace.context?.cycle) return { ok: false };
              const isStale = beginPageAsyncScope();
              const res = await workspace.submitCommand(
                'RESCHEDULE_TASK',
                {
                  taskId: task.id,
                  expectedTaskVersion: task.version,
                  expectedCycleVersion: workspace.context.cycle.version,
                  newScheduledDate: newDate,
                  reason,
                },
                t('Dời lịch: {0}', [task.approved_payload.title])
              );
              if (isStale()) return { ok: false };
              if (res.ok) {
                setStatusFlash(t('Đã dời lịch công việc.'));
              } else if (res.uncertain || res.conflict) {
                enterRecovery('calendar');
              }
              return { ok: res.ok };
            }}
            onSkipTask={async (task, reason) => {
              if (!workspace.context?.cycle) return { ok: false };
              const isStale = beginPageAsyncScope();
              const res = await workspace.submitCommand(
                'SKIP_TASK',
                {
                  taskId: task.id,
                  expectedTaskVersion: task.version,
                  expectedCycleVersion: workspace.context.cycle.version,
                  reason,
                },
                t('Bỏ qua: {0}', [task.approved_payload.title])
              );
              if (isStale()) return { ok: false };
              if (res.ok) {
                setStatusFlash(t('Đã đánh dấu bỏ qua công việc.'));
              } else if (res.uncertain || res.conflict) {
                enterRecovery('calendar');
              }
              return { ok: res.ok };
            }}
          />
        ) : null
        ) : null}

        {/* Workspace Footer Strip */}
        <footer className="pt-4 border-t border-border/70 flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
          <span>{t('Ngày và lịch: UTC+7')}</span>
          <span>
            {fx?.isDesignFixture || aiFx
              ? t('Bản thiết kế minh họa — không kết nối hệ thống thật')
              : t('Không tự suy đoán liều bón hoặc phát cảnh báo khi thiếu căn cứ')}
          </span>
        </footer>
      </div>
    </div>
  );
}
