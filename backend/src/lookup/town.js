// The town he lives in, out of a sentence about himself: "I live in Tumakuru" -> "Tumakuru". A thing or a mood ("in a small house", "in peace") is none -> null
const ME = "(?:(?:[Ii]|[Ww]e)(?:'m| am|'ve| have)?(?: now| still| also| currently| just)?\\s+(?:live|living|stay|staying|moved|settled|based)|[Ll]ives?|[Ll]iving)\\s+(?:in|to)";
const NAMED = "[Mm]y (?:(?:home|current|present|new) ?)?(?:town|city|place|hometown|location) is(?: now)?(?: called)?"; // with a capital only: "my city is beautiful"
const NOW = '(?: now| currently| right now| at the moment| these days)'; const HERE = `(?:[Ii]'m|[Ii] am|[Ww]e're|[Ww]e are)`; const PLACE = "((?!\\p{Lu}+(?![\\p{L}'-]))\\p{Lu}[\\p{L}'-]{2,30}(?:\\s+\\p{Lu}[\\p{L}'-]{2,30}){0,2})";
const FIRST = '(?:[Nn]ew|[Nn]avi|[Nn]orth|[Ss]outh|[Ee]ast|[Ww]est|[Ss]an|[Ss]ri|[Pp]ort|[Ff]ort)';
const SAID = new RegExp(`(?:^|[.,;!?]\\s*|\\b(?:and|but|because|user) )(?:${ME})\\s+((?:${FIRST}\\s+)?\\p{L}[\\p{L}'-]{2,30}(?:\\s+\\p{Lu}[\\p{L}'-]{2,30})?)`, 'u');
const SAID_NOW = new RegExp(`(?:^|[.,;!?]\\s*)(?:${NAMED}\\s+${PLACE}|${HERE}${NOW} in ${PLACE}|${HERE} in ${PLACE}(?=${NOW}))`, 'u');
const NONE = /^(?:the|this|that|these|here|there|our|his|her|their|your|small|big|old|own|rented|shared|hostels?|houses?|homes?|flats?|villages?|towns?|city|cities|apartments?|rooms?|peace|hope|fear|love|harmony|pain|poverty|danger|trouble|class|school|college|bed|india|abroad)\b/i;
const upper = (t) => t.split(/\s+/).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
export function townIn(text) {
  const t = String(text ?? '').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim();
  const town = SAID.exec(t)?.[1] ?? SAID_NOW.exec(t)?.slice(1).find(Boolean);
  return town && !NONE.test(town) ? upper(town) : null;
}
