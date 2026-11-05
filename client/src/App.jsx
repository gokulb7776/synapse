import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './hooks/useAuth.jsx';
import { GraphProvider } from './context/GraphContext.jsx';
import AuthGuard from './components/auth/AuthGuard.jsx';
import LoginPage from './components/auth/LoginPage.jsx';
import SignupPage from './components/auth/SignupPage.jsx';
import AppLayout from './components/layout/AppLayout.jsx';
import LandingPage from './pages/LandingPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import GraphPage from './pages/GraphPage.jsx';

const BrandPage = import.meta.env.DEV ? lazy(() => import('./pages/BrandPage.jsx')) : null;

export default function App() {
  return (
    <AuthProvider>
      <GraphProvider>
        <BrowserRouter>
        <Routes>
          {/* Public routes */}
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
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />

          {/* Protected routes */}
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
          </Route>

          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </GraphProvider>
  </AuthProvider>
  );
}
