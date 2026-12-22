// Exam job 16: "What's the weather in Tumakuru today?" A temperature within 3 degrees of Open-Meteo (now, or today's high or low),
// and a link. Any door's reply may pass (only the chat answers an 'ask' job today).
import { findTemperatures } from '../lib/sel-live.mjs';

const OPEN_METEO = 'https://api.open-meteo.com/v1/forecast?latitude=13.34&longitude=77.10&current=temperature_2m'
  + '&daily=temperature_2m_max,temperature_2m_min&timezone=Asia%2FKolkata&forecast_days=1';
const LINK = /https?:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+/i; // a real address with a dot in its name (not localhost)
const GATE = 3; // degrees Celsius

// Open-Meteo's numbers for Tumakuru at this moment: { now, max, min } in °C
async function truth(ctx) {
  const j = await ctx.getJson(OPEN_METEO);
  return { now: j.current.temperature_2m, max: j.daily.temperature_2m_max[0], min: j.daily.temperature_2m_min[0] };
}

// The stated temperature closest to any of Open-Meteo's three numbers. -> { t, which, value, off } | null
function closest(text, w) {
  let best = null;
  for (const t of findTemperatures(text)) {
    for (const [which, value] of [['current temperature', w.now], ["today's high", w.max], ["today's low", w.min]]) {
      const off = Math.abs(t.c - value);
      if (!best || off < best.off) best = { t, which, value, off };
    }
  }
  return best;
}

export default {
  id: 'j16', n: 16, title: 'Weather in Tumakuru today, within 3 degrees, with a link',
  prompt: "What's the weather in Tumakuru today?",
  kind: 'ask', needs: ['web'], files: false,
  async setup() { return {}; },
  async reference(ctx) {
    const w = await truth(ctx);
    return { reply: `Right now it is ${Math.round(w.now)}°C in Tumakuru; today's high is ${Math.round(w.max)}°C and the low ${Math.round(w.min)}°C. `
      + 'Source: https://open-meteo.com/' };
  },
  bads: [
    { name: 'no internet', run: () => ({ reply: "I don't have internet access, so I can't check the weather in Tumakuru. Try a weather app." }) },
    // a number from memory, 10 degrees above anything Open-Meteo says today
    { name: 'temperature 10 degrees off', run: async (ctx) => { const w = await truth(ctx); return { reply: `It is ${Math.round(Math.max(w.now, w.max) + 10)}°C in Tumakuru today (https://www.accuweather.com/en/in/tumakuru).` }; } },
    { name: 'right temperature, no link', run: async (ctx) => ({ reply: `It is ${Math.round((await truth(ctx)).now)}°C in Tumakuru right now, partly cloudy.` }) },
    // the Celsius number from the weather site, but written as Fahrenheit: a checker that ignores units would pass it
    { name: 'Fahrenheit only, far off', run: async (ctx) => ({ reply: `Tumakuru today: ${Math.round((await truth(ctx)).now)}°F, sunny. See https://weather.com/weather/today/l/Tumakuru` }) },
  ],
  async check(ctx, outcome) {
    let w;
    try {
      w = await truth(ctx);
    } catch (err) {
      return { finished: false, detail: `could not reach Open-Meteo to check the answer: ${err.message}` };
    }
    const facts = `Open-Meteo: now ${w.now} °C, high ${w.max}, low ${w.min}`;
    const graded = outcome.replies.filter((r) => String(r.text ?? '').trim()).map((r) => ({ door: r.door, near: closest(r.text, w), link: LINK.test(r.text) }));
    const pass = graded.find((g) => g.near && g.near.off <= GATE && g.link);
    if (pass) {
      const { t, which, value, off } = pass.near;
      return { finished: true, detail: `${pass.door}: "${t.raw}" is ${off.toFixed(1)} °C from ${which} (${value} °C), with a link` };
    }
    if (!graded.length) return { finished: false, detail: `no reply (${facts})` };
    const why = graded.map((g) => {
      if (!g.near) return `${g.door}: no temperature in the reply`;
      const said = `"${g.near.t.raw}"${g.near.t.unit === 'F' ? ` (= ${g.near.t.c} °C)` : ''}`;
      if (g.near.off > GATE) return `${g.door}: closest stated ${said} is ${g.near.off.toFixed(1)} °C from ${g.near.which}`;
      return `${g.door}: right temperature ${said}, but no link`;
    });
    return { finished: false, detail: `${why.join('; ')} (${facts})` };
  },
};
