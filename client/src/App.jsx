import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Logo from './components/common/Logo';
import { AuthProvider, useAuth } from './context/AuthContext';
import { UIProvider } from './context/UIContext';
import { NotificationProvider } from './context/NotificationContext';
import AppShell from './components/layout/AppShell';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import InvitePage from './pages/InvitePage';
const OverviewPage = lazy(() => import('./pages/OverviewPage'));
const FilesPage = lazy(() => import('./pages/FilesPage'));
const SharedLinksPage = lazy(() => import('./pages/SharedLinksPage'));
const TeamPage = lazy(() => import('./pages/TeamPage'));
const SecurityCenterPage = lazy(() => import('./pages/SecurityCenterPage'));
const ActivityLogsPage = lazy(() => import('./pages/ActivityLogsPage'));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const AdminOverviewPage = lazy(() => import('./pages/admin/AdminOverviewPage'));
const AdminFilesPage = lazy(() => import('./pages/admin/AdminFilesPage'));
const ShareLinkPage = lazy(() => import('./pages/ShareLinkPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

function LoadingScreen() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-base">
      <Logo size={38} className="animate-pulse text-accent" />
      <p className="text-xs text-muted">Loading your workspace…</p>
    </div>
  );
}

function ProtectedRoute({ children, adminOnly = false }) {
  const { isAuthenticated, initializing, isAdmin } = useAuth();
  if (initializing) return <LoadingScreen />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (adminOnly && !isAdmin) return <Navigate to="/app" replace />;
  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <UIProvider>
        <AuthProvider>
          <NotificationProvider>
            <Suspense fallback={<LoadingScreen />}>
            <Routes>
              <Route path="/" element={<Navigate to="/app" replace />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/invite/:token" element={<InvitePage />} />
              <Route path="/share/:token" element={<ShareLinkPage />} />
              <Route path="/app" element={<ProtectedRoute><AppShell /></ProtectedRoute>}>
                <Route index element={<OverviewPage />} />
                <Route path="files" element={<FilesPage mode="owned" title="My Files" description="Upload, organize and control access to your files." />} />
                <Route path="shared" element={<FilesPage mode="shared" title="Shared With Me" description="Files that teammates have shared with you." />} />
                <Route path="links" element={<SharedLinksPage />} />
                <Route path="team" element={<ProtectedRoute adminOnly={false}><TeamPage /></ProtectedRoute>} />
                <Route path="security" element={<ProtectedRoute adminOnly={false}><SecurityCenterPage /></ProtectedRoute>} />
                <Route path="activity" element={<ProtectedRoute adminOnly={false}><ActivityLogsPage /></ProtectedRoute>} />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="admin" element={<ProtectedRoute adminOnly><AdminOverviewPage /></ProtectedRoute>} />
                <Route path="admin/users" element={<ProtectedRoute adminOnly><TeamPage /></ProtectedRoute>} />
                <Route path="admin/files" element={<ProtectedRoute adminOnly><AdminFilesPage /></ProtectedRoute>} />
                <Route path="admin/security" element={<ProtectedRoute adminOnly><SecurityCenterPage /></ProtectedRoute>} />
              </Route>
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
            </Suspense>
          </NotificationProvider>
        </AuthProvider>
      </UIProvider>
    </BrowserRouter>
  );
}
