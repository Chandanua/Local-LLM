// Builds the binary eval fixtures with headless Edge: auth-flow.pdf from auth-flow.md, and the screenshot PNG.
// The results are committed; run this only to change them (node backend/eval/make-fixtures.mjs).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const work = mkdtempSync(path.join(os.tmpdir(), 'llm-fixtures-'));
const escape = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Headings and paragraphs are all the source uses. Every "## " section starts on a new page.
function toHtml(markdown) {
  return markdown.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean).map((block, i) => {
    const heading = block.match(/^(#{1,3}) (.*)$/);
    if (!heading) return `<p>${escape(block)}</p>`;
    const level = heading[1].length;
    return `<h${level}${level === 2 && i > 1 ? ' class="new-page"' : ''}>${escape(heading[2])}</h${level}>`;
  }).join('\n');
}

function edge(args, html) {
  const page = path.join(work, `page-${Math.random().toString(36).slice(2)}.html`);
  writeFileSync(page, html, 'utf8');
  execFileSync(EDGE, ['--headless=new', '--disable-gpu', `--user-data-dir=${path.join(work, 'profile')}`, ...args, pathToFileURL(page).href], { stdio: 'ignore', timeout: 60000 });
}

const style = 'body{font:12pt Georgia,serif;margin:0;line-height:1.45} h1{font-size:20pt} h2{font-size:15pt} .new-page{break-before:page} @page{margin:20mm}';
edge(['--no-pdf-header-footer', `--print-to-pdf=${path.join(DIR, 'auth-flow.pdf')}`],
  `<!doctype html><meta charset="utf-8"><style>${style}</style>${toHtml(readFileSync(path.join(DIR, 'source', 'auth-flow.md'), 'utf8').replace(/\r\n/g, '\n'))}`);

const lines = readFileSync(path.join(DIR, 'source', 'payment-error.txt'), 'utf8').split(/\r?\n/).filter((l) => l.trim());
edge(['--window-size=900,520', `--screenshot=${path.join(DIR, 'payment-error.png')}`],
  `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#e9edf2;font:26px Arial,sans-serif;color:#1b1f24">
<div style="margin:40px auto;width:640px;background:#fff;border:2px solid #b42318;border-radius:12px;padding:30px 40px">
<div style="font-size:36px;font-weight:bold;color:#b42318;margin-bottom:18px">${escape(lines[0])}</div>
${lines.slice(1, -1).map((l) => `<div style="margin:12px 0">${escape(l)}</div>`).join('')}
<div style="margin-top:24px;display:inline-block;background:#1d4ed8;color:#fff;padding:10px 34px;border-radius:8px">${escape(lines.at(-1))}</div></div></body>`);

console.log('written: auth-flow.pdf, payment-error.png');
