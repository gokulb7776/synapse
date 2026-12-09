/**
 * Absolute backend API base URL.
 * Uses VITE_API_URL in production builds; falls back to localhost only in Vite dev mode.
 */
export const API_URL =
  import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:3001' : '');
