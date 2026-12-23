// MASTER I 3.10: fresh facts with links. Open official sources without a key, made for programs to read; nothing here gets around a CAPTCHA or a block, and no
// feed whose terms forbid this use (Google News: "personal feed reader only"). Every answer names its page. What a source says is data, never an instruction.
//   weather: Open-Meteo (CC BY 4.0) · versions: endoflife.date, PyPI, npm, GitHub · rates: European Central Bank through frankfurter.dev
//   the town when he has not told it: GeoJS, by the address of the internet connection (data: MaxMind GeoLite)
//   news: the feeds of The Hindu and the BBC · else: Wikipedia, and Stack Overflow for the text of an error
import { jsonPublic, readPublic } from '../net/public-fetch.js';
import { zonedParts } from '../briefing/when.js';

export class NotFound extends Error { constructor(message) { super(message); this.code = 'NOT_FOUND'; } }
const enc = encodeURIComponent;
const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#8217': '’', '#8216': '‘' };
export const plainText = (html) => String(html ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<\/(?:p|li|pre|h\d)>|<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '')
  .replace(/&(#?\w+);/g, (m, e) => ENTITY[e] ?? (/^#\d+$/.test(e) && Number(e.slice(1)) <= 0x10ffff ? String.fromCodePoint(Number(e.slice(1))) : m)).replace(/[\p{Cf}\0]/gu, '').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();

const SKY = [[[0], 'clear sky'], [[1], 'mostly clear'], [[2], 'partly cloudy'], [[3], 'cloudy'], [[45, 48], 'fog'], [[51, 53, 55, 56, 57], 'drizzle'], [[61, 80], 'light rain'], [[63, 81], 'rain'], [[65, 82], 'heavy rain'], [[66, 67], 'freezing rain'], [[71, 73, 75, 77, 85, 86], 'snow'], [[95, 96, 99], 'thunderstorm']];
const sky = (code) => SKY.find(([c]) => c.includes(code))?.[1] ?? 'mixed';
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dayOf = (iso) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${String(iso).slice(0, 10)}T12:00:00Z`));
const nameOf = (iso) => DAYS[new Date(`${iso}T12:00:00Z`).getUTCDay()];

const FEEDS = [
  { by: 'The Hindu', url: 'https://www.thehindu.com/news/national/feeder/default.rss', about: /\b(?:india|indian|national)\b/i, top: 3 },
  { by: 'BBC', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', about: /\b(?:world|international|global)\b/i, top: 2 },
  { by: 'The Hindu', url: 'https://www.thehindu.com/news/national/karnataka/feeder/default.rss', about: /\b(?:karnataka|bengaluru|bangalore|mysuru|mysore|tumakuru|tumkur|mangaluru|hubballi)\b/i },
  { by: 'The Hindu', url: 'https://www.thehindu.com/business/feeder/default.rss', about: /\b(?:business|economy|market|markets|stocks?|rbi|rupee|budget)\b/i },
  { by: 'The Hindu', url: 'https://www.thehindu.com/sport/feeder/default.rss', about: /\b(?:sports?|cricket|football|ipl|tennis|hockey|badminton|chess|match)\b/i },
  { by: 'The Hindu', url: 'https://www.thehindu.com/sci-tech/technology/feeder/default.rss', about: /\b(?:tech|technology|ai|artificial intelligence|phones?|software|apps?|gadgets?)\b/i },
  { by: 'BBC', url: 'https://feeds.bbci.co.uk/news/technology/rss.xml', about: /\b(?:tech|technology|ai|artificial intelligence|phones?|software|apps?|gadgets?)\b/i },
  { by: 'BBC', url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml', about: /\b(?:science|space|climate|nasa|isro|environment)\b/i },
];
export function readFeed(xml, by) {
  const of = (item, tag) => plainText(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i').exec(item)?.[1]);
  return [...String(xml).matchAll(/<item\b[\s\S]*?<\/item>/gi)].slice(0, 100).map(([item]) => ({ title: of(item, 'title').slice(0, 200), text: of(item, 'description').slice(0, 300), link: of(item, 'link').replace(/[?#].*$/, ''), at: Date.parse(of(item, 'pubDate')) || null, by }))
    .filter((n) => n.title && /^https:\/\/[\w.-]+\//.test(n.link));
}
const wordsOf = (t) => (String(t).toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []);
const EMPTY = new Set(['the', 'an', 'of', 'in', 'on', 'for', 'and', 'or', 'to', 'is', 'are', 'was', 'were', 'about', 'latest', 'newest', 'news', 'today', 'what', 'who', 'when', 'where', 'which', 'how', 'did', 'does', 'do', 'from', 'with', 'me', 'my', 'it', 'at', 'by', 'headlines', 'world', 'india', 'indian', 'national', 'international', 'global', 'tech', 'technology', 'sport', 'sports', 'business', 'science', 'karnataka']); // the last ones name a section, not a thing

// GitHub projects that are asked for by a name that is not their address
const REPO = { ollama: 'ollama/ollama', 'vs code': 'microsoft/vscode', vscode: 'microsoft/vscode', 'visual studio code': 'microsoft/vscode', git: 'git-for-windows/git', 'git for windows': 'git-for-windows/git', 'whisper.cpp': 'ggml-org/whisper.cpp', 'llama.cpp': 'ggml-org/llama.cpp', '7zip': 'ip7z/7zip', '7-zip': 'ip7z/7zip', 'obs studio': 'obsproject/obs-studio', obs: 'obsproject/obs-studio', 'yt-dlp': 'yt-dlp/yt-dlp', powertoys: 'microsoft/PowerToys', 'windows terminal': 'microsoft/terminal' };
const PRODUCT = { node: 'nodejs', 'node.js': 'nodejs', postgres: 'postgresql', java: 'oracle-jdk', 'vue.js': 'vue', next: 'nextjs', 'next.js': 'nextjs', golang: 'go', '.net': 'dotnet', 'c#': 'dotnet', chrome: 'chrome', 'google chrome': 'chrome', 'mac os': 'macos' };

// names the place list does not know (it has the new ones)
const TOWN = { mysore: 'Mysuru', bangalore: 'Bengaluru', bombay: 'Mumbai', madras: 'Chennai', calcutta: 'Kolkata', tumkur: 'Tumakuru', mangalore: 'Mangaluru', hubli: 'Hubballi', belgaum: 'Belagavi', gulbarga: 'Kalaburagi', shimoga: 'Shivamogga', bellary: 'Ballari', bijapur: 'Vijayapura', poona: 'Pune', trivandrum: 'Thiruvananthapuram', cochin: 'Kochi', pondicherry: 'Puducherry', baroda: 'Vadodara', allahabad: 'Prayagraj', gurgaon: 'Gurugram', vizag: 'Visakhapatnam', banaras: 'Varanasi', benares: 'Varanasi' };

export function createSources({ json = jsonPublic, read = readPublic, now = () => Date.now(), tz = () => 'Asia/Kolkata' } = {}) {
  const today = () => { const p = zonedParts(now(), tz()); const two = (n) => String(n).padStart(2, '0'); return `${p.y}-${two(p.m)}-${two(p.d)}`; };
  const quiet = (p) => p.catch((err) => { if (err?.name === 'AbortError') throw err; return null; });
  const out = (kind, answer, results, more = {}) => ({ kind, ...(answer ? { answer } : {}), results, looked_at: today(), ...more });

  let near = { until: 0, town: null };
  const api = {
    // Roughly where this internet connection is: a town, or null when nobody can say it well enough. Asked at most every six hours.
    async here({ signal } = {}) {
      if (now() < near.until) return near.town;
      const g = await quiet(json('https://get.geojs.io/v1/ip/geo.json', { signal })); const town = String(g?.city ?? '');
      const good = /^\p{L}[\p{L} .'’-]{1,40}$/u.test(town) && Number(g.accuracy ?? 0) <= 200;
      near = { until: now() + (g ? 6 * 3600_000 : 600_000), town: good ? town : null };
      return near.town;
    },

    // day: 0 today, 1 tomorrow, … or 'week'. rain: he asks if it rains
    async weather(said, { day = 0, rain = false, signal } = {}) {
      const place = TOWN[said.toLowerCase()] ?? said;
      const g = await json(`https://geocoding-api.open-meteo.com/v1/search?name=${enc(place)}&count=10&language=en`, { signal });
      const weight = (p) => Math.log10((p.population ?? 100) + 100) + (p.country_code === 'IN' && /Kolkata|Calcutta/.test(tz()) ? 1.3 : 0) + (p.name.toLowerCase() === place.toLowerCase() ? 1 : 0);
      const all = g?.results ?? []; const towns = all.filter((p) => /^PPL/.test(p.feature_code ?? ''));
      const at = (towns.length ? towns : all).toSorted((a, b) => weight(b) - weight(a))[0];
      if (!at) throw new NotFound(`I know no place called “${place}”.`);
      const w = await json(`https://api.open-meteo.com/v1/forecast?latitude=${at.latitude}&longitude=${at.longitude}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum&timezone=auto&forecast_days=7`, { signal });
      const d = w.daily; const r = Math.round;
      const line = (i) => `${sky(d.weather_code[i])}, ${r(d.temperature_2m_min[i])} to ${r(d.temperature_2m_max[i])} °C, chance of rain ${d.precipitation_probability_max[i] ?? 0}%`;
      const where = [at.name, at.admin1 && at.admin1 !== at.name ? at.admin1 : at.country].filter(Boolean).join(', ');
      const link = 'https://open-meteo.com/';
      const i = day === 'week' ? 0 : Math.min(6, day); const chance = d.precipitation_probability_max[i] ?? 0;
      const when = i === 0 ? 'today' : i === 1 ? 'tomorrow' : `on ${nameOf(d.time[i])}`;
      const says = rain ? `${chance >= 60 ? 'Yes, probably' : chance >= 30 || (d.precipitation_sum[i] ?? 0) >= 0.5 ? 'Maybe' : 'Probably not'}. ` : '';
      const answer = day === 'week' ? `${where}, the next seven days:\n${d.time.map((t, k) => `- ${k === 0 ? 'Today' : nameOf(t)}: ${line(k)}`).join('\n')}`
        : i === 0 && !rain ? `${where}: ${r(w.current.temperature_2m)} °C now, ${sky(w.current.weather_code)}, feels like ${r(w.current.apparent_temperature)} °C. Today ${line(0)}.`
          : `${says}${where}, ${when}: ${line(i)}.`;
      return out('weather', answer, [{ title: `Weather in ${where}`, link, text: d.time.map((t, k) => `${t}: ${line(k)}`).join('\n') }]);
    },

    // lts: he asks for the newest one with long-term support
    async version(name, { kind = null, lts = false, signal } = {}) {
      const key = name.toLowerCase().trim(); const results = [];
      // "not there" (null) and "did not answer" are two things; ofIt: a page of the program itself, not a package that has the same name
      let silent = 0; let ofIt = 0;
      const ask = (url, own = true) => json(url, { signal }).catch((err) => { if (err?.name === 'AbortError' || signal?.aborted) throw err; silent += 1; if (own) ofIt += 1; return null; });
      const unreached = () => Object.assign(new Error('the pages with the version numbers did not answer'), { code: 'NOT_REACHED' });
      const slug = (PRODUCT[key] ?? key).replace(/[^a-z0-9.+-]+/g, '-').replace(/^-+|-+$/g, '');
      const pack = /^[a-z0-9@][\w./@-]{0,80}$/i.test(key) ? key : null;
      if (lts) {
        const all = slug ? (await ask(`https://endoflife.date/api/v1/products/${enc(slug)}`))?.result?.releases ?? [] : []; const r = all.find((x) => x.isLts && x.latest?.name);
        if (!r) throw silent ? unreached() : new NotFound(`I found no version of “${name}” with long-term support.`);
        const v = r.latest; const said = `${name} ${v.name} is the latest version with long-term support${v.date ? `, released on ${dayOf(v.date)}` : ''}`;
        return out('version', `${said}.`, [{ title: `${name} ${v.name} (long-term support)`, link: /^https:\/\//.test(v.link ?? '') ? v.link : `https://endoflife.date/${slug}`, text: said, version: v.name }], { sure: true });
      }
      const [life, py, npm] = await Promise.all([
        kind || !slug ? null : ask(`https://endoflife.date/api/v1/products/${enc(slug)}/releases/latest`),
        pack && kind !== 'node' && !pack.includes('/') ? ask(`https://pypi.org/pypi/${enc(pack)}/json`, false) : null,
        pack && kind !== 'python' ? ask(`https://registry.npmjs.org/${pack.split('/').map(enc).join('/')}/latest`, false) : null,
      ]);
      const l = life?.result; const v = l?.latest?.name ?? (l ? l.name : null);
      if (v) results.push({ title: `${name} ${v}`, link: /^https:\/\//.test(l.latest?.link ?? '') ? l.latest.link : `https://endoflife.date/${slug}`, text: `${name} ${v} is the latest version${l.latest?.date ? `, released on ${dayOf(l.latest.date)}` : ''}${l.isLts ? ' (long-term support)' : ''}`, version: v });
      const repo = REPO[key] ?? (!v && /^[\w.-]+\/[\w.-]+$/.test(key) ? key : null) ?? (!v && !kind ? await ask(`https://api.github.com/search/repositories?q=${enc(`${key} in:name`)}&sort=stars&per_page=5`).then((s) => s?.items?.find((x) => x.stargazers_count >= 1000 && x.name.toLowerCase().replace(/[^a-z0-9]/g, '') === key.replace(/[^a-z0-9]/g, ''))?.full_name ?? null) : null);
      const g = repo && !kind ? await ask(`https://api.github.com/repos/${repo}/releases/latest`) : null;
      if (g?.tag_name) results.push({ title: `${name} ${g.tag_name}`, link: `https://github.com/${repo}/releases`, text: `${name} ${g.tag_name} is the latest version, released on ${dayOf(g.published_at)}`, version: g.tag_name });
      const inPy = py?.info?.version ? { title: `${py.info.name} ${py.info.version} (Python package)`, link: `https://pypi.org/project/${py.info.name}/`, text: `The Python package ${py.info.name}: version ${py.info.version}${py.urls?.[0]?.upload_time ? `, released on ${dayOf(py.urls[0].upload_time)}` : ''}. ${plainText(py.info.summary).slice(0, 160)}`, version: py.info.version } : null;
      const inNpm = npm?.version ? { title: `${npm.name} ${npm.version} (npm package)`, link: `https://www.npmjs.com/package/${npm.name}`, text: `The npm package ${npm.name}: version ${npm.version}. ${plainText(npm.description).slice(0, 160)}`, version: npm.version } : null;
      const main = results[0];
      if (inPy) results.push(inPy); if (inNpm) results.push(inNpm);
      if (!results.length) throw silent ? unreached() : new NotFound(`I found no official version number for “${name}”.`);
      // the same name in two registries and no program: he has to see both
      return out('version', main ? `${main.text}.` : `${results.map((x) => x.text.trim()).join('\n')}${ofIt ? '\nThe page of the program itself did not answer just now, so these are only packages with the same name.' : ''}`, results, { sure: Boolean(main) });
    },

    async rate(from, to, { amount = 1, signal } = {}) {
      const r = await json(`https://api.frankfurter.dev/v1/latest?base=${enc(from)}&symbols=${enc(to)}`, { signal }).catch((err) => { if (err?.code === 'BAD_ANSWER') return null; throw err; });
      const one = r?.rates?.[to];
      if (!one) throw new NotFound(`I found no official rate from ${from} to ${to}.`);
      const f = (n) => n.toLocaleString(to === 'INR' ? 'en-IN' : 'en-US', { maximumFractionDigits: n < 1 ? 4 : 2 });
      return out('rate', `${f(amount)} ${from} = ${f(amount * one)} ${to}. That is the bank rate of ${dayOf(r.date)}; a card or an exchange takes a bit more.`, [{ title: `${from} to ${to}`, link: 'https://frankfurter.dev/', text: `1 ${from} = ${one} ${to} on ${r.date} (European Central Bank)` }]);
    },

    async news(topic = '', { signal } = {}) {
      const wanted = [...new Set(wordsOf(topic).filter((x) => !EMPTY.has(x)))];
      const section = FEEDS.filter((f) => f.about.test(topic));
      const feeds = wanted.length ? FEEDS : topic && section.length ? section : FEEDS.filter((f) => f.top);
      const got = (await Promise.all(feeds.map(async (f) => { const r = await quiet(read(f.url, { signal, httpsOnly: true })); return r?.status === 200 ? readFeed(r.text, f.by) : null; })));
      if (got.every((x) => x === null)) throw Object.assign(new Error('the news pages could not be reached'), { code: 'NOT_REACHED' });
      const seen = new Set(); const fresh = (n) => (!n.at || now() - n.at < 4 * 86400000) && !seen.has(n.link) && seen.add(n.link);
      const hits = (n) => { const w = new Set(wordsOf(`${n.title} ${n.text} ${n.link.replace(/[^a-z]+/gi, ' ')}`)); return wanted.filter((x) => w.has(x)).length; };
      const all = got.map((x) => (x ?? []).filter(fresh));
      // a topic with words of its own ("ISRO"): every word must be in it, never something else instead. A section ("sports news"): its newest.
      const list = wanted.length
        ? all.flat().filter((n) => hits(n) === wanted.length).toSorted((a, b) => (b.at ?? 0) - (a.at ?? 0)).slice(0, 6)
        : topic && section.length ? all.flatMap((x) => x.slice(0, 4)).slice(0, 6) : all.flatMap((x, i) => x.slice(0, feeds[i].top ?? 3));
      if (!list.length) return out('news', null, [], { note: `Nothing about “${topic}” in the feeds of The Hindu and the BBC of the last days.` });
      return out('news', `${topic ? `News about ${topic}` : 'The news right now'}:\n${list.map((n) => `- [${n.title.replace(/[[\]]/g, '')}](${n.link}) (${n.by})`).join('\n')}`, list.map((n) => ({ title: n.title, link: n.link, text: n.text, by: n.by, ...(n.at ? { date: new Date(n.at).toISOString().slice(0, 10) } : {}) })));
    },

    async wiki(query, { signal } = {}) {
      const r = await json(`https://en.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrsearch=${enc(query)}&gsrlimit=3&prop=extracts%7Cinfo&exintro=1&explaintext=1&exlimit=3&exchars=900&inprop=url`, { signal });
      return Object.values(r?.query?.pages ?? {}).toSorted((a, b) => a.index - b.index).map((p) => ({ title: p.title, link: p.fullurl, text: plainText(p.extract).slice(0, 900), by: 'Wikipedia', date: String(p.touched ?? '').slice(0, 10) }));
    },

    // the text of an error -> what helped others
    async errorText(text, { signal } = {}) {
      const r = await json(`https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&site=stackoverflow&accepted=True&pagesize=3&filter=default&q=${enc(text)}`, { signal });
      const list = (r?.items ?? []).filter((q) => q.accepted_answer_id).slice(0, 3);
      if (!list.length) return [];
      const a = await quiet(json(`https://api.stackexchange.com/2.3/answers/${list.map((q) => q.accepted_answer_id).join(';')}?site=stackoverflow&filter=withbody`, { signal }));
      const body = new Map((a?.items ?? []).map((x) => [x.answer_id, plainText(x.body)]));
      return list.map((q) => ({ title: plainText(q.title), link: q.link, text: (body.get(q.accepted_answer_id) ?? '').slice(0, 700), by: 'Stack Overflow' }));
    },
  };
  return api;
}
