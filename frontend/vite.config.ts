import path from 'path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    // Fail loudly instead of silently moving to 5174 when 5173 is taken
    // (usually another copy of this app still running).
    port: 5173,
    strictPort: true,
    // In dev the frontend calls /research/* on its own origin and Vite forwards
    // it to FastAPI, so CORS and the frontend's port never matter locally.
    proxy: {
      '/research': 'http://127.0.0.1:8000',
      '/health': 'http://127.0.0.1:8000',
    },
  },
});
