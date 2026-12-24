// "Find the 10 biggest files in this folder and any duplicates", "how big is my Downloads folder", "rename these photos by the date they were taken": wishes about
// one of his folders that code understands completely and answers by itself, the same with every brain and without the internet. Anything more ("... and delete
// them", "that I have not used this year") goes to the brain, which has the same tools.
import path from 'node:path';
import { and, IN, many, notDone, PLACE, plain, WHERE, whichFolder } from './by-code.js';

const NUMBER = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20 };
const N = `(\\d{1,2}|${Object.keys(NUMBER).join('|')})`;
const ASKS = "(?:(?:find|list|show(?: me)?|give me|tell me|get(?: me)?|search for|look for|check for|are there|is there|do i have|what are|what is|what's|which are|which is|what|which)\\s+)?";
const THINGS = '(files?|things?|items?|photos?|pictures?|images?|videos?|movies?|songs?|documents?|pdfs?)';
const IN_IT = new RegExp(`${IN}(?=\\s*(?:$|[,;]|and\\b|plus\\b|as well\\b|(?:are|is) (?:the )?(?:biggest|largest|heaviest|newest|latest)\\b))`, 'i');
const BIGGEST = '(biggest|largest|heaviest|newest|latest|most recent)';
const TOP = new RegExp(`^${ASKS}(?:all )?(?:the |my )?(?:${N}\\s+)?${BIGGEST}(?:\\s+${N})?(?:\\s+${THINGS})?$|^which\\s+${THINGS}\\s+(?:are|is)\\s+(?:the )?${BIGGEST}$|^what(?:'s| is|)\\s+(?:taking|takes|using|uses|eating)(?: up)? (?:the )?most (?:of the )?space$`, 'i');
const SAME = new RegExp(`^${ASKS}(?:if there are |whether there are )?(?:any |all the |all |the )?(?:(?:duplicated?|identical|double|doubled)(?:\\s+${THINGS})?|duplicates|${THINGS} (?:that|which) are (?:there )?(?:twice|double|the same|identical|duplicates)|${THINGS} there twice)$`, 'i');
const COUNT = new RegExp(`^(?:how many|(?:${ASKS})?(?:the )?(?:total )?number of|count(?: up)?(?: (?:all|the|my))*) ${THINGS}(?: are(?: there)?| do i have| have i)?$`, 'i');
const SIZE = new RegExp(`^(?:how (?:big|large) is|(?:what(?:'s| is) |tell me |show me |give me |check |find )?(?:the )?(?:total |full )?size of|how much (?:space|room|storage) (?:does|is))\\s+${PLACE}(?:\\s+(?:take|use|need|have|taking|using)(?: up)?)?(?:\\s+in (?:[mgk]b|(?:mega|giga|kilo)bytes|size|total))?$`, 'i');
const onlyOf = (word) => { const w = String(word ?? '').toLowerCase().replace(/s$/, ''); return ['photo', 'picture', 'image'].includes(w) ? 'photos' : ['video', 'movie'].includes(w) ? 'videos' : w === 'song' ? 'music' : w === 'document' ? 'documents' : w === 'pdf' ? '*.pdf' : null; };

// -> { top: { by: 'size'|'date', n }, same, count, only } with what he wants of it, or null
export function parseFolderLook(message) {
  const all = plain(message); if (all.length > 400) return null;
  for (const text of [all, all.replace(WHERE, '')]) {
    if (SIZE.test(text)) return { count: true };
    if (!IN_IT.test(text)) continue;
    const parts = text.replace(IN_IT, '').split(/\s*(?:,\s*and\b|,|;|\band\b|\bplus\b|\bas well as\b)\s*/i).map((p) => p.trim()).filter(Boolean);
    const out = {}; const only = new Set(); let whole = parts.length > 0 && parts.length <= 3;
    for (const p of parts) {
      const top = TOP.exec(p); const same = top ? null : SAME.exec(p); const count = top || same ? null : COUNT.exec(p); const m = top ?? same ?? count;
      if (!m || (top && out.top) || (same && out.same)) { whole = false; break; }
      if (top) { const n = top[1] ?? top[3]; const one = /^(?!.*s$)\w/i.test(top[4] ?? ''); out.top = { by: /newest|latest|recent/i.test(top[2] ?? top[6] ?? '') ? 'date' : 'size', n: n ? NUMBER[n.toLowerCase()] ?? Number(n) : one ? 1 : 10 }; only.add(onlyOf(top[4] ?? top[5])); }
      if (same) { out.same = true; only.add(onlyOf(same[1] ?? same[2])); }
      if (count) { out.count = true; only.add(onlyOf(count[1])); }
    }
    if (whole && only.size === 1 && (!out.top || out.top.n > 0)) { const [kind] = only; return kind ? { ...out, only: kind } : out; }
  }
  return null;
}

const PICTURES = '((?:photo|picture|pic|image|video|movie)s?|media|files?)(?: files?)?';
const DAY = '(?:(?:the|their|its|exif|actual|original)\\s+)*(?:(?:capture|shooting|recording|taken)\\s+)?(?:date and time|day and time|dates?|days?|time)(?:\\s+(?:and time )?(?:of (?:capture|recording|shooting)|(?:(?:that |when |on which )?(?:they|it|each(?: one)?|i|we)\\s+(?:were |was |had been )?)?(?:taken|shot|captured|recorded|clicked|took)(?: on)?(?: them)?))?';
const BY_DAY = `(?:by|to|after|with|using|based on|according to|from|as per)\\s+${DAY}`;
const RENAME = new RegExp(`^(?:rename|name)\\s+(?:(?:all|these|those|the|my|our|every|of)\\s+)*(?:(?:desktop|downloads|documents)\\s+)?${PICTURES}(?:${IN})?\\s+${BY_DAY}(?:${IN})?$`, 'i');
const THEY_ARE = /[\s.,(]+(?:they|the (?:photos|pictures|images|videos|files)|these) are (?:all )?(?:in|at)\s+["']?[a-z]:[\\/][^"'),;]*["')\s.]*$/i;
// "give the photos new names based on ...", "change the names of the photos to ...", "use the date taken to rename ...": all of them are "rename ... by ..."
const CHANGE = '(?:change|update|set|edit|fix)'; const NEW_NAMES = '(?:(?:new|better|proper)\\s+)?(?:file\\s?)?names?';
const SAME_AS = [[new RegExp(`^use\\s+(${DAY})\\s+to (?:re)?name\\s+(.+)$`, 'i'), 'rename $2 by $1'], [new RegExp(`^use\\s+(${DAY})\\s+(?:for|as)\\s+((?:(?:all|these|those|the|my)\\s+)*(?:photo|picture|pic|image|video|movie|media|file)s?)(?:\\s+(?:file\\s?)?names?)?(?=\\s+(?:in|of|on|inside|from)\\b|$)`, 'i'), 'rename $2 by $1'], [new RegExp(`^give\\s+${NEW_NAMES}\\s+to\\s+`, 'i'), 'rename '], [new RegExp(`^give\\s+(.+?)\\s+${NEW_NAMES}\\s+(?=(?:by|using|based on|according to|from|as per)\\s)`, 'i'), 'rename $1 '],
  [new RegExp(`^(?:${CHANGE}|rename)\\s+(?:the\\s+)?(?:file\\s?)?names?\\s+of\\s+`, 'i'), 'rename '], [new RegExp(`^${CHANGE}\\s+((?:(?:all|these|those|the|my)\\s+)*(?:photo|picture|pic|image|video|movie|media)s?)(?:'s)?\\s+(?:file\\s?)?names?\\s+`, 'i'), 'rename $1 ']];
const asRename = (text) => { const [from, to] = SAME_AS.find(([re]) => re.test(text)) ?? []; return from ? text.replace(from, to) : text; };
// -> { only, to } for the tool rename_files, or null
export function parseRename(message) {
  const all = plain(message); if (all.length > 400) return null;
  const m = [all, all.replace(WHERE, ''), all.replace(THEY_ARE, '')].map((t) => RENAME.exec(asRename(t))).find(Boolean);
  // files that are no pictures have no day on which they were taken
  if (/^files?$/i.test(m?.[1] ?? '') && !/\b(?:taken|shot|captured?|clicked|took|exif|recorded|recording|shooting)\b/i.test(all)) return null;
  return m ? { only: /^(?:media|file)/i.test(m[1]) ? 'photos and videos' : /^(?:video|movie)/i.test(m[1]) ? 'videos' : 'photos', to: '{date}_{time}' } : null;
}

export function createFolderWishes({ runs, findPlace }) {
  const call = (name, args, goal, { chatId, signal, onEvent }) => runs.runTool({ goal, name, args, chatId, signal, asked: true, onEvent });
  const meta = { private: true }; // his file names stay on this laptop

  const look = async (text, { top, same, count, only }, how) => {
    how.phase?.('Looking at the folder'); const { dir, reply } = await whichFolder(findPlace, text, how); if (reply) return { reply, meta };
    const r = await call('look_in_folder', { path: dir, deep: true, ...(top ? { order: top.by } : {}), ...(same ? { same: true } : {}), ...(only ? { find: only } : {}) }, text, how); const f = r.result ?? {}; const name = path.basename(dir) || dir;
    if (!r.ok) return { reply: notDone(r, 'Then I do not look there.'), runId: r.runId, meta };
    const things = only === '*.pdf' ? 'PDF' : { photos: 'photo', videos: 'video', music: 'song', documents: 'document' }[only] ?? 'file'; const said = [];
    if (!f.fileCount) return { reply: `There are no ${things}s in ${name}.`, runId: r.runId, meta };
    if (count) said.push(`In ${name} ${f.fileCount === 1 ? 'is' : 'are'} ${many(f.fileCount, things)}, ${f.totalSize} together${f.directly < f.fileCount ? `, ${f.directly} of them directly in it and the others in its folders` : ''}.`);
    if (top) {
      const list = f.files.slice(0, top.n); const what = top.by === 'size' ? 'biggest' : 'newest';
      said.push(`${list.length === 1 ? `The ${what} ${things}` : `The ${list.length} ${what} ${things}s`} in ${name}:\n${list.map((x, i) => `${i + 1}. ${x.name} (${top.by === 'size' ? x.size : x.changed})`).join('\n')}`);
    }
    if (same) {
      const groups = f.same ?? []; const more = f.sameGroups - groups.length;
      said.push(groups.length ? `Duplicates, exactly the same content (the extra copies take ${f.sameWaste}):\n${groups.map((g) => `- ${g.files.join(' = ')} (${g.size} each)`).join('\n')}${more > 0 ? `\n- and ${many(more, 'more group')}` : ''}` : `There are no duplicate ${things}s${top ? '' : ` in ${name}`}.`);
      if (f.notCompared) said.push(`I could not compare ${f.notCompared}.`); if (f.sameNote) said.push('There was no time to compare all of them, so there may be more.');
    }
    if (f.more) said.push('The folder is very big: I looked at it for 8 seconds, so something may be missing.');
    return { reply: said.join('\n\n'), runId: r.runId, meta };
  };

  const rename = async (text, args, how) => {
    how.phase?.('Looking at the folder'); const { dir, reply } = await whichFolder(findPlace, text, how); if (reply) return { reply, meta };
    const r = await call('rename_files', { path: dir, ...args }, text, how); const f = r.result ?? {}; const name = path.basename(dir) || dir; const thing = / and /.test(args.only) ? 'file' : args.only.replace(/s$/, '');
    if (!r.ok) return { reply: notDone(r, 'OK, the names stay as they are.'), runId: r.runId, meta };
    const none = f.noDateCount ?? 0; const example = f.examples?.[0]?.split(' -> '); const said = [];
    if (f.renamed) said.push(`Renamed ${many(f.renamed, thing)} in ${name} by the date they were taken, for example ${example[0]} is now ${example[1]}.`);
    else said.push(none ? `None of the ${args.only} in ${name} says when it was taken, so all names stay.` : f.already ? `The ${args.only} in ${name} have these names already.` : `There are no ${args.only} in ${name} that I can rename.`);
    if (f.renamed && f.dateFromName) said.push(`For ${f.dateFromName} of them I took the date from the old name.`);
    if (f.renamed && none) said.push(`${and(f.noDate.slice(0, 5))}${none > 5 ? ` and ${none - 5} more` : ''} ${none === 1 ? 'says' : 'say'} nothing about the date, so ${none === 1 ? 'it keeps its name' : 'they keep their names'}.`);
    if (f.notRenamedCount) said.push(`${f.notRenamed[0].file}${f.notRenamedCount > 1 ? ` and ${f.notRenamedCount - 1} more` : ''} stayed: ${f.notRenamed[0].why}.`);
    if (f.renamed) said.push('Say \u201cundo that\u201d to get the old names back.');
    return { reply: said.join(' '), runId: r.runId, meta };
  };

  return (text) => {
    const names = parseRename(text); if (names) return (how) => rename(text, names, how);
    const wish = parseFolderLook(text); return wish ? (how) => look(text, wish, how) : null;
  };
}
