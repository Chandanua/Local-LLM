// MASTER I 3.11: the laptop brain sees at most 10 tools, one obvious tool per need. Picked by fixed rules from his words, before the first step, and then
// kept: a changed list would make the model server read the whole start again. This is about what it SEES, never about what it may do: a tool that is not in
// the list can still be called by its name (the prompt names them, with a few words each), goes through the same gate, and is shown from then on.
// Measured by eval/tools/picks.mjs.
import { toSomebody } from '../chat/router.js';

export const MAX_TOOLS = 10;

const w = (list) => new RegExp(`\\b(?:${list})\\b`, 'i');
// what lies in his folders: files by their kind, and the papers people name without saying "file"
const FILE = new RegExp(`${w('files?|folders?|downloads|documents|desktop|drive|disk|usb|pen ?drive|photos?|pictures?|images?|videos?|movies?|songs?|pdfs?|docs?|docx|xlsx?|pptx?|csv|excel|sheets?|spreadsheets?|slides|ppt|project|zip|notes?|report|essay|assignment|resume|cv|template|syllabus|invoices?|bills?|receipts?|letter|certificate|timetable|script|program|code|repo').source}|\\b[a-z]:\\\\|\\.\\w{2,4}\\b`, 'i');
const THE = w('my|this|these|that|those|the|all|every');
const SITE = new RegExp(`${w('website|web ?page|site|https?|www|browser|online|portal|web|internet|cart').source}|\\b[\\w-]+\\.(?:org|com|in|net|io|dev|gov|edu)\\b`, 'i');
const hit = (when, t) => (typeof when === 'function' ? when(t) : when.test(t));
const both = (a, b) => (t) => hit(a, t) && hit(b, t);
const any = (...list) => (t) => list.some((x) => hit(x, t));

// [tool, when his words call for it, weight]. A higher weight goes first when there are more than fit.
const NEEDS = [
  ['work_on', both(THE, FILE), 5],
  ['work_on', both(w('fix|change|edit|update|repair|add|fill|highlight|correct|improve|rename|merge|combine|split|convert|zip|unzip|compress|copy|run|execute|compile|read|summari[sz]e|translate|draw|chart|turn'), both(THE, FILE)), 8],
  ['look_in_folder', both(w('my|find|where|which|how many|list|biggest|largest|search|look|in|all|every|that|old'), FILE), 5],
  ['look_in_folder', both(w('open|show|play|find|where|biggest|largest|duplicates?|delete|remove|move|search|print'), FILE), 8],
  ['look_in_folder', /\b(?:open|play|print|show me) (?:my|the|that|this) (?!browser|calculator|calendar|settings|start menu|weather|internet)/i, 6], // "open my lesson plan": a file, most likely
  ['tidy_folder', both(w('tidy|sort|clean ?up|organi[sz]e|declutter|arrange|move'), FILE), 8],
  ['move_files', both(w('move|shift|transfer|copy|put'), FILE), 8],
  ['rename_files', both(w('rename|renaming|(?:new|other|better) names?|change the (?:file ?)?names?|name (?:them|these|those|my|the|all)'), FILE), 9],
  ['delete_files', w('delete|erase|throw away|trash|recycle bin|bin|get rid of|duplicates?'), 8],
  ['delete_files', both(w('remove|clear'), FILE), 6],
  ['save_to', both(w('merge|combine|split|convert|zip|unzip|extract|compress|copy|save|put|export|draw|make|create|write|prepare'), any(FILE, w('chart|graph|poster|card|table'))), 7],
  ['save_to', both(w('download'), w('to my|into|desktop|documents|downloads')), 6],
  ['save_to', w('(?:save|export|keep|note|write) (?:it|them|that|this|the|down)|new (?:word |excel )?(?:doc(?:ument)?|sheet|spreadsheet|presentation|file)'), 6],
  ['to_pdf', w('pdfs?'), 4],
  ['to_pdf', both(w('pdfs?'), w('turn|convert|save|export|make|as a|into a?|to')), 7],
  ['run_in_project', both(w('npm|tests?|build|start|run|dev server|lint|compile'), w('my|project|repo|app|site|program')), 6],
  ['push_project', both(w('push|publish|upload|commit'), w('git ?hub|gitlab|git|repo(?:sitory)?|commits?|code|project|branch|changes')), 9],
  ['delete_model', both(w('delete|remove|uninstall|get rid of|clear'), w('models?')), 9],
  ['open_app', w('open|launch|start|play|switch to|close|quit'), 7],
  ['open_path', w('open|show(?: me)?|play'), 6],
  ['list_windows', w('(?:which|what) (?:windows|apps|programs)|open windows|windows? (?:are|is) open|(?:all|every) (?:the )?(?:windows|apps|programs)|switch to|minimi[sz]e'), 7],
  // a program that is opened and then used, or a window something is done in
  ['use_app', any(w('in (?:notepad|calculator|excel|word|vlc|explorer|chrome|edge|paint|whatsapp|spotify|the app|settings)|click|press|type|button|menu|text field|window'),
    /\b(?:open|launch|start)\b.{2,40}\band (?:then )?(?:write|type|calculate|compute|fill|click|play|press|select|search|add|set|create|send|paste)\b/i,
    both(w('close|quit|minimi[sz]e'), w('windows?|app|program|browser|chrome|edge|it|everything'))), 7],
  ['send_message', any(both(w('send|write|tell|text|ask|inform|reply|wish|remind|drop|let'), w('whats ?app|telegram|signal|messages?|msg|chat|group|dm')), toSomebody), 9],
  ['send_mail', any(both(w('send|write|e-?mail|mail|forward|reply|tell|inform'), w('e-?mails?|mails?|gmail|outlook')), /\S@[\w-]+\.\w/), 9],
  ['sign_in', w('(?:log|sign) ?(?:me )?(?:in|into|on)(?: to)?|log ?in'), 8],
  ['screenshot', w('screen ?shots?|(?:on|at|of) (?:my|the|this) (?:screen|monitor|display)|see on|looks? like|snip|take a (?:picture|photo|snap) of|capture'), 8],
  ['clipboard_read', w('clipboard|copied|paste'), 7],
  ['clipboard_write', w('clipboard|copy (?:it|this|that|the)'), 7],
  ['media_key', w('pause|play|next (?:song|track)|previous|skip|music|song|media'), 6],
  ['set_level', w('volume|brightness|brighter|dimmer|darker|louder|quieter|softer|mute|unmute|sound|silent|loud|dim'), 9],
  ['power', w('shut ?down|restart|reboot|sleep|hibernate|lock|log ?(?:off|out)|sign out'), 9],
  ['power', both(w('turn (?:it )?off|switch (?:it )?off|power off|off'), w('pc|laptop|computer|system|machine')), 9],
  ['look_at_windows', w('battery|disk|space|ram|memory|cpu|slow|startup|start with windows|wi-?fi|bluetooth|network|ip|version of windows|updates?|installed|settings?|driver|printer|temperature|process(?:es)?|hang(?:s|ing)?|frozen'), 6],
  ['look_at_windows', w('pc|laptop|computer'), 3],
  ['change_windows', w('settings?|(?:dark|light|night|focus|airplane|tablet|game|silent) mode|do not disturb|theme|wallpaper|startup|start with windows|bluetooth|wi-?fi|hotspot|night light|battery saver|power plan|default|taskbar|turn (?:on|off)|enable|disable|switch (?:on|off)|time ?zone|language|keyboard|mouse|resolution|notifications?|hang(?:s|ing)?|frozen|not responding|automatically|inactivity|screen ?saver|bigger|smaller|text size|mirror|projector|second (?:screen|monitor)|cursor|clock'), 7],
  ['install_program', w('install|get me|set ?up|updates?|upgrade'), 8],
  ['remove_program', w('uninstall'), 9],
  ['remove_program', both(w('remove|get rid of|delete'), w('program|app|software|game')), 7],
  ['notify', w('notify|notification|tell me when|let me know'), 7],
  ['web_search', w('weather|news|price|latest|newest|version|current|compare|best|cheap(?:est)?|look up|search|find out|research|who|when|what|how (?:much|many|high|old|far)|error|web|internet|online|sources?|links?|facts?|about|report|essay|presentation|slides?|recipe|flights?|trains?|articles?|tutorials?|guide|templates?|printable|near me|nearby|local|schedule|timings?|rain'), 5],
  ['web_search', both(w('find|search|look'), w('chrome|edge|browser|google|documentation')), 7],
  ['browser_navigate', any(SITE, w('reviews?|compare|price|research|read .{0,30}page|look up|book|order|flights?|trains?')), 6],
  ['browser_snapshot', SITE, 4],
  ['browser_click', both(w('click|sign ?(?:up|in)|form|log ?in|button|book|order|cart|add|check my|fill|submit|apply'), SITE), 6],
  ['browser_type', both(w('form|fill|type|search (?:on|for)|sign ?(?:up|in)|log ?in|submit|apply'), SITE), 6],
  ['download', any(w('download|https?|from the (?:web|internet)|dataset|font'), both(w('get|find|free|need|want|use'), w('pictures?|photos?|images?|logo|icons?|clip ?art|background'))), 7],
  ['add_package', w('package|library|module|python|javascript|node|script|program|tool|app|game|maker|converter|bot|chart|graph'), 4],
  ['memory_search', w('remember|did i|told you|last time|my (?:birthday|address|name|sister|brother|mother|father|friend|college|exam)|usually|as (?:always|before)'), 5],
  ['memory_remember', w('remember|note that|keep in mind|do not forget|don\'t forget'), 6],
  ['search_workspace', w('code ?base|repo|where is'), 3],
  ['grep', w('bug|error|fix|refactor|code|function|test'), 4],
  ['apply_patch', w('fix|change|edit|bug|refactor|update|improve|code|replace|correct|add|repair'), 5],
];

// when no word gives it away, the kind of job does (brain/kinds.js)
const BY_KIND = {
  files: ['look_in_folder', 'work_on', 'tidy_folder', 'rename_files', 'move_files', 'delete_files'], code: ['apply_patch', 'add_package', 'grep', 'work_on'], documents: ['work_on', 'web_search', 'add_package', 'to_pdf'],
  research: ['web_search', 'browser_navigate', 'browser_snapshot', 'browser_find'], pictures: ['screenshot', 'look_in_folder', 'work_on'], windows: ['look_at_windows', 'change_windows', 'open_app', 'set_level', 'use_app'],
  study: ['web_search', 'work_on', 'add_package'],
};
const RANK = new Map([['finish', 100], ['run_shell', 90], ['write_file', 80], ['read_file', 70], ['save_to', 65], ['ask_him', 60]]);
// a wish about the PC itself ("turn the volume down", "lock it in an hour"): the box and its files are no help there
const MAKES = w('make|create|write|build|script|program|generate|draw|calculate|table|list|report|summary|merge|convert');
const IN_THE_BOX = ['run_shell', 'write_file', 'read_file'];
// What a tool is for, in a few words: for the ones that are not shown. One per line, and never "open", "lock" or "key" next to "his": the secret filter
// (brain/outgoing.js) would take that for a password and keep the whole job at home.
const FEW_WORDS = {
  add_package: 'add a Python or Node package', apply_patch: 'change part of a file', change_windows: 'change a setting of Windows', clipboard_read: 'what was copied', clipboard_write: 'put text on the clipboard',
  delete_files: 'files to the Recycle Bin', delete_model: 'remove an AI model from this laptop', download: 'fetch a file from the web', grep: 'search in your files', install_program: 'install or update a program', list_dir: 'files in your work folder',
  list_windows: 'which windows are there', look_at_windows: 'battery, disk, network, processes', look_in_folder: 'find files on this PC', media_key: 'play, pause, next song', memory_remember: 'keep a fact for later',
  memory_search: 'facts from earlier talks', move_files: 'files from one folder of his to another', notify: 'show a message', open_app: 'start a program or switch to it', open_path: 'show a file, a folder or a web page', push_project: 'commits of a project to GitHub', power: 'shut down, restart, sleep, lock the PC',
  read_file: 'read a file of your work folder', remove_program: 'uninstall a program', rename_files: 'new names for the files of a folder', run_in_project: 'npm or py in a project on this PC', run_shell: 'a command in your box', save_to: 'hand over a finished file',
  screenshot: 'see the screen', send_mail: 'write a mail and send it', send_message: 'write to somebody in a chat app', sign_in: 'show the page where he signs in to a website', search_workspace: 'search in a project', set_level: 'volume and brightness', tidy_folder: 'sort the files of a folder', to_pdf: 'Office file to PDF', use_app: 'click and type in a program',
  web_search: 'look something up on the web', work_on: 'get a copy of a file or folder of this PC', write_file: 'write a file', browser_navigate: 'read a web page', browser_snapshot: 'what the page shows',
  browser_find: 'find text on the page', browser_click: 'click on the page', browser_type: 'type on the page',
};
// more: names -> the lines for the prompt
export const moreTools = (more) => (more?.length ? `More tools, call them by name when you need one:\n${more.map((n) => (FEW_WORDS[n] ? `- ${n}: ${FEW_WORDS[n]}` : `- ${n}`)).join('\n')}` : '');

const LEAST = { look_in_folder: 1.5, work_on: 1.4, web_search: 1.3, list_dir: 1.2 }; // what nobody asked for by name, most likely first
// "... and put it on my Desktop" says where the result goes, nothing about files of his
const WHERE_TO = /\b(?:and |then )?(?:(?:put|save|store|keep|drop|leave|place) (?:it|them|that|this|the \w+) )?(?:on|in|to|onto|into) (?:my|the) (?:desktop|documents|downloads)(?: folder)?\b/gi;

// names: every tool this job may use. always: tools that must be there (a rule or a recipe of this job names them). -> { show: [names], more: [names] }
export function pickTools(names, { wish = '', kind = null, place = null, hisFiles = false, project = false, onlyWords = false, always = [], max = MAX_TOOLS } = {}) {
  if (names.length <= max) return { show: [...names], more: [] };
  const text = String(wish).slice(0, 1500).replace(place ? WHERE_TO : /$^/, ' ');
  const onPc = kind === 'windows' && !place && !hisFiles && !project && !FILE.test(text) && !MAKES.test(text);
  const score = new Map(names.map((name) => {
    let s = LEAST[name] ?? 0;
    const atLeast = (n) => { s = Math.max(s, n); };
    if (RANK.has(name) && (name !== 'save_to' || place || (hisFiles && !onlyWords))) atLeast(onPc && IN_THE_BOX.includes(name) ? 0 : RANK.get(name));
    if (project && ['grep', 'apply_patch', 'list_dir'].includes(name)) atLeast(50);
    if (hisFiles && ['apply_patch', 'list_dir'].includes(name)) atLeast(30);
    if (place && name === 'add_package') atLeast(3);
    if (BY_KIND[kind]?.includes(name)) atLeast(12);
    if (always.includes(name)) atLeast(95);
    for (const [tool, when, weight] of NEEDS) if (tool === name && hit(when, text)) atLeast(20 + weight);
    if (/__|^mcp_/.test(name) && name.split(/_+/).some((x) => x.length > 3 && new RegExp(`\\b${x}`, 'i').test(text))) atLeast(25); // a tool of a server he added himself
    return [name, s];
  }));
  // fewer than ten when nothing speaks for the others: every tool more is one more to go wrong with
  const best = new Set(names.filter((n) => score.get(n) > (onPc ? 2 : 0)).sort((a, b) => score.get(b) - score.get(a)).slice(0, max));
  return { show: names.filter((n) => best.has(n)), more: names.filter((n) => !best.has(n)) };
}
