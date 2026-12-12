import { useState, useCallback, useEffect } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.jsx';
import Sidebar from './Sidebar.jsx';
import TopBar from './TopBar.jsx';
import CommandPalette from '../palette/CommandPalette.jsx';
import KeyboardShortcutsModal from '../palette/KeyboardShortcutsModal.jsx';
import ApiWakingUpBanner from '../common/ApiWakingUpBanner.jsx';
import './layout.css';

/**
 * Main app layout with sidebar and top bar.
 */
export default function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(() => (
    typeof window !== 'undefined' ? window.innerWidth > 768 : true
  ));
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  // Close mobile drawer automatically on route change at narrow viewports
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      setSidebarOpen(false);
    }
  }, [location.pathname]);

  // Global Ctrl/Cmd+K shortcut to toggle Command Palette
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === '?' && !['INPUT', 'TEXTAREA'].includes(e.target?.tagName) && !e.target?.isContentEditable) {
        e.preventDefault();
        setShortcutsOpen(prev => !prev);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        setPaletteOpen(prev => !prev);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarOpen(prev => !prev);
  }, []);

  const handleLogout = useCallback(async (redirectTo = '/') => {
    await logout();
    navigate(typeof redirectTo === 'string' ? redirectTo : '/');
  }, [logout, navigate]);

  const handleDemoCreateOwnGraph = useCallback(async () => {
    await logout();
    navigate('/signup');
  }, [logout, navigate]);

  const uidKey = user?.uid || 'anon';

  return (
    <div key={uidKey} className={`app-layout ${sidebarOpen ? '' : 'sidebar-collapsed'}`}>
      <ApiWakingUpBanner />
      {sidebarOpen && <div className="sidebar-mobile-backdrop" onClick={toggleSidebar} aria-hidden="true" />}
      <Sidebar isOpen={sidebarOpen} currentPath={location.pathname} />
      <div className="app-main">
        <TopBar
          user={user}
          onToggleSidebar={toggleSidebar}
          onLogout={handleLogout}
          onDemoSignup={handleDemoCreateOwnGraph}
          sidebarOpen={sidebarOpen}
        />
        <main className="app-content">
          <Outlet key={uidKey} />
        </main>
      </div>
      <CommandPalette key={`pal-${uidKey}`} isOpen={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <KeyboardShortcutsModal key={`keys-${uidKey}`} isOpen={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
