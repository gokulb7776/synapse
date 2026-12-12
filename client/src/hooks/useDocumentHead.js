import { useEffect } from 'react';

/**
 * Updates document.title and manages the robots meta tag per route.
 * Sets `noindex, nofollow` on private app, auth, and 404 routes,
 * and removes it on public indexable routes like the landing page.
 */
export function useDocumentHead({ title, noindex = false }) {
  useEffect(() => {
    if (title) {
      document.title = title;
    }

    let meta = document.querySelector('meta[name="robots"]');
    if (noindex) {
      if (!meta) {
        meta = document.createElement('meta');
        meta.setAttribute('name', 'robots');
        document.head.appendChild(meta);
      }
      meta.setAttribute('content', 'noindex, nofollow');
    } else if (meta) {
      meta.remove();
    }
  }, [title, noindex]);
}
