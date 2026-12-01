import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    // Lokal ishlaganda /api so'rovlari Python serverga yo'naltiriladi
    proxy: { '/api': 'http://127.0.0.1:8090' },
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1200,
  },
});
