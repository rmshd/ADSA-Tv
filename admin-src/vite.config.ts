import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

export default defineConfig({
  root: __dirname,
  base: '/admin/',
  plugins: [react(), tailwindcss()],
  build: {
    outDir: path.resolve(__dirname, '../public/admin'),
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2020'
  },
  server: {
    port: 3000,
    host: '0.0.0.0',
    proxy: { '/api': 'http://localhost:6060', '/uploads': 'http://localhost:6060' }
  }
});
