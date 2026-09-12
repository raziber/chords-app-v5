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
  plugins: [react()],
  test: { environment: 'node' },
}));
