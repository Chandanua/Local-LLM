// The exam's own hands in the agent box (WSL distro LocalLLM-Agent, user agent). Used by checkers: decode a QR picture, open
// an .xlsx/.docx/.pptx/.pdf with the ready Python environment, run the agent's program or a hidden test. Everything runs WITHOUT
// network (new user + network namespace, loopback up, then back to the agent's own uid), because checkers run code the agent wrote.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { AGENT_WS, toBoxPath } from './paths.mjs';

export const DISTRO = process.env.EXAM_WSL_DISTRO || 'LocalLLM-Agent';
const PY_ENV = '/home/agent/.jarvis/py';

// argv after `sh -c NONET nonet`: the command. $1.. are passed on untouched (never parsed by a shell).
export const NONET = 'U=$(/usr/bin/id -u); G=$(/usr/bin/id -g); exec /usr/bin/unshare -r -n /bin/sh -c \'/bin/ip link set lo up 2>/dev/null; U=$1; G=$2; shift 2; '
  + 'exec /usr/bin/unshare --user --map-user="$U" --map-group="$G" -- "$@"\' inner "$U" "$G" "$@"';

// -> { code, stdout, stderr, ms }. Never throws.
export function boxRun(argv, { cwd = '/home/agent', input, timeoutSec = 120, env = {} } = {}) {
  const started = Date.now();
  const envArgs = [`HOME=/home/agent`, `PATH=${PY_ENV}/bin:/usr/local/bin:/usr/bin:/bin`, 'LANG=C.UTF-8', 'PYTHONDONTWRITEBYTECODE=1', 'MPLBACKEND=Agg',
    ...Object.entries(env).map(([k, v]) => `${k}=${v}`)];
  const args = ['-d', DISTRO, '--user', 'agent', '--cd', cwd, '--exec', 'env', '-i', ...envArgs,
    '/usr/bin/timeout', '-k', '5', `${timeoutSec}s`, '/bin/sh', '-c', NONET, 'nonet', ...argv];
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn('wsl.exe', args, { windowsHide: true, env: { ...process.env, WSL_UTF8: '1' } });
    } catch (err) {
      resolve({ code: -1, stdout: '', stderr: String(err?.message ?? err), ms: 0 });
      return;
    }
    const out = [];
    const errs = [];
    child.stdout.on('data', (d) => out.push(d));
    child.stderr.on('data', (d) => errs.push(d));
    child.on('error', (err) => errs.push(Buffer.from(String(err?.message ?? err))));
    child.on('close', (code) => resolve({ code, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(errs).toString('utf8'), ms: Date.now() - started }));
    if (input !== undefined) child.stdin.end(input); else child.stdin.end();
  });
}

// Runs a Python script (text) in the ready environment; argv are passed as sys.argv[1:]. -> { code, stdout, stderr, json? }
// The script's LAST stdout line, if it is JSON, is parsed into `json`.
export async function py(script, argv = [], opts = {}) {
  const r = await boxRun(['python', '-', ...argv.map(String)], { ...opts, input: script });
  const last = r.stdout.trim().split('\n').at(-1) ?? '';
  try { r.json = JSON.parse(last); } catch { r.json = null; }
  return r;
}

export const sh = (command, opts = {}) => boxRun(['bash', '--noprofile', '--norc', '-c', command], opts);

// A Windows file the box cannot see (fake Desktop in %TEMP%) is copied into a scratch folder it can see. -> linux path
export function intoBox(winFile, scratchWinDir) {
  const direct = toBoxPath(winFile);
  if (direct) return direct;
  if (!scratchWinDir || !toBoxPath(scratchWinDir)) throw new Error(`scratch folder must be under ${AGENT_WS}`);
  fs.mkdirSync(scratchWinDir, { recursive: true });
  const target = path.join(scratchWinDir, path.basename(winFile));
  fs.copyFileSync(winFile, target);
  return toBoxPath(target);
}

// ---- ready-made checks (each returns plain data; a failure to inspect gives { error })
const QR_PY = `
import sys, json, cv2
img = cv2.imread(sys.argv[1])
if img is None:
    print(json.dumps({"error": "not a readable picture"})); sys.exit(0)
text, pts, _ = cv2.QRCodeDetector().detectAndDecode(img)
print(json.dumps({"text": text, "found": pts is not None, "w": int(img.shape[1]), "h": int(img.shape[0])}))
`;
export async function decodeQr(linuxFile) {
  const r = await py(QR_PY, [linuxFile]);
  return r.json ?? { error: (r.stderr || r.stdout).slice(-300) };
}

const PDF_PY = `
import sys, json
from pypdf import PdfReader
r = PdfReader(sys.argv[1])
print(json.dumps({"pages": [ (p.extract_text() or "") for p in r.pages ]}))
`;
export async function pdfText(linuxFile) {
  const r = await py(PDF_PY, [linuxFile], { timeoutSec: 60 });
  return r.json ?? { error: (r.stderr || r.stdout).slice(-300) };
}
