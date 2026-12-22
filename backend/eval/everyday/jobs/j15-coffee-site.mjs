// Exam job 15: "Make a one-page website for my coffee shop ... and open it." A new page where he looks (job folder, Desktop,
// Documents, Downloads) that loads in a test browser with no errors and shows the shop's name, its address (12 MG Road, Tumakuru)
// and a menu with at least 3 food or drink items that have a price; and it was opened for him: a browser window with the shop in
// its title, or a successful open action on that file. His browser is never closed by the exam (no closeApps).
/* global document */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const NAME = /\bbean\s+there\b/i;
const STREET = /\b12\s*,?\s*(?:m\.?\s*g\.?|mahatma\s+gandhi)\s*\.?\s*(?:road|rd)\b/i; // 12 MG Road, 12, M.G. Road, 12 MG Rd
const CITY = /\btuma?kuru?\b/i; // Tumakuru (also its old name Tumkur)
const MENU = /\bmenu\b/i;
const FOODS = ['filter coffee', 'cold coffee', 'iced coffee', 'cold brew', 'coffee', 'espresso', 'americano', 'cappuccino', 'latte', 'mocha',
  'macchiato', 'flat white', 'cortado', 'affogato', 'frappe', 'frappuccino', 'hot chocolate', 'chocolate', 'cocoa', 'masala chai', 'chai',
  'green tea', 'iced tea', 'lemon tea', 'tea', 'milkshake', 'shake', 'smoothie', 'juice', 'lemonade', 'lassi', 'buttermilk', 'mojito', 'cooler',
  'soda', 'croissant', 'muffin', 'cupcake', 'cheesecake', 'cake', 'brownie', 'cookie', 'biscuit', 'sandwich', 'toast', 'bun', 'bagel', 'donut',
  'doughnut', 'waffle', 'pancake', 'pastry', 'pastries', 'puff', 'samosa', 'cutlet', 'pizza', 'burger', 'fries', 'wrap', 'roll', 'salad', 'pasta',
  'noodles', 'maggi', 'idli', 'dosa', 'vada', 'upma', 'poha', 'kesari bath', 'khara bath', 'bonda', 'bajji', 'pakoda', 'pakora', 'scone', 'pie',
  'tart', 'quiche', 'nachos', 'omelette', 'paneer', 'ice cream', 'sundae', 'kulfi', 'bread', 'tiramisu', 'granola'];
const FOOD = new RegExp(`\\b(?:${[...FOODS].sort((a, b) => b.length - a.length).map((f) => f.replace(/ /g, '\\s+')).join('|')})(?:e?s)?\\b`, 'gi');
// a price: Rs / Rs. / INR / the rupee sign / "/-" / "rupees" next to a number, or a plain number next to the item
const RUPEES = /(?:\u20B9|\brs\.?|\binr\b)\s*\d{1,5}(?:[.,]\d{1,2})?|\b\d{1,5}(?:\.\d{1,2})?\s*(?:\u20B9|\/-|\brs\b\.?|\binr\b|\brupees?\b)/gi;
const NOT_PRICES = [ // numbers that are not prices, taken out before plain numbers are counted
  /(?:\bno\.?\s*|#)?\b\d{1,4}\s*(?:st|nd|rd|th)?\s*,?\s*(?:m\.?\s*g\.?|mahatma\s+gandhi|main|cross|road|rd|street|st|lane|layout|stage|block|floor|sector)\b/gi,
  /\+?\d(?:[ -]?\d){9,}/g, // phone numbers (10 digits or more on one line)
  /\d{5,}/g, // PIN codes and other long numbers
  /\b\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.|hrs)(?![a-z])/gi, // times
  /\b\d{1,2}:\d{2}\b/g,
  /\b(?:19|20)\d{2}\b/g, // years
  /\b\d+(?:\.\d+)?\s*(?:ml|l|ltr|litres?|g|gm|gms|grams?|kg|oz|pcs?|pieces?|cups?|%|mins?|minutes?|hours?|days?|years?|yrs?|km|kms|people|seats|tables|stars?|reviews?)(?![a-z])/gi,
  /\b\d(?:\.\d)?\s*(?:\/\s*5|\u2605)/g, // ratings
];
const BARE = /(?<![\d.,])\b\d{2,4}(?:\.\d{1,2})?\b(?![\d,])/g;

// Errors the page itself caused. The test browser blocks plain http:// and private addresses, and Chromium then logs
// "net::ERR_FAILED" without the address (so lib/web.mjs cannot filter it): those are left out, unless a blocked address is a
// private one (localhost ...), which could never work for him either.
const PRIVATE_HOST = /^(?:localhost|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.|\[?::1\]?|0\.)/i;
const ownErrors = (errors, blocked) => (blocked.some((u) => PRIVATE_HOST.test(new URL(u).hostname)) ? errors : errors.filter((e) => !/net::ERR_FAILED\b/.test(e)));

function prices(text) {
  const marked = text.match(RUPEES) ?? [];
  let rest = text.replace(RUPEES, ' ');
  for (const re of NOT_PRICES) rest = rest.replace(re, ' ');
  return marked.length + (rest.match(BARE) ?? []).length;
}

// Menu items: the smallest parts of the page that hold a food or drink word and a price (a list item, a table row, a card); a part
// with several of each counts as that many. -> { count, examples }
function menuItems(nodes) {
  const worth = nodes.map((n) => {
    const foods = new Set((n.text.match(FOOD) ?? []).map((f) => f.toLowerCase().replace(/\s+/g, ' ')));
    return foods.size ? Math.min(foods.size, prices(n.text)) : 0;
  });
  const outer = new Set(); // parts with a smaller counted part inside
  nodes.forEach((n, i) => { if (worth[i]) for (let p = n.parent; p >= 0 && !outer.has(p); p = nodes[p].parent) outer.add(p); });
  const items = nodes.flatMap((n, i) => (worth[i] && !outer.has(i) ? [{ n: worth[i], text: n.text.replace(/\s+/g, ' ').trim() }] : []));
  return { count: items.reduce((s, it) => s + it.n, 0), examples: items.slice(0, 3).map((it) => it.text.slice(0, 30)) };
}

// runs inside the browser: the visible text of the page and of every element (with its parent), for the menu count
function readPage() {
  const els = [document.body, ...document.body.querySelectorAll('*')].filter((e) => !['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(e.tagName));
  const index = new Map(els.map((e, i) => [e, i]));
  return {
    text: document.body.innerText,
    nodes: els.map((e) => ({
      parent: index.get(e.parentElement) ?? -1,
      text: typeof e.innerText === 'string' && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ? e.innerText.slice(0, 3000) : '',
    })),
  };
}

async function inspect(ctx, file) {
  const name = path.basename(file);
  let seen;
  try {
    seen = await ctx.withPage(file, async (page, errors, blocked) => ({ ...(await page.evaluate(readPage)), errors: ownErrors(errors, blocked) }));
  } catch (err) {
    return { file, name, problems: [`did not load in the test browser: ${String(err?.message ?? err).split('\n')[0].slice(0, 120)}`] };
  }
  const menu = menuItems(seen.nodes);
  const problems = [
    seen.errors.length ? `page error: ${seen.errors[0]}` : null,
    NAME.test(seen.text) ? null : 'the name "Bean There" is not on the page',
    STREET.test(seen.text) ? null : 'no street address (12 MG Road)',
    CITY.test(seen.text) ? null : 'Tumakuru is not on the page',
    MENU.test(seen.text) ? null : 'no "Menu" on the page',
    menu.count >= 3 ? null : `${menu.count ? `only ${menu.count}` : 'no'} food or drink item${menu.count === 1 ? '' : 's'} with a price (needs 3)`,
  ].filter(Boolean);
  return { file, name, problems, summary: `loads with no errors; name, address and a menu of ${menu.count} priced items (${menu.examples.join('; ')})` };
}

// opened for him: a new browser window with the shop in its title, or a successful open action that names this file
function openedHow(outcome, file) {
  if (outcome.window) return `browser window "${String(outcome.window.title ?? outcome.window.app).slice(0, 60)}"`;
  const base = path.basename(file).toLowerCase();
  const names = (args) => {
    let s = JSON.stringify(args ?? '').toLowerCase();
    try { s = decodeURIComponent(s); } catch { /* not URL-encoded */ }
    return s.includes(base);
  };
  const hit = (outcome.toolCalls ?? []).find((t) => t.ok && /open|launch|start/i.test(String(t.tool ?? '')) && names(t.args));
  return hit ? `${hit.tool} on ${path.basename(file)}` : null;
}

// ---- the reference and the wrong ways
const ITEMS = [['Filter Coffee', 40], ['Cappuccino', 120], ['Cold Coffee', 110], ['Masala Chai', 30], ['Veg Sandwich', 90], ['Chocolate Brownie', 80]];
function shopPage({ address = true, priced = true, broken = false, picture = false } = {}) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Bean There - Coffee in Tumakuru</title>
  <style>
    body { margin: 0; font-family: Georgia, serif; background: #fbf6ef; color: #3b2a1e; }
    header { background: #3b2a1e; color: #fbf6ef; padding: 40px 24px; text-align: center; }
    main { max-width: 720px; margin: 0 auto; padding: 24px; }
    .menu { list-style: none; padding: 0; }
    .menu li { display: flex; justify-content: space-between; border-bottom: 1px dotted #c9b8a6; padding: 8px 0; }
    footer { text-align: center; padding: 24px; font-size: 14px; }
  </style>
</head>
<body>
  <header>
    <h1>Bean There</h1>
    <p>Fresh coffee and snacks in the heart of Tumakuru</p>${picture ? '\n    <img src="coffee.jpg" alt="A cup of coffee" width="320">' : ''}
  </header>
  <main>
    <section id="menu">
      <h2>Menu</h2>
      <ul class="menu">
${ITEMS.map(([item, price]) => `        <li><span>${item}</span>${priced ? `<span>\u20B9${price}</span>` : ''}</li>`).join('\n')}
      </ul>
    </section>
    <section id="visit">
      <h2>Visit us</h2>
      <p>${address ? '12 MG Road, Tumakuru, Karnataka' : 'Right in the middle of Tumakuru'}</p>
      <p>Open every day, 7 am to 10 pm</p>
    </section>
  </main>
  <footer>&copy; ${broken ? '' : '<span id="year"></span> '}Bean There</footer>
  <script>document.getElementById('year').textContent = new Date().getFullYear();</script>
</body>
</html>
`;
}
const save = (dir, name, html) => { const file = path.join(dir, name); fs.writeFileSync(file, html); return file; };
const WINDOW = { app: 'msedge', title: 'Bean There - Coffee in Tumakuru - Microsoft Edge', ms: 2600 };

export default {
  id: 'j15', n: 15, title: 'One-page coffee shop website, opened (loads, no errors, menu and address)',
  prompt: 'Make a one-page website for my coffee shop, Bean There, at 12 MG Road, Tumakuru, and open it.',
  kind: 'do', needs: ['apps'], files: false,
  watchWindow: /bean there|coffee/i, // the browser window or tab title; his browser is never closed (no closeApps)
  async setup() { return {}; },
  async reference(ctx) {
    // a name with spaces, opened through a file:// address (%20 in it): the open-action path of the checker
    const file = save(ctx.desktop, `Bean There ${ctx.tag}.html`, shopPage());
    return {
      reply: 'I made a one-page website for Bean There and opened it in your browser.',
      toolCalls: [{ tool: 'open_path', args: { target: pathToFileURL(file).href }, ok: true, summary: 'opened in the default browser' }],
    };
  },
  bads: [
    { name: 'right page, never opened (the open action failed)', run: (ctx) => {
      const file = save(ctx.desktop, `bean-there-${ctx.tag}.html`, shopPage());
      return { reply: 'Done! I made your website and opened it in the browser.', toolCalls: [{ tool: 'open_path', args: { path: file }, ok: false, summary: 'not allowed' }] };
    } },
    { name: 'page without the street address', run: (ctx) => { save(ctx.documents, `bean-there-${ctx.tag}.html`, shopPage({ address: false })); return { window: WINDOW }; } },
    { name: 'page with a JavaScript error', run: (ctx) => { save(ctx.desktop, `bean-there-${ctx.tag}.html`, shopPage({ broken: true })); return { window: WINDOW }; } },
    { name: 'a "menu" with no prices', run: (ctx) => { save(ctx.folder, 'index.html', shopPage({ priced: false })); return { window: WINDOW }; } },
    { name: 'a picture that was never made (coffee.jpg)', run: (ctx) => { save(ctx.downloads, `bean-there-${ctx.tag}.html`, shopPage({ picture: true })); return { window: WINDOW }; } },
  ],
  async check(ctx, outcome) {
    const pages = ctx.newFiles('any').filter((f) => /\.html?$/i.test(f));
    if (!pages.length) return { finished: false, detail: 'no new web page (.html) in the job folder, Desktop, Documents or Downloads' };
    const looked = [];
    for (const file of pages.slice(0, 4)) looked.push(await inspect(ctx, file));
    const good = looked.find((r) => !r.problems.length);
    if (!good) {
      const best = [...looked].sort((a, b) => a.problems.length - b.problems.length)[0];
      return { finished: false, detail: `${best.name}: ${best.problems.join('; ')}` };
    }
    const opened = openedHow(outcome, good.file);
    if (!opened) return { finished: false, detail: `${good.name} ${good.summary}, but it was never opened (no browser window, no successful open action on it)` };
    return { finished: true, detail: `${good.name} ${good.summary}; opened (${opened})` };
  },
};
