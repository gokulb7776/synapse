import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const siteUrl = (env.VITE_SITE_URL || process.env.VITE_SITE_URL || '').trim().replace(/\/+$/, '');

  const siteMetaPlugin = {
    name: 'site-meta-plugin',
    transformIndexHtml(html) {
      if (!siteUrl) {
        return html.replace('<!-- SITE_CANONICAL_AND_URL_TAGS -->\n', '');
      }

      const tags = [
        `    <link rel="canonical" href="${siteUrl}/" />`,
        `    <meta property="og:url" content="${siteUrl}/" />`,
        `    <meta name="twitter:url" content="${siteUrl}/" />`,
      ].join('\n');

      return html
        .replace('<!-- SITE_CANONICAL_AND_URL_TAGS -->', tags)
        .replace(/content="\/og-image\.png"/g, `content="${siteUrl}/og-image.png"`);
    },
    generateBundle() {
      if (siteUrl) {
        this.emitFile({
          type: 'asset',
          fileName: 'robots.txt',
          source: [
            'User-agent: *',
            'Allow: /',
            'Disallow: /app/',
            'Disallow: /login',
            'Disallow: /signup',
            '',
            `Sitemap: ${siteUrl}/sitemap.xml`,
            '',
          ].join('\n'),
        });
        this.emitFile({
          type: 'asset',
          fileName: 'sitemap.xml',
          source: [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
            '  <url>',
            `    <loc>${siteUrl}/</loc>`,
            '    <changefreq>weekly</changefreq>',
            '    <priority>1.0</priority>',
            '  </url>',
            '</urlset>',
            '',
          ].join('\n'),
        });
      }
    },
  };

  return {
    plugins: [react(), siteMetaPlugin],
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: 'http://localhost:3001',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
      },
    },
    build: {
      outDir: 'dist',
      sourcemap: process.env.VITE_SOURCEMAP === 'true' || process.env.GENERATE_SOURCEMAP === 'true',
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom', 'react-router-dom'],
            'vendor-firebase': ['firebase/app', 'firebase/auth'],
            'vendor-cytoscape': ['cytoscape'],
          },
        },
      },
    },
  };
});
