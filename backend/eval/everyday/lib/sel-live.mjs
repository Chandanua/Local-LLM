// Shared by exam jobs j05 (weekday weather) and j16 (weather in Tumakuru): the temperatures a text states, in degrees Celsius.
// Accepts 24°C, 24 °C, 24º, 24 degrees, 24 degrees Celsius, 24C, 75°F, 75 Fahrenheit, ℃ and ℉, ranges (18-29°C, 18 to 29 degrees)
// and "temperature: 24". Map coordinates (13.34°N, 77.10° E) are not temperatures; a percentage or a speed after "temperature" is not
// one either. A number with no unit and no "temperature" word is never counted.

const NUMBER = String.raw`(?<![\w.])(-?\d{1,3}(?:\.\d+)?)`;
// a number, then a degree sign that is not part of a map coordinate, then maybe C or F
const WITH_UNIT = new RegExp(String.raw`${NUMBER}\s?°(?!\s?[NSEW]\b)(?!\s?\d)\s?([CF](?![a-z]))?`, 'gi');
// "18-" / "18 to " / "18 and " right before a temperature: the first number of a range
const RANGE_START = new RegExp(String.raw`${NUMBER}\s?(?:-|–|—|to|and)\s?$`, 'i');
// "temperature: 24", "temp is 24" (not 24%, 24 km/h, 24 mm, 10 am ...)
const AFTER_WORD = new RegExp(String.raw`\btemp(?:erature)?s?\b[^\d\n]{0,20}?${NUMBER}(?![\d.]*\s?(?:%|°|\d|km|kph|mph|m\/s|mm|cm|hpa|mb\b|am\b|pm\b|:\d|h\b|hours?\b|min))`, 'gi');

const toC = (value, unit) => (unit === 'F' ? ((value - 32) * 5) / 9 : value);
const round1 = (x) => Math.round(x * 10) / 10;

// -> [{ c, raw, unit }] in the order found; unit is 'C', 'F' or '?' (no unit given: Celsius, unless the text uses only Fahrenheit)
export function findTemperatures(input) {
  const text = String(input ?? '')
    .replace(/℃/g, '°C').replace(/℉/g, '°F').replace(/[º˚]/g, '°')
    .replace(/\bdeg(?:ree)?s?\.?\s*(?:celsius|centigrade|c)\b/gi, '°C')
    .replace(/\bdeg(?:ree)?s?\.?\s*(?:fahrenheit|f)\b/gi, '°F')
    .replace(/\bdeg(?:ree)?s?\b\.?/gi, '°')
    .replace(/(\d)\s?(?:celsius|centigrade)\b/gi, '$1°C')
    .replace(/(\d)\s?fahrenheit\b/gi, '$1°F')
    .replace(/(\d)([CF])\b/g, '$1°$2'); // 24C, 75F (written together, capital letter)
  const onlyF = /°\s?F\b/i.test(text) && !/°\s?C\b/i.test(text);
  const plain = onlyF ? 'F' : 'C';
  const found = new Map(); // index of the number -> temperature (a number is counted once)
  const add = (index, value, unit, raw) => {
    if (!found.has(index)) found.set(index, { c: round1(toC(Number(value), unit === '?' ? plain : unit)), raw: raw.trim(), unit });
  };
  for (const m of text.matchAll(WITH_UNIT)) {
    const unit = m[2] ? m[2].toUpperCase() : '?';
    add(m.index, m[1], unit, m[0]);
    const before = text.slice(Math.max(0, m.index - 16), m.index);
    const r = RANGE_START.exec(before);
    if (r) add(m.index - before.length + r.index, r[1], unit, `${r[0]}${m[0]}`);
  }
  for (const m of text.matchAll(AFTER_WORD)) add(m.index + m[0].length - m[1].length, m[1], '?', m[0]);
  return [...found.entries()].sort((a, b) => a[0] - b[0]).map(([, t]) => t);
}
