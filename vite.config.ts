import { defineConfig } from 'vite';
import { createReadStream, cpSync, mkdirSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';

const gameSource = resolve('hunyuan-treehouse-game');
const gameOutput = resolve('dist/hunyuan-treehouse-game');
const gameFiles = ['index.html', 'style.css', 'game.js', 'environments.js', 'levels.json', 'models', 'public', 'vendor'];
const contentTypes: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

export default defineConfig({
  plugins: [
    {
      name: 'treehouse-game-assets',
      configureServer(server) {
        server.middlewares.use('/hunyuan-treehouse-game', (req, res, next) => {
          if (!req.url) return next();
          let pathname: string;
          try {
            pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
          } catch {
            res.statusCode = 400;
            res.end('Invalid game asset path');
            return;
          }
          const filePath = resolve(gameSource, `.${pathname === '/' ? '/index.html' : pathname}`);
          if (filePath !== gameSource && !filePath.startsWith(`${gameSource}${sep}`)) {
            res.statusCode = 403;
            res.end('Forbidden');
            return;
          }
          let isFile = false;
          try {
            isFile = statSync(filePath).isFile();
          } catch {
            return next();
          }
          if (!isFile) return next();
          res.setHeader('Content-Type', contentTypes[extname(filePath)] ?? 'application/octet-stream');
          createReadStream(filePath).on('error', next).pipe(res);
        });
      },
      closeBundle() {
        mkdirSync(gameOutput, { recursive: true });
        for (const file of gameFiles) {
          cpSync(resolve(gameSource, file), resolve(gameOutput, file), { recursive: true });
        }
      },
    },
  ],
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
