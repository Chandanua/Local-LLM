// MASTER I 1B.8: two checks in the box, without a model. Do the finished files of a recipe work a second time, in an empty folder? And does a file that
// came out of a job really open? Everything runs as the job itself would: alone in its folder, without network.
import fs from 'node:fs';
import path from 'node:path';

const quote = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

// One line of JSON: [[name, why not]]. -I: nothing from the folder itself can pose as a library.
const LOOK = `
import sys, json, os, zipfile
def look(p):
    ext = os.path.splitext(p)[1].lower()
    if os.path.getsize(p) == 0: return 'it is empty'
    if ext in ('.xlsx', '.xlsm'):
        import openpyxl
        wb = openpyxl.load_workbook(p)
        return '' if any(c is not None for ws in wb.worksheets for row in ws.iter_rows(values_only=True) for c in row) else 'no cell has a value'
    if ext == '.docx':
        import docx
        d = docx.Document(p)
        return '' if d.tables or any(x.text.strip() for x in d.paragraphs) else 'it has no text'
    if ext == '.pptx':
        import pptx
        return '' if len(pptx.Presentation(p).slides) else 'it has no slides'
    if ext == '.pdf':
        import pypdf
        return '' if len(pypdf.PdfReader(p).pages) else 'it has no pages'
    if ext in ('.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp'):
        from PIL import Image
        with Image.open(p) as im: im.verify()
        return ''
    if ext == '.zip':
        with zipfile.ZipFile(p) as z: return '' if z.testzip() is None else 'the archive is damaged'
    if ext in ('.py', '.json', '.html', '.htm', '.csv', '.txt', '.md', '.js', '.css', '.svg', '.bat', '.ps1', '.ics', '.srt', '.vcf'):
        text = open(p, encoding='utf-8').read()
        if not text.strip(): return 'it is empty'
        if ext == '.py': compile(text, p, 'exec')
        if ext == '.json': json.loads(text)
        if ext in ('.html', '.htm') and '<' not in text: return 'it is no web page'
    return ''
out = []
for p in sys.argv[1:]:
    try: why = look(p)
    except FileNotFoundError: why = 'it is not there'
    except Exception as e: why = 'it does not open (' + type(e).__name__ + ')'
    out.append([os.path.basename(p), why])
print(json.dumps(out))
`;

// files: paths below the box's folder. -> null when all of them open, else the first problem in words
export async function filesOpen(files, { sandbox, signal }) {
  if (!files.length) return 'no file came out';
  const r = await sandbox.exec(`python -I -c ${quote(LOOK)} ${files.map(quote).join(' ')}`, { timeoutSec: 90, signal });
  let list;
  try { list = JSON.parse(r.stdout.trim().split('\n').at(-1)); } catch { return `the check itself did not run (${r.status})`; }
  const bad = list.find(([, why]) => why);
  return bad ? `${bad[0]}: ${bad[1]}` : null;
}

// Writes the recipe's files into an empty folder and runs its commands again. -> { ok, note }
export async function repeatRecipe(recipe, { folder, sandbox, signal }) {
  if (!sandbox) return { ok: false, note: 'the box is not there' };
  for (const f of recipe.files) {
    const target = path.resolve(folder, ...f.path.split('/'));
    const rel = path.relative(folder, target);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return { ok: false, note: `${f.path} is outside the work folder` };
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, f.text, { flag: 'wx' });
  }
  for (const s of recipe.steps.filter((x) => x.do === 'run')) {
    signal?.throwIfAborted();
    const r = await sandbox.exec(s.command, { cwd: s.cwd ? path.posix.join(sandbox.root, s.cwd) : sandbox.root, timeoutSec: 120, signal });
    signal?.throwIfAborted();
    if (r.status !== 'ok') return { ok: false, note: `"${s.command.slice(0, 120)}" did not work a second time (${r.status})` };
  }
  const made = recipe.steps.filter((s) => s.do === 'save').map((s) => s.path);
  const wrong = await filesOpen(made.length ? made : recipe.files.map((f) => f.path), { sandbox, signal });
  return wrong ? { ok: false, note: wrong } : { ok: true, note: null };
}
