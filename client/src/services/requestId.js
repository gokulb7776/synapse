/**
 * Tracks the latest backend X-Request-Id (or body.requestId) observed by the API client,
 * and provides a safe client reference fallback for offline/render error boundaries & 404 views.
 */
let lastServerRequestId = null;

export function setLastRequestId(id) {
  if (typeof id === 'string' && id.trim()) {
    lastServerRequestId = id.trim();
  }
}

export function getLastRequestId() {
  return lastServerRequestId;
}

export function getOrCreateRequestId() {
  if (lastServerRequestId) {
    return lastServerRequestId;
  }
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ref-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `ref-${Math.random().toString(36).slice(2, 10)}`;
}
