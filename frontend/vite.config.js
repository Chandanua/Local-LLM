import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react-swc';

// P1.1: the backend only accepts /api requests that carry the secret token.
// The token is read from ../backend/.env here, on the dev server, and added by the proxy,
// so it never ships inside the browser bundle.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '../backend', '');
  const port = env.PORT || '3001';
  return {
    plugins: [react()],
    server: {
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
