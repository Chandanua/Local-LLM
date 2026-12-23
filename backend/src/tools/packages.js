// MASTER I 3.4: the one way a package gets into the box. The model's commands have no network; this helper has it, for one command, and runs nothing the model could
// have changed: node and npm of the system, and a fresh copy of uv whose fingerprint must be the official one. Official registries only; wheels only for Python and
// --ignore-scripts for npm, so no code of a package runs while it is installed; nothing younger than three days (a stolen package is usually found by then).
import { z } from 'zod';
import { checkPackage } from '../net/package-check.js';
import { defineTool, errorResult } from './registry.js';

export const UV_SUM = 'e930174cfb1365088be3adfe0c11fc34bf7416696210a38d696fc028c9b0d001'; // uv 0.14.0, the file inside the official release (tools/agent-sandbox/setup-python.sh)
const DAY = 86_400_000;
const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const START = 'set -eu; T=$(/usr/bin/mktemp -d); trap \'/bin/rm -rf "$T"\' EXIT; cd "$T"; ';

export function installCommand(kind, packages, root, { now = Date.now() } = {}) {
  const until = new Date(now - 3 * DAY).toISOString().replace(/\.\d+Z$/, 'Z');
  if (kind === 'python') {
    const names = packages.map((p) => q(p.version ? `${p.name}==${p.version}` : p.name)).join(' ');
    return `${START}/bin/cp "$HOME/.local/bin/uv" "$T/uv"; echo "${UV_SUM}  $T/uv" | /usr/bin/sha256sum -c --quiet -; `
      + `UV_CACHE_DIR="$T/cache" "$T/uv" pip install --quiet --no-config --python /usr/bin/python3 --only-binary :all: --index-url https://pypi.org/simple --exclude-newer ${until} --link-mode copy --target ${q(`${root}/.packages`)} -- ${names}`;
  }
  const names = packages.map((p) => q(p.version ? `${p.name}@${p.version}` : p.name)).join(' ');
  return `${START}echo '{"private":true}' > package.json; /usr/bin/npm install --prefix "$T" --ignore-scripts --no-audit --no-fund --loglevel=error --registry=https://registry.npmjs.org/ --before=${until} --cache "$T/cache" -- ${names}; `
    + `/bin/mkdir -p ${q(`${root}/node_modules`)}; /bin/cp -a node_modules/. ${q(`${root}/node_modules/`)}`;
}

export function createPackageTool({ check = checkPackage } = {}) {
  const kindOf = (args) => (args.kind === 'node' ? 'node' : 'python');
  return defineTool({
    name: 'add_package',
    description: 'Add Python or Node packages to your work folder, from the official registries. After that they can be imported at once in run_shell. Already there for Python: qrcode, pillow, pandas, openpyxl, XlsxWriter, python-docx, '
      + 'python-pptx, pypdf, pdfplumber, reportlab, matplotlib, numpy, requests, beautifulsoup4, lxml, opencv, imageio-ffmpeg.',
    inputSchema: z.object({
      names: z.preprocess((v) => (typeof v === 'string' ? v.split(/[\s,]+/).filter(Boolean) : v), z.array(z.string().min(1).max(120)).min(1).max(8)).describe('Package names as in the registry, for example ["seaborn"]'),
      kind: z.enum(['python', 'node']).optional().describe('python (default) or node'),
    }),
    readOnly: false, risk: 'medium', online: true,
    // what the registry says about each name, before anybody decides
    facts: async (args, ctx) => {
      let packages;
      try { packages = await Promise.all(args.names.map((n) => check(kindOf(args), n, { signal: ctx?.signal }))); } catch (err) {
        if (ctx?.signal?.aborted) throw err;
        return { unreachable: err.message }; // the net is down: no rule said no
      }
      const odd = packages.filter((p) => p.exists && p.odd);
      return { packages, ...(odd.length ? { mustAsk: true, why: odd.map((p) => (packages.length > 1 ? `${p.name}: ${p.odd}` : p.odd)).join('; ') } : {}) };
    },
    execute: async (args, ctx) => {
      const { packages, unreachable } = ctx.facts ?? {};
      if (unreachable) return errorResult('NOT_REACHED', `the registry could not be asked, so nothing was added: ${unreachable}`);
      if (!packages) return errorResult('NOT_CHECKED', 'the packages were not checked, so nothing was added');
      const gone = packages.filter((p) => !p.exists).map((p) => p.name);
      if (gone.length) return errorResult('NO_SUCH_PACKAGE', `${gone.join(', ')}: the official registry has no package with this name. Check the name; nothing was added.`);
      const sb = ctx.sandbox;
      if (!sb?.addsPackages) return errorResult('NOT_HERE', 'packages can be added only in a work folder of your own, not in a project');
      const kind = kindOf(args);
      const r = await sb.exec(installCommand(kind, packages, sb.root), { cwd: sb.home, network: true, timeoutSec: 420, signal: ctx.signal, extraEnv: { npm_config_userconfig: '/dev/null' } });
      const names = packages.map((p) => p.name);
      if (r.status !== 'ok') return errorResult('NOT_ADDED', `${names.join(', ')} could not be added: ${(r.stderr || r.stdout).trim().split('\n').slice(-4).join(' ').slice(0, 400) || r.status}`, kind === 'python' ? { hint: 'Only ready-made wheels are used. Try another package, or do it without.' } : {});
      return { added: names, kind, summary: `added ${names.join(', ')}`, note: kind === 'python' ? 'They can be imported now.' : 'They are in node_modules of your work folder.' };
    },
  });
}
