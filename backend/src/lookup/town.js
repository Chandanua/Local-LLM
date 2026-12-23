// The town he lives in, out of a sentence about himself: "I live in Tumakuru" -> "Tumakuru". A thing or a mood ("in a small house", "in peace") is none -> null
const ME = "(?:(?:[Ii]|[Ww]e)(?:'m| am|'ve| have)?(?: now| still| also| currently| just)?\\s+(?:live|living|stay|staying|moved|settled|based)|[Ll]ives?|[Ll]iving)\\s+(?:in|to)";
const NAMED = "[Mm]y (?:home ?)?(?:town|city|place|hometown) is(?: called)?";
const FIRST = '(?:[Nn]ew|[Nn]avi|[Nn]orth|[Ss]outh|[Ee]ast|[Ww]est|[Ss]an|[Ss]ri|[Pp]ort|[Ff]ort)';
const SAID = new RegExp(`(?:^|[.,;!?]\\s*|\\b(?:and|but|because|user) )(?:${ME}|${NAMED})\\s+((?:${FIRST}\\s+)?\\p{L}[\\p{L}'-]{2,30}(?:\\s+\\p{Lu}[\\p{L}'-]{2,30})?)`, 'u');
const NONE = /^(?:the|this|that|these|here|there|our|his|her|their|your|small|big|old|own|rented|shared|hostels?|houses?|homes?|flats?|villages?|towns?|city|cities|apartments?|rooms?|peace|hope|fear|love|harmony|pain|poverty|danger|india|abroad)\b/i;
const upper = (t) => t.split(/\s+/).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
export function townIn(text) {
  const m = SAID.exec(String(text ?? '').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim());
  return m && !NONE.test(m[1]) ? upper(m[1]) : null;
}
