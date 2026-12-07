import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLanguage } from '../i18n/useLanguage';
import { t } from '../i18n';
import { useAuth } from '../hooks/useAuth';
import { useOverviewContext } from '../context/OverviewContext';
import { getZones } from '../api/zones';
import type { Zone } from '../types/zone';
import { useCarePlanWorkspace } from '../hooks/useCarePlanWorkspace';
import type { CareSurfaceStateId, CareTaskRow } from '../types/carePlan';
import { addDaysIsoDate, todayHoChiMinhDate } from '../utils/carePlanDecimal';
import { CareBadge, CareNoticeBanner } from '../components/care/CareCommon';
import { CareAvailabilityGate } from '../components/care/CareAvailabilityGate';
import { CareCohortProfileForm } from '../components/care/CareCohortProfileForm';
import { CareCycleReconciliation } from '../components/care/CareCycleReconciliation';
import { CareFertilizerPlanEditor, CareManualPlanEditor } from '../components/care/CarePlanEditors';
import { CareDraftReviewAndAccept } from '../components/care/CareDraftReviewAndAccept';
import { CareCalendarView } from '../components/care/CareCalendarView';
import { CareExecutionAndCorrection } from '../components/care/CareExecutionAndCorrection';
import { CareRecoveryPanel } from '../components/care/CareRecoveryPanel';
import { CareReminderPreferenceCard } from '../components/care/CareReminderPreferenceCard';

type WorkspaceSection =
  | 'calendar'
  | 'profile'
  | 'cycle'
  | 'manual'
  | 'fertilizer'
  | 'review'
  | 'daily'
  | 'actual'
  | 'correction'
  | 'reminders'
  | 'recovery';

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

export default function CarePlansPage() {
  useLanguage();
  const navigate = useNavigate();
  const { planId: routePlanId } = useParams<{ planId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { data: overviewData, farms, selectedFarmId } = useOverviewContext();

  // R4: Design fixture override only allowed in DEV/test builds — completely excluded from production bundles
  const rawFixture = searchParams.get('ccpFixture') as CareSurfaceStateId | null;
  const fixtureState: CareSurfaceStateId | null =
    (import.meta.env.DEV || import.meta.env.MODE === 'test') &&
    rawFixture &&
    ALL_FIXTURE_STATES.has(rawFixture)
      ? rawFixture
      : null;

  const queryFarmId = searchParams.get('farmId');
  const queryZoneId = searchParams.get('zoneId');
  const [rawZones, setRawZones] = useState<Zone[]>([]);

  useEffect(() => {
    if (fixtureState || !user) return;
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
  }, [fixtureState, user]);

  const resolvedFarmId = useMemo(() => {
    if (fixtureState) return '4';
    if (queryFarmId && /^[1-9][0-9]*$/.test(queryFarmId)) return queryFarmId;
    if (user?.farmId && user.farmId > 0) return String(user.farmId);
    if (selectedFarmId && selectedFarmId > 0) return String(selectedFarmId);
    if (farms.length > 0 && farms[0].id > 0) return String(farms[0].id);
    if (rawZones.length > 0 && rawZones[0].farmId) return String(rawZones[0].farmId);
    return null;
  }, [fixtureState, queryFarmId, user?.farmId, selectedFarmId, farms, rawZones]);

  const zones = useMemo(() => {
    if (fixtureState) {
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
  }, [fixtureState, rawZones, resolvedFarmId]);

  const resolvedZoneId = useMemo(() => {
    if (fixtureState) return '12';
    if (queryZoneId && /^[1-9][0-9]*$/.test(queryZoneId)) return queryZoneId;
    if (zones.length > 0) return String(zones[0].id);
    return null;
  }, [fixtureState, queryZoneId, zones]);

  const [dateWindowDays, setDateWindowDays] = useState<30 | 60 | 89>(30);
  const dateFrom = useMemo(() => (fixtureState ? '2026-12-07' : todayHoChiMinhDate()), [fixtureState]);
  const dateTo = useMemo(() => addDaysIsoDate(dateFrom, dateWindowDays === 30 ? 29 : dateWindowDays === 60 ? 59 : 89), [dateFrom, dateWindowDays]);

  const workspace = useCarePlanWorkspace({
    actorId: fixtureState ? '1' : user?.id ?? null,
    farmId: resolvedFarmId,
    zoneId: resolvedZoneId,
    planIdParam: routePlanId ?? null,
    dateFrom,
    dateTo,
    fixtureState,
  });

  const [section, setSection] = useState<WorkspaceSection>(routePlanId ? 'review' : 'calendar');
  const [recoveryOriginSection, setRecoveryOriginSection] = useState<WorkspaceSection | null>(null);
  const [calendarTab, setCalendarTab] = useState<'scheduled' | 'history' | 'drafts' | 'daily'>('scheduled');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [statusFlashState, setStatusFlashState] = useState<{ scopeKey: string; text: string } | null>(null);

  const scopeKey = `${String(fixtureState ? '1' : user?.id ?? 'anon')}|${resolvedFarmId ?? ''}|${resolvedZoneId ?? ''}|${fixtureState ?? ''}`;
  const pageScopeRef = useRef({ scopeKey, generation: 0, mounted: true });

  useLayoutEffect(() => {
    if (pageScopeRef.current.scopeKey !== scopeKey) {
      pageScopeRef.current = {
        scopeKey,
        generation: pageScopeRef.current.generation + 1,
        mounted: true,
      };
    }
  }, [scopeKey]);

  useEffect(() => {
    pageScopeRef.current.mounted = true;
    return () => {
      pageScopeRef.current.mounted = false;
      pageScopeRef.current.generation += 1;
    };
  }, []);

  const beginPageAsyncScope = () => {
    const startGen = pageScopeRef.current.generation;
    const startScope = pageScopeRef.current.scopeKey;
    return () =>
      !pageScopeRef.current.mounted ||
      pageScopeRef.current.generation !== startGen ||
      pageScopeRef.current.scopeKey !== startScope;
  };

  const statusFlash = statusFlashState?.scopeKey === scopeKey ? statusFlashState.text : null;
  const setStatusFlash = (text: string | null) => {
    setStatusFlashState(text === null ? null : { scopeKey: pageScopeRef.current.scopeKey, text });
  };

  const isRecoveryScreen = section === 'recovery' && Boolean(workspace.pendingOperation);
  const formSections: WorkspaceSection[] = ['profile', 'cycle', 'manual', 'fertilizer', 'actual', 'correction'];
  const activeEditorSection = section === 'recovery' ? recoveryOriginSection : section;
  const hasPreservedFormOrigin = Boolean(
    recoveryOriginSection && formSections.includes(recoveryOriginSection)
  );

  const enterRecovery = (origin: WorkspaceSection) => {
    setRecoveryOriginSection(origin);
    setSection('recovery');
  };

  // Sync URL planId route or fixture scenario
  useEffect(() => {
    if (workspace.fixtureMeta) {
      const fx = workspace.fixtureMeta;
      setSelectedTaskId(fx.selectedTaskId ?? fx.tasks[0]?.id ?? null);
      if (fx.activeSection === 'daily') {
        setSection('calendar');
        setCalendarTab('daily');
      } else if (fx.activeSection === 'history') {
        setSection('calendar');
        setCalendarTab('history');
      } else if (fx.activeSection === 'accept') {
        setSection('review');
      } else {
        setSection(fx.activeSection);
        setCalendarTab('scheduled');
      }
      return;
    }
    if (routePlanId) {
      setSection('review');
    }
  }, [workspace.fixtureMeta, routePlanId]);

  const activeZoneObj = zones.find((z) => String(z.id) === resolvedZoneId);
  const activeZoneLabel =
    workspace.context?.zoneCode ?? activeZoneObj?.name ?? activeZoneObj?.code ?? (resolvedZoneId ? `#${resolvedZoneId}` : '—');
  const activeFarmName =
    fixtureState
      ? t('Vườn minh họa')
      : farms.find((f) => String(f.id) === resolvedFarmId)?.name ??
        overviewData?.farmName ??
        t('Nông trại #{0}', [resolvedFarmId ?? '—']);

  const selectedTask: CareTaskRow | null =
    workspace.tasks.find((item) => item.id === selectedTaskId) ??
    workspace.tasks[0] ??
    null;

  const fx = workspace.fixtureMeta;

  const handleSelectZone = (nextZoneId: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('zoneId', nextZoneId);
    if (resolvedFarmId) next.set('farmId', resolvedFarmId);
    setSearchParams(next, { replace: true });
    setSelectedTaskId(null);
    setRecoveryOriginSection(null);
    setSection('calendar');
    setCalendarTab('scheduled');
    if (routePlanId) {
      navigate(`/care?${next.toString()}`);
    }
  };

  const handleStepNav = (step: 'profile' | 'cycle' | 'draft' | 'review') => {
    if (step === 'profile') setSection('profile');
    else if (step === 'cycle') setSection('cycle');
    else if (step === 'draft') setSection('manual');
    else setSection('review');
  };

  const pageHeading = (() => {
    if (section === 'profile') return t('Hồ sơ khu vực');
    if (section === 'cycle') return t('Đối soát chu kỳ');
    if (section === 'manual') return t('Lập lịch thủ công');
    if (section === 'fertilizer') {
      return workspace.rules.some((r) => r.reviewState === 'APPROVED' && r.events?.length)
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

  const isGateState =
    workspace.status === 'loading' ||
    workspace.status === 'feature_off' ||
    workspace.status === 'forbidden' ||
    workspace.status === 'load_error' ||
    workspace.status === 'session_expired';

  // Compute completed/reserved totals safely from context/cycle when available
  const completedTotal =
    workspace.context?.completedTotal ??
    workspace.context?.cycle?.document?.completedTotal ??
    workspace.context?.cycle?.document?.baselineTotal ??
    null;
  const reservedTotal =
    workspace.context?.reservedTotal ??
    workspace.context?.cycle?.document?.reservedTotal ??
    null;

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
            {fx?.isDesignFixture && (
              <CareBadge tone="info">{t('Mẫu thiết kế')}</CareBadge>
            )}
            {resolvedZoneId && !isGateState && (
              <>
                {section !== 'calendar' && (
                  <button
                    type="button"
                    onClick={() => {
                      workspace.clearApiError();
                      setStatusFlash(null);
                      setSection('calendar');
                      setCalendarTab('scheduled');
                    }}
                    className="min-h-[40px] px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-xs font-semibold text-text inline-flex items-center gap-1.5 cursor-pointer"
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

        {statusFlash && (
          <CareNoticeBanner
            tone="success"
            icon="check_circle"
            title={statusFlash}
          />
        )}

        {/* Inline Recovery Banner if a pending op exists while viewing another tab */}
        {!isGateState && workspace.pendingOperation && section !== 'recovery' && (
          <CareNoticeBanner
            tone={workspace.pendingOperation.status === 'CONFLICT' ? 'error' : 'warning'}
            icon="pending_actions"
            title={t('Có thao tác đang chờ xác nhận kết quả: {0}', [workspace.pendingOperation.summary])}
            description={t('Mở màn hình khôi phục để kiểm tra kết quả (readback) hoặc thử lại cùng mã thao tác.')}
          >
            <button
              type="button"
              onClick={() => setSection('recovery')}
              className="min-h-[38px] px-3.5 rounded-lg bg-brand-primary text-white text-xs font-semibold cursor-pointer mt-1"
            >
              {t('Mở khôi phục thao tác')}
            </button>
          </CareNoticeBanner>
        )}

        {/* MAIN CONTENT DISPATCH */}
        {isGateState ? (
          <CareAvailabilityGate
            status={workspace.status}
            apiError={workspace.apiError}
            onRetry={() => void workspace.loadWorkspace()}
          />
        ) : !resolvedZoneId ? (
          <CareAvailabilityGate
            status="ready"
            apiError={null}
            onRetry={() => void workspace.loadWorkspace()}
            onStartProfile={() => setSection('profile')}
          />
        ) : (
          <>
            {isRecoveryScreen && workspace.pendingOperation && (
              <CareRecoveryPanel
                zoneCode={activeZoneLabel}
                pendingOperation={workspace.pendingOperation}
                apiError={workspace.apiError}
                isMutating={workspace.isMutating}
                onReadback={async () => {
                  const isStale = beginPageAsyncScope();
                  const ok = await workspace.readbackPendingOperation();
                  if (isStale()) return;
                  if (ok) {
                    setStatusFlash(t('Đã khôi phục kết quả thao tác thành công.'));
                    setRecoveryOriginSection(null);
                    setSection('calendar');
                  }
                }}
                onReplaySameUuid={async () => {
                  const isStale = beginPageAsyncScope();
                  const ok = await workspace.replayPendingOperation();
                  if (isStale()) return;
                  if (ok) {
                    setStatusFlash(t('Đã khôi phục kết quả thao tác thành công.'));
                    setRecoveryOriginSection(null);
                    setSection('calendar');
                  }
                }}
                onDismissConflict={() => {
                  if (workspace.discardPendingOperation()) {
                    const back = recoveryOriginSection ?? 'calendar';
                    setRecoveryOriginSection(null);
                    setSection(back);
                  }
                }}
                onDeferView={() => {
                  setRecoveryOriginSection(null);
                  setSection('calendar');
                }}
                onReturnToForm={
                  hasPreservedFormOrigin
                    ? () => {
                        const back = recoveryOriginSection!;
                        setRecoveryOriginSection(null);
                        setSection(back);
                      }
                    : undefined
                }
                onReloadContext={async () => {
                  const isStale = beginPageAsyncScope();
                  workspace.discardPendingOperation();
                  await workspace.loadWorkspace({ background: true });
                  if (isStale()) return;
                  const back = recoveryOriginSection ?? 'calendar';
                  setRecoveryOriginSection(null);
                  setSection(back);
                }}
              />
            )}

            <div className={isRecoveryScreen ? 'hidden' : 'contents'}>
              {activeEditorSection === 'profile' ? (
                <CareCohortProfileForm
                  key={`profile:${resolvedFarmId ?? '0'}:${resolvedZoneId ?? '0'}`}
                  zoneCode={activeZoneLabel}
                  profile={workspace.context?.profile ?? null}
                  cycle={workspace.context?.cycle ?? null}
                  isMutating={workspace.isMutating}
                  serverError={workspace.apiError}
                  initialMixedConflict={fx?.initialProfileMixConflict}
                  initialLocked={fx?.initialProfileLocked}
                  initialInvalid={fx?.initialProfileInvalid}
                  onSelectStep={handleStepNav}
                  onCancel={() => {
                    setRecoveryOriginSection(null);
                    setSection('calendar');
                  }}
                  onSaveProfile={async (payload, summary) => {
                    const isStale = beginPageAsyncScope();
                    const res = await workspace.submitCommand('SET_PROFILE', payload, summary);
                    if (isStale()) return { ok: false };
                    if (res.ok) {
                      setRecoveryOriginSection(null);
                      setStatusFlash(t('Đã lưu hồ sơ khu vực. Tiếp theo hãy đối soát chu kỳ.'));
                      setSection('cycle');
                    } else if (res.uncertain || res.conflict) {
                      enterRecovery('profile');
                    }
                    return { ok: res.ok };
                  }}
                />
              ) : activeEditorSection === 'cycle' ? (
                <CareCycleReconciliation
                  key={`cycle:${resolvedFarmId ?? '0'}:${resolvedZoneId ?? '0'}`}
                  zoneCode={activeZoneLabel}
                  profile={workspace.context?.profile ?? null}
                  cycle={workspace.context?.cycle ?? null}
                  isMutating={workspace.isMutating}
                  serverError={workspace.apiError}
                  initialHistoryMismatch={fx?.initialCycleHistoryEpochMismatch}
                  initialKnownZero={fx?.initialCycleKnownZero}
                  onSelectStep={handleStepNav}
                  onBack={() => {
                    setRecoveryOriginSection(null);
                    setSection('profile');
                  }}
                  onReconcile={async (payload, summary) => {
                    const isStale = beginPageAsyncScope();
                    const res = await workspace.submitCommand('RECONCILE_CYCLE', payload, summary);
                    if (isStale()) return { ok: false };
                    if (res.ok) {
                      setRecoveryOriginSection(null);
                      setStatusFlash(t('Đã đối soát chu kỳ thành công. Bạn có thể tạo bản nháp kế hoạch.'));
                      setSection('manual');
                    } else if (res.uncertain || res.conflict) {
                      enterRecovery('cycle');
                    }
                    return { ok: res.ok };
                  }}
                />
              ) : activeEditorSection === 'manual' ? (
                <CareManualPlanEditor
                  key={`manual:${resolvedFarmId ?? '0'}:${resolvedZoneId ?? '0'}`}
                  zoneCode={activeZoneLabel}
                  profile={workspace.context?.profile ?? null}
                  cycle={workspace.context?.cycle ?? null}
                  existingDraft={workspace.activePlanDetail}
                  isMutating={workspace.isMutating}
                  serverError={workspace.apiError}
                  initialInvalid={fx?.initialManualInvalid}
                  initialUnsavedPrompt={fx?.initialUnsavedExit}
                  onSelectStep={handleStepNav}
                  onCancel={() => {
                    setRecoveryOriginSection(null);
                    setSection('calendar');
                  }}
                  onOpenFertilizer={() => {
                    setRecoveryOriginSection(null);
                    setSection('fertilizer');
                  }}
                  onSaveDraft={async (payload, summary) => {
                    const isStale = beginPageAsyncScope();
                    const res = await workspace.submitCommand('SAVE_DRAFT', payload, summary);
                    if (isStale()) return { ok: false };
                    if (res.ok) {
                      setRecoveryOriginSection(null);
                      const newPlanId = res.receipt?.result?.planId as string | undefined;
                      if (newPlanId) {
                        const loaded = await workspace.fetchPlanDetailById(newPlanId);
                        if (isStale() || !loaded) return { ok: false };
                      }
                      setStatusFlash(t('Đã lưu bản nháp. Rà soát kỹ trước khi kích hoạt kế hoạch.'));
                      setSection('review');
                    } else if (res.uncertain || res.conflict) {
                      enterRecovery('manual');
                    }
                    return { ok: res.ok };
                  }}
                />
              ) : activeEditorSection === 'fertilizer' ? (
                <CareFertilizerPlanEditor
                  key={`fert:${resolvedFarmId ?? '0'}:${resolvedZoneId ?? '0'}`}
                  zoneCode={activeZoneLabel}
                  profile={workspace.context?.profile ?? null}
                  cycle={workspace.context?.cycle ?? null}
                  rules={workspace.rules}
                  isMutating={workspace.isMutating}
                  serverError={workspace.apiError}
                  onSelectStep={handleStepNav}
                  onGoProfile={() => {
                    setRecoveryOriginSection(null);
                    setSection('profile');
                  }}
                  onGoCycle={() => {
                    setRecoveryOriginSection(null);
                    setSection('cycle');
                  }}
                  onSwitchManual={() => {
                    setRecoveryOriginSection(null);
                    setSection('manual');
                  }}
                  onSaveDraft={async (payload, summary) => {
                    const isStale = beginPageAsyncScope();
                    const res = await workspace.submitCommand('SAVE_DRAFT', payload, summary);
                    if (isStale()) return { ok: false };
                    if (res.ok) {
                      setRecoveryOriginSection(null);
                      const newPlanId = res.receipt?.result?.planId as string | undefined;
                      if (newPlanId) {
                        const loaded = await workspace.fetchPlanDetailById(newPlanId);
                        if (isStale() || !loaded) return { ok: false };
                      }
                      setStatusFlash(t('Đã lưu bản nháp bón phân. Vui lòng rà soát trước khi xác nhận.'));
                      setSection('review');
                    } else if (res.uncertain || res.conflict) {
                      enterRecovery('fertilizer');
                    }
                    return { ok: res.ok };
                  }}
                />
              ) : activeEditorSection === 'actual' && selectedTask ? (
                <CareExecutionAndCorrection
                  key={`actual:${selectedTask.id}`}
                  task={selectedTask}
                  mode="complete"
                  isMutating={workspace.isMutating}
                  serverError={workspace.apiError}
                  initialOverBudget={fx?.initialOverBudgetActual}
                  initialReportedNotValidated={fx?.initialReportedNotValidated}
                  onCancel={() => {
                    setRecoveryOriginSection(null);
                    setSection('calendar');
                    setCalendarTab('daily');
                  }}
                  onSubmitCompletion={async (kind, rawPayload, summary) => {
                    const isStale = beginPageAsyncScope();
                    const cycleVer = workspace.context?.cycle?.version ?? '1';
                    const res = await workspace.submitCommand(
                      kind,
                      { ...rawPayload, expectedCycleVersion: cycleVer },
                      summary
                    );
                    if (isStale()) return { ok: false };
                    if (res.ok) {
                      setRecoveryOriginSection(null);
                      setStatusFlash(t('Đã ghi nhận công việc thực tế và đồng bộ sang Nhật ký chăm sóc.'));
                      setSection('calendar');
                      setCalendarTab('history');
                    } else if (res.uncertain || res.conflict) {
                      enterRecovery('actual');
                    }
                    return { ok: res.ok };
                  }}
                />
              ) : activeEditorSection === 'correction' && selectedTask ? (
                <CareExecutionAndCorrection
                  key={`correction:${selectedTask.id}`}
                  task={selectedTask}
                  mode="correct"
                  isMutating={workspace.isMutating}
                  serverError={workspace.apiError}
                  initialOverBudget={fx?.initialCorrectionOverbudget}
                  onCancel={() => {
                    setRecoveryOriginSection(null);
                    setSection('calendar');
                    setCalendarTab('history');
                  }}
                  onSubmitCompletion={async (kind, rawPayload, summary) => {
                    const isStale = beginPageAsyncScope();
                    const cycleVer = workspace.context?.cycle?.version ?? '1';
                    const res = await workspace.submitCommand(
                      kind,
                      { ...rawPayload, expectedCycleVersion: cycleVer },
                      summary
                    );
                    if (isStale()) return { ok: false };
                    if (res.ok) {
                      setRecoveryOriginSection(null);
                      setStatusFlash(t('Đã lưu bản ghi cải chính thực hiện (hiệu số chính xác).'));
                      setSection('calendar');
                      setCalendarTab('history');
                    } else if (res.uncertain || res.conflict) {
                      enterRecovery('correction');
                    }
                    return { ok: res.ok };
                  }}
                />
              ) : null}
            </div>

            {!isRecoveryScreen && section === 'review' ? (
          <CareDraftReviewAndAccept
            planDetail={workspace.activePlanDetail}
            replacedPlanDetail={workspace.activeCyclePlanDetail}
            activePlans={workspace.plans}
            cycle={workspace.context?.cycle ?? null}
            rules={workspace.rules}
            completedTotal={completedTotal}
            reservedTotal={reservedTotal}
            isMutating={workspace.isMutating}
            serverError={workspace.apiError}
            initialUnknownBudget={fx?.initialReviewUnknown}
            initialAcceptedBanner={fx?.initialAcceptedConfirmation}
            initialModal={fx?.openModal === 'supersede' || fx?.openModal === 'cancel' ? fx.openModal : null}
            onSelectStep={handleStepNav}
            onEditDraft={() =>
              setSection(
                workspace.activePlanDetail?.revision.snapshot.numeric
                  ? 'fertilizer'
                  : 'manual'
              )
            }
            onOpenCalendar={() => {
              setSection('calendar');
              setCalendarTab('scheduled');
            }}
            onActivatePlan={async (detail) => {
              if (!workspace.context?.cycle) return { ok: false };
              const isStale = beginPageAsyncScope();
              const res = await workspace.submitCommand(
                'ACTIVATE_PLAN',
                {
                  planId: detail.head.id,
                  expectedPlanVersion: detail.head.version,
                  expectedCycleVersion: workspace.context.cycle.version,
                  draftHash: detail.revision.draft_hash,
                  reviewed: true,
                },
                t('Kích hoạt kế hoạch {0}', [detail.revision.snapshot.title])
              );
              if (isStale()) return { ok: false };
              if (res.ok) {
                setStatusFlash(t('Đã kích hoạt kế hoạch chăm sóc và ghi vào Lịch.'));
                setSection('calendar');
                setCalendarTab('scheduled');
              } else if (res.uncertain || res.conflict) {
                enterRecovery('review');
              }
              return { ok: res.ok };
            }}
            onSupersedePlan={async (oldPlanId, newDetail) => {
              const oldPlan = workspace.plans.find((p) => p.id === oldPlanId);
              if (!oldPlan || !workspace.context?.cycle) return { ok: false };
              const isStale = beginPageAsyncScope();
              const res = await workspace.submitCommand(
                'SUPERSEDE_PLAN',
                {
                  oldPlanId,
                  newDraftPlanId: newDetail.head.id,
                  expectedOldVersion: oldPlan.version,
                  expectedNewVersion: newDetail.head.version,
                  expectedCycleVersion: workspace.context.cycle.version,
                  draftHash: newDetail.revision.draft_hash,
                  reviewed: true,
                },
                t('Thay thế kế hoạch bằng {0}', [newDetail.revision.snapshot.title])
              );
              if (isStale()) return { ok: false };
              if (res.ok) {
                setStatusFlash(t('Đã thay thế kế hoạch cũ thành công.'));
                setSection('calendar');
                setCalendarTab('scheduled');
              } else if (res.uncertain || res.conflict) {
                enterRecovery('review');
              }
              return { ok: res.ok };
            }}
            onCancelPlan={async (planId, version, reason) => {
              if (!workspace.context?.cycle) return { ok: false };
              const isStale = beginPageAsyncScope();
              const res = await workspace.submitCommand(
                'CANCEL_PLAN',
                {
                  planId,
                  expectedPlanVersion: version,
                  expectedCycleVersion: workspace.context.cycle.version,
                  reason,
                },
                t('Hủy kế hoạch {0}', [planId])
              );
              if (isStale()) return { ok: false };
              if (res.ok) {
                setStatusFlash(t('Đã hủy kế hoạch và nhả phần dinh dưỡng đã dành.'));
                setSection('calendar');
              } else if (res.uncertain || res.conflict) {
                enterRecovery('review');
              }
              return { ok: res.ok };
            }}
          />
        ) : !isRecoveryScreen && section === 'reminders' ? (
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
        ) : !isRecoveryScreen && !formSections.includes(section) ? (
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
              setSection('review');
            }}
            onOpenProfile={() => setSection('profile')}
            onOpenCycle={() => setSection('cycle')}
            onOpenCreatePlan={() => {
              if (!workspace.context?.profile) setSection('profile');
              else if (!workspace.context?.cycle || workspace.context.cycle.history_epoch !== workspace.context.cycle.reconciled_epoch) setSection('cycle');
              else setSection('manual');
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
        ) : null}
          </>
        )}

        {/* Workspace Footer Strip */}
        <footer className="pt-4 border-t border-border/70 flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
          <span>{t('Ngày và lịch: UTC+7')}</span>
          <span>
            {fx?.isDesignFixture
              ? t('Bản thiết kế minh họa — không kết nối hệ thống thật')
              : t('Không tự suy đoán liều bón hoặc phát cảnh báo khi thiếu căn cứ')}
          </span>
        </footer>
      </div>
    </div>
  );
}
