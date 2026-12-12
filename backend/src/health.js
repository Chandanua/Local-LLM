// Health probes and startup checks (P1.3, audit M5). Every probe has a short timeout and never throws:
// a dependency being down is reported in the result, not as a server error.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const PROBE_TIMEOUT_MS = 2000;

async function probe(cfg, method, urlPath, body) {
  try {
    const res = await fetch(`${cfg.ollamaHost}${urlPath}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, status: res.status, data: null };
    return { ok: true, status: res.status, data: await res.json() };
  } catch (err) {
    return { ok: false, status: 0, data: null, error: err?.cause?.code || err?.name || 'ERROR' };
  }
}

// "embeddinggemma" is stored as "embeddinggemma:latest".
function sameModel(listed, wanted) {
  const w = wanted.includes(':') ? wanted : `${wanted}:latest`;
  return listed === w || listed === wanted;
}

function findModel(models, wanted) {
  return (Array.isArray(models) ? models : []).find((m) => sameModel(m?.name ?? m?.model ?? '', wanted)) || null;
}

async function checkDataDir(dir) {
  const tmp = path.join(dir, `.health-${crypto.randomUUID().slice(0, 8)}.tmp`);
  try {
    await fs.promises.writeFile(tmp, 'ok');
    await fs.promises.unlink(tmp);
    return { ok: true, path: dir };
  } catch (err) {
    return { ok: false, path: dir, error: err?.code || 'ERROR' };
  }
}

export async function getHealth(cfg) {
  const [version, tags, show, ps, db] = await Promise.all([
    probe(cfg, 'GET', '/api/version'),
    probe(cfg, 'GET', '/api/tags'),
    probe(cfg, 'POST', '/api/show', { model: cfg.chatModel }),
    probe(cfg, 'GET', '/api/ps'),
    checkDataDir(cfg.dataDir),
  ]);

  // Any HTTP answer (even a 404 from /api/show for a missing model) proves Ollama is up.
  const reachable = [version, tags, show, ps].some((p) => p.status > 0);
  const chatListed = tags.ok ? findModel(tags.data?.models, cfg.chatModel) : null;
  const embedListed = tags.ok ? findModel(tags.data?.models, cfg.embedModel) : null;
  const running = ps.ok ? findModel(ps.data?.models, cfg.chatModel) : null;

  const result = {
    ok: false,
    ollama: { reachable, version: version.ok ? (version.data?.version ?? null) : null },
    chatModel: {
      name: cfg.chatModel,
      present: Boolean(chatListed),
      capabilities: show.ok && Array.isArray(show.data?.capabilities) ? show.data.capabilities : null,
      loaded: Boolean(running),
      fullyOnGpu: Boolean(running) && running.size_vram === running.size,
    },
    embedModel: { name: cfg.embedModel, present: Boolean(embedListed) },
    numCtx: cfg.numCtx,
    db,
  };
  result.ok = reachable && result.chatModel.present && result.embedModel.present && db.ok;
  return result;
}

// Run once at startup: log a WARNING (never exit) for each problem, with the exact fix.
// If the chat model is present, load it into memory so the first real question is not slow.
export async function runStartupChecks(cfg, log = console) {
  const h = await getHealth(cfg);
  const warn = (msg) => log.warn(`[startup] WARNING: ${msg}`);

  if (!h.ollama.reachable) {
    warn(`Ollama is not reachable at ${cfg.ollamaHost}. Start it: "docker start ollama-local" (Docker) or "ollama serve" (native). Chat and upload will fail until it is running.`);
  } else {
    log.log(`[startup] Ollama ${h.ollama.version ?? '?'} reachable at ${cfg.ollamaHost}`);
    for (const m of [h.chatModel, h.embedModel]) {
      if (!m.present) {
        warn(`model "${m.name}" is not installed. Fix: "docker exec ollama-local ollama pull ${m.name}" (Docker) or "ollama pull ${m.name}" (native).`);
      }
    }
  }
  if (!h.db.ok) {
    warn(`data folder is not writable: ${h.db.path} (${h.db.error ?? 'unknown error'}). Check DATA_DIR in backend/.env and the folder permissions.`);
  }

  if (h.ollama.reachable && h.chatModel.present) {
    // Same num_ctx as real chats, otherwise Ollama would reload the model on the first question.
    fetch(`${cfg.ollamaHost}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: cfg.chatModel,
        messages: [],
        keep_alive: cfg.keepAlive,
        options: { num_ctx: cfg.numCtx },
      }),
      signal: AbortSignal.timeout(cfg.ollamaTimeoutMs),
    })
      .then((res) => log.log(`[startup] warm-up of ${cfg.chatModel}: HTTP ${res.status}`))
      .catch((err) => warn(`warm-up of ${cfg.chatModel} failed: ${err?.cause?.code || err?.name || err}`));
  }
  return h;
}
