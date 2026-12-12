import React from 'react';
import { getOrCreateRequestId } from '../../services/requestId.js';
import './common.css';

/**
 * Standard React Error Boundary.
 * Catches rendering exceptions in child components and renders a recovery UI.
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, requestId: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error, requestId: getOrCreateRequestId() };
  }

  componentDidCatch(error, errorInfo) {
    console.error('[ErrorBoundary] Caught render error:', error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, requestId: null });
  };

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <main className="error-boundary-container" role="alert">
          <div className="error-boundary-card">
            <div className="error-boundary-icon" aria-hidden="true">
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <h1 className="error-boundary-title">Something went wrong</h1>
            <p className="error-boundary-desc">
              An unexpected error occurred while rendering this view.
            </p>
            {this.state.requestId && (
              <p className="error-boundary-request-id">
                Request ID: <code>{this.state.requestId}</code>
              </p>
            )}
            {this.state.error?.message && (
              <pre className="error-boundary-trace">
                {this.state.error.message}
              </pre>
            )}
            <div className="error-boundary-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={this.handleReset}
              >
                Try again
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={this.handleReload}
              >
                Reload
              </button>
              <a href="/" className="btn btn-primary">
                Back to home
              </a>
            </div>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
