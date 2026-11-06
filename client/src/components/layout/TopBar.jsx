import SearchBar from '../search/SearchBar.jsx';
import './layout.css';

/**
 * Top bar with sidebar toggle, user info, and actions.
 */
export default function TopBar({ user, onToggleSidebar, onLogout, sidebarOpen }) {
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
        <div className="topbar-user">
          <span className="topbar-email">{user?.email}</span>
          <button className="topbar-logout" onClick={onLogout}>
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}
