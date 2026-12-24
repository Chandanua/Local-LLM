// MASTER I, I2, 2.4: asking is one line, Yes or No. At most 12 words, the thing and the number in it, written by code from the real action.
import { describe, expect, it } from 'vitest';
import { askAbout, askForAll, countWords, offlineQuestion } from '../../src/permissions/question.js';
import { LINES, UNKNOWN } from '../../src/permissions/switches.js';

const run = { workspace: 'E:\\Projects\\StayNet', jobFolder: false };
const q = (line, name, args = {}, facts) => askAbout(line, { name, args }, { run, facts });

describe('the questions of MASTER I', () => {
  it.each([
    ['del', 'delete_files', { paths: Array.from({ length: 14 }, (_, i) => `E:\\Old\\${i}.zip`) }, { count: 14 }, 'Move 14 files to the Recycle Bin?'],
    ['del', 'delete_files', { paths: ['E:\\Old\\setup.exe'] }, { count: 1 }, 'Move setup.exe to the Recycle Bin?'],
    ['mdl', 'delete_model', { name: 'qwen2.5-coder' }, { size: 4.7e9 }, 'Delete the model qwen2.5-coder, 4.7 GB?'],
    ['mdl', 'replace_model', { to: 'qwen3.5:9b' }, { from: 'qwen3.5:4b', to: 'qwen3.5:9b', installed: true }, 'Think with qwen3.5:9b instead of qwen3.5:4b from now on?'],
    ['mdl', 'replace_model', { to: 'granite4.2:3b' }, { from: 'qwen3.5:4b', to: 'granite4.2:3b', size: 2.2e9 }, 'Download granite4.2:3b, 2.2 GB, and think with it from now on?'],
    ['git', 'push_project', {}, { commits: 3 }, 'Push 3 commits to GitHub?'], ['git', 'push_project', {}, { commits: 1 }, 'Push 1 commit to GitHub?'], ['git', 'run_shell', { command: 'git push' }, undefined, 'Push StayNet to GitHub?'],
    ['msg', 'send_message', { to: 'Amma', text: 'I will be 10 minutes late' }, undefined, 'Send “I will be 10 minutes late” to Amma?'],
    ['msg', 'send_mail', { to: 'anna@example.com', subject: 'Exam dates', text: 'Hi' }, undefined, 'Send the mail “Exam dates” to anna@example.com?'],
    ['inst', 'install_program', { name: 'VLC' }, { publisher: 'VideoLAN' }, 'Install VLC from VideoLAN?'], ['inst', 'remove_program', { name: 'VLC' }, undefined, 'Remove the program VLC?'],
    ['win', 'change_windows', { command: 'x' }, { say: 'turn off 3 programs that start with Windows' }, 'Turn off 3 programs that start with Windows?'], ['win', 'change_windows', { command: 'powercfg /x' }, undefined, 'Change this setting of Windows?'],
    ['form', 'send_form', { site: 'https://www.example.com/contact', fields: { name: 'C', mail: 'c@example.com' } }, undefined, 'Send the form on example.com with your name and mail?'],
    ['form', 'sign_in', { site: 'https://github.com/login' }, undefined, 'Open the sign-in of github.com for you?'], ['form', 'browser_click', { target: 'e1' }, { element: { role: 'button', name: 'Submit' }, url: 'https://example.com/a' }, 'Press “Submit” on example.com?'],
    ['cfile', 'show_project', { project: 'E:\\Projects\\StayNet' }, undefined, 'Show StayNet’s files to the big brain?'],
    ['pow', 'power', { action: 'shutdown' }, undefined, 'Shut down the PC now?'], ['pow', 'power', { action: 'restart' }, undefined, 'Restart the PC now?'], ['pow', 'power', { action: 'sleep' }, undefined, 'Put the PC to sleep now?'],
    ['edit', 'write_file', { path: 'src/a.js' }, undefined, 'Change files in StayNet for this job?'], ['desk', 'save_to', { path: 'out/qr_maker.py', place: 'desktop' }, undefined, 'Save qr_maker.py to your Desktop?'], ['desk', 'save_to', { path: 'a.txt', name: 'My list', place: 'documents' }, undefined, 'Save My list to your Documents?'],
    ['any', 'change_file', { path: 'E:\\Uni\\Thesis\\intro.docx' }, undefined, 'Change files in your folder Thesis?'], ['pc', 'look_in_folder', { path: 'E:\\Uni\\Thesis' }, undefined, 'Read your folder Thesis?'],
    ['cmd', 'run_shell', { command: 'python a.py' }, undefined, 'Run code in my safe box for this job?'], ['pkg', 'add_package', { names: ['qrcode'] }, undefined, 'Add the package qrcode?'], ['pkg', 'add_package', { names: ['qrcode', 'pillow', 'numpy'] }, undefined, 'Add 3 packages: qrcode, pillow and numpy?'],
    ['apps', 'open_app', { name: 'WhatsApp' }, undefined, 'Open WhatsApp?'], ['apps', 'open_path', { target: 'E:\\Uni\\notes.pdf' }, undefined, 'Open notes.pdf?'], ['hand', 'use_app', { app: 'Notepad' }, undefined, 'Use Notepad with mouse and keyboard?'],
    ['web', 'web_search', { query: 'x' }, undefined, 'Look things up on the web for this job?'], ['web', 'open_path', { target: 'https://www.python.org/a' }, undefined, 'Open python.org in your browser?'], ['click', 'browser_click', { target: 'e1' }, { url: 'https://www.irctc.co.in/nget' }, 'Click and type on irctc.co.in for this job?'],
    ['dl', 'download', { url: 'https://huggingface.co/a/b/model.gguf' }, { size: 2.2e9 }, 'Download model.gguf, 2.2 GB, from huggingface.co?'], ['cloud', 'ask_brain', {}, undefined, 'Think with a big brain on the internet for this?'],
    ['scr', 'screenshot', {}, undefined, 'Look at your screen?'], ['scr', 'list_windows', {}, undefined, 'Look at your open windows?'], ['clip', 'clipboard_read', {}, undefined, 'Read your clipboard?'], ['clip', 'clipboard_write', { text: 'hello' }, undefined, 'Put this text on your clipboard?'],
    ['mem', 'memory_remember', { predicate: 'likes', object: 'filter coffee' }, undefined, 'Remember “likes filter coffee”?'], [UNKNOWN, 'make_coffee', { strong: true }, undefined, 'Use the tool make coffee?'],
  ])('%s %s %j', (line, name, args, facts, question) => { expect(q(line, name, args, facts).question).toBe(question); });
});

describe('at most 12 words, whatever comes in', () => {
  const LONG = ['My very long report about everything that happened in the year 2026 final final version 3.docx', 'x'.repeat(400), '', ' ', '“quotes” and\nline\tbreaks', '<b>bold</b> `code` **stars**', 'ünïcödé 文件 पत्र.pdf', '\u202Egnp.exe', '1 2 3 4 5 6 7 8 9 10 11 12 13 14 15'];
  const CASES = {
    del: (t) => ['delete_files', { paths: [`E:\\x\\${t}`] }, { count: 1 }], mdl: (t) => ['delete_model', { name: t }, { size: 5e9 }], git: (t) => ['push_project', { name: t }, { commits: 1234567 }], msg: (t) => ['send_message', { to: t, text: t }], inst: (t) => ['install_program', { name: t }, { publisher: t }],
    win: (t) => ['change_windows', { command: t }, { say: t }], form: (t) => ['send_form', { site: 'https://a-very-long-name-of-a-site.example.com', fields: { [t || 'a']: t, b: t, c: t } }], cfile: (t) => ['show_project', { project: `E:\\${t}` }], pow: () => ['power', { action: 'restart', at: '23:15' }],
    edit: () => ['write_file', { path: 'a' }], any: (t) => ['change_file', { path: `E:\\${t}\\a.txt` }], desk: (t) => ['save_to', { path: t, place: 'downloads' }], pc: (t) => ['look_in_folder', { path: `E:\\${t}` }], cmd: (t) => ['run_shell', { command: t }], pkg: (t) => ['add_package', { names: [t, t, t, t, t, t, t] }], apps: (t) => ['open_app', { name: t }],
    hand: (t) => ['use_app', { app: t }], web: () => ['web_search', {}], click: (t) => ['browser_type', { text: t }, { url: 'https://example.com' }], dl: (t) => ['download', { url: `https://example.com/${encodeURIComponent(t)}` }, { size: 1 }], cloud: () => ['ask_brain', {}], scr: () => ['screenshot', {}], clip: (t) => ['clipboard_write', { text: t }], mem: (t) => ['memory_remember', { predicate: t, object: t }],
    [UNKNOWN]: (t) => [`x${t}`, { a: t }],
  };
  it('knows every line of Control', () => { expect(Object.keys(CASES).sort()).toEqual([...Object.keys(LINES), UNKNOWN].sort()); });
  it.each(Object.keys(CASES))('%s', (line) => {
    for (const t of LONG) for (const facts of [undefined, null]) {
      const [name, args, f] = CASES[line](t); const a = askAbout(line, { name, args }, { run: { ...run, workspace: `E:\\${t}` }, facts: facts === null ? undefined : f });
      expect(countWords(a.question), a.question).toBeLessThanOrEqual(12); expect(a.question, a.question).toMatch(/^\S.*\?$/); expect(a.question).not.toMatch(/[\n\t`<>*\u202A-\u202E]|undefined|null|NaN|\[object/); expect(a.question.length).toBeLessThan(170);
      expect(a.scope).toEqual(expect.any(String)); expect(a.covers).toMatch(/^Counts for .+\.$/);
    }
  });
});

describe('what the yes covers, and the details', () => {
  it('a switch: the job, the app, the site or the folder; a big thing: only this one', () => {
    expect(q('cmd', 'run_shell', { command: 'a' }).scope).toBe(q('cmd', 'run_shell', { command: 'b' }).scope); expect(q('apps', 'open_app', { name: 'WhatsApp' }).scope).not.toBe(q('apps', 'open_app', { name: 'Excel' }).scope); expect(q('apps', 'open_app', { name: 'whatsapp ' }).scope).toBe(q('apps', 'open_app', { name: 'WhatsApp' }).scope);
    expect(q('desk', 'save_to', { path: 'a', place: 'desktop' }).scope).toBe(q('desk', 'save_to', { path: 'b', place: 'desktop' }).scope); expect(q('desk', 'save_to', { path: 'a', place: 'desktop' }).covers).toBe('Counts for new files there in this job.');
    expect(q('click', 'browser_click', {}, { url: 'https://a.example/1' }).scope).toBe(q('click', 'browser_type', {}, { url: 'https://a.example/2' }).scope);
    expect(q('del', 'delete_files', { paths: ['E:\\a'] }, { count: 1 }).scope).not.toBe(q('del', 'delete_files', { paths: ['E:\\b'] }, { count: 1 }).scope); expect(q('del', 'delete_files', { paths: ['E:\\a'] }, { count: 1 }).covers).toBe('Counts for this one only.');
    expect(q('msg', 'send_message', { to: 'A', text: 'x' }).scope).not.toBe(q('msg', 'send_message', { to: 'A', text: 'y' }).scope); expect(q('cfile', 'show_project', { project: 'E:\\Projects\\StayNet' }).covers).toBe('Counts for this project until you take it back in Control.');
  });
  it('the exact words of a message, the whole command and the fields of a form are always shown', () => {
    const long = `${'I am on my way and '.repeat(8)}I bring milk`;
    expect(q('msg', 'send_message', { to: 'Amma', text: long })).toMatchObject({ details: expect.stringContaining(long), open: true }); expect(q('win', 'change_windows', { command: 'powercfg /x' })).toMatchObject({ details: expect.stringContaining('powercfg /x'), open: true });
    expect(q('form', 'send_form', { site: 'https://a.example', fields: { mail: 'c@example.com' } })).toMatchObject({ details: expect.stringContaining('c@example.com'), open: true }); expect(q('del', 'delete_files', { paths: ['E:\\a.txt', 'E:\\b.txt'] }, { count: 2 }).details).toContain('E:\\b.txt');
  });
});

describe('several things at once', () => {
  const vlc = q('inst', 'install_program', { name: 'VLC' }, { publisher: 'VideoLAN' }); const del = q('del', 'delete_files', { paths: Array.from({ length: 14 }, (_, i) => `E:\\${i}`) }, { count: 14 }); const push = q('git', 'push_project', {}, { commits: 3 }); const msg = q('msg', 'send_message', { to: 'Amma', text: 'late' });
  it('one question, and the whole list under it', () => {
    expect(askForAll([vlc, del])).toMatchObject({ question: 'Do these 2 things: install VLC and delete 14 files?', open: true, details: ['Install VLC from VideoLAN', 'Move 14 files to the Recycle Bin', '', 'Move 14 files to the Recycle Bin:', ...Array.from({ length: 14 }, (_, i) => `E:\\${i}`)].join('\n') }); // every name can be read before the yes
    expect(askForAll([vlc, del, push]).question).toBe('Do these 3 things: install, delete and push?'); expect(askForAll([vlc, del, push, msg, vlc]).question).toBe('Do the 5 things below?');
    for (const list of [[vlc, del], [del, push], [msg, del], [vlc, del, push], [vlc, del, push, msg]]) expect(countWords(askForAll(list).question)).toBeLessThanOrEqual(12);
  });
});

it('offline by choice stays one short question', () => { for (const t of ['web_search', 'open_path', 'browser_navigate']) expect(countWords(offlineQuestion(t))).toBeLessThanOrEqual(12); });
