import { useAuth } from '../../hooks/useAuth.jsx';
import { Navigate } from 'react-router-dom';

/**
 * Route guard: redirects to /login if not authenticated.
 */
export default function AuthGuard({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="auth-loading">
        <div className="spinner" />
        <p>Loading...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return children;
}
