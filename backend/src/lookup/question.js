// MASTER I 3.10: which open source answers this question. Strict on purpose: parseFact is for sentences that code can answer completely; whatever is left over
// ("... and should I take an umbrella for the trek?") makes it null, and a job with the web tools takes it.
import { stripPolite, stripTail } from '../chat/intent.js';

const CURRENCY = { dollar: 'USD', dollars: 'USD', usd: 'USD', 'us dollar': 'USD', 'us dollars': 'USD', rupee: 'INR', rupees: 'INR', inr: 'INR', rs: 'INR', 'indian rupee': 'INR', 'indian rupees': 'INR', euro: 'EUR', euros: 'EUR', eur: 'EUR', pound: 'GBP', pounds: 'GBP', gbp: 'GBP', yen: 'JPY', jpy: 'JPY', aud: 'AUD', cad: 'CAD', chf: 'CHF', sgd: 'SGD', cny: 'CNY', yuan: 'CNY', 'australian dollar': 'AUD', 'australian dollars': 'AUD', 'canadian dollar': 'CAD', 'canadian dollars': 'CAD', 'singapore dollar': 'SGD', 'singapore dollars': 'SGD', $: 'USD', '€': 'EUR', '£': 'GBP', '₹': 'INR' };
const CUR = Object.keys(CURRENCY).filter((k) => /^\w/.test(k)).sort((a, b) => b.length - a.length).join('|');
const WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WHEN = new RegExp(`\\b(?:right now|now|currently|today|tonight|tomorrow|day after tomorrow|(?:for |in )?(?:this|the|next|coming) (?:week|weekend|seven days|7 days|few days)|this (?:morning|afternoon|evening)|(?:on |this |next )?(?:${WEEK.join('|')}))\\b`, 'gi');
const ASK = "(?:(?:what(?:'s| is| are| will)?|how(?:'s| is| will)?|which is|check|show(?: me)?|tell me|give me|get(?: me)?|send me|read me|bring me|fetch me|look up|find(?: out)?|and)\\s+)?";
const HERE = /^(?:here|outside|my (?:town|city|place|area)|near me|home)$/i;
// a town or a country, not a thing ("the sun", "the wedding"), and not a time ("Mysuru yesterday", "winter")
const NO_PLACE = /^the (?!netherlands|hague|maldives|philippines|bahamas|gambia|nilgiris|andamans?|u\.?k|u\.?s|usa|uae|city of|united|czech)|\b(?:yesterday|last|ago|next|past|months?|years?|weeks?|january|february|march|april|may|june|july|august|september|october|november|december|winter|summer|spring|autumn|monsoon|history|mars|venus|jupiter|mercury|moon|sun|space|earth|heaven|hell)\b/i;
const PLACE = /^(?:the )?\p{L}[\p{L}.'’-]*(?: \p{L}[\p{L}.'’-]*){0,3}(?:, ?\p{L}[\p{L} ]{1,30})?$/u;
// ("the temperature of Mars", "the temperature for baking bread": a thing has one too, so only "in" and "at" make it the weather)
const W1 = new RegExp(`^${ASK}(?:be )?(?:the )?(?:current )?(?:(?:weather|forecast)(?: (?:forecast|report|update))?|temp(?:erature)?(?!.* (?:of|for) ))(?: (?:be|look|is|going to be)(?: like)?| like)?(?: (?:in|for|at|of|like in) (.+)| (here|outside))?$`, 'i');
const W2 = /^(?:will|is|does|do|should|would) (?:it|there|i|we) (?:going to |be |get |have |need |take |carry )*(?:an? |some |any )?(rain(?:ing|y)?|umbrella|snow(?:ing)?|hot|cold|warm|sunny|cloudy)(?: (?:in|for|at) (.+)| (here|outside))?$/i;
const W3 = /^(.{2,40}) weather$/i;
const NAME = '([\\w.+#@/ -]{1,50}?)';
const LTS = /\b(?:lts|long[- ]term(?:[- ]support(?:ed)?)?)\b/i;
const V1 = new RegExp(`^${ASK}(?:the )?(?:latest|newest|current|most recent|last)(?: stable)? (?:version|release)(?: number)? (?:of|for) (?:the )?${NAME}(?: (?:package|library|module|framework|app))?$`, 'i');
const V2 = new RegExp(`^${ASK}(?:the )?(?:latest|newest) ${NAME} (?:version|release)$`, 'i');
const V3 = new RegExp(`^(?:what|which) (?:version|release) of ${NAME} is (?:the )?(?:latest|newest|current|out)$`, 'i');
const R1 = new RegExp(`^(?:(?:how much (?:is|are)|convert|what(?:'s| is| are))\\s+)?(?:([\\d][\\d,]*(?:\\.\\d+)?|an?|one)? ?)?([$€£₹]|(?:${CUR})\\b)? ?(\\d[\\d,]*(?:\\.\\d+)?)? ?(?:worth )?(?:to|in|into) (?:the )?(${CUR})(?: (?:exchange |conversion )?(?:rate|price))?$`, 'i');
const R2 = new RegExp(`^${ASK}(?:the )?(?:current )?(?:(${CUR}) (?:exchange )?(?:rate|price)|(?:exchange )?rate (?:of|for) (?:the )?(${CUR}))(?: (?:to|in|against) (?:the )?(${CUR}))?$`, 'i');
const N1 = new RegExp(`^${ASK}(?:(?:is|are) there )?(?:any |some )?(?:in )?(?:the )?(?:latest |newest |top |new |current |big |breaking )?(.{0,30}?)\\s*(?:news|headlines)(?: (?:about|on|of|from|in|regarding|for) (.+))?$`, 'i');
// "remind me to watch the news", "open BBC news", "I hate the news": something is to be done with it, or it is no question
const NO_TOPIC = /\b(?:i|you|he|she|we|they|me|him|her|us|them|my|your|his|our|their|this|that|these|those|is|are|was|were|be|am|do|does|did|can|could|will|would|should|if|who|why|how|when|not|no|good|bad|fake|old|remind|open|launch|close|play|send|sends|e-?mail|mail|text|message|whatsapp|turn|switch|stop|pause|start|watch\w*|reads?|reading|listen\w*|hear|build|make|write|draft|add|delete|remove|erase|clear|translate|summari[sz]e|shorten|explain|save|store|keep|post|share|forward|download|upload|put|move|copy|print|hide|block|mute|unmute|run|create|edit|change|update|fix|remember|forget|note|set|schedule|cancel|subscribe|unsubscribe|follow|hates?|loves?|likes?|wants?|needs?|believe|miss|heard|saw|seen)\b/i;
const N2 = /^(?:what happened|what's happening|what is happening)(?: in (?:the )?(.+))?$/i;

// -> { kind: 'weather', place | null, day, rain } | { kind: 'version', name, registry } | { kind: 'rate', from, to, amount } | { kind: 'news', topic } | null
export function parseFact(message, { weekday = new Date().getDay() } = {}) {
  const raw = stripTail(stripPolite(message).replace(/[\s?.!]+$/, '')).replace(/[\s?.!,]+$/, '');
  if (!raw || raw.length > 120 || /[\n:;]/.test(raw)) return null;
  let day = 0; let dated = 0;
  const text = raw.replace(WHEN, (m) => {
    const w = m.toLowerCase().replace(/^(?:for|in|on) /, '');
    dated += 1;
    if (/day after tomorrow/.test(w)) day = 2; else if (/tomorrow/.test(w)) day = 1; else if (/week$|days$/.test(w)) day = 'week'; else if (/weekend/.test(w)) day = (6 - weekday + 7) % 7;
    else { const k = WEEK.findIndex((d) => w.endsWith(d)); if (k >= 0) day = (k - weekday + 7) % 7 || (/next/.test(w) ? 7 : 0); }
    return ' ';
  }).replace(/\s+/g, ' ').replace(/ ,/g, ',').trim().replace(/\bclimate\b/i, (m) => (dated ? 'weather' : m)); // (in India "the climate today" is the weather)
  const place = (p, here) => { if (here || !p || HERE.test(p.trim())) return null; const t = p.trim().replace(/^the city of /i, ''); return PLACE.test(t) && !NO_PLACE.test(t) && !/\b(?:and|or|if|my|when|because|than|with)\b/i.test(t) ? t : undefined; };
  if (dated <= 1 && day !== 7) {
    let m = W1.exec(text); let p = m && place(m[1], m[2]);
    if (m && p !== undefined) return { kind: 'weather', place: p, day, rain: false };
    m = W2.exec(text); p = m && place(m[2], m[3]);
    if (m && p !== undefined) return { kind: 'weather', place: p, day, rain: /rain|umbrella/i.test(m[1]) };
    m = W3.exec(text); p = m && !/^(?:the|what|how|check|show|tell|current|today|under|in|about|bad|good|nice|hot|cold|warm|wet|dry|no|any|my|this|that|love|hate|because|all|every)\b/i.test(m[1]) && place(m[1]);
    if (m && p) return { kind: 'weather', place: p, day, rain: false };
  }
  const lts = LTS.test(text); // the long-term one is another version than the newest
  const plain = lts ? text.replace(LTS, / (?:version|release)\b/i.test(text) ? '' : 'version').replace(/\s+/g, ' ').trim() : text;
  let m = V1.exec(plain) ?? V2.exec(plain) ?? V3.exec(plain);
  if (m && !/\b(?:my|installed|here|this|our)\b/i.test(m[1])) {
    const registry = /\b(?:python|pip|pypi) (?:package|library|module)\b/i.test(text) ? 'python' : /\b(?:npm|node|js|javascript) (?:package|library|module)\b/i.test(text) ? 'node' : null;
    const name = m[1].replace(/^(?:python|pip|pypi|npm|node|js|javascript) (?:package|library|module) /i, '').trim();
    return name ? { kind: 'version', name, registry, ...(lts ? { lts } : {}) } : null;
  }
  m = R1.exec(text);
  if (m && m[2]) { const n = /^(?:an?|one)$/i.test(m[1] ?? '') ? 1 : Number(String(m[1] ?? m[3] ?? 1).replace(/,/g, '')); const from = CURRENCY[m[2].toLowerCase()]; const to = CURRENCY[m[4].toLowerCase()]; if (from !== to && n > 0 && !(m[1] && m[3])) return { kind: 'rate', from, to, amount: n }; }
  m = R2.exec(text);
  if (m) { const from = CURRENCY[(m[1] ?? m[2]).toLowerCase()]; const to = m[3] ? CURRENCY[m[3].toLowerCase()] : 'INR'; if (from !== to) return { kind: 'rate', from, to, amount: 1 }; }
  if (/^(?:(?:what(?:'s| is| are)?|check|show(?: me)?|tell me|give me)\s+)?(?:the )?(?:current |today's )?exchange rates?$/i.test(text)) return { kind: 'rate', from: 'USD', to: 'INR', amount: 1 }; // (without a currency it is the dollar he means)
  m = N1.exec(text);
  if (m && !NO_TOPIC.test(`${m[1]} ${m[2] ?? ''}`)) { const topic = [m[1], m[2]].filter(Boolean).join(' ').replace(/\b(?:the|any)\b/gi, '').replace(/\s+/g, ' ').trim(); if (topic.split(' ').length <= 5 && !/\b(?:and|that|which|with)\b/i.test(topic)) return { kind: 'news', topic }; }
  m = N2.exec(text);
  return m && (dated || m[1]) && (m[1] ?? '').split(' ').length <= 4 ? { kind: 'news', topic: /^world$/i.test(m[1] ?? '') ? 'world' : (m[1] ?? '') } : null;
}

// Something about this search looks like the text of an error
export const looksLikeError = (q) => /\b\w*(?:Error|Exception)\b|\berror\b.*:|\bE[A-Z]{4,}\b|exit code|traceback|not recognized as/i.test(q);
