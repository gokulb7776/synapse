/**
 * Centralized Session Hygiene Manager.
 * - Tracks and aborts all in-flight API requests on logout or UID change.
 * - Clears all app-owned localStorage/sessionStorage keys (`synapse_*`).
 * - Notifies subscribed UI stores/hooks/contexts to reset in-memory state.
 * - Coordinates single non-looping redirect to /login on unrecoverable 401.
 */

const APP_STORAGE_PREFIX = 'synapse_';
const activeControllers = new Set();
const resetListeners = new Set();

let logoutHandler = null;
let redirectInFlight = false;
let unsavedChecker = null;
let suppressNextUnsavedPrompt = false;

export function setUnsavedChecker(checkerFn) {
  unsavedChecker = typeof checkerFn === 'function' ? checkerFn : null;
  return () => {
    if (unsavedChecker === checkerFn) {
      unsavedChecker = null;
    }
  };
}

export function bypassNextUnsavedPrompt() {
  suppressNextUnsavedPrompt = true;
}

export function hasUnsavedChanges() {
  try {
    return typeof unsavedChecker === 'function' ? Boolean(unsavedChecker()) : false;
  } catch {
    return false;
  }
}

export function confirmLeaveIfUnsaved(message = 'You have unsaved changes. Leave this note without saving?') {
  if (suppressNextUnsavedPrompt) {
    suppressNextUnsavedPrompt = false;
    return true;
  }
  if (!hasUnsavedChanges()) return true;
  if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
    return window.confirm(message);
  }
  return true;
}

/**
 * Register a new AbortController for an in-flight HTTP request.
 */
export function registerRequestController() {
  const controller = new AbortController();
  activeControllers.add(controller);
  return {
    controller,
    cleanup: () => activeControllers.delete(controller),
  };
}

/**
 * Abort every currently active in-flight request immediately.
 */
export function abortAllInFlightRequests() {
  for (const controller of activeControllers) {
    try {
      controller.__abortedBySession = true;
      controller.abort('session-reset');
    } catch {}
  }
  activeControllers.clear();
}

/**
 * Return current active request count (useful in tests).
 */
export function getActiveRequestCount() {
  return activeControllers.size;
}

/**
 * Remove all app-owned keys (`synapse_*`) from localStorage and sessionStorage.
 */
export function clearAppStorage() {
  if (typeof window === 'undefined') return;
  for (const storageName of ['localStorage', 'sessionStorage']) {
    try {
      const store = window[storageName];
      if (!store) continue;
      const toRemove = [];
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (key && key.startsWith(APP_STORAGE_PREFIX)) {
          toRemove.push(key);
        }
      }
      for (const key of toRemove) {
        store.removeItem(key);
      }
    } catch {}
  }
}

/**
 * Subscribe to session reset notifications (for caches, contexts, hooks).
 * @param {() => void} listener
 * @returns {() => void} unsubscribe
 */
export function subscribeSessionReset(listener) {
  resetListeners.add(listener);
  return () => resetListeners.delete(listener);
}

/**
 * Register the active auth sign-out callback so 401 expiration can also clear Firebase session.
 */
export function setSessionLogoutHandler(fn) {
  logoutHandler = fn;
}

/**
 * Clear ALL in-memory and persisted client state and abort all in-flight requests.
 */
export function resetSessionState() {
  abortAllInFlightRequests();
  clearAppStorage();

  for (const listener of resetListeners) {
    try {
      listener();
    } catch {}
  }

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent('synapse:session-reset'));
    } catch {}
  }
}

/**
 * Handle unrecoverable 401 (after token refresh retry failed):
 * clears session, signs out Firebase if needed, and navigates once to /login?reason=expired.
 * Never triggers a redirect loop if already on /login or /signup.
 */
export async function handleSessionExpiredRedirect() {
  if (typeof window === 'undefined') return;

  const currentPath = window.location?.pathname || '';
  if (currentPath === '/login' || currentPath === '/signup' || redirectInFlight) {
    resetSessionState();
    return;
  }

  redirectInFlight = true;
  try {
    resetSessionState();
    if (typeof logoutHandler === 'function') {
      await Promise.resolve(logoutHandler()).catch(() => {});
    }
    if (typeof window.location?.assign === 'function') {
      window.location.assign('/login?reason=expired');
    }
  } finally {
    // Allow future redirects only after navigation cycle settles
    setTimeout(() => {
      redirectInFlight = false;
    }, 1000);
  }
}

export function resetRedirectGuardForTest() {
  redirectInFlight = false;
}

/**
 * Execute account deletion in a safe, retryable order:
 * only reset session state, sign out, and redirect AFTER the backend succeeds.
 */
export async function performAccountDeletion({ deleteAccount, logout, navigate }) {
  await deleteAccount();
  resetSessionState();
  try {
    await logout();
  } catch {
    // Session may already be invalidated after Firebase user deletion
  }
  navigate('/', { replace: true });
}
