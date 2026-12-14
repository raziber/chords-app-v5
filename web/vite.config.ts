import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const filePath = (url: URL) => {
  const path = decodeURIComponent(url.pathname);
  return /^\/[A-Za-z]:\//.test(path) ? path.slice(1) : path;
};

/** Keeps the autocorrelation capture script as a file. AudioWorklet.addModule needs a fetchable URL. */
export const assetInlineLimit = (file: string): boolean | undefined => file.endsWith('tunerCapture.worklet.js') ? false : undefined;

export const normalizedBasePath = (value: string | undefined) => {
  const path = value?.trim() || '/';
  if (!path.startsWith('/') || !path.endsWith('/')) {
    throw new Error('VITE_BASE_PATH must start and end with a slash, for example /chords-app-v5/.');
  }
  return path;
};

export default defineConfig(({ mode }) => ({
  base: normalizedBasePath(loadEnv(mode, '.', 'VITE_').VITE_BASE_PATH),
  resolve: {
    alias: {
      '@chords/font-width': filePath(new URL('../font-width/src/index.js', import.meta.url)),
    },
  },
  build: {
    assetsInlineLimit: assetInlineLimit,
    rollupOptions: {
      input: {
        main: filePath(new URL('./index.html', import.meta.url)),
        positioning: filePath(new URL('./chords-lyrics-positioning.html', import.meta.url)),
      },
    },
  },
  plugins: [react(), {
    name: 'remove-development-service-worker',
    apply: 'serve',
    transformIndexHtml: {
      order: 'pre',
      handler: () => [{
        tag: 'script',
        injectTo: 'head-prepend',
        children: `if ('serviceWorker' in navigator) {
          navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL).then(async registration => {
            if (!registration || registration.scope !== new URL(import.meta.env.BASE_URL, location.href).href) return;
            await registration.unregister();
            if (navigator.serviceWorker.controller) location.reload();
          });
        }`,
        attrs: { type: 'module' },
      }],
    },
  }],
  test: { environment: 'node' },
}));
