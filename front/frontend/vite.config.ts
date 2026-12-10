import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@shared': path.resolve(__dirname, '../shared/src') },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  root: __dirname,
  server: {
    host: '0.0.0.0',
    port: 5170,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:4000', changeOrigin: true, ws: true },
    },
  },
});
