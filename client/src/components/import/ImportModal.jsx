import { useState, useRef, useCallback, useEffect } from 'react';
import { importApi } from '../../services/api.js';
import './import.css';

/**
 * Import Modal component.
 * Supports drag-and-drop, individual file selection, and folder selection (webkitdirectory).
 * Displays upload progress and a detailed completion report.
 */
export default function ImportModal({ isOpen, onClose, onImportSuccess }) {
  const [dragOver, setDragOver] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [report, setReport] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');

  const fileInputRef = useRef(null);
  const folderInputRef = useRef(null);
  const modalRef = useRef(null);

  // Close on Escape
  useEffect(() => {
    function handleKeyDown(e) {
      if (!isOpen) return;
      if (e.key === 'Escape' && !uploading) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, uploading, onClose]);

  // Focus trap / initial focus
  useEffect(() => {
    if (isOpen) {
      setReport(null);
      setErrorMessage('');
      setSelectedFiles([]);
      setProgress(0);
      setUploading(false);
    }
  }, [isOpen]);

  const handleDragOver = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!uploading) setDragOver(true);
  }, [uploading]);

  const handleDragLeave = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
  }, []);

  const filterMdFiles = (fileList) => {
    const mdFiles = [];
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      if (file.name.toLowerCase().endsWith('.md')) {
        mdFiles.push(file);
      }
    }
    return mdFiles;
  };

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    if (uploading) return;

    if (e.dataTransfer && e.dataTransfer.files) {
      const mdFiles = filterMdFiles(e.dataTransfer.files);
      if (mdFiles.length === 0) {
        setErrorMessage('No .md markdown files found in the dropped items.');
        return;
      }
      setSelectedFiles(mdFiles);
      setErrorMessage('');
    }
  }, [uploading]);

  const handleFileChange = (e) => {
    if (e.target.files) {
      const mdFiles = filterMdFiles(e.target.files);
      if (mdFiles.length === 0) {
        setErrorMessage('No .md markdown files selected.');
        return;
      }
      setSelectedFiles(mdFiles);
      setErrorMessage('');
    }
  };

  const handleFolderChange = (e) => {
    if (e.target.files) {
      const mdFiles = filterMdFiles(e.target.files);
      if (mdFiles.length === 0) {
        setErrorMessage('No .md markdown files found in the selected folder.');
        return;
      }
      setSelectedFiles(mdFiles);
      setErrorMessage('');
    }
  };

  const handleStartImport = async () => {
    if (selectedFiles.length === 0) return;

    if (selectedFiles.length > 200) {
      setErrorMessage('Maximum 200 files allowed per import.');
      return;
    }

    setUploading(true);
    setProgress(10);
    setStatusMessage('Uploading files...');
    setErrorMessage('');

    try {
      const formData = new FormData();
      for (const file of selectedFiles) {
        formData.append('files', file, file.name);
      }

      setStatusMessage('Processing markdown and connecting links...');
      const res = await importApi.upload(formData, (pct) => {
        setProgress(Math.max(10, Math.min(90, pct)));
      });

      setProgress(100);
      setReport(res);
      setSelectedFiles([]);
      if (onImportSuccess) {
        onImportSuccess(res);
      }
    } catch (err) {
      console.error('Import failed:', err);
      setErrorMessage(err.message || 'Import failed. Please check your files and try again.');
    } finally {
      setUploading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="import-modal-overlay" onClick={uploading ? undefined : onClose} role="dialog" aria-modal="true" aria-labelledby="import-modal-title">
      <div
        className="import-modal-content"
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="import-modal-header">
          <h2 id="import-modal-title" className="import-modal-title">
            Import Markdown Notes
          </h2>
          <button
            className="import-modal-close"
            onClick={onClose}
            disabled={uploading}
            aria-label="Close import dialog"
          >
            ×
          </button>
        </div>

        <div className="import-modal-body">
          {errorMessage && (
            <div className="import-error-banner" role="alert">
              <span>{errorMessage}</span>
            </div>
          )}

          {!report ? (
            <>
              <div
                className={`import-dropzone ${dragOver ? 'import-dropzone--active' : ''} ${uploading ? 'import-dropzone--disabled' : ''}`}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                role="button"
                aria-label="Drag and drop markdown files here, or press Enter to browse files"
              >
                <div className="import-dropzone-icon">
                  <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="17 8 12 3 7 8"/>
                    <line x1="12" y1="3" x2="12" y2="15"/>
                  </svg>
                </div>
                <div className="import-dropzone-text">
                  <span className="import-dropzone-prompt">Drag & drop <code>.md</code> files here</span>
                  <span className="import-dropzone-sub">Accepts up to 200 markdown files (max 1 MB each, 10 MB total)</span>
                </div>

                <div className="import-pickers">
                  <button
                    type="button"
                    className="import-btn-browse"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                  >
                    Select Files
                  </button>
                  <button
                    type="button"
                    className="import-btn-browse import-btn-folder"
                    onClick={() => folderInputRef.current?.click()}
                    disabled={uploading}
                  >
                    Select Folder
                  </button>
                </div>

                {/* Hidden file inputs */}
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".md"
                  className="import-hidden-input"
                  onChange={handleFileChange}
                />
                <input
                  ref={folderInputRef}
                  type="file"
                  webkitdirectory=""
                  directory=""
                  className="import-hidden-input"
                  onChange={handleFolderChange}
                />
              </div>

              {selectedFiles.length > 0 && !uploading && (
                <div className="import-selection-summary">
                  <span className="import-selection-count">
                    ✓ {selectedFiles.length} markdown {selectedFiles.length === 1 ? 'file' : 'files'} selected (
                    {(selectedFiles.reduce((acc, f) => acc + f.size, 0) / 1024).toFixed(1)} KB)
                  </span>
                  <button
                    type="button"
                    className="import-clear-selection"
                    onClick={() => setSelectedFiles([])}
                  >
                    Clear
                  </button>
                </div>
              )}

              {uploading && (
                <div className="import-progress-container">
                  <div className="import-progress-bar-bg">
                    <div
                      className="import-progress-bar-fill"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <div className="import-progress-status">
                    <span>{statusMessage}</span>
                    <span>{progress}%</span>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Result Report View */
            <div className="import-report">
              <div className="import-report-summary">
                <div className="import-stat-card import-stat-success">
                  <span className="import-stat-number">{report.created}</span>
                  <span className="import-stat-label">Notes Created</span>
                </div>
                <div className="import-stat-card import-stat-stubs">
                  <span className="import-stat-number">{report.stubsCreated}</span>
                  <span className="import-stat-label">Stubs Created</span>
                </div>
                <div className="import-stat-card import-stat-skipped">
                  <span className="import-stat-number">{report.skipped?.length || 0}</span>
                  <span className="import-stat-label">Skipped</span>
                </div>
              </div>

              {report.skipped?.length > 0 && (
                <div className="import-skipped-section">
                  <h4 className="import-section-heading">Skipped Files ({report.skipped.length})</h4>
                  <ul className="import-skipped-list">
                    {report.skipped.map((s, idx) => (
                      <li key={idx} className="import-skipped-item">
                        <span className="import-skipped-title">{s.title || s.filename}</span>
                        <span className="import-skipped-reason">{s.reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {report.errors?.length > 0 && (
                <div className="import-errors-section">
                  <h4 className="import-section-heading">Errors ({report.errors.length})</h4>
                  <ul className="import-errors-list">
                    {report.errors.map((e, idx) => (
                      <li key={idx} className="import-error-item">
                        <span>{typeof e === 'string' ? e : `${e.filename}: ${e.error}`}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="import-modal-footer">
          {!report ? (
            <>
              <button
                type="button"
                className="import-footer-btn import-footer-cancel"
                onClick={onClose}
                disabled={uploading}
              >
                Cancel
              </button>
              <button
                type="button"
                className="import-footer-btn import-footer-submit"
                onClick={handleStartImport}
                disabled={selectedFiles.length === 0 || uploading}
              >
                {uploading ? 'Importing...' : `Import ${selectedFiles.length > 0 ? selectedFiles.length : ''} Notes`}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="import-footer-btn import-footer-submit"
              onClick={onClose}
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
