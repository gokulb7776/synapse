/**
 * API service — handles all HTTP requests to the backend.
 * Attaches Firebase ID token to every request.
 * Includes retry/backoff for cold starts.
 */
import { getIdToken } from './firebase.js';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';
const MAX_RETRIES = 3;
const RETRY_DELAY = 2000;

async function request(path, options = {}) {
  const token = await getIdToken();
  if (!token) {
    throw new Error('Not authenticated');
  }

  const config = {
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
    ...options,
  };

  let lastError;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const res = await fetch(`${API_URL}${path}`, config);

      if (res.status === 503) {
        // Server/DB waking up — retry
        lastError = new Error('Service unavailable — server is waking up');
        lastError.status = 503;
        lastError.isRetryable = true;
        if (attempt < MAX_RETRIES) {
          await new Promise(r => setTimeout(r, RETRY_DELAY * (attempt + 1)));
          continue;
        }
        throw lastError;
      }

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        const err = new Error(body.error || `Request failed: ${res.status}`);
        err.status = res.status;
        err.details = body.details;
        throw err;
      }

      if (res.status === 204) return null;
      return res.json();
    } catch (err) {
      if (err.isRetryable && attempt < MAX_RETRIES) continue;
      if (err.name === 'TypeError' && attempt < MAX_RETRIES) {
        // Network error — could be cold start
        lastError = err;
        await new Promise(r => setTimeout(r, RETRY_DELAY * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

// ─── Notes API ──────────────────────────────────────────────────

export const notesApi = {
  list(params = {}) {
    const query = new URLSearchParams(params).toString();
    return request(`/notes${query ? `?${query}` : ''}`);
  },

  get(id) {
    return request(`/notes/${id}`);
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

  backlinks(id) {
    return request(`/notes/${id}/backlinks`);
  },
};

// ─── Graph API ──────────────────────────────────────────────────

export const graphApi = {
  get(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([_, v]) => v !== undefined && v !== null && v !== '')
    );
    const query = new URLSearchParams(cleanParams).toString();
    return request(`/graph${query ? `?${query}` : ''}`);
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
  query(q, limit = 20) {
    const params = new URLSearchParams({ q, limit: String(limit) }).toString();
    return request(`/search?${params}`);
  },
};

// ─── Insights API ───────────────────────────────────────────────

export const insightsApi = {
  get() {
    return request('/insights');
  },
  recompute() {
    return request('/insights/recompute', { method: 'POST' });
  },
};

// ─── Health API ─────────────────────────────────────────────────

export const healthApi = {
  async check() {
    try {
      const res = await fetch(`${API_URL}/health`);
      return res.json();
    } catch {
      return { status: 'unreachable' };
    }
  },
};

// ─── Import API ─────────────────────────────────────────────────

export const importApi = {
  async upload(formData, onProgress) {
    const token = await getIdToken();
    if (!token) throw new Error('Not authenticated');

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_URL}/import`);
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);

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
          resolve(json);
        } else {
          const err = new Error(json.error || `Import failed with status ${xhr.status}`);
          err.status = xhr.status;
          err.code = json.code;
          err.details = json;
          reject(err);
        }
      };

      xhr.onerror = () => {
        reject(new Error('Network error during import upload'));
      };

      xhr.send(formData);
    });
  },
};

// ─── Export API ─────────────────────────────────────────────────

export const exportApi = {
  async download() {
    const token = await getIdToken();
    if (!token) throw new Error('Not authenticated');

    const res = await fetch(`${API_URL}/export`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Export failed: ${res.status}`);
    }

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
