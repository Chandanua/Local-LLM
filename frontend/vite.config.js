import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react-swc';
import { createReadStream, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// P5.1: the voice detector imports its WebAssembly loader (.mjs) from /vad. Vite refuses to serve a module from public/ through
// import(), so /vad is served as plain files before Vite looks at it (dev server only; copy-vad.mjs fills the folder).
const here = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream' };
const serveVad = () => ({
  name: 'serve-vad',
  configureServer(server) {
    const dir = path.join(here, 'public', 'vad');
    server.middlewares.use('/vad', (req, res, next) => {
      const file = path.join(dir, path.basename(decodeURIComponent((req.url || '').split('?')[0])));
      if (!existsSync(file)) return next();
      res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
      return createReadStream(file).pipe(res);
    });
  },
});

// /api/desktop is for the desktop app alone (it talks to the backend directly). The proxy below puts the secret token on every request it passes on,
// so without this line any web page he visits could reach those routes through it.
const notDesktop = () => ({
  name: 'not-desktop',
  configureServer(server) { server.middlewares.use('/api/desktop', (req, res) => { res.statusCode = 403; res.end(); }); },
});

// P1.1: the backend only accepts /api requests that carry the secret token.
// The token is read from ../backend/.env here, on the dev server, and added by the proxy,
// so it never ships inside the browser bundle.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '../backend', '');
  const port = env.PORT || '3001';
  return {
    plugins: [react(), serveVad(), notDesktop()],
    build: { rollupOptions: { input: { index: path.join(here, 'index.html'), kit: path.join(here, 'kit.html'), glow: path.join(here, 'glow.html') } } }, // the two see-through windows of the app: Kit on the desktop (MASTER I5), the light round the screen (I6)
    server: {
      headers: { 'X-Frame-Options': 'DENY' }, // no other page may lay Jarvis under its own buttons
      proxy: {
        '/api': {
          target: `http://127.0.0.1:${port}`,
          changeOrigin: true,
          headers: { Authorization: `Bearer ${env.API_TOKEN || ''}` },
        },
      },
    },
  };
});
