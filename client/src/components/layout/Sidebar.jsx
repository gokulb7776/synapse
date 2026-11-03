import { Link } from 'react-router-dom';
import './layout.css';

/**
 * Sidebar with navigation and notes list placeholder.
 */
export default function Sidebar({ isOpen, currentPath }) {
  const navItems = [
    { path: '/app', label: 'Notes', icon: NotesIcon },
    { path: '/app/graph', label: 'Graph', icon: GraphIcon },
  ];

  return (
    <aside className={`sidebar ${isOpen ? 'sidebar--open' : 'sidebar--closed'}`}>
      <div className="sidebar-logo">
        <Link to="/app" className="sidebar-logo-link">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
            <g transform="rotate(-30 12 12)">
              <circle cx="7.3" cy="3.2" r="1.45"/>
              <rect x="5.5" y="4.7" width="3.6" height="14.6" rx="1.8"/>
              <rect x="14.9" y="4.7" width="3.6" height="14.6" rx="1.8"/>
              <circle cx="16.7" cy="20.8" r="1.45"/>
            </g>
          </svg>
          {isOpen && <span>KG Explorer</span>}
        </Link>
      </div>

      <nav className="sidebar-nav" aria-label="App navigation">
        {navItems.map(({ path, label, icon: Icon }) => (
          <Link
            key={path}
            to={path}
            className={`sidebar-link ${currentPath === path ? 'sidebar-link--active' : ''}`}
          >
            <Icon />
            {isOpen && <span>{label}</span>}
          </Link>
        ))}
      </nav>
    </aside>
  );
}

function NotesIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
      <polyline points="14 2 14 8 20 8"/>
      <line x1="16" y1="13" x2="8" y2="13"/>
      <line x1="16" y1="17" x2="8" y2="17"/>
      <polyline points="10 9 9 9 8 9"/>
    </svg>
  );
}

function GraphIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="6" cy="6" r="3"/>
      <circle cx="18" cy="6" r="3"/>
      <circle cx="6" cy="18" r="3"/>
      <circle cx="18" cy="18" r="3"/>
      <line x1="8.5" y1="7.5" x2="15.5" y2="16.5"/>
      <line x1="15.5" y1="7.5" x2="8.5" y2="16.5"/>
    </svg>
  );
}
