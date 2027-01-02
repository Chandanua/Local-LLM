// The real page and the real backend together, in a hidden Edge window (nothing shows on his screen): made-up data in %TEMP%, a stub model, no work box,
// no brain outside. For looking at the page and for checks that need a real browser. bare: only the backend, no page (the desktop app brings its own).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createApp } from '../../app.js';
import { loadConfig } from '../../src/config/index.js';
import { createKnownFolders } from '../../src/sandbox/known-folders.js';
import { startStubOllama, toolCall } from '../../test/stubOllama.js';

const FRONTEND = fileURLToPath(new URL('../../../frontend', import.meta.url));
const TOKEN = 'page-test-token-0123456789abcdef-0123456789';
const FINISH = { status: 'done', summary: 'Made it.', changed_files: [], evidence: [], verification: 'none' };

export async function openWorld({ port = 3002, pagePort = 5199, deps = {}, env = {}, width = 1280, height = 800, args = [], bare = false } = {}) {
  if (os.freemem() < 3 * 1024 ** 3) throw new Error('less than 3 GB of memory is free: not now');
  delete process.env.OMNIROUTE_API_KEY; // never his real key
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'llm-page-')));
  const desktop = path.join(base, 'Desktop');
  const documents = path.join(base, 'Documents');
  for (const dir of [desktop, documents]) fs.mkdirSync(dir);
  const stub = await startStubOllama();
  const app = createApp(loadConfig({
    API_TOKEN: TOKEN, PORT: String(port), DATA_DIR: path.join(base, 'data'), AGENT_WS_WINDOWS: path.join(base, 'ws'), OLLAMA_HOST: stub.url, OMNIROUTE_URL: 'http://127.0.0.1:9',
    ALLOWED_ORIGINS: `http://localhost:${pagePort}`, CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed', TTS: 'false', JOBS: 'false', MCP: 'false', ...env,
  }), { omniKey: '', boxFor: () => null, knownFolders: createKnownFolders({ env: { DESKTOP_DIR: desktop, DOCUMENTS_DIR: documents } }), ...deps });
  const server = await new Promise((resolve) => { const s = app.listen(port, '127.0.0.1', () => resolve(s)); });
  const shut = async () => { server.closeAllConnections(); await new Promise((r) => { server.close(r); }); await app.locals.shutdown(); await stub.close(); try { fs.rmSync(base, { recursive: true, force: true, maxRetries: 12, retryDelay: 200 }); } catch { /* the app is still letting go of a file; Windows clears the temp folder */ } };
  const script = (...list) => { for (const step of list) stub.state.agentScript.push({ tool_calls: (Array.isArray(step[0]) ? step : [step]).map(([name, args]) => toolCall(name, args)) }); };
  if (bare) return { base, desktop, documents, stub, app, port, token: TOKEN, FINISH, script, close: shut };
  // (the variables of this process win over backend/.env, so the page server never uses his token)
  const vite = spawn(process.execPath, [path.join(FRONTEND, 'node_modules/vite/bin/vite.js'), '--port', String(pagePort), '--strictPort', '--host', 'localhost'], { cwd: FRONTEND, env: { ...process.env, PORT: String(port), API_TOKEN: TOKEN }, windowsHide: true, stdio: 'pipe' });
  await new Promise((resolve, reject) => { vite.stdout.on('data', (d) => { if (String(d).includes('Local')) resolve(); }); vite.on('exit', () => reject(new Error('the page server did not start'))); setTimeout(reject, 30000, new Error('the page server was too slow')).unref(); });
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args });
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(`error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location()?.url ?? '')) problems.push(`console: ${m.text().slice(0, 200)}`); });
  const url = `http://localhost:${pagePort}`;
  return {
    base, desktop, documents, stub, app, page, problems, url, FINISH,
    script,
    async close() { await browser.close(); vite.kill(); await shut(); },
  };
}
