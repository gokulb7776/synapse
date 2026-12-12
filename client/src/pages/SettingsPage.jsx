import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BRAND } from '../brand.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { useDocumentHead } from '../hooks/useDocumentHead.js';
import { accountApi, exportApi } from '../services/api.js';
import { performAccountDeletion } from '../services/sessionManager.js';
import './SettingsPage.css';

/**
 * Account settings page: backup reminder (Export) and permanent account deletion.
 */
export default function SettingsPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState(null);
  const [exportError, setExportError] = useState(null);

  useDocumentHead({ title: `Settings — ${BRAND.name}`, noindex: true });

  const isDemo = Boolean(
    user?.isDemo ||
    user?.uid === 'demo-user-synapse' ||
    user?.email === 'demo@synapse.local' ||
    (typeof window !== 'undefined' && localStorage.getItem('synapse_demo_active') === 'true')
  );

  const handleExport = async () => {
    setExportError(null);
    setExporting(true);
    try {
      await exportApi.download();
    } catch (err) {
      setExportError(err?.message || 'Failed to export notes');
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteAccount = async (e) => {
    e.preventDefault();
    if (isDemo || confirmText !== 'DELETE' || deleting) return;

    setError(null);
    setDeleting(true);
    try {
      await performAccountDeletion({
        deleteAccount: () => accountApi.delete(),
        logout,
        navigate,
      });
    } catch (err) {
      const msg =
        err?.message === 'Internal server error'
          ? 'Account deletion failed before completion. Your session is still active — please try again.'
          : (err?.message || 'Failed to delete account');
      setError(msg);
      setDeleting(false);
    }
  };

  return (
    <div className="settings-page">
      <div className="settings-container">
        <header className="settings-header">
          <h1>Account Settings</h1>
          <p className="settings-subtitle">
            Manage your account backup and permanent data deletion.
          </p>
        </header>

        <section className="settings-card">
          <h2>Signed-in Account</h2>
          <div className="settings-account-row">
            <span className="settings-label">Email</span>
            <span className="settings-value">{user?.email || (isDemo ? 'demo@synapse.local' : 'Unknown')}</span>
          </div>
          <div className="settings-account-row">
            <span className="settings-label">Account type</span>
            <span className="settings-value">{isDemo ? 'Read-only Demo' : 'Standard account'}</span>
          </div>
        </section>

        <section className="settings-card">
          <h2>Back up your notes first</h2>
          <p className="settings-description">
            Before deleting your account, remember that <strong>Export</strong> downloads all of your notes
            with <code>[[wiki links]]</code> and <code>#tags</code> intact as a <code>.zip</code> archive of Markdown files.
          </p>
          {exportError && (
            <div className="settings-alert settings-alert--error" role="alert">
              {exportError}
            </div>
          )}
          <div className="settings-actions">
            <button
              type="button"
              className="btn-settings-secondary"
              onClick={handleExport}
              disabled={exporting}
            >
              {exporting ? 'Preparing archive...' : 'Export notes (.zip)'}
            </button>
          </div>
        </section>

        <section className="settings-card settings-card--danger">
          <h2>Delete Account</h2>
          <p className="settings-description">
            Permanently deletes your account, all notes, stub targets, tags, graph edges, and Firebase login credentials.
            This action cannot be undone.
          </p>

          {isDemo ? (
            <div className="settings-alert settings-alert--info" role="status">
              The shared Demo (read-only) account cannot be deleted.
            </div>
          ) : (
            <form onSubmit={handleDeleteAccount} className="settings-delete-form">
              {error && (
                <div className="settings-alert settings-alert--error" role="alert">
                  {error}
                </div>
              )}

              <label htmlFor="delete-confirm-input" className="settings-confirm-label">
                Type <strong>DELETE</strong> to confirm permanent account deletion:
              </label>
              <input
                id="delete-confirm-input"
                type="text"
                className="settings-confirm-input"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="Type DELETE"
                autoComplete="off"
                spellCheck={false}
                disabled={deleting}
              />

              <div className="settings-actions">
                <button
                  type="submit"
                  className="btn-settings-danger"
                  disabled={confirmText !== 'DELETE' || deleting}
                >
                  {deleting ? 'Deleting account...' : 'Delete my account'}
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
