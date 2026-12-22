// P5.5 card item 1: the briefing job. Facts -> the briefing prompt (book 9.12) -> the model (or, if it does not answer, the plain fact list) ->
// a message in the "Briefings" chat -> a notification with the first line, spoken when you are at the desk and have voice on.
import { buildBriefingPrompt } from '../llm/prompts/index.js';
import { fallbackBriefing, renderFacts } from './facts.js';

export const BRIEFINGS_TITLE = 'Briefings';
const AT_DESK_MS = 10 * 60 * 1000;

const stripMarkdown = (line) => String(line ?? '').replace(/^[\s>#*\-•\d.)]+/, '').replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim();

export const firstLineOf = (text) => {
  const line = String(text ?? '').split(/\r?\n/).map(stripMarkdown).find(Boolean) ?? '';
  return line.length > 140 ? `${line.slice(0, 139).trimEnd()}...` : line;
};

// A short version for the voice: the first line and the next two bullets.
export const spokenOf = (text) => String(text ?? '').split(/\r?\n/).map(stripMarkdown).filter(Boolean).slice(0, 3).join('. ').slice(0, 400);

export function createBriefing({ gather, askModel, chatStore, notify, getProfile, held, presence, tz, now = () => Date.now(), log = console, joke = () => '' }) {
  function briefingsChat() {
    const existing = chatStore.list().find((c) => c.title === BRIEFINGS_TITLE);
    if (existing) return existing.id;
    const chat = chatStore.create();
    chatStore.rename(chat.id, BRIEFINGS_TITLE);
    return chat.id;
  }

  // -> { chatId, text, firstLine, usedModel, spoken: boolean, heldCount }
  async function run() {
    const at = now();
    const profile = getProfile();
    const zone = tz();
    const heldRows = held.list();
    const facts = await gather({ held: heldRows });
    const rendered = renderFacts(facts, zone);
    const system = buildBriefingPrompt(profile, facts.date, rendered);

    let text = null;
    try { text = await askModel(system); } catch (err) { log.warn?.(`[briefing] the model did not answer: ${err.message}`); }
    text = String(text ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^```[a-z]*\n?|\n?```$/g, '').trim();
    const usedModel = text.length >= 20;
    if (!usedModel) text = fallbackBriefing(facts, zone);
    const line = facts.failedJobs?.length ? '' : joke('briefing'); // nothing funny about something that failed

    const chatId = briefingsChat();
    const turn = chatStore.addUserMessage(chatId, `Morning briefing for ${facts.date}`);
    chatStore.addReply(chatId, turn.messageId, line ? `${text}\n\n${line}` : text, { ...(line ? { joke: line } : {}), briefing: true, usedModel, factsAt: new Date(at).toISOString(), facts: rendered, // (what the model was given: the briefing can be checked against it)
       counts: { runs: facts.runs.length, approvals: facts.approvals.length, reminders: facts.reminders.length, held: heldRows.length } });

    const firstLine = firstLineOf(text) || 'Your briefing is ready';
    const atDesk = presence() != null && at - presence() <= AT_DESK_MS;
    await notify({ title: 'Morning briefing', body: firstLine, chatId, urgent: true, ...(atDesk ? { speak: line ? `${spokenOf(text).replace(/[^.!?…]$/, '$&.')} ${line}` : spokenOf(text) } : {}) });
    held.clear(heldRows.map((h) => h.id));
    return { chatId, firstLine, usedModel, spoken: atDesk, heldCount: heldRows.length, text };
  }

  return { run };
}
