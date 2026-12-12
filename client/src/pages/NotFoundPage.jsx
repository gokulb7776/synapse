import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { BRAND } from '../brand.js';
import { LogoMark } from '../components/brand/Logo.jsx';
import { useDocumentHead } from '../hooks/useDocumentHead.js';
import { getOrCreateRequestId } from '../services/requestId.js';
import './notfound.css';

export default function NotFoundPage() {
  useDocumentHead({ title: `${BRAND.notFound.title} — ${BRAND.name}`, noindex: true });
  const requestId = useMemo(() => getOrCreateRequestId(), []);

  return (
    <main className="notfound-wrapper">
      <div className="notfound-container">
        <div className="notfound-logo">
          <LogoMark size={32} />
          <span className="notfound-brand">{BRAND.name}</span>
        </div>

        <div className="notfound-card">
          <div className="notfound-badge">404</div>
          <h1 className="notfound-title">{BRAND.notFound.title}</h1>
          <p className="notfound-desc">{BRAND.notFound.description}</p>
          <p className="notfound-request-id">Request ID: <code>{requestId}</code></p>
          <div className="notfound-actions">
            <Link to="/app" className="btn btn-primary notfound-btn">
              Open Notes
            </Link>
            <Link to="/" className="btn btn-secondary notfound-btn">
              {BRAND.notFound.backHome}
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
