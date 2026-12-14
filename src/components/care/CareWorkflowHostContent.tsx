import { Link } from 'react-router-dom';
import { t } from '../../i18n';
import type { CareWorkflowHostController } from '../../hooks/useCareWorkflowHost';
import type { CareSurfaceStateId } from '../../types/carePlan';
import type { CareAiSurfaceStateId } from '../../types/careAiProposal';
import { CareNoticeBanner, CareTechnicalDetails } from './CareCommon';
import { CareAvailabilityGate } from './CareAvailabilityGate';
import { CareCohortProfileForm } from './CareCohortProfileForm';
import { CareCycleReconciliation } from './CareCycleReconciliation';
import { CareFertilizerPlanEditor, CareManualPlanEditor } from './CarePlanEditors';
import { CareDraftReviewAndAccept } from './CareDraftReviewAndAccept';
import { CareExecutionAndCorrection } from './CareExecutionAndCorrection';
import { CareRecoveryPanel } from './CareRecoveryPanel';
import { CareAiTechnicalDisclosure } from './ai/CareAiCommon';
import { CareAiRequestPanel } from './ai/CareAiRequestPanel';
import { CareAiProposalReviewPanel } from './ai/CareAiProposalReviewPanel';
import { CareAiRecoveryPanel } from './ai/CareAiRecoveryPanel';
import { CareAiExecutionChainPanel } from './ai/CareAiExecutionChainPanel';

function extractPlanTargetFromPendingCommand(
  kind: string,
  canonicalJson: string
): string | null {
  if (kind !== 'ACTIVATE_PLAN' && kind !== 'SUPERSEDE_PLAN') return null;
  try {
    const parsed = JSON.parse(canonicalJson) as {
      payload?: { planId?: unknown; newDraftPlanId?: unknown };
    };
    const rawId =
      kind === 'SUPERSEDE_PLAN'
        ? parsed?.payload?.newDraftPlanId
        : parsed?.payload?.planId;
    return typeof rawId === 'string' && rawId.trim().length > 0 ? rawId.trim() : null;
  } catch {
    return null;
  }
}

export function CareWorkflowHostContent({
  host,
  mode,
  actorId,
  resolvedFarmId,
  resolvedZoneId,
  activeZoneLabel,
  anyFixtureActive,
  fixtureState = null,
  aiFixtureState = null,
  routePlanId = null,
  seedVersionKey = '',
  standaloneCalendarUrl,
  onReturnToCalendarOrClose,
  onNavigateAiRoot,
}: {
  host: CareWorkflowHostController;
  mode: 'standalone' | 'inline';
  actorId: number | string | null | undefined;
  resolvedFarmId: string | null;
  resolvedZoneId: string | null;
  activeZoneLabel: string;
  anyFixtureActive: boolean;
  fixtureState?: CareSurfaceStateId | null;
  aiFixtureState?: CareAiSurfaceStateId | null;
  routePlanId?: string | null;
  seedVersionKey?: string;
  standaloneCalendarUrl?: string;
  onReturnToCalendarOrClose: () => void;
  onNavigateAiRoot?: () => void;
}) {
  const {
    hasMutationOwnership,
    blockIfNotOwner,
    scopeKey,
    normalizedRouteProposalId,
    workspace,
    aiWorkspace,
    matchingPendingAiOp,
    section,
    setSection,
    recoveryOriginSection,
    setRecoveryOriginSection,
    setCalendarTab,
    selectedTask,
    statusFlash,
    setStatusFlash,
    setAiAuthGate,
    activeAiAuthGate,
    cancelRacedState,
    setCancelRacedState,
    isContextRefreshing,
    effectiveInitialAiDraft,
    setAiRequestDraft,
    reviewSource,
    setReviewSource,
    isRecoveryScreen,
    activeEditorSection,
    hasPreservedFormOrigin,
    enterRecovery,
    beginPageAsyncScope,
    beginPageAiViewScope,
    bumpViewGeneration,
    syncAiProposalRoute,
    handlePrepareNewAiRequest,
    handleOpenAiFromManual,
    handleStepNav,
    effectiveStatus,
    isGateState,
    aiFx,
    activeContext,
    activeCapabilities,
    activeRules,
    completedTotal,
    reservedTotal,
  } = host;

  const fx = workspace.fixtureMeta;

  return (
    <>
      {!hasMutationOwnership && (
        <CareNoticeBanner
          tone="warning"
          role="alert"
          icon="lock"
          title={t('Đang có một phiên lập lịch chăm sóc khác hoạt động')}
          description={t(
            'Chỉ một cửa sổ lập lịch chăm sóc được phép gửi thay đổi cùng lúc để tránh trùng yêu cầu hoặc ghi đè trạng thái.'
          )}
        />
      )}

      {statusFlash && (
        <CareNoticeBanner
          tone="success"
          icon="check_circle"
          title={statusFlash}
        />
      )}

      {aiFx?.initialActivatedBanner && (
        <CareNoticeBanner
          tone="success"
          icon="check_circle"
          title={t('Lịch đã kích hoạt')}
          description={t(
            'Công việc đã được tạo. Nhắc lịch phụ thuộc tùy chọn riêng và trạng thái kênh thông báo.'
          )}
        />
      )}

      {!isGateState &&
        matchingPendingAiOp &&
        section !== 'ai-recovery' &&
        section !== 'ai-review' && (
          <CareNoticeBanner
            tone={matchingPendingAiOp.status === 'CONFLICT' ? 'error' : 'warning'}
            icon="pending_actions"
            title={t('Có yêu cầu AI đang chờ kiểm tra: {0}', [matchingPendingAiOp.summary])}
            description={t(
              'Mở màn hình khôi phục AI để đọc lại trạng thái trước khi tạo yêu cầu mới.'
            )}
          >
            <button
              type="button"
              onClick={() => setSection('ai-recovery')}
              className="min-h-[44px] px-4 rounded-lg bg-brand-primary text-white text-xs font-semibold cursor-pointer mt-1"
            >
              {t('Mở khôi phục đề xuất AI')}
            </button>
          </CareNoticeBanner>
        )}

      {!isGateState && workspace.pendingOperation && section !== 'recovery' && (
        <CareNoticeBanner
          tone={workspace.pendingOperation.status === 'CONFLICT' ? 'error' : 'warning'}
          icon="pending_actions"
          title={t('Có thao tác đang chờ xác nhận kết quả: {0}', [
            workspace.pendingOperation.summary,
          ])}
          description={t(
            'Mở màn hình khôi phục để kiểm tra kết quả (readback) hoặc thử lại cùng mã thao tác.'
          )}
        >
          <button
            type="button"
            onClick={() => setSection('recovery')}
            className="min-h-[44px] px-3.5 rounded-lg bg-brand-primary text-white text-xs font-semibold cursor-pointer mt-1"
          >
            {t('Mở khôi phục thao tác')}
          </button>
        </CareNoticeBanner>
      )}

      {isGateState ? (
        <CareAvailabilityGate
          status={effectiveStatus}
          apiError={activeAiAuthGate?.err ?? aiFx?.aiError ?? workspace.apiError}
          onRetry={() => {
            setAiAuthGate(null);
            void workspace.loadWorkspace();
          }}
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
                const pendingOp = workspace.pendingOperation;
                if (!pendingOp) return;
                const isPlanActivationOrSupersede =
                  pendingOp.kind === 'ACTIVATE_PLAN' || pendingOp.kind === 'SUPERSEDE_PLAN';
                const recoveryPlanId = extractPlanTargetFromPendingCommand(
                  pendingOp.kind,
                  pendingOp.canonicalCommandJson
                );
                const isStale = host.beginPostCommitContinuation();
                let postCommitHandled = false;
                const ok = await workspace.readbackPendingOperation({
                  focusPlanId: recoveryPlanId,
                  suppressErrorGate: isPlanActivationOrSupersede && mode === 'inline',
                  onPostCommit: isPlanActivationOrSupersede
                    ? (res) => {
                        if (isStale()) return;
                        postCommitHandled = true;
                        host.applyPostCommitCommandResult({
                          kind: pendingOp.kind as 'ACTIVATE_PLAN' | 'SUPERSEDE_PLAN',
                          targetPlanId:
                            recoveryPlanId ??
                            (res.receipt?.result?.planId as string | undefined) ??
                            '',
                          originalProposalId:
                            res.fetchedPlanDetail?.revision.snapshot.aiProposalId ??
                            reviewSource?.proposalId ??
                            null,
                          res,
                        });
                      }
                    : undefined,
                });
                if (isStale() || postCommitHandled) return;
                if (ok) {
                  setStatusFlash(t('Đã khôi phục kết quả thao tác thành công.'));
                  setRecoveryOriginSection(null);
                  if (mode === 'inline') {
                    setSection('ai-request');
                  } else {
                    setSection('calendar');
                  }
                }
              }}
              onReplaySameUuid={async () => {
                if (!blockIfNotOwner().ok) return;
                const pendingOp = workspace.pendingOperation;
                if (!pendingOp) return;
                const isPlanActivationOrSupersede =
                  pendingOp.kind === 'ACTIVATE_PLAN' || pendingOp.kind === 'SUPERSEDE_PLAN';
                const recoveryPlanId = extractPlanTargetFromPendingCommand(
                  pendingOp.kind,
                  pendingOp.canonicalCommandJson
                );
                const isStale = host.beginPostCommitContinuation();
                let postCommitHandled = false;
                const ok = await workspace.replayPendingOperation({
                  focusPlanId: recoveryPlanId,
                  suppressErrorGate: isPlanActivationOrSupersede && mode === 'inline',
                  onPostCommit: isPlanActivationOrSupersede
                    ? (res) => {
                        if (isStale()) return;
                        postCommitHandled = true;
                        host.applyPostCommitCommandResult({
                          kind: pendingOp.kind as 'ACTIVATE_PLAN' | 'SUPERSEDE_PLAN',
                          targetPlanId:
                            recoveryPlanId ??
                            (res.receipt?.result?.planId as string | undefined) ??
                            '',
                          originalProposalId:
                            res.fetchedPlanDetail?.revision.snapshot.aiProposalId ??
                            reviewSource?.proposalId ??
                            null,
                          res,
                        });
                      }
                    : undefined,
                });
                if (isStale() || postCommitHandled) return;
                if (ok) {
                  setStatusFlash(t('Đã khôi phục kết quả thao tác thành công.'));
                  setRecoveryOriginSection(null);
                  if (mode === 'inline') {
                    setSection('ai-request');
                  } else {
                    setSection('calendar');
                  }
                }
              }}
              onDismissConflict={() => {
                if (workspace.discardPendingOperation()) {
                  const back =
                    recoveryOriginSection ?? (mode === 'inline' ? 'ai-request' : 'calendar');
                  setRecoveryOriginSection(null);
                  setSection(back);
                }
              }}
              onDeferView={() => {
                setRecoveryOriginSection(null);
                onReturnToCalendarOrClose();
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
                const back =
                  recoveryOriginSection ?? (mode === 'inline' ? 'ai-request' : 'calendar');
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
                isMutating={workspace.isMutating || !hasMutationOwnership}
                serverError={workspace.apiError}
                initialMixedConflict={fx?.initialProfileMixConflict}
                initialLocked={fx?.initialProfileLocked}
                initialInvalid={fx?.initialProfileInvalid}
                onSelectStep={handleStepNav}
                onCancel={() => {
                  setRecoveryOriginSection(null);
                  if (mode === 'inline') setSection('ai-request');
                  else setSection('calendar');
                }}
                onSaveProfile={async (payload, summary) => {
                  if (!blockIfNotOwner().ok) return { ok: false };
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
                isMutating={workspace.isMutating || !hasMutationOwnership}
                serverError={workspace.apiError}
                initialHistoryMismatch={fx?.initialCycleHistoryEpochMismatch}
                initialKnownZero={fx?.initialCycleKnownZero}
                onSelectStep={handleStepNav}
                onBack={() => {
                  setRecoveryOriginSection(null);
                  setSection('profile');
                }}
                onReconcile={async (payload, summary) => {
                  if (!blockIfNotOwner().ok) return { ok: false };
                  const isStale = beginPageAsyncScope();
                  const res = await workspace.submitCommand('RECONCILE_CYCLE', payload, summary);
                  if (isStale()) return { ok: false };
                  if (res.ok) {
                    setRecoveryOriginSection(null);
                    setStatusFlash(
                      t('Đã đối soát chu kỳ thành công. Bạn có thể tạo bản nháp kế hoạch.')
                    );
                    setSection(mode === 'inline' ? 'ai-request' : 'manual');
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
                isMutating={workspace.isMutating || !hasMutationOwnership}
                serverError={workspace.apiError}
                initialInvalid={fx?.initialManualInvalid}
                initialUnsavedPrompt={fx?.initialUnsavedExit}
                onSelectStep={handleStepNav}
                onCancel={() => {
                  setRecoveryOriginSection(null);
                  if (mode === 'inline') setSection('ai-request');
                  else setSection('calendar');
                }}
                onOpenFertilizer={() => {
                  setRecoveryOriginSection(null);
                  setSection('fertilizer');
                }}
                onSaveDraft={async (payload, summary) => {
                  if (!blockIfNotOwner().ok) return { ok: false };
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
                    setReviewSource({ kind: 'workspace', proposalId: null });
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
                ruleClassification={workspace.ruleClassification}
                isMutating={workspace.isMutating || !hasMutationOwnership}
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
                onOpenAiRequest={handleOpenAiFromManual}
                onRetryRuleDetails={() => void workspace.retryRuleDetails()}
                onSaveDraft={async (payload, summary) => {
                  if (!blockIfNotOwner().ok) return { ok: false };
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
                    setStatusFlash(
                      t('Đã lưu bản nháp bón phân. Vui lòng rà soát trước khi xác nhận.')
                    );
                    setReviewSource({ kind: 'workspace', proposalId: null });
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
                isMutating={workspace.isMutating || !hasMutationOwnership}
                serverError={workspace.apiError}
                initialOverBudget={fx?.initialOverBudgetActual}
                initialReportedNotValidated={fx?.initialReportedNotValidated}
                onCancel={() => {
                  setRecoveryOriginSection(null);
                  setSection('calendar');
                  setCalendarTab('daily');
                }}
                onSubmitCompletion={async (kind, rawPayload, summary) => {
                  if (!blockIfNotOwner().ok) return { ok: false };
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
                    setStatusFlash(
                      t('Đã ghi nhận công việc thực tế và đồng bộ sang Nhật ký chăm sóc.')
                    );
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
                isMutating={workspace.isMutating || !hasMutationOwnership}
                serverError={workspace.apiError}
                initialOverBudget={fx?.initialCorrectionOverbudget}
                onCancel={() => {
                  setRecoveryOriginSection(null);
                  setSection('calendar');
                  setCalendarTab('history');
                }}
                onSubmitCompletion={async (kind, rawPayload, summary) => {
                  if (!blockIfNotOwner().ok) return { ok: false };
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
                    setStatusFlash(
                      t('Đã lưu bản ghi cải chính thực hiện (hiệu số chính xác).')
                    );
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

          {!isRecoveryScreen && section === 'ai-recovery' ? (
            <CareAiRecoveryPanel
              pendingOp={aiWorkspace.pendingOp}
              historicalReceipt={aiWorkspace.historicalReceipt}
              draftReadError={aiWorkspace.draftReadError}
              unknownProviderAttempt={
                aiFx?.initialUnknownProviderAttempt ||
                aiWorkspace.proposal?.state === 'UNKNOWN'
              }
              isSubmitting={aiWorkspace.isSubmitting}
              activeMutation={aiWorkspace.activeMutation}
              aiError={aiWorkspace.aiError}
              isFixture={Boolean(aiFx)}
              onReadback={async () => {
                const isStale = beginPageAiViewScope();
                const res = await aiWorkspace.readbackPendingAiOperation();
                if (isStale() || res.staleView) return;
                if (res.resolved) {
                  setSection('ai-review');
                  if (res.view) {
                    syncAiProposalRoute(res.view.proposalId);
                  }
                }
              }}
              onReplayExact={async () => {
                if (!blockIfNotOwner().ok) return;
                const isStale = beginPageAiViewScope();
                const res = await aiWorkspace.replayPendingAiOperation();
                if (isStale() || res.staleView) return;
                if (res.ok) {
                  setSection('ai-review');
                  if (res.view) {
                    syncAiProposalRoute(res.view.proposalId);
                  }
                } else if (res.definiteReject) {
                  setSection(
                    res.rejectedKind === 'ADOPT_AI_PROPOSAL' ? 'ai-review' : 'ai-request'
                  );
                  if (
                    res.error?.code === 'CCPA_STALE_CONTEXT' ||
                    res.error?.code === 'CCPA_BUDGET_EXHAUSTED' ||
                    res.error?.code === 'CCPA_BUSY' ||
                    res.error?.code === 'CCPA_WINDOW_OUTSIDE_CYCLE' ||
                    res.error?.status === 429
                  ) {
                    void workspace.loadWorkspace({ background: true });
                  }
                }
              }}
              onRetryDraftRead={async () => {
                const isStale = beginPageAiViewScope();
                const ok = await aiWorkspace.retryLoadDraftPlan();
                if (isStale()) return;
                if (ok) {
                  setReviewSource({
                    kind: 'ai-adopted',
                    proposalId:
                      aiWorkspace.proposal?.proposalId.toLowerCase() ??
                      normalizedRouteProposalId,
                  });
                  setSection('review');
                }
              }}
              onDiscardConflict={() => {
                if (aiWorkspace.discardConflictPendingAiOperation()) {
                  bumpViewGeneration();
                  setSection('ai-request');
                  onNavigateAiRoot?.();
                }
              }}
              onDefer={onReturnToCalendarOrClose}
            />
          ) : !isRecoveryScreen && section === 'ai-request' ? (
            <div className="space-y-4">
              {mode === 'inline' && standaloneCalendarUrl && (
                <div
                  data-testid="inline-care-calendar-reference-note"
                  className="rounded-xl border border-border bg-bg/60 px-3.5 py-2.5 text-xs text-text-secondary flex flex-wrap items-center justify-between gap-2"
                >
                  <span>
                    {t(
                      'Thiết bị chưa lưu kết quả tạm cho khu vực này hoặc bạn muốn kiểm tra kế hoạch đã lưu trên lịch?'
                    )}
                  </span>
                  <Link
                    to={standaloneCalendarUrl}
                    className="min-h-[44px] inline-flex items-center px-3 rounded-lg border border-border bg-surface hover:bg-surface-hover font-semibold text-brand-primary"
                  >
                    {t('Mở Lịch chăm sóc')}
                  </Link>
                </div>
              )}
              <CareAiRequestPanel
                key={`${resolvedFarmId ?? ''}:${resolvedZoneId ?? ''}:${aiFixtureState ?? ''}:${seedVersionKey}`}
                capabilities={activeCapabilities}
                context={activeContext}
                existingUnexpiredProposal={
                  aiWorkspace.proposal?.state === 'VALIDATED_DRAFT' ? aiWorkspace.proposal : null
                }
                isContextLoading={isContextRefreshing}
                isSubmitting={aiWorkspace.isSubmitting || !hasMutationOwnership}
                activeMutation={aiWorkspace.activeMutation}
                serverError={aiWorkspace.aiError}
                initialInvalid={aiFx?.initialInvalidRequest}
                initialDraft={effectiveInitialAiDraft}
                onSubmitRequest={async (reqParams) => {
                  const lockCheck = blockIfNotOwner();
                  if (!lockCheck.ok) return;
                  const isStale = beginPageAiViewScope();
                  setAiRequestDraft({
                    scopeKey,
                    seedVersionKey,
                    objective: reqParams.objective,
                    windowStart: reqParams.windowStart,
                    windowEnd: reqParams.windowEnd,
                    windowDaysHint: effectiveInitialAiDraft?.windowDaysHint ?? null,
                    requestedKinds: [...reqParams.requestedKinds],
                  });
                  const res = await aiWorkspace.submitProposal(reqParams);
                  if (isStale() || res.staleView) return;
                  if (res.ok && res.view) {
                    setCancelRacedState(null);
                    setSection('ai-review');
                    syncAiProposalRoute(res.view.proposalId);
                  } else if (
                    res.uncertain ||
                    (res.conflict && aiWorkspace.pendingOp?.status === 'CONFLICT')
                  ) {
                    setSection('ai-recovery');
                  } else if (
                    res.error?.code === 'CCPA_STALE_CONTEXT' ||
                    res.error?.code === 'CCPA_BUDGET_EXHAUSTED' ||
                    res.error?.code === 'CCPA_BUSY' ||
                    res.error?.code === 'CCPA_WINDOW_OUTSIDE_CYCLE' ||
                    res.error?.status === 429
                  ) {
                    void workspace.loadWorkspace({ background: true });
                  }
                }}
                onOpenExistingProposal={() => {
                  aiWorkspace.clearAiError();
                  setSection('ai-review');
                }}
                onGoManualPlan={() => setSection('manual')}
                onBackToCalendar={onReturnToCalendarOrClose}
                onGoProfile={() => setSection('profile')}
                onGoCycle={() => setSection('cycle')}
              />
            </div>
          ) : !isRecoveryScreen && section === 'ai-review' ? (
            matchingPendingAiOp ||
            (aiWorkspace.historicalReceipt && aiWorkspace.draftReadError) ? (
              <CareAiRecoveryPanel
                pendingOp={matchingPendingAiOp}
                historicalReceipt={aiWorkspace.historicalReceipt}
                draftReadError={aiWorkspace.draftReadError}
                unknownProviderAttempt={aiWorkspace.proposal?.state === 'UNKNOWN'}
                isSubmitting={aiWorkspace.isSubmitting}
                activeMutation={aiWorkspace.activeMutation}
                aiError={aiWorkspace.aiError}
                isFixture={Boolean(aiFx)}
                onReadback={async () => {
                  const isStale = beginPageAiViewScope();
                  const res = await aiWorkspace.readbackPendingAiOperation();
                  if (isStale() || res.staleView) return;
                  if (res.resolved && res.receipt && !aiWorkspace.draftReadError) {
                    setReviewSource({
                      kind: 'ai-adopted',
                      proposalId:
                        aiWorkspace.proposal?.proposalId.toLowerCase() ??
                        normalizedRouteProposalId,
                    });
                    setSection('review');
                  } else if (res.resolved && res.view) {
                    setSection('ai-review');
                    syncAiProposalRoute(res.view.proposalId);
                  }
                }}
                onReplayExact={async () => {
                  if (!blockIfNotOwner().ok) return;
                  const isStale = beginPageAiViewScope();
                  const res = await aiWorkspace.replayPendingAiOperation();
                  if (isStale() || res.staleView) return;
                  if (res.ok && res.receipt && !aiWorkspace.draftReadError) {
                    setReviewSource({
                      kind: 'ai-adopted',
                      proposalId:
                        aiWorkspace.proposal?.proposalId.toLowerCase() ??
                        normalizedRouteProposalId,
                    });
                    setSection('review');
                  } else if (res.ok && res.view) {
                    setSection('ai-review');
                    syncAiProposalRoute(res.view.proposalId);
                  } else if (res.definiteReject) {
                    setSection(
                      res.rejectedKind === 'ADOPT_AI_PROPOSAL' ? 'ai-review' : 'ai-request'
                    );
                    if (
                      res.error?.code === 'CCPA_STALE_CONTEXT' ||
                      res.error?.code === 'CCPA_BUDGET_EXHAUSTED' ||
                      res.error?.code === 'CCPA_BUSY' ||
                      res.error?.code === 'CCPA_WINDOW_OUTSIDE_CYCLE' ||
                      res.error?.status === 429
                    ) {
                      void workspace.loadWorkspace({ background: true });
                    }
                  }
                }}
                onRetryDraftRead={async () => {
                  const isStale = beginPageAiViewScope();
                  const ok = await aiWorkspace.retryLoadDraftPlan();
                  if (isStale()) return;
                  if (ok) {
                    setReviewSource({
                      kind: 'ai-adopted',
                      proposalId:
                        aiWorkspace.proposal?.proposalId.toLowerCase() ??
                        normalizedRouteProposalId,
                    });
                    setSection('review');
                  }
                }}
                onDiscardConflict={() => {
                  if (aiWorkspace.discardConflictPendingAiOperation()) {
                    bumpViewGeneration();
                    setSection('ai-request');
                    onNavigateAiRoot?.();
                  }
                }}
                onDefer={onReturnToCalendarOrClose}
              />
            ) : aiWorkspace.proposal ? (
              <CareAiProposalReviewPanel
                key={`${aiWorkspace.proposal.proposalId}:${aiWorkspace.proposal.state}:${aiFixtureState ?? ''}`}
                proposal={aiWorkspace.proposal}
                actorId={anyFixtureActive ? '1' : actorId ?? null}
                profile={activeContext?.profile ?? null}
                cycle={activeContext?.cycle ?? null}
                requestedKinds={aiWorkspace.activeProposalRequestedKinds}
                capabilities={activeCapabilities}
                ledger={host.activeLedger}
                rules={activeRules}
                historicalReceipt={aiWorkspace.historicalReceipt}
                isLoadingProposal={aiWorkspace.isLoadingProposal}
                isReadError={aiWorkspace.proposalReadError}
                isSubmitting={aiWorkspace.isSubmitting || !hasMutationOwnership}
                activeMutation={aiWorkspace.activeMutation}
                aiError={aiWorkspace.aiError}
                initialReviewChecked={aiFx?.initialReviewChecked}
                initialLedgerUnknown={aiFx?.initialLedgerUnknown}
                initialModal={aiFx?.initialReviewModal ?? null}
                initialSelectedEvidenceIndex={aiFx?.initialSelectedEvidenceIndex ?? null}
                initialCancelRacedAdopted={cancelRacedState === aiWorkspace.proposal.proposalId}
                canPrepareNewRequest={
                  hasMutationOwnership &&
                  !aiWorkspace.isSubmitting &&
                  (!aiWorkspace.pendingOp || aiWorkspace.pendingOp.status === 'CONFLICT')
                }
                isFixture={Boolean(aiFx)}
                onConfirmAdopt={async () => {
                  if (!blockIfNotOwner().ok) return { ok: false };
                  if (!aiWorkspace.proposal || !activeContext?.cycle) return { ok: false };
                  const isStale = beginPageAiViewScope();
                  const res = await aiWorkspace.adoptProposal(
                    aiWorkspace.proposal,
                    activeContext.cycle.version,
                    activeContext.profile ?? null,
                    activeContext.cycle
                  );
                  if (isStale() || res.staleView) return { ok: false };
                  if (res.uncertain) {
                    setSection('ai-recovery');
                  }
                  return { ok: res.ok };
                }}
                onRetryProposalRead={() => {
                  if (aiWorkspace.proposal) {
                    void aiWorkspace.readProposalById(aiWorkspace.proposal.proposalId);
                  }
                }}
                onConfirmCancel={async () => {
                  if (!blockIfNotOwner().ok) return { ok: false };
                  if (!aiWorkspace.proposal) return { ok: false };
                  const targetId = aiWorkspace.proposal.proposalId;
                  const isStale = beginPageAiViewScope();
                  const res = await aiWorkspace.cancelProposal(aiWorkspace.proposal);
                  if (isStale() || res.staleView) return { ok: false };
                  if (res.view?.state === 'ADOPTED') {
                    setCancelRacedState(targetId);
                  } else if (res.uncertain) {
                    setSection('ai-recovery');
                  }
                  return { ok: res.ok, view: res.view };
                }}
                onOpenAdoptedDraft={async () => {
                  if (aiFx) {
                    setSection('review');
                    return;
                  }
                  const currentProposal = aiWorkspace.proposal;
                  if (!currentProposal) return;
                  const isStale = beginPageAiViewScope();
                  setReviewSource({
                    kind: 'ai-adopted',
                    proposalId: currentProposal.proposalId.toLowerCase(),
                  });
                  setSection('review');
                  await aiWorkspace.openAdoptedDraftForProposal(currentProposal, {
                    forceReload: true,
                  });
                  if (isStale()) return;
                }}
                onViewExecutions={async () => {
                  const firstCompleted = workspace.tasks.find((item) => item.state === 'COMPLETED');
                  if (firstCompleted) {
                    const isStale = beginPageAiViewScope();
                    await aiWorkspace.loadTaskExecutionChain(firstCompleted.id);
                    if (isStale()) return;
                    setSection('ai-executions');
                    return;
                  }
                  onReturnToCalendarOrClose();
                }}
                onBackToRequest={() => setSection('ai-request')}
                onPrepareNewRequest={() => handlePrepareNewAiRequest()}
                onSwitchInspectionOnly={() => handlePrepareNewAiRequest()}
                onGoCycleReconcile={() => setSection('cycle')}
                onGoManualPlan={() => setSection('manual')}
                onBackToCalendar={onReturnToCalendarOrClose}
              />
            ) : (
              (() => {
                const isReadSchemaNotReady =
                  !aiWorkspace.isLoadingProposal &&
                  aiWorkspace.aiError?.code === 'CCPA_SCHEMA_NOT_READY';
                const isReadAuthError =
                  !aiWorkspace.isLoadingProposal &&
                  (aiWorkspace.aiError?.status === 401 || aiWorkspace.aiError?.status === 403);
                const hasSafeAiRequestDraft = Boolean(effectiveInitialAiDraft);
                const fallbackHeading = aiWorkspace.isLoadingProposal
                  ? t('Đang tải đề xuất AI…')
                  : isReadSchemaNotReady
                  ? t('Chưa thể hoàn tất kiểm tra đề xuất')
                  : isReadAuthError
                  ? aiWorkspace.aiError?.status === 401
                    ? t('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.')
                    : t('Bạn không có quyền truy cập trang này')
                  : t('Chưa tìm thấy đề xuất AI');

                return (
                  <section className="rounded-2xl border border-border bg-surface p-6 max-w-3xl mx-auto space-y-4">
                    <h2 className="text-lg font-bold text-text">{fallbackHeading}</h2>
                    {aiWorkspace.aiError && !aiWorkspace.isLoadingProposal && (
                      <CareNoticeBanner
                        tone={isReadAuthError ? 'error' : 'warning'}
                        role={isReadSchemaNotReady || isReadAuthError ? 'alert' : 'status'}
                        icon={isReadSchemaNotReady ? 'warning' : isReadAuthError ? 'lock' : 'info'}
                        title={
                          isReadSchemaNotReady
                            ? t(
                                'Dịch vụ gặp sự cố khi kiểm tra hoặc lưu đề xuất. Chưa tạo lịch mới. Giữ nguyên nội dung và mã yêu cầu nếu đã gửi.'
                              )
                            : aiWorkspace.aiError.message
                        }
                      />
                    )}
                    {isReadSchemaNotReady && (
                      <CareAiTechnicalDisclosure
                        proposalId={aiWorkspace.knownProposalId}
                        safeErrorCode={aiWorkspace.aiError?.code}
                        isFixture={Boolean(aiFx)}
                      />
                    )}
                    <div className="flex flex-wrap gap-3">
                      {!aiWorkspace.isLoadingProposal && aiWorkspace.knownProposalId && (
                        <button
                          type="button"
                          onClick={() => void aiWorkspace.retryLoadProposal()}
                          className="min-h-[44px] px-4 rounded-lg border border-brand-primary bg-surface hover:bg-surface-hover text-brand-primary text-sm font-semibold cursor-pointer"
                        >
                          {t('Thử tải lại đề xuất')}
                        </button>
                      )}
                      {isReadSchemaNotReady ? (
                        hasSafeAiRequestDraft && (
                          <button
                            type="button"
                            onClick={() => setSection('ai-request')}
                            className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                          >
                            {t('Xem lại yêu cầu')}
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={() => handlePrepareNewAiRequest()}
                          className="min-h-[44px] px-5 rounded-lg bg-brand-primary text-white text-sm font-semibold cursor-pointer"
                        >
                          {t('Chuẩn bị yêu cầu mới')}
                        </button>
                      )}
                      {standaloneCalendarUrl && mode === 'inline' ? (
                        <Link
                          to={standaloneCalendarUrl}
                          className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text inline-flex items-center"
                        >
                          {t('Về lịch chăm sóc')}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={onReturnToCalendarOrClose}
                          className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                        >
                          {mode === 'inline' ? t('Đóng') : t('Về lịch chăm sóc')}
                        </button>
                      )}
                    </div>
                  </section>
                );
              })()
            )
          ) : !isRecoveryScreen && section === 'ai-executions' ? (
            <CareAiExecutionChainPanel
              chain={aiWorkspace.executionChain}
              isFixture={Boolean(aiFx)}
              onBackToReview={() => {
                if (aiWorkspace.proposal) setSection('ai-review');
                else onReturnToCalendarOrClose();
              }}
            />
          ) : !isRecoveryScreen && section === 'review' ? (
            (() => {
              const activePostCommit =
                host.postCommitState &&
                host.postCommitState.scopeKey === scopeKey &&
                host.postCommitState.viewScopeKey === host.viewScopeKey
                  ? host.postCommitState
                  : null;

              if (activePostCommit?.readStatus === 'verifying') {
                return (
                  <section
                    data-testid="postcommit-verifying-panel"
                    className="rounded-2xl border border-border bg-surface p-6 max-w-3xl mx-auto space-y-4"
                  >
                    <CareNoticeBanner
                      tone="success"
                      icon="check_circle"
                      title={
                        activePostCommit.kind === 'SUPERSEDE_PLAN'
                          ? t('Biên nhận lịch sử đã xác nhận: Lệnh thay thế kế hoạch đã hoàn tất.')
                          : t('Biên nhận lịch sử đã xác nhận: Lệnh kích hoạt kế hoạch đã hoàn tất.')
                      }
                      description={t(
                        'Đang đọc lại trạng thái kế hoạch hiện hành từ máy chủ. Không mở lại bản nháp cũ và không gửi lại POST.'
                      )}
                    />
                    <CareTechnicalDetails
                      items={[
                        { label: 'operationId', value: activePostCommit.receipt.operationId },
                        { label: 'commandKind', value: activePostCommit.kind },
                        { label: 'planId', value: activePostCommit.planId },
                      ]}
                    />
                  </section>
                );
              }

              if (activePostCommit?.readStatus === 'unresolved') {
                const isForbiddenRead = activePostCommit.readError?.status === 403;
                return (
                  <section
                    data-testid="postcommit-unresolved-panel"
                    className="rounded-2xl border border-border bg-surface p-6 max-w-3xl mx-auto space-y-4"
                  >
                    <div data-testid="postcommit-confirmed-receipt">
                      <CareNoticeBanner
                        tone="info"
                        icon="receipt_long"
                        title={
                          activePostCommit.kind === 'SUPERSEDE_PLAN'
                            ? t('Biên nhận lịch sử đã xác nhận: Lệnh thay thế kế hoạch đã ghi nhận trên máy chủ')
                            : t('Biên nhận lịch sử đã xác nhận: Lệnh kích hoạt kế hoạch đã ghi nhận trên máy chủ')
                        }
                        description={t(
                          'Biên nhận này xác nhận lệnh trước đã được máy chủ thực thi, không tự suy đoán trạng thái hiện hành nếu lần đọc lại sau đó bị gián đoạn.'
                        )}
                      />
                    </div>
                    <div data-testid="postcommit-current-unresolved">
                      <CareNoticeBanner
                        tone={isForbiddenRead ? 'error' : 'warning'}
                        role="alert"
                        icon={isForbiddenRead ? 'lock' : 'sync_problem'}
                        title={
                          isForbiddenRead
                            ? t('Không đủ quyền đọc lại trạng thái kế hoạch hiện hành (403)')
                            : t('Chưa thể xác minh trạng thái kế hoạch hiện hành sau khi lưu lệnh')
                        }
                        description={
                          activePostCommit.readError?.message ??
                          t(
                            'Kết nối bị gián đoạn hoặc dịch vụ tạm thời chưa phản hồi khi đọc lại kế hoạch. Giao diện không mở lại bản nháp cũ và không tự động gửi lại lệnh.'
                          )
                        }
                      />
                    </div>
                    <CareTechnicalDetails
                      items={[
                        { label: 'operationId', value: activePostCommit.receipt.operationId },
                        { label: 'commandKind', value: activePostCommit.kind },
                        { label: 'planId', value: activePostCommit.planId },
                        {
                          label: 'readErrorCode',
                          value: activePostCommit.readError?.code ?? null,
                        },
                      ]}
                    />
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        data-testid="btn-postcommit-readback"
                        disabled={host.isRetryingPostCommitRead}
                        onClick={() => void host.retryPostCommitReadback()}
                        className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                      >
                        {host.isRetryingPostCommitRead
                          ? t('Đang đọc lại trạng thái…')
                          : t('Đọc lại trạng thái hiện hành')}
                      </button>
                      {activePostCommit.originalProposalId && (
                        <button
                          type="button"
                          onClick={async () => {
                            const isStale = beginPageAiViewScope();
                            const view = await aiWorkspace.readProposalById(
                              activePostCommit.originalProposalId!
                            );
                            if (isStale()) return;
                            if (view) {
                              setSection('ai-review');
                              syncAiProposalRoute(view.proposalId);
                            }
                          }}
                          className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                        >
                          {t('Đọc lại đề xuất AI gốc')}
                        </button>
                      )}
                      {standaloneCalendarUrl && mode === 'inline' ? (
                        <Link
                          to={standaloneCalendarUrl}
                          className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text inline-flex items-center"
                        >
                          {t('Về lịch chăm sóc')}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={onReturnToCalendarOrClose}
                          className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                        >
                          {mode === 'inline' ? t('Đóng') : t('Về lịch chăm sóc')}
                        </button>
                      )}
                    </div>
                  </section>
                );
              }

              const isAiAdoptedReview =
                !aiFx &&
                !routePlanId &&
                !activePostCommit &&
                reviewSource?.kind === 'ai-adopted' &&
                (!normalizedRouteProposalId ||
                  reviewSource.proposalId === normalizedRouteProposalId);
              const reviewPlanDetail = aiFx
                ? aiFx.draftPlanDetail
                : activePostCommit?.readStatus === 'resolved' &&
                  activePostCommit.verifiedDetail
                ? activePostCommit.verifiedDetail
                : isAiAdoptedReview
                ? aiWorkspace.adoptedDraftDetail
                : workspace.activePlanDetail;

              if (isAiAdoptedReview && !reviewPlanDetail) {
                return (
                  <section className="rounded-2xl border border-border bg-surface p-6 max-w-3xl mx-auto space-y-4">
                    <h2 className="text-lg font-bold text-text">
                      {aiWorkspace.isLoadingDraft
                        ? t('Đang xác minh và tải bản nháp kế hoạch…')
                        : t('Chưa thể xác minh bản nháp kế hoạch từ đề xuất AI')}
                    </h2>
                    {aiWorkspace.draftReadError && (
                      <CareNoticeBanner
                        tone="warning"
                        role="status"
                        icon="info"
                        title={aiWorkspace.draftReadError.message}
                      />
                    )}
                    <div className="flex flex-wrap gap-3">
                      {!aiWorkspace.isLoadingDraft && (
                        <button
                          type="button"
                          onClick={() => void aiWorkspace.retryLoadDraftPlan()}
                          className="min-h-[44px] px-4 rounded-lg bg-brand-primary text-white text-sm font-semibold cursor-pointer"
                        >
                          {t('Thử tải lại bản nháp')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSection('ai-review')}
                        className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
                      >
                        {t('Quay lại đề xuất AI')}
                      </button>
                    </div>
                  </section>
                );
              }

              const activeReplacingForView = isAiAdoptedReview
                ? aiWorkspace.draftReplacingPlanId
                : workspace.activeReplacingPlanId;

              return (
                <CareDraftReviewAndAccept
                  key={
                    reviewPlanDetail
                      ? `${reviewPlanDetail.head.id}:${reviewPlanDetail.head.version}:${reviewPlanDetail.head.state}:${activeReplacingForView ?? 'none'}:${aiFixtureState ?? fixtureState ?? ''}`
                      : `empty-review:${aiFixtureState ?? fixtureState ?? ''}`
                  }
                  planDetail={reviewPlanDetail}
                  replacedPlanDetail={workspace.activeCyclePlanDetail}
                  isLoadingReplacedPlan={!aiFx && !fx && workspace.isLoadingReplacedPlan}
                  replacedPlanError={!aiFx && !fx ? workspace.replacedPlanDetailError : null}
                  onRetryReplacedPlanRead={
                    !aiFx && !fx
                      ? (planIdToRead) => void workspace.fetchReplacedPlanDetailById(planIdToRead)
                      : undefined
                  }
                  activePlans={workspace.plans}
                  workspaceTasks={
                    activePostCommit?.readStatus === 'resolved'
                      ? activePostCommit.verifiedTasks
                      : workspace.tasks
                  }
                  tasksHasMore={!aiFx && !fx ? workspace.tasksHasMore : false}
                  onLoadMoreTasks={
                    !aiFx && !fx ? () => void host.loadMoreWorkspaceTasks() : undefined
                  }
                  executionChainsByTaskId={workspace.executionChainsByTaskId}
                  executionChainLoadingIds={workspace.executionChainLoadingIds}
                  executionChainErrorsByTaskId={workspace.executionChainErrorsByTaskId}
                  onReadTaskExecution={
                    !aiFx && !fx ? (taskId) => void workspace.readTaskExecutionChain(taskId) : undefined
                  }
                  actorId={anyFixtureActive ? '1' : actorId ?? null}
                  profile={activeContext?.profile ?? null}
                  cycle={activeContext?.cycle ?? null}
                  rules={activeRules}
                  completedTotal={completedTotal}
                  reservedTotal={reservedTotal}
                  selectedReplacingPlanId={aiFx || fx ? null : activeReplacingForView}
                  onSelectReplacingPlanId={(nextReplacingId) => {
                    if (aiFx || fx || !reviewPlanDetail) return;
                    void workspace.fetchReplacedPlanDetailById(nextReplacingId);
                    if (isAiAdoptedReview) {
                      void aiWorkspace.retryLoadDraftPlan(reviewPlanDetail.head.id, {
                        replacingPlanId: nextReplacingId,
                        keepDraftShellOnError: true,
                      });
                    } else {
                      void workspace.fetchPlanDetailById(reviewPlanDetail.head.id, {
                        replacingPlanId: nextReplacingId,
                      });
                    }
                  }}
                  isLoadingPreview={
                    !aiFx &&
                    !fx &&
                    (isAiAdoptedReview
                      ? aiWorkspace.isLoadingDraft
                      : workspace.isLoadingPlanDetail)
                  }
                  previewReadError={
                    !aiFx &&
                    !fx &&
                    Boolean(isAiAdoptedReview ? aiWorkspace.draftReadError : workspace.planDetailError)
                  }
                  onRetryPreviewRead={() => {
                    if (aiFx || fx || !reviewPlanDetail) return;
                    if (isAiAdoptedReview) {
                      if (aiWorkspace.draftReplacingPlanId) {
                        void workspace.fetchReplacedPlanDetailById(aiWorkspace.draftReplacingPlanId);
                      }
                      void aiWorkspace.retryLoadDraftPlan(reviewPlanDetail.head.id, {
                        replacingPlanId: aiWorkspace.draftReplacingPlanId,
                        keepDraftShellOnError: true,
                      });
                    } else {
                      if (workspace.activeReplacingPlanId) {
                        void workspace.fetchReplacedPlanDetailById(workspace.activeReplacingPlanId);
                      }
                      void workspace.fetchPlanDetailById(reviewPlanDetail.head.id, {
                        replacingPlanId: workspace.activeReplacingPlanId,
                      });
                    }
                  }}
                  onGoCycleReconcile={() => setSection('cycle')}
                  isMutating={workspace.isMutating || !hasMutationOwnership}
                  serverError={workspace.apiError}
                  initialUnknownBudget={fx?.initialReviewUnknown}
                  initialAcceptedBanner={fx?.initialAcceptedConfirmation}
                  initialModal={
                    aiFx?.initialDraftModal ??
                    (fx?.openModal === 'supersede' || fx?.openModal === 'cancel'
                      ? fx.openModal
                      : null)
                  }
                  onSelectStep={handleStepNav}
                  onOpenOriginalAiProposal={async (origProposalId) => {
                    const isStale = beginPageAiViewScope();
                    const view = await aiWorkspace.readProposalById(origProposalId);
                    if (isStale()) return;
                    if (view) {
                      setSection('ai-review');
                      syncAiProposalRoute(view.proposalId);
                    } else {
                      setStatusFlash(null);
                    }
                  }}
                  onRequestNewAiProposal={() => handlePrepareNewAiRequest({ fromDraftReview: true })}
                  onEditDraft={() => {
                    const targetDetail =
                      !aiFx &&
                      !routePlanId &&
                      reviewSource?.kind === 'ai-adopted' &&
                      (!normalizedRouteProposalId ||
                        reviewSource.proposalId === normalizedRouteProposalId)
                        ? aiWorkspace.adoptedDraftDetail
                        : workspace.activePlanDetail;
                    if (
                      targetDetail &&
                      !aiFx &&
                      !routePlanId &&
                      reviewSource?.kind === 'ai-adopted'
                    ) {
                      const isStale = beginPageAiViewScope();
                      void workspace.fetchPlanDetailById(targetDetail.head.id).then((ok) => {
                        if (isStale() || !ok) return;
                        setReviewSource({ kind: 'workspace', proposalId: null });
                        setSection(
                          targetDetail.revision.snapshot.numeric ? 'fertilizer' : 'manual'
                        );
                      });
                      return;
                    }
                    setSection(targetDetail?.revision.snapshot.numeric ? 'fertilizer' : 'manual');
                  }}
                  onOpenCalendar={onReturnToCalendarOrClose}
                  onActivatePlan={host.commitPlanActivation}
                  onSupersedePlan={host.commitPlanSupersede}
                  onCancelPlan={host.cancelCommittedPlan}
                />
              );
            })()
          ) : null}
        </>
      )}
    </>
  );
}
