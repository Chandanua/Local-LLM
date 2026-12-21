// The backend process: reuse one that already answers on the port, otherwise start `node --env-file-if-exists=<env> server.js` and
// wait until /api/health answers. Only a process this module started is ever stopped.
import path from 'node:path';

export function findNode(pathVar, exists, sep = path.delimiter, exe = process.platform === 'win32' ? 'node.exe' : 'node') {
  for (const dir of String(pathVar ?? '').split(sep)) {
    if (!dir) continue;
    const candidate = path.join(dir.replace(/^"|"$/g, ''), exe);
    if (exists(candidate)) return candidate;
  }
  return null;
}

export function createBackendManager({ spawn, fetchFn = fetch, kill, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now, log = () => {}, onExit = () => {} }) {
  let child = null;
  let owned = false;
  let stopping = false;
  const gone = new WeakSet(); // children whose exit has been seen

  // The token is sent only to something that first proves it is our backend: asked WITHOUT the token it must refuse with the backend's own
  // 401 (code UNAUTHORIZED). Anything else on the port (a different program, a backend that needs no token) never sees the token.
  const healthy = async (port, token) => {
    try {
      const url = `http://127.0.0.1:${port}/api/health`;
      const probe = await fetchFn(url, { signal: AbortSignal.timeout(3000) });
      if (probe.status !== 401) return false;
      const body = await probe.json().catch(() => null);
      if (body?.error?.code !== 'UNAUTHORIZED') return false;
      const res = await fetchFn(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(3000) });
      return res.ok;
    } catch {
      return false;
    }
  };

  return {
    get owned() { return owned; },
    // -> { ok, reused } or { ok: false, error, closing? }
    async start({ nodePath, backendDir, envFile, port, token, timeoutMs = 60000 }) {
      stopping = false;
      if (await healthy(port, token)) {
        log('backend already running on the port: reused');
        return { ok: true, reused: true };
      }
      if (!nodePath) return { ok: false, error: 'Node.js was not found on PATH. Install Node 22 or set JARVIS_NODE.' };
      let exited = null;
      let up = false;
      const me = spawn(nodePath, [`--env-file-if-exists=${envFile}`, 'server.js'], {
        cwd: backendDir, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, JARVIS_PARENT_STDIN: '1' }, // closing stdin = "stop cleanly"
      });
      child = me;
      owned = true;
      me.on?.('exit', (code) => {
        gone.add(me);
        exited = code ?? 'signal';
        if (child === me) { child = null; owned = false; }
        if (up && !stopping) onExit(code); // it died by itself after a good start
      });
      me.on?.('error', (e) => { exited = `error: ${e.message}`; });
      me.stdout?.on('data', (d) => log(`[backend] ${String(d).trimEnd()}`));
      me.stderr?.on('data', (d) => log(`[backend!] ${String(d).trimEnd()}`));
      const deadline = now() + timeoutMs;
      while (now() < deadline) {
        if (stopping) return { ok: false, closing: true, error: 'The app is closing.' };
        if (exited !== null) { if (child === me) { child = null; owned = false; } return { ok: false, error: `The backend stopped while starting (${exited}). See backend.log.` }; }
        if (await healthy(port, token)) { up = true; return { ok: true, reused: false }; }
        await sleep(400);
      }
      await this.stop({ graceMs: 0 });
      return { ok: false, error: 'The backend did not answer in time. See backend.log.' };
    },
    // Asks it to stop cleanly (closes its stdin) and waits up to graceMs; only then is the process tree killed.
    async stop({ graceMs = 5000 } = {}) {
      stopping = true;
      const me = child;
      const wasOwned = owned;
      child = null;
      owned = false;
      if (!me || !wasOwned || gone.has(me)) return;
      const exit = new Promise((resolve) => me.on?.('exit', resolve));
      try { me.stdin?.end(); } catch { /* already closed */ }
      if (graceMs > 0) await Promise.race([exit, sleep(graceMs)]);
      if (!gone.has(me)) kill(me);
    },
  };
}
