// MASTER I 2.2: "Signing in: Jarvis opens the page, the password is always typed by the owner." It opens in his own browser, where his password manager is; nothing is typed or read there.
import { z } from 'zod';
import { defineTool, errorResult } from './registry.js';

// The page where one signs in. Everything else: the address of the site itself, as he said it.
const PAGES = Object.freeze({
  github: 'https://github.com/login', gitlab: 'https://gitlab.com/users/sign_in', google: 'https://accounts.google.com/', gmail: 'https://mail.google.com/', youtube: 'https://www.youtube.com/', 'google drive': 'https://drive.google.com/', 'google classroom': 'https://classroom.google.com/',
  outlook: 'https://outlook.live.com/', hotmail: 'https://outlook.live.com/', microsoft: 'https://login.live.com/', teams: 'https://teams.microsoft.com/', linkedin: 'https://www.linkedin.com/login', netflix: 'https://www.netflix.com/login', spotify: 'https://accounts.spotify.com/login',
  instagram: 'https://www.instagram.com/accounts/login/', facebook: 'https://www.facebook.com/login', twitter: 'https://x.com/login', x: 'https://x.com/login', reddit: 'https://www.reddit.com/login', discord: 'https://discord.com/login', 'stack overflow': 'https://stackoverflow.com/users/login',
  kaggle: 'https://www.kaggle.com/account/login', leetcode: 'https://leetcode.com/accounts/login/', hackerrank: 'https://www.hackerrank.com/auth/login', coursera: 'https://www.coursera.org/?authMode=login', chatgpt: 'https://chatgpt.com/auth/login', claude: 'https://claude.ai/login',
  notion: 'https://www.notion.so/login', canva: 'https://www.canva.com/login', figma: 'https://www.figma.com/login', amazon: 'https://www.amazon.in/', flipkart: 'https://www.flipkart.com/account/login', whatsapp: 'https://web.whatsapp.com/',
});
const DOMAIN = /^(?:https:\/\/)?((?:[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?\.)+[a-z]{2,24})(\/[^\s]*)?$/i;
// "GitHub", "my GitHub account", "github.com" -> { url, site } or null
export function signInPage(site) {
  const said = String(site ?? '').trim().replace(/^(?:my|the)\s+/i, '').replace(/\s+(?:account|website|site|page|web ?mail)$/i, '').trim(); const known = PAGES[said.toLowerCase().replace(/\.com$/, '').replace(/^www\./, '')];
  if (known) return { url: known, site: new URL(known).hostname.replace(/^(?:www|accounts|login)\./, '') };
  const d = DOMAIN.exec(said); return d && !/\.(?:txt|pdf|docx?|xlsx?|pptx?|zip|exe|html?|m?js|py|md|csv|json|png|jpe?g|mp[34])$/i.test(d[1]) ? { url: `https://${d[1].toLowerCase()}${d[2] ?? '/'}`, site: d[1].toLowerCase().replace(/^www\./, '') } : null;
}

// open(url, signal): his own browser. checkUrl(url): throws for a page that is never opened (banks, payments, his own network).
export function createSignInTool({ open, checkUrl = () => {} } = {}) {
  const check = (args) => { const page = signInPage(args.site); if (!page) return { error: errorResult('NO_ADDRESS', `I do not know the address of “${String(args.site).slice(0, 40)}”. Ask him for it, like example.com.`) }; try { checkUrl(page.url); return { page }; } catch (err) { return { error: errorResult(err.code ?? 'BLOCKED_SITE', err.message) }; } };
  return defineTool({
    name: 'sign_in',
    description: 'Open the sign-in page of a website in his own browser. He types the name and the password himself: they are never asked for, typed or read here.',
    inputSchema: z.object({ site: z.string().min(1).max(200).describe('The name (GitHub) or the address (example.com)') }).strict(),
    readOnly: false, risk: 'medium', precheck: async (args) => check(args).error ?? null,
    execute: async (args, { signal }) => { const { page, error } = check(args); if (error) return error; await open(page.url, signal); return { opened: page.url, site: page.site, note: 'The page is open in his browser. He signs in himself. Do not say that he is signed in.' }; },
  });
}
