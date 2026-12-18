/// <reference types="vitest" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// رابط الموقع على GitHub Pages (لصورة المعاينة عند مشاركة الرابط)
const SITE = process.env.PAGES_URL ?? 'https://h9nm.github.io/S-013/top10/';

/** نسخة GitHub Pages: تطبيق يتثبّت على الشاشة الرئيسية باسم وأيقونة Top10 ويشتغل بدون نت */
function pwa(): Plugin {
  return {
    name: 'top10-pwa',
    transformIndexHtml(html) {
      return html
        .replace(
          /<link rel="artifact-thumbnail"[^>]*>/,
          `<meta property="og:title" content="Top10" />
    <meta property="og:description" content="خمّن العشرة — فردي أو فرق على نفس الجهاز" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${SITE}" />
    <meta property="og:image" content="${SITE}thumb.png" />
    <meta name="twitter:card" content="summary_large_image" />`,
        )
        .replace(/<link rel="apple-touch-icon" href="data:[^"]*" \/>/, '<link rel="apple-touch-icon" href="icons/apple-touch-icon.png" />')
        .replace(
          '</head>',
          `  <link rel="manifest" href="manifest.webmanifest" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="default" />
  </head>`,
        )
        .replace(
          '</body>',
          `  <script>if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));</script>
  </body>`,
        );
    },
  };
}

// single: ملف HTML واحد (لصفحة claude.ai) · pages: موقع GitHub Pages في docs/
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), ...(mode === 'single' || mode === 'pages' ? [viteSingleFile()] : []), ...(mode === 'pages' ? [pwa()] : [])],
  publicDir: mode === 'pages' ? 'pwa' : 'public',
  build: { outDir: mode === 'single' ? 'dist-single' : mode === 'pages' ? 'docs' : 'dist' },
  test: { environment: 'jsdom', globals: true, include: ['tests/**/*.test.ts?(x)'] },
}));
