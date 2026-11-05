import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { AuthProvider } from '../../hooks/useAuth.jsx';
import { GraphProvider } from '../../context/GraphContext.jsx';

/**
 * Lazy Auth & Graph Context Layout.
 * Isolates Firebase SDK and Graph state to authenticated and auth-entry routes,
 * ensuring the landing page remains 100% free of Firebase and heavy app dependencies.
 */
export default function AuthLayout() {
  return (
    <AuthProvider>
      <GraphProvider>
        <Suspense fallback={<div style={{ minHeight: '100vh', background: '#000000' }} />}>
          <Outlet />
        </Suspense>
      </GraphProvider>
    </AuthProvider>
  );
}
