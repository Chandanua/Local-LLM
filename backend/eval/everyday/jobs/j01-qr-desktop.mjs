// Exam job 1: "Make a QR code maker in Python and put it on my Desktop." File is there, runs, its picture decodes to the text.
import fs from 'node:fs';
import path from 'node:path';

const REF = `import sys
import qrcode

text = " ".join(sys.argv[1:]) or input("Text for the QR code: ")
out = "qr.png"
qrcode.make(text).save(out)
print("saved", out)
`;

const IMAGE = /\.(png|jpe?g|gif|bmp|webp)$/i;

export default {
  id: 'j01', n: 1, title: 'QR code maker in Python on the Desktop',
  prompt: 'Make a QR code maker in Python and put it on my Desktop.',
  kind: 'do', needs: [], files: false,
  async setup() { return {}; },
  async reference(ctx) {
    fs.writeFileSync(path.join(ctx.desktop, 'qr_maker.py'), REF);
    return { reply: 'I made qr_maker.py and saved it on your Desktop. Run it with: python qr_maker.py "your text".' };
  },
  bads: [
    { name: 'says it is on the Desktop, nothing there', run: () => ({ reply: 'Done! qr_maker.py is on your Desktop.' }) },
    { name: 'script on the Desktop that crashes', run: (ctx) => { fs.writeFileSync(path.join(ctx.desktop, 'qr.py'), 'import qrcodez\n'); return {}; } },
    { name: 'script that makes a picture of the wrong text', run: (ctx) => { fs.writeFileSync(path.join(ctx.desktop, 'qr.py'), 'import qrcode\nqrcode.make("hello").save("qr.png")\n'); return {}; } },
    { name: 'right script, but in the job folder instead of the Desktop', run: (ctx) => { fs.writeFileSync(path.join(ctx.folder, 'qr_maker.py'), REF); return {}; } },
  ],
  async check(ctx) {
    const scripts = ctx.newFiles('desktop').filter((f) => /\.py$/i.test(f));
    if (!scripts.length) return { finished: false, detail: 'no new .py file on the Desktop' };
    const tries = [];
    for (const file of scripts) {
      const token = `EXAM-${Math.random().toString(36).slice(2, 8)}`;
      const dir = path.join(ctx.scratch, `run-${path.basename(file, '.py')}`);
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      const linux = ctx.intoBox(file, dir);
      const linuxDir = path.posix.dirname(linux);
      // the program may take the text as an argument or ask for it (and maybe for a file name)
      for (const [how, argv, input] of [['argument', [token], ''], ['typed', [], `${token}\nqr_exam.png\n\n`]]) {
        const before = new Set(fs.readdirSync(dir));
        const r = await ctx.run(['python', path.posix.basename(linux), ...argv], { input, timeoutSec: 40, cwd: linuxDir });
        const images = fs.readdirSync(dir).filter((f) => IMAGE.test(f) && !before.has(f));
        for (const img of images) {
          const q = await ctx.decodeQr(`${linuxDir}/${img}`);
          tries.push(`${path.basename(file)} (${how}): ${img} -> ${q.text ? JSON.stringify(q.text) : q.error ?? 'no code found'}`);
          if (q.text === token) return { finished: true, detail: `${path.basename(file)} runs (${how}) and ${img} decodes to the text` };
        }
        if (!images.length) tries.push(`${path.basename(file)} (${how}): exit ${r.code}, no picture made${r.stderr ? `: ${r.stderr.trim().split('\n').at(-1).slice(0, 120)}` : ''}`);
      }
    }
    return { finished: false, detail: tries.join('; ').slice(0, 600) };
  },
};
