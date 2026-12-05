import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    // Fixed port so the preview URL never drifts to an unrelated app.
    port: 5199,
    strictPort: false,
    // Everything is localhost; skip the host/DNS hardening lookups.
    host: '127.0.0.1',
    // Pre-transform the entry graph at boot so the first request is already
    // warm instead of being served a cold, on-demand transform.
    warmup: {
      clientFiles: ['./src/main.ts', './src/games/*.ts', './src/ui/*.ts', './src/core/*.ts'],
    },
  },
  // Transformed modules stay in memory between edits, so reloads do not
  // re-parse the 9k-line game modules from scratch.
  cacheDir: 'node_modules/.vite',
});
