// P5.6: the Windows actions as agent tools. Each tool only validates its arguments (zod + the host's own checks) and calls the host (sandbox/host.js,
// fixed PowerShell templates). Policy (backend/policy.json): list_windows, media_key and notify are allowed; open_path, open_app, clipboard_read,
// clipboard_write and screenshot ask. A screenshot returns its picture in `images` (base64): the agent loop takes it out of the result before
// the result is stored or shown, and attaches it to the next message as an image for the model.
// MASTER I, I1 B3: open_app takes any installed app's name (the Start menu list), and its result says whether the window really came.
import { z } from 'zod';
import { defineTool, errorResult } from './registry.js';
import { CLIPBOARD_MAX, HostError, MEDIA_KEYS, NOTIFY_MAX, SCREEN_MAX_WIDTH } from '../sandbox/host.js';

const wrap = (fn) => async (args, ctx) => {
  try {
    return await fn(args, ctx);
  } catch (err) {
    // (NOT_FOUND / AMBIGUOUS of open_app: the names to offer, without their Windows ids)
    if (err instanceof HostError) return errorResult(err.code, err.message, Array.isArray(err.candidates) ? { candidates: err.candidates.map((c) => c.name) } : {});
    throw err;
  }
};
const opts = (ctx) => ({ signal: ctx?.signal });
const short = (v, n) => (String(v).length > n ? `${String(v).slice(0, n)}...` : String(v));

export function createHostTools(host) {
  const names = host.appNames();
  const appsOn = typeof host.canOpenApps === 'function' ? host.canOpenApps() : names.length > 0;
  const resolveApp = async (name) => (host.resolveApp ? host.resolveApp(name) : { source: 'list', ...host.checkApp(name) });
  const tools = [
    defineTool({
      name: 'open_path',
      description: 'Open a folder or a document (text, PDF, picture, Office file, audio, video) on this PC with its normal app, or open an https:// web address in the default browser. Only folders listed in the settings are allowed; programs and scripts are never opened.',
      inputSchema: z.object({ target: z.string().min(1).max(2000).describe('An absolute path inside an allowed folder, or an https:// address') }).strict(),
      readOnly: false, risk: 'medium', online: ({ target }) => /^\s*https?:/i.test(String(target ?? '')),
      precheck: wrap(async ({ target }) => { host.checkTarget(target); return null; }),
      preview: async ({ target }) => {
        try {
          const t = host.checkTarget(target);
          return t.kind === 'url' ? `Open this web address in your normal browser:\n${t.href}` : `Open this ${/\.[a-z0-9]+$/i.test(t.path) ? 'file' : 'folder'} with its normal app:\n${t.path}`;
        } catch (err) { return `open_path ${short(target, 200)} (refused: ${err.message})`; }
      },
      execute: wrap(({ target }, ctx) => host.openPath({ target }, opts(ctx))),
    }),
    ...(appsOn ? [defineTool({
      name: 'open_app',
      description: 'Open an installed app by its name, e.g. WhatsApp, Calculator. Tells you if the window really opened.',
      inputSchema: z.object({ name: z.string().min(1).max(80).describe('The app name as the user said it, e.g. WhatsApp') }).strict(),
      readOnly: false, risk: 'medium',
      // a name that fits no app, or two, comes back before anyone is asked
      precheck: wrap(async ({ name }) => { await resolveApp(name); return null; }),
      preview: async ({ name }) => {
        try {
          const a = await resolveApp(name);
          return a.source === 'start' ? `Open the app ${a.name} (from the Start menu).` : `Open the app ${a.name}:\n${a.exe}`;
        } catch (err) { return `open_app ${short(name, 60)} (refused: ${err.message})`; }
      },
      execute: wrap(({ name }, ctx) => host.openApp({ name }, opts(ctx))),
    })] : []),
    defineTool({
      name: 'list_windows',
      description: 'List the windows that are open on this PC: the app and the window title.',
      inputSchema: z.object({}).strict(),
      readOnly: true,
      execute: wrap((_args, ctx) => host.listWindows(opts(ctx))),
    }),
    defineTool({
      name: 'clipboard_read',
      description: 'Read the text on the clipboard (at most 4,000 characters are returned).',
      inputSchema: z.object({}).strict(),
      readOnly: true, risk: 'medium', alwaysAsk: true,
      preview: async () => 'Read the text that is on your clipboard and show it to the assistant.',
      execute: wrap((_args, ctx) => host.clipboardRead(opts(ctx))),
    }),
    defineTool({
      name: 'clipboard_write',
      description: `Replace the clipboard with this text (at most ${CLIPBOARD_MAX} characters).`,
      inputSchema: z.object({ text: z.string().max(CLIPBOARD_MAX) }).strict(),
      readOnly: false, risk: 'medium', alwaysAsk: true,
      precheck: wrap(async ({ text }) => { if (text.includes('\0')) throw new HostError('BAD_TEXT', 'text must not contain a NUL character'); return null; }),
      // the card shows ALL of the text: what you approve is what lands on the clipboard
      preview: async ({ text }) => `Put this text on your clipboard (${text.length} characters; what is there now is replaced):\n\n${text}`,
      execute: wrap(({ text }, ctx) => host.clipboardWrite({ text }, opts(ctx))),
    }),
    defineTool({
      name: 'media_key',
      description: `Press a media key: ${Object.keys(MEDIA_KEYS).join(', ')}. (play and pause are the same Windows key: it toggles.)`,
      inputSchema: z.object({ key: z.enum(Object.keys(MEDIA_KEYS)) }).strict(),
      readOnly: false, risk: 'low',
      execute: wrap(({ key }, ctx) => host.mediaKey({ key }, opts(ctx))),
    }),
    defineTool({
      name: 'notify',
      description: `Show a Windows notification (title and body, each at most ${NOTIFY_MAX} characters).`,
      inputSchema: z.object({ title: z.string().max(NOTIFY_MAX).optional(), body: z.string().min(1).max(NOTIFY_MAX) }).strict(),
      readOnly: false, risk: 'low',
      execute: wrap(({ title, body }) => host.notify({ title, body })),
    }),
    defineTool({
      name: 'screenshot',
      description: `Look at the screen: takes a picture of one monitor (0 is the primary), shrinks it to at most ${SCREEN_MAX_WIDTH} pixels wide and shows it to you in the next message. Set ocr to true only when you need exact text from the screen; it is then also read out as text. The picture is not saved.`,
      inputSchema: z.object({ monitor: z.number().int().min(0).max(7).optional(), ocr: z.boolean().optional() }).strict(),
      readOnly: true, risk: 'high', alwaysAsk: true,
      preview: async ({ monitor, ocr }) => `Take a picture of your screen (monitor ${monitor ?? 0}${(monitor ?? 0) === 0 ? ', the primary one' : ''}), shrink it to at most ${SCREEN_MAX_WIDTH} px wide and show it to the local model on this PC.${ocr ? ' Its text is also read with OCR.' : ''}\nThe screen may show private things. The picture is not saved and does not leave this PC.`,
      execute: wrap(async ({ monitor, ocr }, ctx) => {
        const shot = await host.screenshot({ monitor, ocr }, opts(ctx));
        return {
          width: shot.width, height: shot.height, bytes: shot.bytes, monitors: shot.monitors, monitor: monitor ?? 0,
          ...(shot.text !== undefined ? { text: shot.text } : {}),
          note: 'The picture is attached to the next message.',
          images: [shot.base64],
        };
      }),
    }),
  ];
  return tools;
}
