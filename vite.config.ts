/// <reference types="vitest/config" />
import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// MultiChartViewer is an Electron-only app: all market-data requests go through the
// main process (see electron/*.cts), so the dev server only serves the renderer bundle.
/**
 * Content-Security-Policy for the packaged renderer. Only injected into production builds
 * because the dev server needs inline scripts (React refresh preamble) and HMR websockets.
 * Market data goes through the main process; the renderer itself only talks to the Binance
 * websocket and loads fonts / symbol logo images.
 */
const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' wss://stream.binance.com:9443",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-src 'none'",
  "form-action 'none'",
].join('; ');

function cspPlugin(): Plugin {
  return {
    name: 'mcv-csp',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: PRODUCTION_CSP },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), cspPlugin()],
  server: {
    port: 5173,
    strictPort: true,
  },
  // Electron main-process sources are .cts; let esbuild strip their types in tests.
  esbuild: { include: /\.(m|c)?tsx?$/ },
  test: {
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    environment: 'node',
  },
});
