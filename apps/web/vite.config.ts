import react from '@vitejs/plugin-react';
import { copyFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Базовый путь сборки. Для GitHub Pages это `/telegramRPG/`
 * (передаётся через VITE_BASE_PATH при сборке), локально и на своём
 * сервере — `/`.
 */
function resolveBase(raw: string | undefined): string {
  let base = (raw ?? '').trim();
  if (!base) return '/';
  if (!base.startsWith('/')) base = `/${base}`;
  if (!base.endsWith('/')) base = `${base}/`;
  return base;
}

/**
 * GitHub Pages не умеет отдавать index.html на произвольный путь,
 * поэтому для SPA кладём его копию в 404.html: при заходе на
 * /telegramRPG/players Pages отдаст 404.html, а роутер разберёт путь.
 */
function spaFallback(base: string): Plugin {
  let outDir = '';
  return {
    name: 'spa-404-fallback',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      if (base === '/') return;
      const index = path.join(outDir, 'index.html');
      if (!existsSync(index)) return;
      copyFileSync(index, path.join(outDir, '404.html'));
    },
  };
}

const base = resolveBase(process.env.VITE_BASE_PATH);

export default defineConfig({
  base,
  plugins: [react(), spaFallback(base)],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:3000',
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
