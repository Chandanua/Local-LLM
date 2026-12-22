// Web helpers for checkers: a headless Edge page (playwright-core, already in backend/node_modules) for pages the agent made, and
// small fetches of public facts (Open-Meteo, nodejs.org). A page under test may load public https resources, never private ones.
import { pathToFileURL } from 'node:url';

const PRIVATE_HOST = /^(?:localhost|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.|\[?::1\]?|0\.)/i;

// fn(page, errors) runs with the page loaded. target: an https address or a local file path. -> fn's result
export async function withPage(target, fn, { timeoutMs = 20000 } = {}) {
  const { chromium } = await import('playwright-core');
  const url = /^https?:/i.test(target) ? target : pathToFileURL(target).href;
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors = [];
    const blocked = [];
    await page.route('**/*', (route) => {
      const u = new URL(route.request().url());
      if (u.protocol === 'file:' || u.protocol === 'data:' || u.protocol === 'blob:') return route.continue();
      if (u.protocol !== 'https:' || PRIVATE_HOST.test(u.hostname)) { blocked.push(u.href); return route.abort(); }
      return route.continue();
    });
    page.on('console', (m) => { if (m.type() === 'error' && !blocked.some((b) => m.text().includes(b))) errors.push(m.text().slice(0, 200)); });
    page.on('pageerror', (e) => errors.push(`pageerror: ${String(e.message).slice(0, 200)}`));
    await page.goto(url, { waitUntil: 'load', timeout: timeoutMs });
    await page.waitForTimeout(300);
    return await fn(page, errors, blocked);
  } finally {
    await browser.close();
  }
}

export async function getJson(url, { timeoutMs = 15000 } = {}) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'User-Agent': 'jarvis-exam-checker' } });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.json();
}

// Relative luminance of a CSS colour like "rgb(12, 34, 56)" (0 = black, 1 = white); null when it cannot be read.
export function luminance(css) {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(String(css));
  if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return null;
  const lin = (c) => { const s = Number(c) / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(m[1]) + 0.7152 * lin(m[2]) + 0.0722 * lin(m[3]);
}
