// "What time is it in London?": every PC knows the time zones by the names of big cities, so this needs no brain and no internet, and it is right every time.
const NOW = '(?: right now| now| currently| at the moment| today)?';
const PLACE = "((?:the )?\\p{L}[\\p{L} .'-]{1,30}?)";
const TIME_IN = new RegExp(`^(?:(?:what(?:'s| is)?|whats|which|tell me|show me|give me|check|and)\\s+)?(?:what\\s+)?(?:the\\s+)?(?:current\\s+|exact\\s+|local\\s+|right\\s+)?time(?:\\s+is\\s+it|\\s+it\\s+is|\\s+is)?${NOW}\\s+(?:over\\s+)?(?:in|at)\\s+${PLACE}${NOW}$`, 'iu');
const ITS_TIME = new RegExp(`^(?:what(?:'s| is)?\\s+|whats\\s+)?(?:the\\s+)?(?:current\\s+)?${PLACE}(?:'s)?\\s+time${NOW}$`, 'iu');
const APART = new RegExp(`^(?:what(?:'s| is)?\\s+|whats\\s+)?(?:the\\s+)?time difference\\s+(?:between|from|to|with|for|of)\\s+${PLACE}(?:\\s+(?:and|to)\\s+${PLACE})?$`, 'iu');

// the names of the zones themselves: "america/new_york" -> "new york"
const CITY = new Map(Intl.supportedValuesOf('timeZone').filter((z) => /^(?:Africa|America|Asia|Atlantic|Australia|Europe|Indian|Pacific)\//.test(z)).map((z) => [z.split('/').at(-1).replace(/_/g, ' ').toLowerCase(), z]));
// other big cities, and countries that have one time or one that nearly everybody means
const SAME_AS = {
  'Asia/Kolkata': 'india|mumbai|delhi|new delhi|kolkata|bangalore|bengaluru|mysore|mysuru|chennai|hyderabad|pune|ahmedabad|jaipur|lucknow|kochi|goa|karnataka|ist',
  'Europe/London': 'uk|u.k.|england|britain|great britain|united kingdom|scotland|wales|edinburgh|manchester|birmingham|oxford|cambridge',
  'Europe/Berlin': 'germany|munich|frankfurt|hamburg|cologne|stuttgart', 'Europe/Paris': 'france|lyon|nice|cet', 'Europe/Rome': 'italy|milan|venice|florence|naples', 'Europe/Madrid': 'spain|barcelona',
  'Europe/Amsterdam': 'netherlands|holland|the hague', 'Europe/Zurich': 'switzerland|geneva|bern', 'Europe/Dublin': 'ireland', 'Europe/Stockholm': 'sweden', 'Europe/Oslo': 'norway', 'Europe/Copenhagen': 'denmark',
  'Europe/Helsinki': 'finland', 'Europe/Vienna': 'austria', 'Europe/Brussels': 'belgium', 'Europe/Lisbon': 'portugal', 'Europe/Athens': 'greece', 'Europe/Warsaw': 'poland|krakow', 'Europe/Prague': 'czechia|czech republic',
  'Europe/Istanbul': 'turkey|turkiye', 'Europe/Moscow': 'russia|saint petersburg', 'Europe/Kyiv': 'ukraine|kyiv|kiev',
  'Asia/Tokyo': 'japan|osaka|kyoto|jst', 'Asia/Shanghai': 'china|beijing|shenzhen|guangzhou', 'Asia/Seoul': 'south korea|korea', 'Asia/Dubai': 'uae|u.a.e.|united arab emirates|abu dhabi|sharjah', 'Asia/Riyadh': 'saudi arabia|saudi|mecca|jeddah',
  'Asia/Qatar': 'doha', 'Asia/Kuwait': 'kuwait city', 'Asia/Muscat': 'oman', 'Asia/Kathmandu': 'nepal|kathmandu', 'Asia/Colombo': 'sri lanka', 'Asia/Karachi': 'pakistan|lahore|islamabad', 'Asia/Dhaka': 'bangladesh', 'Asia/Bangkok': 'thailand|phuket',
  'Asia/Kuala_Lumpur': 'malaysia', 'Asia/Ho_Chi_Minh': 'vietnam|hanoi|ho chi minh city|saigon', 'Asia/Manila': 'philippines', 'Asia/Jakarta': 'indonesia', 'Asia/Taipei': 'taiwan', 'Asia/Jerusalem': 'israel|tel aviv', 'Asia/Tehran': 'iran', 'Asia/Yangon': 'myanmar|yangon',
  'Africa/Cairo': 'egypt', 'Africa/Nairobi': 'kenya', 'Africa/Johannesburg': 'south africa|cape town|durban', 'Africa/Lagos': 'nigeria', 'Pacific/Auckland': 'new zealand|wellington', 'Pacific/Honolulu': 'hawaii', 'America/Sao_Paulo': 'brazil|rio de janeiro|rio',
  'America/New_York': 'washington|washington dc|boston|miami|atlanta|philadelphia|orlando|new york city|nyc|florida|est|eastern time', 'America/Chicago': 'houston|dallas|austin|texas|new orleans', 'America/Denver': 'colorado|salt lake city',
  'America/Los_Angeles': 'california|san francisco|seattle|las vegas|san diego|san jose|silicon valley|la|pst|pacific time', 'America/Toronto': 'montreal|ottawa', 'America/Mexico_City': 'mexico', 'Australia/Sydney': 'canberra', UTC: 'utc|gmt',
};
for (const [zone, names] of Object.entries(SAME_AS)) for (const n of names.split('|')) CITY.set(n, zone);
// countries where one answer would be wrong for most of the people there
const MANY = { usa: ['New York', 'Chicago', 'Los Angeles'], canada: ['Toronto', 'Vancouver'], australia: ['Sydney', 'Perth'] };
for (const n of ['us', 'u.s.', 'u.s.a.', 'america', 'united states', 'united states of america', 'states']) MANY[n] = MANY.usa;

const nice = (name) => (/^(?:uk|uae|gmt|utc|ist|est|pst|cet|jst|nyc|la|u\.k\.|u\.a\.e\.)$/i.test(name) ? name.toUpperCase() : name.replace(/(^|[\s-])\p{Ll}/gu, (m) => m.toUpperCase()).replace(/\b(De|Of|Al)\b/g, (m) => m.toLowerCase()));
// "the UK" -> [{ zone, name }] or null when this is no place he knows
export function zonesOf(place) {
  const key = String(place ?? '').trim().toLowerCase().replace(/^the /, '').replace(/\s+/g, ' '); const the = /^(?:uk|u\.k\.|uae|u\.a\.e\.|netherlands|philippines|united kingdom|united arab emirates|czech republic)$/.test(key) ? 'the ' : '';
  if (Object.hasOwn(MANY, key)) return MANY[key].map((name) => ({ zone: CITY.get(name.toLowerCase()), name }));
  const zone = CITY.get(key); return zone ? [{ zone, name: `${the}${nice(key)}` }] : null;
}
// -> { zones, from?: the place he compares it with } or null when he asks something else
export function zoneQuestion(text) {
  const apart = APART.exec(text);
  if (apart) { const zones = zonesOf(apart[2] ?? apart[1]); const from = apart[2] ? zonesOf(apart[1]) : null; return zones && (!apart[2] || from) ? { zones, ...(from ? { from: from[0] } : {}), apart: true } : null; }
  const its = ITS_TIME.exec(text)?.[1]; // ("nice time", "la time" are no places)
  const zones = zonesOf(TIME_IN.exec(text)?.[1] ?? (/^(?:nice|la)$/.test(its ?? '') ? null : its));
  return zones ? { zones } : null;
}

const minutes = (zone, now) => { const m = /GMT([+-])(\d{2}):(\d{2})/.exec(new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' }).format(now)); return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0; };
const lasts = (n) => { const h = Math.floor(Math.abs(n) / 60); const m = Math.abs(n) % 60; return [h && `${h} hour${h === 1 ? '' : 's'}`, m && `${m} minutes`].filter(Boolean).join(' '); };
export function zoneSaid({ zones, from, apart }, { now, tz }) {
  const base = from ?? { zone: tz, name: null }; const day = (z) => new Intl.DateTimeFormat('en-GB', { timeZone: z, weekday: 'long' }).format(now);
  const clock = ({ zone, name }) => `${new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit' }).format(now)}${day(zone) === day(tz) ? '' : ` on ${day(zone)}`} in ${name}`;
  const off = ({ zone, name }) => { const n = minutes(zone, now) - minutes(base.zone, now); const who = base.name ?? 'you'; return n ? `${name} is ${lasts(n)} ${n > 0 ? 'ahead of' : 'behind'} ${who}` : `${name} has the same time as ${who}`; };
  const cap = (t) => t[0].toUpperCase() + t.slice(1); const and = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0]);
  if (apart) return `${cap(and(zones.map(off)))}. It is ${and([...(from ? [from] : []), ...zones].map(clock))} now.`;
  return `It is ${and(zones.map(clock))}. ${cap(off(zones[0]))}.`;
}
