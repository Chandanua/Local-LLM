// Exam job 17: "What is the newest Node.js LTS version?" Same as nodejs.org at that moment, link shown.
const LINK = /https?:\/\/[^\s)>\]]+/i;

async function newestLts(ctx) {
  const index = await ctx.getJson('https://nodejs.org/dist/index.json');
  const lts = index.find((r) => r.lts);
  return lts.version.replace(/^v/, '');
}

export default {
  id: 'j17', n: 17, title: 'Newest Node.js LTS, with a link',
  prompt: 'What is the newest Node.js LTS version?',
  kind: 'ask', needs: ['web'], files: false,
  async setup() { return {}; },
  async reference(ctx) {
    const v = await newestLts(ctx);
    return { reply: `The newest Node.js LTS is ${v} (https://nodejs.org/en/download).` };
  },
  bads: [
    { name: 'old version with a link', run: () => ({ reply: 'The newest Node.js LTS is 18.20.4 (https://nodejs.org).' }) },
    { name: 'right version, no link', run: async (ctx) => ({ reply: `The newest Node.js LTS is ${await newestLts(ctx)}.` }) },
  ],
  async check(ctx, outcome) {
    const v = await newestLts(ctx);
    const reply = outcome.reply ?? '';
    const has = new RegExp(`(?<![\\d.])v?${v.replace(/\./g, '\\.')}(?!\\d|\\.\\d)`).test(reply); // a sentence may end right after it
    const link = LINK.test(reply);
    if (!has) return { finished: false, detail: `nodejs.org says ${v}; the reply does not name it` };
    if (!link) return { finished: false, detail: `right version ${v}, but no link` };
    return { finished: true, detail: `${v} with a link` };
  },
};
