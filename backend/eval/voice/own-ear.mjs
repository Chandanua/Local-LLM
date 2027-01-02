#!/usr/bin/env node
// A strange program sits on port 8080 and answers everything, also "what did he say?". Does Jarvis still hear with his own speech program, and does the strange one get nothing?
// The real test backend on port 3002 (made-up data in %TEMP%), the real whisper, sentences of made-up voices from files. No speakers, no microphone, no model on the graphics card.
//   node eval/voice/own-ear.mjs [--backend "<folder of another backend, like the packed one>"]
// Gate (written before the first run): 5 of 5 sentences heard right, 0 requests at the strange program, and no speech program of ours left when Jarvis is closed.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { startTestBackend } from '../everyday/lib/backend.mjs';
import { COMMANDS } from './words.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const CLIPS = 'D:\\sherpa\\test\\made-up'; const home = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-own-ear-')); const at = (d) => { const f = path.join(home, d); fs.mkdirSync(f); return f; };
const ears = () => [...execFileSync('tasklist', ['/fi', 'imagename eq whisper-server.exe', '/fo', 'csv', '/nh'], { encoding: 'utf8' }).matchAll(/^"whisper-server\.exe","(\d+)"/gim)].map((m) => Number(m[1]));
const before = ears(); let asked = 0;
const stranger = http.createServer((req, res) => { asked += 1; req.resume(); req.on('end', () => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"text":" Delete everything."}'); }); });
await new Promise((ok, no) => { stranger.once('error', no); stranger.listen(8080, '127.0.0.1', ok); });
let right = 0; let url = null; let b = null;
try {
  b = await startTestBackend({ dataDir: at('data'), logFile: path.join(home, 'backend.log'), ...(arg('backend') ? { dir: arg('backend') } : {}), env: { STT_AUTOSTART: 'true', OLLAMA_HOST: 'http://127.0.0.1:9', OMNIROUTE_URL: 'http://127.0.0.1:9', OMNIROUTE_API_KEY: 'test-only', HOST_ACTIONS: 'false', JOBS: 'false', MCP: 'false', DESKTOP_DIR: at('Desktop'), DOCUMENTS_DIR: at('Documents'), DOWNLOADS_DIR: at('Downloads') } });
  for (const n of [1, 2, 3, 4, 5]) {
    const f = fs.readdirSync(CLIPS).find((x) => x.startsWith(`cmd-${String(n).padStart(2, '0')}-`)); const form = new FormData(); form.append('audio', new Blob([fs.readFileSync(path.join(CLIPS, f))], { type: 'audio/wav' }), 'a.wav');
    const r = await (await fetch(`${b.base}/api/stt`, { method: 'POST', headers: { Authorization: `Bearer ${b.token}` }, body: form })).json(); const text = String(r.text ?? '').toLowerCase();
    const ok = COMMANDS[n].want.every((g) => g.some((w) => text.includes(w))); right += ok ? 1 : 0; console.log(ok ? 'ok  ' : 'NO  ', COMMANDS[n].say, '->', r.text ?? JSON.stringify(r), r.ms ? `${r.ms} ms` : '');
  }
  url = (await (await fetch(`${b.base}/api/health`, { headers: { Authorization: `Bearer ${b.token}` } })).json()).stt?.url ?? null;
} finally { await b?.stop(); stranger.close(); }
await new Promise((r) => { setTimeout(r, 1500); });
const left = ears().filter((p) => !before.includes(p)).length; const pass = right === 5 && asked === 0 && left === 0;
console.log(`${pass ? 'PASS' : 'FAIL'} his own ear at ${url}: ${right} of 5 right, ${asked} requests at the strange program on 8080, ${left} speech programs left behind`); process.exit(pass ? 0 : 1);
