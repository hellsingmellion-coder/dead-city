import { defineConfig } from 'vite';

// Relative base so the build loads assets from file:// inside Electron.
export default defineConfig({
  base: './',
  server: { host: '127.0.0.1' },
  build: { outDir: 'dist' },
});
