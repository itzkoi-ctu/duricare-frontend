import { useLanguage } from '../i18n/useLanguage';
import { t } from '../i18n';
import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Shell from '../components/layout/Shell';
import { OverviewProvider } from '../context/OverviewContext';
import RequireAuth from '../components/auth/RequireAuth';
import RequireRole from '../components/auth/RequireRole';
import LoginRoute from '../components/auth/LoginRoute';
import AuthorizationNotice from '../components/auth/AuthorizationNotice';
import ExpertShell from '../components/layout/ExpertShell';
import { ToastProvider } from '../context/ToastContext';

const PublicHomepage = lazy(() => import('../pages/PublicHomepage'));
const DashboardPage = lazy(() => import('../pages/DashboardPage'));
const CarePlansPage = lazy(() => import('../pages/CarePlansPage'));
const ZoneDetailPage = lazy(() => import('../pages/ZoneDetailPage'));
const AlertsPage = lazy(() => import('../pages/AlertsPage'));
const NotificationSettingsPage = lazy(() => import('../pages/NotificationSettingsPage'));
const AgentPage = lazy(() => import('../pages/AgentPage'));
const NotFoundPage = lazy(() => import('../pages/NotFoundPage'));
const LoginPage = lazy(() => import('../pages/LoginPage'));
const FarmSettingsPage = lazy(() => import('../pages/FarmSettingsPage'));
const FarmCreatePage = lazy(() => import('../pages/FarmCreatePage'));
const ZoneManagementPage = lazy(() => import('../pages/ZoneManagementPage'));
const ZoneEditorPage = lazy(() => import('../pages/ZoneEditorPage'));
const KnowledgePage = lazy(() => import('../pages/KnowledgePage'));
const KnowledgeSourcesPage = lazy(() => import('../pages/KnowledgeSourcesPage'));
const KnowledgeSourceCreatePage = lazy(() => import('../pages/KnowledgeSourceCreatePage'));
const KnowledgeImportPage = lazy(() => import('../pages/KnowledgeImportPage'));
const KnowledgeSourceDetailPage = lazy(() => import('../pages/KnowledgeSourceDetailPage'));
const KnowledgeSourceEditPage = lazy(() => import('../pages/KnowledgeSourceEditPage'));
const AdminKnowledgeSubmissionsPage = lazy(() => import('../pages/AdminKnowledgeSubmissionsPage'));
const ExpertAssignedReviewsPage = lazy(() => import('../pages/ExpertAssignedReviewsPage'));
const ExpertReviewWorkspacePage = lazy(() => import('../pages/ExpertReviewWorkspacePage'));
const ExpertListPage = lazy(() => import('../pages/ExpertListPage'));
const ExpertCreatePage = lazy(() => import('../pages/ExpertCreatePage'));
const ExpertDetailPage = lazy(() => import('../pages/ExpertDetailPage'));
const OwnerListPage = lazy(() => import('../pages/OwnerListPage'));
const OwnerDetailPage = lazy(() => import('../pages/OwnerDetailPage'));

import { useAuth } from '../hooks/useAuth';
import { roleLanding } from '../utils/authNavigation';

function LoadingFallback() {
  useLanguage();
  return (
    <div className="flex items-center justify-center min-h-[50vh]" role="status" aria-busy="true">
      <div className="flex flex-col items-center gap-3">
        <div className="relative flex items-center justify-center w-8 h-8" aria-hidden="true">
          <div className="w-8 h-8 border-3 border-navy/30 border-t-navy rounded-full animate-spin motion-reduce:hidden" />
          <span className="hidden motion-reduce:inline-flex text-navy">
            <span className="material-symbols-outlined text-[24px]">
              hourglass_top
            </span>
          </span>
        </div>
        <span className="text-sm text-gray">{t("Đang tải...")}</span>
      </div>
    </div>
  );
}

function KnowledgeSourcesShell() {
  const { user } = useAuth();
  if (user?.role === 'EXPERT') {
    return <ExpertShell />;
  }
  return (
    <OverviewProvider>
      <Shell />
    </OverviewProvider>
  );
}

export default function AppRoutes() {
  useLanguage();
  const { user, isAuthenticated, isLoading } = useAuth();
  const unauthenticated = !isLoading && (!isAuthenticated || !user);
  const roleDefault = user ? roleLanding(user.role) : '/';

  return (
    <ToastProvider>
      <Suspense fallback={<LoadingFallback />}>
        <AuthorizationNotice />
        <Routes>
          <Route path="/login" element={<LoginRoute><LoginPage /></LoginRoute>} />
          {unauthenticated && <Route path="/" element={<PublicHomepage />} />}
          <Route element={<RequireAuth />}>
            {user && roleDefault !== '/' && (
              <Route path="/" element={<Navigate to={roleDefault} replace />} />
            )}
            {/* EXPERT Profile Route */}
            <Route element={<RequireRole roles={['EXPERT']} />}>
              <Route element={<ExpertShell />}>
                <Route path="/knowledge" element={<KnowledgePage />} />
              </Route>
            </Route>

            {/* Knowledge Governance Routes for ADMIN and EXPERT */}
            <Route element={<RequireRole roles={['ADMIN', 'EXPERT']} />}>
              <Route element={<KnowledgeSourcesShell />}>
                <Route path="/knowledge/sources" element={<KnowledgeSourcesPage />} />
                <Route path="/knowledge/sources/new" element={<KnowledgeSourceCreatePage />} />
                <Route path="/knowledge/import" element={<KnowledgeImportPage />} />
                <Route path="/knowledge/sources/:id" element={<KnowledgeSourceDetailPage />} />
                <Route path="/knowledge/sources/:sourceId/revisions/:revisionId/edit" element={<KnowledgeSourceEditPage />} />
                <Route path="/knowledge/reviews" element={<ExpertAssignedReviewsPage />} />
                <Route path="/knowledge/reviews/:assignmentId" element={<ExpertReviewWorkspacePage />} />
              </Route>
            </Route>

            {/* Farm & Management Routes for ADMIN and OWNER */}
            <Route element={<RequireRole roles={['ADMIN', 'OWNER']} />}>
            <Route element={<OverviewProvider><Shell /></OverviewProvider>}>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/care" element={<CarePlansPage />} />
              <Route path="/care/plans/:planId" element={<CarePlansPage />} />
              <Route path="/care/ai" element={<CarePlansPage />} />
              <Route path="/care/ai/:proposalId" element={<CarePlansPage />} />
              <Route path="/zones/:zoneCode" element={<ZoneDetailPage />} />
              <Route path="/alerts" element={<AlertsPage />} />
              <Route path="/settings/notifications" element={<NotificationSettingsPage />} />
              <Route path="/agent" element={<AgentPage />} />
              <Route path="/settings/zones" element={<ZoneManagementPage />} />
              <Route path="/farms/:farmId/layout" element={<ZoneManagementPage />} />
              <Route element={<RequireRole roles={['ADMIN']} />}>
                <Route path="/settings/farm" element={<FarmSettingsPage />} />
                <Route path="/settings/farm/new" element={<FarmCreatePage />} />
                <Route path="/settings/zones/new" element={<ZoneEditorPage />} />
                <Route path="/settings/zones/:code/edit" element={<ZoneEditorPage />} />
                <Route path="/settings/experts" element={<ExpertListPage />} />
                <Route path="/settings/experts/new" element={<ExpertCreatePage />} />
                <Route path="/settings/experts/:id" element={<ExpertDetailPage />} />
                <Route path="/settings/owners" element={<OwnerListPage />} />
                <Route path="/settings/owners/:id" element={<OwnerDetailPage />} />
                <Route path="/settings/knowledge" element={<AdminKnowledgeSubmissionsPage />} />
              </Route>
              <Route path="*" element={<NotFoundPage />} />
            </Route>
            </Route>
          </Route>
        </Routes>
      </Suspense>
    </ToastProvider>
  );
}
