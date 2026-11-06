import { useState, useEffect, useCallback, useRef } from 'react';
import { healthApi } from '../../services/api.js';
import './api-banner.css';

/**
 * "API is waking up" Banner.
 * Displays when the initial API call takes > 3.5 seconds or fails with cold-start errors (Render 503/cold start).
 * Provides countdown, retry with backoff, and dismisses when connection recovers.
 */
export default function ApiWakingUpBanner() {
  const [isWaking, setIsWaking] = useState(false);
  const [retryCountdown, setRetryCountdown] = useState(10);
  const [isRetrying, setIsRetrying] = useState(false);
  const backoffRef = useRef(10);
  const timerRef = useRef(null);

  const checkConnection = useCallback(async () => {
    setIsRetrying(true);
    try {
      const res = await healthApi.check();
      if (res && res.status === 'ok') {
        setIsWaking(false);
        backoffRef.current = 10;
        return true;
      }
    } catch {}
    setIsRetrying(false);
    return false;
  }, []);

  const handleRetryNow = useCallback(async () => {
    clearInterval(timerRef.current);
    const ok = await checkConnection();
    if (!ok) {
      // Increase backoff up to 25s
      backoffRef.current = Math.min(25, backoffRef.current + 5);
      setRetryCountdown(backoffRef.current);
    }
  }, [checkConnection]);

  useEffect(() => {
    function handleWaking(e) {
      setIsWaking(true);
      if (e.detail?.retryIn) {
        setRetryCountdown(e.detail.retryIn);
      }
    }

    function handleActive() {
      setIsWaking(false);
      backoffRef.current = 10;
    }

    window.addEventListener('api:slow-or-waking', handleWaking);
    window.addEventListener('api:active', handleActive);

    return () => {
      window.removeEventListener('api:slow-or-waking', handleWaking);
      window.removeEventListener('api:active', handleActive);
    };
  }, []);

  // Countdown timer while waking
  useEffect(() => {
    if (!isWaking) {
      clearInterval(timerRef.current);
      return;
    }

    timerRef.current = setInterval(() => {
      setRetryCountdown((prev) => {
        if (prev <= 1) {
          checkConnection().then((ok) => {
            if (!ok) {
              backoffRef.current = Math.min(25, backoffRef.current + 5);
              setRetryCountdown(backoffRef.current);
            }
          });
          return backoffRef.current;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timerRef.current);
  }, [isWaking, checkConnection]);

  if (!isWaking) return null;

  return (
    <div className="api-banner" role="status" aria-live="polite">
      <div className="api-banner-content">
        <span className="api-banner-pulse" aria-hidden="true" />
        <span className="api-banner-text">
          <strong>API is waking up</strong> — Free tier server is starting up (this may take up to 30 seconds). Retrying in {retryCountdown}s...
        </span>
      </div>
      <button
        type="button"
        className="api-banner-retry-btn"
        onClick={handleRetryNow}
        disabled={isRetrying}
      >
        {isRetrying ? 'Checking...' : 'Retry now'}
      </button>
    </div>
  );
}
