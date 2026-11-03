import { useState, useCallback } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.jsx';
import Sidebar from './Sidebar.jsx';
import TopBar from './TopBar.jsx';
import './layout.css';

/**
 * Main app layout with sidebar and top bar.
 */
export default function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const toggleSidebar = useCallback(() => {
    setSidebarOpen(prev => !prev);
  }, []);

  const handleLogout = useCallback(async () => {
    await logout();
    navigate('/');
  }, [logout, navigate]);

  return (
    <div className={`app-layout ${sidebarOpen ? '' : 'sidebar-collapsed'}`}>
      <Sidebar isOpen={sidebarOpen} currentPath={location.pathname} />
      <div className="app-main">
        <TopBar
          user={user}
          onToggleSidebar={toggleSidebar}
          onLogout={handleLogout}
          sidebarOpen={sidebarOpen}
        />
        <div className="app-content">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
