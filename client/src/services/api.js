/**
 * API service — handles all HTTP requests to the backend.
 * - Attaches Firebase ID token to every request.
 * - Tracks and aborts in-flight requests on sign-out / UID switch.
 * - Refreshes Firebase token ONCE on 401 and retries; if still 401, redirects to /login cleanly.
 * - Retries 503 and timeouts with waking-up banner notifications.
 */
import { getIdToken } from './firebase.js';
import { API_URL } from '../config/apiBase.js';
import {
  registerRequestController,
  handleSessionExpiredRedirect,
} from './sessionManager.js';
import { setLastRequestId } from './requestId.js';

export { API_URL };

const MAX_RETRIES = 2;
const RETRY_DELAY = 2000;
const MAX_BACKOFF_DELAY = 5000;
const REQUEST_TIMEOUT_MS = 10000;
const SLOW_WARNING_MS = 3500;

function emitWaking(retryIn = 5) {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent('api:slow-or-waking', { detail: { retryIn } }));
  }
}

function emitActive() {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent('api:active'));
  }
}

function emitRecovered() {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent('api:recovered'));
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const externalSignal = options.signal;
  if (externalSignal?.aborted) {
    const abortErr = new Error('Request aborted');
    abortErr.name = 'AbortError';
    abortErr.isCanceled = true;
    throw abortErr;
  }

  const { controller, cleanup } = registerRequestController();
  let timedOut = false;
  let canceledByCaller = false;

  const onExternalAbort = () => {
    canceledByCaller = true;
    controller.abort('caller-abort');
  };
  if (externalSignal && typeof externalSignal.addEventListener === 'function') {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort('timeout');
  }, timeoutMs);

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (controller.__abortedBySession) {
      const abortErr = new Error('Request aborted due to session reset');
      abortErr.name = 'AbortError';
      abortErr.isSessionAbort = true;
      throw abortErr;
    }
    if (canceledByCaller) {
      const abortErr = new Error('Request aborted');
      abortErr.name = 'AbortError';
      abortErr.isCanceled = true;
      throw abortErr;
    }
    if (timedOut && err.name !== 'AbortError') {
      const timeoutErr = new Error('Request timed out');
      timeoutErr.name = 'AbortError';
      throw timeoutErr;
    }
    throw err;
  } finally {
    if (externalSignal && typeof externalSignal.removeEventListener === 'function') {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
    clearTimeout(timeoutId);
    cleanup();
  }
}

/**
 * Core HTTP request helper (dependency-injectable for unit tests).
 */
export async function executeApiRequest(path, options = {}, deps = {}) {
  const fetchFn = deps.fetchWithTimeout || fetchWithTimeout;
  const getTokenFn = deps.getIdToken || getIdToken;
  const onAuthExpiredFn = deps.onAuthExpired || handleSessionExpiredRedirect;
  const baseUrl = deps.apiUrl !== undefined ? deps.apiUrl : API_URL;
  const maxRetries = typeof options.maxRetries === 'number' ? options.maxRetries : MAX_RETRIES;
  const computeBackoffMs = deps.backoffDelayFn || ((attempt) => Math.min(MAX_BACKOFF_DELAY, RETRY_DELAY * (attempt + 1)));

  let token = await getTokenFn(false);
  if (!token) {
    throw new Error('Not authenticated');
  }

  let authRetried = false;
  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const config = {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...options.headers,
      },
    };

    const slowTimer = setTimeout(() => emitWaking(5), SLOW_WARNING_MS);

    try {
      const res = await fetchFn(`${baseUrl}${path}`, config);
      clearTimeout(slowTimer);
      const headerReqId = typeof res.headers?.get === 'function' ? res.headers.get('x-request-id') : null;
      if (headerReqId) setLastRequestId(headerReqId);

      if (res.status === 401) {
        if (!authRetried) {
          authRetried = true;
          const refreshedToken = await getTokenFn(true).catch(() => null);
          if (refreshedToken) {
            token = refreshedToken;
            // Retry immediately without counting against cold-start retries
            attempt--;
            continue;
          }
        }
        await onAuthExpiredFn();
        const expiredErr = new Error('Session expired. Please log in again.');
        expiredErr.status = 401;
        throw expiredErr;
      }

      if (res.status === 503) {
        const body = await res.json().catch(() => ({}));
        const backoffMs = computeBackoffMs(attempt);
        const delaySec = Math.round(backoffMs / 1000);
        const isCapacity = body.error === 'capacity_reached';
        if (!isCapacity) emitWaking(delaySec);
        lastError = new Error(
          isCapacity
            ? 'Capacity limit reached on the free tier. Writes are temporarily paused while existing notes remain readable.'
            : 'Service unavailable — server or database is waking up'
        );
        lastError.status = 503;
        lastError.code = body.error;
        lastError.isRetryable = !isCapacity;
        if (!isCapacity && attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, backoffMs));
          continue;
        }
        throw lastError;
      }

      emitActive();

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (body.requestId) setLastRequestId(body.requestId);
        let message = body.error || `Request failed: ${res.status}`;
        if (body.details && typeof body.details === 'object') {
          const fieldMsgs = Object.values(body.details).flat().filter((m) => typeof m === 'string' && m.length > 0);
          if (fieldMsgs.length > 0 && message === 'Validation error') {
            message = fieldMsgs[0];
          }
        }
        const err = new Error(message);
        err.status = res.status;
        err.code = body.code;
        err.details = body.details;
        if (body.currentNote) err.currentNote = body.currentNote;
        throw err;
      }

      if (res.status === 204) return null;
      return res.json();
    } catch (err) {
      clearTimeout(slowTimer);
      if (err.isSessionAbort || err.isCanceled) {
        throw err;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const offlineErr = new Error('You appear to be offline. Changes are kept locally — retry when reconnected.');
        offlineErr.isOffline = true;
        throw offlineErr;
      }
      const isTimeoutOrNetwork = err.name === 'AbortError' || err.name === 'TypeError';
      if (isTimeoutOrNetwork) {
        err.isRetryable = true;
        const backoffMs = computeBackoffMs(attempt);
        const delaySec = Math.round(backoffMs / 1000);
        emitWaking(delaySec);
        lastError = err;
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, backoffMs));
          continue;
        }
      }
      throw err;
    }
  }
  throw lastError;
}

function request(path, options = {}) {
  return executeApiRequest(path, options);
}

// ─── Notes API ──────────────────────────────────────────────────

export const notesApi = {
  list(params = {}) {
    const query = new URLSearchParams(params).toString();
    return request(`/notes${query ? `?${query}` : ''}`);
  },

  get(id, requestOptions = {}) {
    return request(`/notes/${id}`, requestOptions);
  },

  create(data) {
    return request('/notes', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  update(id, data) {
    return request(`/notes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  delete(id) {
    return request(`/notes/${id}`, { method: 'DELETE' });
  },

  backlinks(id, requestOptions = {}) {
    return request(`/notes/${id}/backlinks`, requestOptions);
  },
};

// ─── Graph API ──────────────────────────────────────────────────

export const graphApi = {
  get(params = {}, requestOptions = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([_, v]) => v !== undefined && v !== null && v !== '')
    );
    const query = new URLSearchParams(cleanParams).toString();
    return request(`/graph${query ? `?${query}` : ''}`, requestOptions);
  },
};

// ─── Tags API ───────────────────────────────────────────────────

export const tagsApi = {
  list() {
    return request('/tags');
  },
};

// ─── Path API ───────────────────────────────────────────────────

export const pathApi = {
  find(from, to) {
    const params = new URLSearchParams({ from, to }).toString();
    return request(`/path?${params}`);
  },
};

// ─── Search API ─────────────────────────────────────────────────

export const searchApi = {
  query(q, limit = 20, requestOptions = {}) {
    const params = new URLSearchParams({ q, limit: String(limit) }).toString();
    return request(`/search?${params}`, { maxRetries: 0, ...requestOptions });
  },
};

// ─── Insights API ───────────────────────────────────────────────

export const insightsApi = {
  get(requestOptions = {}) {
    return request('/insights', requestOptions);
  },
  recompute() {
    return request('/insights/recompute', { method: 'POST' });
  },
};

// ─── Account API ────────────────────────────────────────────────

export const accountApi = {
  delete() {
    return request('/account', { method: 'DELETE' });
  },
};

// ─── Health API ─────────────────────────────────────────────────

export const healthApi = {
  async check() {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { status: 'offline', db: false };
    }
    try {
      const res = await fetchWithTimeout(`${API_URL}/health/db`, {}, 8000);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.status === 'ok') {
        emitActive();
        emitRecovered();
        return data;
      }
      return { status: data.status || 'degraded', db: false };
    } catch {
      return { status: 'unreachable', db: false };
    }
  },
};

// ─── Import API ─────────────────────────────────────────────────

export const importApi = {
  async upload(formData, onProgress) {
    let token = await getIdToken(false);
    if (!token) throw new Error('Not authenticated');

    const sendOnce = (bearerToken) =>
      new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `${API_URL}/import`);
        xhr.timeout = 60000;
        xhr.setRequestHeader('Authorization', `Bearer ${bearerToken}`);

        if (xhr.upload && onProgress) {
          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable) {
              const percent = Math.round((event.loaded / event.total) * 100);
              onProgress(percent);
            }
          };
        }

        xhr.onload = () => {
          let json = {};
          try {
            json = JSON.parse(xhr.responseText);
          } catch {}
          if (xhr.status >= 200 && xhr.status < 300) {
            emitActive();
            resolve(json);
          } else {
            const isCapacity = xhr.status === 503 && json.error === 'capacity_reached';
            if (xhr.status === 503 && !isCapacity) emitWaking(10);
            const message = isCapacity
              ? 'Capacity limit reached on the free tier. Writes are temporarily paused while existing notes remain readable.'
              : (json.error || `Import failed with status ${xhr.status}`);
            const err = new Error(message);
            err.status = xhr.status;
            err.code = json.code || json.error;
            err.details = json;
            reject(err);
          }
        };

        xhr.ontimeout = () => {
          emitWaking(10);
          reject(new Error('Import request timed out while waiting for server'));
        };

        xhr.onerror = () => {
          emitWaking(10);
          reject(new Error('Network error during import upload'));
        };

        xhr.send(formData);
      });

    try {
      return await sendOnce(token);
    } catch (err) {
      if (err.status === 401) {
        const refreshed = await getIdToken(true).catch(() => null);
        if (refreshed) {
          try {
            return await sendOnce(refreshed);
          } catch (retryErr) {
            if (retryErr.status === 401) {
              await handleSessionExpiredRedirect();
            }
            throw retryErr;
          }
        }
        await handleSessionExpiredRedirect();
      }
      throw err;
    }
  },
};

// ─── Export API ─────────────────────────────────────────────────

export const exportApi = {
  async download() {
    let token = await getIdToken(false);
    if (!token) throw new Error('Not authenticated');

    let res;
    let authRetried = false;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        res = await fetchWithTimeout(`${API_URL}/export`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          if (!authRetried) {
            authRetried = true;
            const refreshed = await getIdToken(true).catch(() => null);
            if (refreshed) {
              token = refreshed;
              attempt--;
              continue;
            }
          }
          await handleSessionExpiredRedirect();
          throw new Error('Session expired. Please log in again.');
        }
        if (res.status === 503) {
          emitWaking(Math.round((RETRY_DELAY * (attempt + 1)) / 1000));
          if (attempt < MAX_RETRIES) {
            await new Promise((r) => setTimeout(r, RETRY_DELAY * (attempt + 1)));
            continue;
          }
        }
        break;
      } catch (err) {
        if (err.isSessionAbort) throw err;
        if ((err.name === 'AbortError' || err.name === 'TypeError') && attempt < MAX_RETRIES) {
          emitWaking(Math.round((RETRY_DELAY * (attempt + 1)) / 1000));
          await new Promise((r) => setTimeout(r, RETRY_DELAY * (attempt + 1)));
          continue;
        }
        throw err;
      }
    }

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Export failed: ${res.status}`);
    }

    emitActive();
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'synapse-export.zip';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },
};
