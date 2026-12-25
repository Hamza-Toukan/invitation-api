import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { LanguageProvider, useLang } from './i18n/LanguageContext';
import { AuthProvider } from './context/AuthContext';
import { LandingPage } from './pages/LandingPage';
import { AdminRoute } from './components/AdminRoute';
import { RouteEffects } from './components/RouteEffects';
import { PageErrorBoundary } from './components/PageErrorBoundary';

const LoginPage = lazy(() =>
  import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const SignupPage = lazy(() =>
  import('./pages/SignupPage').then((m) => ({ default: m.SignupPage })),
);
const TemplatesPage = lazy(() =>
  import('./pages/TemplatesPage').then((m) => ({ default: m.TemplatesPage })),
);
const NotFoundPage = lazy(() =>
  import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const InvitationPage = lazy(() =>
  import('./pages/InvitationPage').then((m) => ({ default: m.InvitationPage })),
);
const InvitationPreviewPage = lazy(() =>
  import('./pages/InvitationPreviewPage').then((m) => ({ default: m.InvitationPreviewPage })),
);
const AdminOrdersPage = lazy(() =>
  import('./pages/admin/AdminOrdersPage').then((m) => ({
    default: m.AdminOrdersPage,
  })),
);
const AdminClientsPage = lazy(() =>
  import('./pages/admin/AdminClientsPage').then((m) => ({
    default: m.AdminClientsPage,
  })),
);
const AdminGuestsPage = lazy(() =>
  import('./pages/admin/AdminGuestsPage').then((m) => ({
    default: m.AdminGuestsPage,
  })),
);
const AdminMessagesPage = lazy(() =>
  import('./pages/admin/AdminMessagesPage').then((m) => ({
    default: m.AdminMessagesPage,
  })),
);
const AdminMediaPage = lazy(() =>
  import('./pages/admin/AdminMediaPage').then((m) => ({
    default: m.AdminMediaPage,
  })),
);

function LoadingFallback() {
  const { lang } = useLang();
  return (
    <div className="page-status" role="status" aria-live="polite">
      <span className="page-status__mark" aria-hidden="true">
        M
      </span>
      <span className="page-status__loader" aria-hidden="true" />
      <p>
        {lang === 'ar'
          ? 'نجهّز لك لحظات جميلة…'
          : 'Making room for beautiful moments…'}
      </p>
    </div>
  );
}

function AppRoutes() {
  const { lang } = useLang();
  return (
    <>
      <RouteEffects />
      <PageErrorBoundary isAr={lang === 'ar'}>
        <Suspense fallback={<LoadingFallback />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route path="/templates" element={<TemplatesPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/invite/:token" element={<InvitationPage />} />
            <Route path="/preview/:token" element={<InvitationPreviewPage />} />
            <Route path="/dashboard/preview/:eventId" element={<InvitationPreviewPage />} />
            <Route path="/invite" element={<InvitationPage />} />
            <Route element={<AdminRoute />}>
              <Route
                path="/admin"
                element={<Navigate to="/admin/orders" replace />}
              />
              <Route path="/admin/orders" element={<AdminOrdersPage />} />
              <Route path="/admin/clients" element={<AdminClientsPage />} />
              <Route path="/admin/guests" element={<AdminGuestsPage />} />
              <Route path="/admin/messages" element={<AdminMessagesPage />} />
              <Route path="/admin/media" element={<AdminMediaPage />} />
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </PageErrorBoundary>
    </>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </LanguageProvider>
  );
}
