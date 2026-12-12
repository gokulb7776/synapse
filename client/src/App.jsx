import { lazy, Suspense } from 'react';
import ErrorBoundary from './components/common/ErrorBoundary.jsx';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import LandingPage from './pages/LandingPage.jsx';

const AuthLayout = lazy(() => import('./components/layout/AuthLayout.jsx'));
const AuthGuard = lazy(() => import('./components/auth/AuthGuard.jsx'));
const LoginPage = lazy(() => import('./components/auth/LoginPage.jsx'));
const SignupPage = lazy(() => import('./components/auth/SignupPage.jsx'));
const AppLayout = lazy(() => import('./components/layout/AppLayout.jsx'));
const DashboardPage = lazy(() => import('./pages/DashboardPage.jsx'));
const GraphPage = lazy(() => import('./pages/GraphPage.jsx'));
const SettingsPage = lazy(() => import('./pages/SettingsPage.jsx'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage.jsx'));

const BrandPage = import.meta.env.DEV ? lazy(() => import('./pages/BrandPage.jsx')) : null;

export default function App() {
  return (
    <ErrorBoundary>
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        {/* Public landing route: pure, self-contained, zero app/firebase bloat */}
        <Route path="/" element={<LandingPage />} />

        {import.meta.env.DEV && BrandPage && (
          <Route
            path="/brand"
            element={
              <Suspense fallback={null}>
                <BrandPage />
              </Suspense>
            }
          />
        )}

        {/* Authenticated & Auth-entry routes: isolated lazy context */}
        <Route
          element={
            <Suspense fallback={<div style={{ minHeight: '100vh', background: '#000000' }} />}>
              <AuthLayout />
            </Suspense>
          }
        >
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />

          <Route
            path="/app"
            element={
              <AuthGuard>
                <AppLayout />
              </AuthGuard>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="note/:noteId" element={<DashboardPage />} />
            <Route path="graph" element={<GraphPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
        </Route>

        {/* Catch-all */}
        <Route
          path="*"
          element={
            <Suspense fallback={<div style={{ minHeight: '100vh', background: '#080a0f' }} />}>
              <NotFoundPage />
            </Suspense>
          }
        />
      </Routes>
    </BrowserRouter>
    </ErrorBoundary>
  );
}
