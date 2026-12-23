// MASTER I 3.11: the laptop brain sees at most 10 tools, one obvious tool per need. Picked by fixed rules from his words, before the first step, and then
// kept: a changed list would make the model server read the whole start again. This is about what it SEES, never about what it may do: a tool that is not in
// the list can still be called by its name (the prompt names them), goes through the same gate, and is shown from then on.
export const MAX_TOOLS = 10;

const w = (list) => new RegExp(`\\b(?:${list})\\b`, 'i');
const FILE = w('files?|folders?|downloads|desktop|documents|drive|usb|photos?|pictures?|images?|pdfs?|docx?|xlsx?|pptx?|csv|project|zip');
// [tool, words that call for it, weight]. A higher weight goes first when there are more than fit.
const NEEDS = [
  ['work_on', w('my|this|these|that|those|the (?:file|folder|project)'), 4, FILE],
  ['look_in_folder', w('my|find|where|which|how many|list|biggest|largest|search|look|in'), 5, FILE],
  ['tidy_folder', w('tidy|sort|clean ?up|organi[sz]e|rename|declutter'), 8, FILE],
  ['delete_files', w('delete|remove|erase|throw away|trash|recycle bin|bin|get rid of|duplicates?'), 8],
  ['to_pdf', w('pdfs?'), 6],
  ['run_in_project', w('npm|tests?|build|start|run|dev server|lint'), 5, w('my|project|repo|app|site')],
  ['open_app', w('open|launch|start|play|switch to|close'), 7],
  ['open_path', w('open|show(?: me)?|play'), 6],
  ['list_windows', w('windows? (?:are|is|open)|open windows|which (?:apps|programs)'), 6],
  ['use_app', w('in (?:notepad|calculator|excel|word|vlc|explorer|chrome|edge|paint|whatsapp|spotify|the app|settings)|click|press|type|button|menu|field|window'), 7],
  ['screenshot', w('screen|screenshot|see on|looks? like'), 6],
  ['clipboard_read', w('clipboard|copied|paste'), 7],
  ['clipboard_write', w('clipboard|copy (?:it|this|that|the)'), 6],
  ['media_key', w('pause|play|next (?:song|track)|previous|skip|music|song|mute|media'), 6],
  ['set_level', w('volume|brightness|brighter|dimmer|darker|louder|quieter|softer|mute|unmute|sound'), 9],
  ['power', w('shut ?down|restart|reboot|sleep|hibernate|lock|log ?(?:off|out)|sign out'), 9],
  ['look_at_windows', w('battery|disk|space|ram|memory|cpu|slow|startup|wi-?fi|bluetooth|network|ip|version of windows|updates?|installed|settings?|driver|printer|temperature|process(?:es)?|pc|laptop|computer'), 6],
  ['change_windows', w('settings?|dark mode|light mode|theme|wallpaper|startup|bluetooth|wi-?fi|night light|default|taskbar|turn (?:on|off)|enable|disable|switch (?:on|off)|time ?zone|resolution|notifications?'), 7],
  ['install_program', w('install|get me|set ?up|update|upgrade'), 8],
  ['remove_program', w('uninstall|remove|get rid of'), 7, w('program|app|software|uninstall')],
  ['notify', w('notify|notification|tell me when|let me know'), 5],
  ['web_search', w('weather|news|price|latest|newest|version|current|compare|best|look up|search|find out|research|who|when|what|how (?:much|many|high|old|far)|error|web|internet|online|sources?|links?|facts?|about|report|essay|presentation|slides?'), 5],
  ['browser_navigate', w('website|web ?page|site|https?|www|browser|online|internet|reviews?|compare|price|research|read .{0,30}page|look up'), 6],
  ['browser_snapshot', w('website|web ?page|site|https?|www|browser|online|research|compare'), 3],
  ['browser_click', w('click|sign ?up|form|log ?in|button|website|book|order'), 4, w('website|web ?page|site|https?|www|browser|online|form')],
  ['browser_type', w('form|fill|type|search on'), 4, w('website|web ?page|site|https?|www|browser|online|form')],
  ['download', w('download|https?|from the (?:web|internet)|dataset|font'), 7],
  ['add_package', w('package|library|module|python|javascript|node|script|program|tool|app|game|maker|converter|bot|chart|graph'), 4],
  ['memory_search', w('remember|did i|told you|last time|my (?:birthday|address|name|sister|brother|mother|father|friend|college|exam)|usually|as (?:always|before)'), 5],
  ['memory_remember', w('remember|note that|keep in mind|do not forget|don\'t forget'), 6],
  ['search_workspace', w('project|code ?base|repo|where is'), 3],
  ['grep', w('find|search|where|bug|error|fix|refactor|rename|code|function|test'), 4],
  ['apply_patch', w('fix|change|edit|bug|refactor|update|rename|improve|code|add|replace|correct'), 5],
];
const RANK = new Map([['finish', 100], ['run_shell', 90], ['write_file', 80], ['read_file', 70], ['save_to', 65], ['ask_him', 60]]);

// names: every tool this job may use. always: tools that must be there (a rule or a recipe of this job names them). -> { show: [names], more: [names] }
export function pickTools(names, { wish = '', place = null, hisFiles = false, project = false, always = [], max = MAX_TOOLS } = {}) {
  if (names.length <= max) return { show: [...names], more: [] };
  const text = String(wish).slice(0, 1500);
  const score = new Map();
  for (const name of names) {
    let s = 0;
    if (name === 'save_to') s = place || hisFiles ? RANK.get(name) : 2; else if (RANK.has(name)) s = RANK.get(name);
    if (project && ['grep', 'apply_patch', 'list_dir'].includes(name)) s = 50;
    if (hisFiles && ['apply_patch', 'list_dir'].includes(name)) s = 30;
    if (place && name === 'add_package') s = 3;
    if (name === 'look_in_folder') s = Math.max(s, 1.5); // what nobody asked for by name, most likely first
    if (name === 'work_on') s = Math.max(s, 1.4);
    if (name === 'web_search') s = Math.max(s, 1.3);
    if (name === 'list_dir') s = Math.max(s, 1.2);
    if (always.includes(name)) s = Math.max(s, 95);
    for (const [tool, words, weight, also] of NEEDS) if (tool === name && words.test(text) && (!also || also.test(text))) s = Math.max(s, 20 + weight);
    if (/__|^mcp_/.test(name)) { const word = name.split(/_+/).find((x) => x.length > 3 && new RegExp(`\\b${x}`, 'i').test(text)); if (word) s = Math.max(s, 25); }
    score.set(name, s);
  }
  const best = new Set([...names].sort((a, b) => score.get(b) - score.get(a)).slice(0, max));
  return { show: names.filter((n) => best.has(n)), more: names.filter((n) => !best.has(n)) };
}
