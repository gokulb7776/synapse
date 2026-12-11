import { Link } from 'react-router-dom';
import SearchBar from '../search/SearchBar.jsx';
import './layout.css';

/**
 * Top bar with sidebar toggle, user info, demo badge, and actions.
 */
export default function TopBar({ user, onToggleSidebar, onLogout, onDemoSignup, sidebarOpen }) {
  const isDemo = Boolean(
    user?.isDemo ||
    user?.uid === 'demo-user-synapse' ||
    user?.email === 'demo@synapse.local' ||
    (typeof window !== 'undefined' && localStorage.getItem('synapse_demo_active') === 'true')
  );

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          className="topbar-toggle"
          onClick={onToggleSidebar}
          aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <line x1="3" y1="6" x2="21" y2="6"/>
            <line x1="3" y1="12" x2="21" y2="12"/>
            <line x1="3" y1="18" x2="21" y2="18"/>
          </svg>
        </button>
      </div>

      <div className="topbar-center">
        <SearchBar />
      </div>

      <div className="topbar-right">
        {isDemo && (
          <div className="topbar-demo-badge" role="status">
            <span className="demo-pill">Demo (read-only)</span>
            <Link
              to="/signup"
              onClick={(e) => {
                if (onDemoSignup) {
                  e.preventDefault();
                  onDemoSignup();
                } else {
                  onLogout();
                }
              }}
              className="demo-create-link"
            >
              Create your own graph
            </Link>
          </div>
        )}
        <div className="topbar-user">
          <span className="topbar-email">{user?.email || (isDemo ? 'demo@synapse.local' : '')}</span>
          <button className="topbar-logout" onClick={onLogout}>
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}
