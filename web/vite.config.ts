import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export const normalizedBasePath = (value: string | undefined) => {
  const path = value?.trim() || '/';
  if (!path.startsWith('/') || !path.endsWith('/')) {
    throw new Error('VITE_BASE_PATH must start and end with a slash, for example /chords-app-v5/.');
  }
  return path;
};

export default defineConfig(({ mode }) => ({
  base: normalizedBasePath(loadEnv(mode, '.', 'VITE_').VITE_BASE_PATH),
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
