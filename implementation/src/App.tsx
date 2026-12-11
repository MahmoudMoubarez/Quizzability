import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { AppProvider, useApp } from './context/AppContext';
import { AccountPage } from './pages/AccountPage';
import { ActiveQuizPage } from './pages/ActiveQuizPage';
import { ArticlesPage } from './pages/ArticlesPage';
import { LoginPage } from './pages/LoginPage';
import { ManageUsersPage } from './pages/ManageUsersPage';
import { PastResultsPage } from './pages/PastResultsPage';
import { QuizBuilderPage } from './pages/QuizBuilderPage';
import { QuizOverviewPage } from './pages/QuizOverviewPage';
import { QuizzesPage } from './pages/QuizzesPage';
import { ResultPage } from './pages/ResultPage';

const AdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useApp();
  if (user.role !== 'admin') {
    return <Navigate to="/quizzes" replace />;
  }
  return <>{children}</>;
};

const AppSkeleton: React.FC = () => (
  <div className="sk-shell" aria-busy="true" aria-label="Loading Sustainability Quiz">
    <header className="topbar">
      <div className="sk-block" style={{ width: 148, height: 30, borderRadius: 8 }} />
      <div className="top-right">
        <div className="sk-block sk-pill" style={{ width: 112 }} />
        <div className="sk-block sk-pill" style={{ width: 84 }} />
        <div className="sk-block sk-pill" style={{ width: 92 }} />
        <div className="sk-block sk-pill" style={{ width: 116 }} />
      </div>
    </header>
    <div className="app-shell">
      <aside className="sidebar" aria-hidden="true">
        <div className="sk-block" style={{ width: 52, height: 11, margin: '8px 10px 10px' }} />
        <div className="sk-block" style={{ width: '100%', height: 38, borderRadius: 8 }} />
        <div className="sk-block" style={{ width: '100%', height: 38, borderRadius: 8, marginTop: 6 }} />
        <div className="sk-block" style={{ width: '100%', height: 38, borderRadius: 8, marginTop: 6 }} />
      </aside>
      <main className="shell-main">
        <div className="two-col">
          <div style={{ display: 'grid', gap: 18 }}>
            <div className="sk-card" style={{ padding: 24, display: 'grid', gap: 12 }}>
              <div className="sk-block" style={{ width: 120, height: 12 }} />
              <div className="sk-block" style={{ width: '55%', height: 24 }} />
              <div className="sk-block" style={{ width: '38%', height: 14 }} />
              <div className="sk-block" style={{ width: 136, height: 38, borderRadius: 8, marginTop: 6 }} />
            </div>
            <div className="sk-card" style={{ padding: 20 }}>
              <div style={{ display: 'flex', gap: 10, marginBottom: 18 }}>
                <div className="sk-block sk-pill" style={{ width: 140, height: 30 }} />
                <div className="sk-block sk-pill" style={{ width: 120, height: 30 }} />
              </div>
              <div className="sk-grid-3">
                <div className="sk-card-inner">
                  <div className="sk-block" style={{ height: 116, borderRadius: 8 }} />
                  <div className="sk-block" style={{ width: '72%', height: 15, marginTop: 12 }} />
                  <div className="sk-block" style={{ width: '48%', height: 12, marginTop: 8 }} />
                </div>
                <div className="sk-card-inner">
                  <div className="sk-block" style={{ height: 116, borderRadius: 8 }} />
                  <div className="sk-block" style={{ width: '68%', height: 15, marginTop: 12 }} />
                  <div className="sk-block" style={{ width: '44%', height: 12, marginTop: 8 }} />
                </div>
                <div className="sk-card-inner">
                  <div className="sk-block" style={{ height: 116, borderRadius: 8 }} />
                  <div className="sk-block" style={{ width: '75%', height: 15, marginTop: 12 }} />
                  <div className="sk-block" style={{ width: '50%', height: 12, marginTop: 8 }} />
                </div>
              </div>
            </div>
          </div>
          <aside className="rail" aria-hidden="true">
            <div className="sk-card" style={{ padding: 24, display: 'grid', placeItems: 'center', gap: 12 }}>
              <div className="sk-block" style={{ width: 144, height: 144, borderRadius: '50%' }} />
              <div className="sk-block" style={{ width: 88, height: 16 }} />
              <div className="sk-block" style={{ width: 116, height: 12 }} />
            </div>
            <div className="sk-card" style={{ padding: 18, display: 'grid', gap: 12 }}>
              <div className="sk-block" style={{ width: 100, height: 16 }} />
              <div className="sk-block" style={{ width: '100%', height: 104, borderRadius: 10 }} />
              <div className="sk-block" style={{ width: '100%', height: 40, borderRadius: 8 }} />
              <div className="sk-block" style={{ width: '100%', height: 40, borderRadius: 8 }} />
            </div>
          </aside>
        </div>
      </main>
    </div>
  </div>
);

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isLoading, isAuthenticated } = useApp();
  if (isLoading) {
    return <AppSkeleton />;
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

const ScrollToTop: React.FC = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
};

const ToastHost: React.FC = () => {
  const { toastMessage } = useApp();
  if (!toastMessage) return null;
  return (
    <div className="wf-toast" role="status" aria-live="polite">
      {toastMessage}
    </div>
  );
};

const AppRoutes: React.FC = () => {
  return (
    <Routes>
      {/* Page 9: Auth (Full-bleed split screen with 17-SDG Explorer) */}
      <Route path="/login" element={<LoginPage />} />

      {/* Page 2: Active Quiz Focus Mode (no top bar, no sidebar, no footer) */}
      <Route
        path="/quizzes/:quizId/play"
        element={
          <ProtectedRoute>
            <ActiveQuizPage />
          </ProtectedRoute>
        }
      />

      {/* Logged-in App Shell Pages */}
      <Route
        path="/quizzes"
        element={
          <ProtectedRoute>
            <AppShell>
              <QuizzesPage />
            </AppShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/quizzes/:quizId"
        element={
          <ProtectedRoute>
            <AppShell>
              <QuizOverviewPage />
            </AppShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/results/:attemptId"
        element={
          <ProtectedRoute>
            <AppShell>
              <ResultPage />
            </AppShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/past-results"
        element={
          <ProtectedRoute>
            <AppShell>
              <PastResultsPage />
            </AppShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/articles"
        element={
          <ProtectedRoute>
            <AppShell>
              <ArticlesPage />
            </AppShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/builder"
        element={
          <ProtectedRoute>
            <AdminRoute>
              <AppShell>
                <QuizBuilderPage />
              </AppShell>
            </AdminRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/users"
        element={
          <ProtectedRoute>
            <AdminRoute>
              <AppShell>
                <ManageUsersPage />
              </AppShell>
            </AdminRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/account"
        element={
          <ProtectedRoute>
            <AppShell>
              <AccountPage />
            </AppShell>
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<Navigate to="/quizzes" replace />} />
    </Routes>
  );
};

export function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <ScrollToTop />
        <AppRoutes />
        <ToastHost />
      </BrowserRouter>
    </AppProvider>
  );
}

export default App;
