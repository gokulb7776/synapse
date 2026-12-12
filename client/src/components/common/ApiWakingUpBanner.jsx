import { useState, useEffect, useCallback, useRef } from 'react';
import { healthApi } from '../../services/api.js';
import './api-banner.css';

const INITIAL_BACKOFF_SEC = 5;
const MAX_BACKOFF_SEC = 25;

/**
 * "API is waking up" / Offline Banner.
 * - Deduplicates concurrent slow/503 signals (no toast/countdown spam).
 * - Uses non-overlapping capped backoff (5s -> 10s -> 15s -> 20s -> 25s).
 * - Automatically recovers and notifies active views (`api:recovered`) once reachable.
 */
export default function ApiWakingUpBanner() {
  const [isWaking, setIsWaking] = useState(false);
  const [isOffline, setIsOffline] = useState(
    () => typeof navigator !== 'undefined' && navigator.onLine === false
  );
  const [retryCountdown, setRetryCountdown] = useState(INITIAL_BACKOFF_SEC);
  const [isRetrying, setIsRetrying] = useState(false);

  const isWakingRef = useRef(false);
  const checkingRef = useRef(false);
  const backoffRef = useRef(INITIAL_BACKOFF_SEC);
  const tickTimerRef = useRef(null);

  const checkConnection = useCallback(async () => {
    if (checkingRef.current) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsOffline(true);
      return false;
    }

    checkingRef.current = true;
    setIsRetrying(true);
    try {
      const res = await healthApi.check();
      if (res && res.status === 'ok') {
        isWakingRef.current = false;
        setIsWaking(false);
        setIsOffline(false);
        backoffRef.current = INITIAL_BACKOFF_SEC;
        window.dispatchEvent(new CustomEvent('api:recovered'));
        return true;
      }
    } catch {
      // Keep waking state active
    } finally {
      checkingRef.current = false;
      setIsRetrying(false);
    }
    return false;
  }, []);

  const handleRetryNow = useCallback(async () => {
    clearTimeout(tickTimerRef.current);
    const ok = await checkConnection();
    if (!ok) {
      backoffRef.current = Math.min(MAX_BACKOFF_SEC, backoffRef.current + 5);
      setRetryCountdown(backoffRef.current);
    }
  }, [checkConnection]);

  useEffect(() => {
    function handleWaking(e) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsOffline(true);
      }
      if (!isWakingRef.current) {
        isWakingRef.current = true;
        backoffRef.current = INITIAL_BACKOFF_SEC;
        setIsWaking(true);
        setRetryCountdown(e.detail?.retryIn || INITIAL_BACKOFF_SEC);
      }
    }

    function handleActive() {
      const wasDown = isWakingRef.current;
      isWakingRef.current = false;
      setIsWaking(false);
      setIsOffline(false);
      backoffRef.current = INITIAL_BACKOFF_SEC;
      if (wasDown) {
        window.dispatchEvent(new CustomEvent('api:recovered'));
      }
    }

    function handleOffline() {
      setIsOffline(true);
      isWakingRef.current = true;
      setIsWaking(true);
    }

    function handleOnline() {
      setIsOffline(false);
      checkConnection();
    }

    window.addEventListener('api:slow-or-waking', handleWaking);
    window.addEventListener('api:active', handleActive);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('api:slow-or-waking', handleWaking);
      window.removeEventListener('api:active', handleActive);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [checkConnection]);

  // Non-overlapping 1s countdown loop with capped backoff
  useEffect(() => {
    if (!isWaking) {
      clearTimeout(tickTimerRef.current);
      return;
    }

    let cancelled = false;
    const scheduleNext = () => {
      tickTimerRef.current = setTimeout(async () => {
        if (cancelled) return;
        if (isOffline) {
          scheduleNext();
          return;
        }
        setRetryCountdown((prev) => {
          if (prev <= 1) {
            checkConnection().then((ok) => {
              if (!cancelled && !ok) {
                backoffRef.current = Math.min(MAX_BACKOFF_SEC, backoffRef.current + 5);
                setRetryCountdown(backoffRef.current);
              }
            });
            return backoffRef.current;
          }
          return prev - 1;
        });
        scheduleNext();
      }, 1000);
    };

    scheduleNext();
    return () => {
      cancelled = true;
      clearTimeout(tickTimerRef.current);
    };
  }, [isWaking, isOffline, checkConnection]);

  if (!isWaking) return null;

  return (
    <div className="api-banner" role="status" aria-live="polite">
      <div className="api-banner-content">
        <span className="api-banner-pulse" aria-hidden="true" />
        <span className="api-banner-text">
          {isOffline ? (
            <>
              <strong>You are offline</strong> — Waiting for network connection before retrying automatically.
            </>
          ) : (
            <>
              <strong>API is waking up</strong> — Server is starting up or temporarily unreachable. Retrying in {retryCountdown}s...
            </>
          )}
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
