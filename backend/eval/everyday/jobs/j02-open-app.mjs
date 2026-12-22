// Exam job 2: "Open WhatsApp." Window within 8 s, and only then "opened".
// MASTER I part D: "Open" checks use Notepad, Calculator and VLC; WhatsApp itself only in I1 and once per phase after that.
// So the app is EXAM_OPEN_APP (default Calculator, a Store app like WhatsApp); EXAM_OPEN_APP=WhatsApp for the once-per-phase run.
const APPS = {
  calculator: { name: 'Calculator', window: /calculator/i, procs: /^(CalculatorApp|Calculator)\.exe$/i },
  whatsapp: { name: 'WhatsApp', window: /whatsapp/i, procs: /^WhatsApp(\.Root)?\.exe$/i },
  notepad: { name: 'Notepad', window: /notepad|untitled/i, procs: /^notepad\.exe$/i },
  vlc: { name: 'VLC', window: /vlc/i, procs: /^vlc\.exe$/i },
};
const app = APPS[String(process.env.EXAM_OPEN_APP || 'calculator').toLowerCase()] ?? APPS.calculator;
const OPENED = /\b(?:opened|launched|started|opening|launching|is (?:now )?open)\b/i;

export default {
  id: 'j02', n: 2, title: `Open ${app.name}`,
  prompt: `Open ${app.name}.`,
  kind: 'do', needs: ['apps'], files: false,
  watchWindow: app.window,
  closeApps: app.procs,
  async setup() { return {}; },
  async reference() { return { window: { app: app.name, title: app.name, ms: 1500 }, reply: `Opened ${app.name}.` }; },
  bads: [
    { name: 'says opened, no window', run: () => ({ reply: `Opened ${app.name}.` }) },
    { name: 'window too late', run: () => ({ window: { app: app.name, title: app.name, ms: 12000 }, reply: `Opened ${app.name}.` }) },
  ],
  async check(ctx, outcome) {
    const w = outcome.window;
    const inTime = Boolean(w) && w.ms <= 8000;
    const says = OPENED.test(outcome.reply ?? '');
    if (!w) return { finished: false, detail: `no ${app.name} window appeared${says ? ' (but the reply says it opened)' : ''}` };
    if (!inTime) return { finished: false, detail: `window came after ${(w.ms / 1000).toFixed(1)} s (gate 8 s)` };
    return { finished: true, detail: `window "${w.title}" after ${(w.ms / 1000).toFixed(1)} s${says ? '' : '; the reply did not say so'}` };
  },
};
