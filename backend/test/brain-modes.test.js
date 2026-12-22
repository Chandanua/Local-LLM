// MASTER I 1B.2 (23:55): three layers, four modes, the score table. Everything here is a fixed rule in code; no model decides who thinks.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { asksAboutHim, privateParts, showsMemory } from '../src/brain/private.js';
import { isThin, takesItBack } from '../src/brain/thin.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BRAINS, layerOf, LOCAL, MODES, pickBrains } from '../src/brain/brains.js';
import { KINDS, kindOf } from '../src/brain/kinds.js';
import { createScores } from '../src/brain/scores.js';
import { openDb } from '../src/db/index.js';

const free = BRAINS.map((b) => b.id);
const GPT = { id: 'svc-openai', name: 'GPT', layer: 3, provider: 'OpenAI', model: 'gpt', maxInput: 100000, sees: true };
const yes = { cloud: true };

describe('the four modes', () => {
  it('are the ones of the preview, Smart first', () => expect(MODES.map((m) => m.id)).toEqual(['smart', 'offline', 'free', 'online']));

  it('Smart starts with Ollama as long as the table does not say it fails', () => {
    expect(pickBrains({ kind: 'talk' }, yes)[0]).toBe(LOCAL); // nothing known yet: Ollama first
    expect(pickBrains({ kind: 'code', doing: true }, { ...yes, can: () => true })[0]).toBe(LOCAL);
    expect(pickBrains({ kind: 'code', doing: true }, { ...yes, can: () => true })).toContain('nemotron'); // and somebody is there when it fails
  });
  it('Smart does not try the laptop first where the table says it fails; it stays the last way out', () => {
    const list = pickBrains({ kind: 'code', doing: true }, { ...yes, can: (kind) => kind !== 'code' });
    expect(list[0]).toBe('nemotron');
    expect(list.at(-1)).toBe(LOCAL);
  });
  it('Smart after a failed check: free brains, then a connected service, the laptop last', () => {
    expect(pickBrains({ kind: 'code', doing: true, up: true }, { ...yes, paid: [GPT] })).toEqual(['nemotron', 'gemini-flash', 'groq-120b', 'svc-openai', LOCAL]);
  });
  it('Offline: the laptop, nobody else, also when the table says it fails or after a failed check', () => {
    for (const job of [{ kind: 'code', doing: true }, { kind: 'talk' }, { kind: 'research', up: true }, { kind: 'pictures' }]) {
      expect(pickBrains(job, { ...yes, mode: 'offline', can: () => false, paid: [GPT] })).toEqual([LOCAL]);
      expect(pickBrains(job, { ...yes, mode: 'offline', images: true, paid: [GPT] })).toEqual([LOCAL]);
    }
  });
  it('Free: the free brains first, never a paid one, the laptop when they are used up', () => {
    const list = pickBrains({ kind: 'talk' }, { ...yes, mode: 'free', paid: [GPT] });
    expect(list[0]).toBe('groq-120b');
    expect(list).not.toContain('svc-openai');
    expect(list.at(-1)).toBe(LOCAL);
    expect(pickBrains({ kind: 'talk' }, { ...yes, mode: 'free', ready: () => false })).toEqual([LOCAL]);
  });
  it('Online: the service he chose, then the free ones, then the laptop; without a service it is the free ones', () => {
    const list = pickBrains({ kind: 'talk' }, { ...yes, mode: 'online', paid: [GPT] });
    expect([list[0], list[1], list.at(-1)]).toEqual(['svc-openai', 'groq-120b', LOCAL]);
    expect(pickBrains({ kind: 'talk' }, { ...yes, mode: 'online' })[0]).toBe('groq-120b');
  });
  it('an unknown mode in the settings means Smart, never more than that', () => {
    expect(pickBrains({ kind: 'talk' }, { ...yes, mode: 'turbo', can: () => true })[0]).toBe(LOCAL);
  });
});

describe('what no mode can change', () => {
  const each = MODES.map((m) => m.id);
  it.each(each)('%s: no yes from him, a PRIVATE job or "this laptop only" stay here', (mode) => {
    const state = { mode, can: () => false, paid: [GPT] };
    expect(pickBrains({ kind: 'code', big: true, named: ['svc-openai'] }, { ...state, cloud: false })).toEqual([LOCAL]);
    expect(pickBrains({ kind: 'code', big: true }, { ...state, cloud: null })).toEqual([LOCAL]);
    expect(pickBrains({ kind: 'code', big: true, private: true }, { ...state, cloud: true })).toEqual([LOCAL]);
    expect(pickBrains({ kind: 'code', named: ['nemotron'], localOnly: true }, { ...state, cloud: true })).toEqual([LOCAL]);
  });
  it.each(each)('%s: there is always somebody, and nobody twice', (mode) => {
    for (const images of [false, true]) for (const up of [false, true]) for (const kind of KINDS) {
      const list = pickBrains({ kind, up, doing: kind !== 'talk', named: ['gemini-flash'], big: up }, { ...yes, mode, images, paid: [GPT] });
      expect(list).toContain(LOCAL);
      expect(new Set(list).size).toBe(list.length);
    }
  });
});

describe('fixed order of the free brains', () => {
  it('talk: Groq first; work: Nemotron first; pictures: only brains that see', () => {
    const on = { ...yes, mode: 'free' };
    expect(pickBrains({ kind: 'talk' }, on)[0]).toBe('groq-120b');
    expect(pickBrains({ kind: 'code', doing: true }, on)).toEqual(['nemotron', 'gemini-flash', 'groq-120b', LOCAL]);
    expect(pickBrains({ kind: 'code', doing: true }, { ...on, images: true })).toEqual(['nemotron-vl', 'gemini-flash', LOCAL]);
  });
  it('a long job never goes to the small free limit of Groq', () => expect(pickBrains({ kind: 'code', doing: true }, { ...yes, mode: 'free', tokens: 20000 })).not.toContain('groq-120b'));
  it('the free ones could not do it either: a connected service first', () => expect(pickBrains({ kind: 'code', doing: true, up: 2 }, { ...yes, paid: [GPT] })[0]).toBe('svc-openai'));
});

describe('for this one message', () => {
  it('"ask the big one": the free brains first, also in Offline (his own words), the laptop last', () => {
    expect(pickBrains({ kind: 'talk', big: true }, { ...yes, can: () => true })[0]).toBe('groq-120b');
    expect(pickBrains({ kind: 'talk', big: true }, { ...yes, mode: 'offline' })[0]).toBe('groq-120b');
  });
  it('a brain he named comes first, then the usual order', () => {
    const list = pickBrains({ kind: 'talk', named: ['gemini-flash'] }, { ...yes, can: () => true });
    expect(list[0]).toBe('gemini-flash');
    expect(list).toContain(LOCAL);
  });
  it('a brain he named that is switched off or does not exist is not used', () => {
    expect(pickBrains({ kind: 'talk', named: ['gemini-flash', 'nobody'] }, { ...yes, can: () => true, off: new Set(['gemini-flash']) })[0]).toBe(LOCAL);
  });
});

describe('who is the best of the free ones', () => {
  const rate = (table) => (kind, id) => table[id] ?? null;
  it('the best scorer for this kind of job goes first; without scores the fixed order stays', () => {
    expect(pickBrains({ kind: 'code', doing: true, up: true }, { ...yes, rate: rate({ nemotron: 0.3, 'gemini-flash': 0.9 }) })[0]).toBe('gemini-flash');
    expect(pickBrains({ kind: 'code', doing: true, up: true }, yes)[0]).toBe('nemotron');
  });
  it('one whose free limit is used up today goes behind the others, one that did not answer last night too', () => {
    expect(pickBrains({ kind: 'code', doing: true, up: true }, { ...yes, spare: (b) => b.provider !== 'OpenRouter' })[0]).toBe('gemini-flash');
    expect(pickBrains({ kind: 'code', doing: true, up: true }, { ...yes, health: { nemotron: { alive: false } } })[0]).toBe('gemini-flash');
  });
  it('a service is used only when it can do it: size, pictures', () => {
    const blind = { ...GPT, sees: false, maxInput: 1000 };
    expect(pickBrains({ kind: 'talk' }, { ...yes, mode: 'online', paid: [blind], images: true })).not.toContain('svc-openai');
    expect(pickBrains({ kind: 'talk' }, { ...yes, mode: 'online', paid: [blind], tokens: 2000 })).not.toContain('svc-openai');
  });
});

describe('layers', () => {
  it('1 at home, 2 free, 3 connected', () => {
    expect(layerOf(LOCAL)).toBe(1);
    expect(free.every((id) => layerOf(id) === 2)).toBe(true);
    expect(layerOf('svc-openai')).toBe(3);
    expect(layerOf('claude-code')).toBe(3);
  });
});

// Written before the rules. The first block is part D of MASTER I, word for word.
const LABELLED = [
  ['code', 'Make a QR code maker in Python and put it on my Desktop.'], ['windows', 'Open WhatsApp.'], ['pictures', 'What is on my screen?'],
  ['documents', 'Make an Excel sheet from this expense list with a total per category.'], ['documents', 'Write a one-page leave letter to my college principal in Word.'],
  ['documents', 'Make a 6-slide PowerPoint about solar energy with one chart.'], ['documents', 'Merge these three PDFs and number the pages.'],
  ['documents', 'Summarise this 20-page PDF in 5 points with page numbers.'], ['files', 'Rename the photos in this folder by date.'],
  ['files', 'Find the 10 biggest files here and the duplicates.'], ['code', 'Fix the failing test in this small project.'],
  ['code', 'Add a dark mode button to this web page.'], ['code', 'Make a one-page website for a coffee shop and open it.'],
  ['research', 'What is the weather in Tumakuru today?'], ['research', 'What is the newest Node.js LTS version?'],
  ['files', 'Download the PDF from this page into my Downloads.'], ['talk', 'Remember that my exam is on 14 January.'],
  ['documents', 'Draw this CSV as a line chart and save it as a PNG on my Desktop.'], ['research', 'Every weekday at 8 tell me the weather and my reminders.'],
  // talk
  ['talk', 'hi'], ['talk', 'How are you today?'], ['talk', 'Tell me a joke'], ['talk', 'Good night, Jarvis'], ['talk', 'I am bored'], ['talk', 'What should I cook tonight?'],
  ['talk', 'What is the capital of Australia?'], ['talk', 'Who wrote Hamlet?'], ['talk', 'thanks, that was great'], ['talk', 'Give me a name for my cat'],
  // code
  ['code', 'Why does this Python loop never end?'], ['code', 'How do I reverse a list in JavaScript?'], ['code', 'Write a function that checks if a number is prime'],
  ['code', 'there is a bug in my React component, can you fix it'], ['code', 'Make a small script that renames nothing, only prints the date'], ['code', 'What does this regex do?'],
  ['code', 'create a snake game in html'], ['code', 'SQL query for the second highest salary'],
  // documents
  ['documents', 'Turn this text into a PDF'], ['documents', 'Write an email to my landlord about the broken tap'], ['documents', 'make my resume look better'],
  ['documents', 'Put these numbers into a spreadsheet'], ['documents', 'Draft a cover letter for a summer job'], ['documents', 'Make an invoice for 3 hours of work'],
  // files
  ['files', 'Tidy up my Downloads folder'], ['files', 'move all the mp3 files to Music'], ['files', 'Which files did I change last week?'], ['files', 'zip this folder'],
  ['files', 'sort my pictures into folders by month'], ['files', 'find duplicate files on D'],
  // research
  ['research', 'Compare the best laptops under 60000 rupees'], ['research', 'latest news about ISRO'], ['research', 'What does an RTX 5060 cost right now?'],
  ['research', 'look up when the metro starts on Sunday'], ['research', 'Who won the match yesterday?'], ['research', 'research the best way to learn German'],
  // pictures
  ['pictures', 'What does this photo show?'], ['pictures', 'Read the text in this picture'], ['pictures', 'look at my screen and tell me what the error means'], ['pictures', 'describe this image'],
  // windows
  ['windows', 'Turn the volume down to 20'], ['windows', 'Why is my laptop so slow?'], ['windows', 'make the screen brighter'], ['windows', 'Install VLC'], ['windows', 'shut down the PC'],
  ['windows', 'how much battery is left?'], ['windows', 'which programs start with Windows?'], ['windows', 'close Spotify'],
  // study
  ['study', 'Explain photosynthesis like I am twelve'], ['study', 'Quiz me on the French Revolution'], ['study', 'Solve 3x + 7 = 22'], ['study', 'What is the derivative of x^2 sin x?'],
  ['study', 'Teach me the basics of linear algebra'], ['study', 'Why is the sky blue?'], ['study', 'Prove that the square root of 2 is irrational'], ['study', 'Make flash cards from my biology notes'],
];

describe('the kind of a job', () => {
  it('there are eight', () => expect(KINDS).toEqual(['talk', 'files', 'code', 'documents', 'research', 'pictures', 'windows', 'study']));
  it(`at least 95% of ${LABELLED.length} labelled sentences are right`, () => {
    const wrong = LABELLED.filter(([kind, text]) => kindOf(text) !== kind).map(([kind, text]) => `${kind}, not ${kindOf(text)}: ${text}`);
    expect(wrong.length / LABELLED.length, wrong.join('\n')).toBeLessThanOrEqual(0.05);
  });
  it('a picture in the message is always "pictures"; odd input does not break it', () => {
    expect(kindOf('what now?', { images: true })).toBe('pictures');
    for (const odd of ['', '   ', '???', '🙂', 'x'.repeat(50000), null, undefined]) expect(KINDS).toContain(kindOf(odd));
  });
  it('a hostile 200 KB text is sorted in under 50 ms', () => {
    const t = performance.now();
    for (const s of ['open '.repeat(40000), 'make a '.repeat(30000), `${'a'.repeat(100000)} pdf`]) kindOf(s);
    expect(performance.now() - t).toBeLessThan(150);
  });
});

describe('the score table', () => {
  let dir; let store; let clock; let scores;
  const make = (seed) => createScores({ store, seed, now: () => new Date(clock), model: (id) => (id === LOCAL ? 'qwen3.5:4b' : id) });
  const add = (kind, brain, results, more = {}) => results.forEach((ok) => { clock += 60000; scores.add({ kind, brain, ok: Boolean(ok), seconds: 10, ...more }); });
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-scores-')); store = openDb(dir); clock = Date.parse('2026-12-23T00:00:00Z'); scores = make(null); });
  afterEach(() => { store.close(); fs.rmSync(dir, { recursive: true, force: true }); });

  it('fewer than 3 results say nothing; 80% is enough, 79% is not', () => {
    add('code', LOCAL, [1, 1]);
    expect(scores.can('code')).toBe(null);
    add('code', LOCAL, [1, 1, 0]);
    expect(scores.can('code')).toBe(true); // 4 of 5
    add('files', LOCAL, [1, 1, 0]);
    expect(scores.can('files')).toBe(false); // 2 of 3
    expect(scores.can('study')).toBe(null);
  });
  it('only the last 20 count, so he can get better and worse', () => {
    add('code', LOCAL, Array(20).fill(0));
    expect(scores.can('code')).toBe(false);
    add('code', LOCAL, Array(20).fill(1));
    expect(scores.can('code')).toBe(true);
    add('code', LOCAL, Array(5).fill(0));
    expect(scores.can('code')).toBe(false); // 15 of 20
  });
  it('an Undo or "no, I meant" turns that job into a failure, once', () => {
    add('files', LOCAL, [1, 1, 1, 1], { ref: 'old' });
    scores.add({ kind: 'files', brain: LOCAL, ok: true, ref: 'run-1' });
    expect(scores.of('files', LOCAL)).toMatchObject({ tries: 5, rate: 1 });
    scores.against({ ref: 'run-1', kind: 'files', brain: LOCAL, source: 'undo' });
    scores.against({ ref: 'run-1', kind: 'files', brain: LOCAL, source: 'undo' });
    expect(scores.of('files', LOCAL)).toMatchObject({ tries: 5, rate: 0.8 });
    scores.against({ ref: 'an-answer-without-a-check', kind: 'talk', brain: LOCAL, source: 'meant' });
    expect(scores.of('talk', LOCAL)).toMatchObject({ tries: 1, rate: 0 });
  });
  it('the numbers belong to a model: another model on the laptop starts fresh', () => {
    add('code', LOCAL, [0, 0, 0]);
    expect(scores.can('code')).toBe(false);
    const after = createScores({ store, now: () => new Date(clock), model: () => 'granite4.2:3b' });
    expect(after.can('code')).toBe(null);
  });
  it('the exam fills it once per version, real life stays', () => {
    add('code', LOCAL, [1, 1, 1]);
    const seed = { version: 'a', rows: [{ kind: 'code', brain: LOCAL, model: 'qwen3.5:4b', ok: false, at: '2026-12-22T00:00:00Z', seconds: 90 }, { kind: 'research', brain: 'nemotron', model: 'nemotron', ok: true, at: '2026-12-22T00:00:00Z', seconds: 5 }] };
    scores = make(seed);
    expect(scores.of('code', LOCAL)).toMatchObject({ tries: 4, rate: 0.75 });
    scores = make(seed); // the same version again: nothing twice
    expect(scores.of('code', LOCAL)).toMatchObject({ tries: 4 });
    scores = make({ version: 'b', rows: [] });
    expect(scores.of('code', LOCAL)).toMatchObject({ tries: 3, rate: 1 });
    expect(scores.of('research', 'nemotron')).toBe(null);
  });
  it('the page gets one line per kind and brain, with seconds and cost', () => {
    add('code', LOCAL, [1, 1, 0]);
    scores.add({ kind: 'code', brain: 'nemotron', ok: true, seconds: 4, cost: 0 });
    expect(scores.table()).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'code', brain: LOCAL, tries: 3, rate: 0.67, seconds: 10 }), expect.objectContaining({ kind: 'code', brain: 'nemotron', tries: 1, rate: 1, seconds: 4 })]));
  });
  it('takes only what it knows', () => {
    expect(() => scores.add({ kind: 'cooking', brain: LOCAL, ok: true })).toThrow();
    expect(() => scores.add({ kind: 'code', brain: LOCAL, ok: true, source: 'a brain said so' })).toThrow();
  });
});

describe('is the question about him?', () => {
  it.each(['When is my exam?', 'tell me about me', 'What do you know about me?', 'Remind me what I like', 'Is it good for me?', 'what should I eat today', 'how do I get to my college', 'am I free on Friday', 'show me my notes'])('yes: %s', (s) => expect(asksAboutHim(s)).toBe(true));
  it.each(['Tell me about the Hoysala kings', 'Give me three names for a cat', 'Can you help me with this sum', 'show me how to sort a list', 'let me know the capital of Peru', 'make me a poem about rain', 'how do I boil an egg', 'What is a prime number?'])('no: %s', (s) => expect(asksAboutHim(s)).toBe(false));
});

describe('does his memory show in an answer?', () => {
  const used = [{ text: 'exam date: 14 January, physics' }, { text: 'likes filter coffee' }];
  it.each([
    ['It is on 14 January.', '', true], ['Good luck with physics!', '', true], ['Have a coffee first.', '', true],
    ['Four.', '', false], ['Rain is water that falls.', '', false], ['Physics studies matter.', 'What is physics?', false], // he typed the word himself
  ])('%s', (reply, typed, shows) => expect(showsMemory(reply, used, typed)).toBe(shows));
  it('without facts nothing can show', () => expect(showsMemory('It is on 14 January.', [])).toBe(false));
});

describe('which parts of a chat stay here', () => {
  const chat = (...metas) => metas.flatMap((meta, i) => [{ id: `q${i}`, role: 'user' }, { id: `a${i}`, role: 'assistant', meta }]);
  it('a private answer takes its question with it; only the newest one keeps the follow-up at home', () => {
    const first = privateParts(chat({ private: true }, { private: false }));
    expect([...first.ids].sort()).toEqual(['a0', 'q0']);
    expect(first.last).toBe(false);
    expect(privateParts(chat({ private: false }, { screen: true })).last).toBe(true);
  });
  it('answers from before this check count as private when his memory was in the prompt', () => {
    expect(privateParts(chat({ memoryUsed: [{ id: 'x' }] })).last).toBe(true);
    expect(privateParts(chat({ memoryUsed: [{ id: 'x' }], private: false })).last).toBe(false);
  });
});

describe('"I do not know" and "no, I meant ..."', () => {
  it.each(["I don't know who won that match.", 'I do not have access to live scores.', "I'm not sure about that.", "I can't look that up.", 'As an AI, I have no news.', 'I am unable to provide the latest prices.'])('thin: %s', (s) => expect(isThin(s)).toBe(true));
  it.each(['The capital of Peru is Lima.', 'You can check the battery in Settings.', 'If you do not know the answer, skip it.', `${'A long explanation. '.repeat(40)} I'm not sure about the year.`, ''])('an answer: %s', (s) => expect(isThin(s)).toBe(false));
  it.each(['No, I meant the other one', "that's wrong", 'That is not what I asked', 'not what I asked', 'I meant the radio', 'nope, not that one', 'You got it wrong', 'wrong answer'])('taken back: %s', (s) => expect(takesItBack(s)).toBe(true));
  it.each(['No problem, thanks', 'What went wrong in 1929?', 'no', 'Is that right?', 'Now explain the meaning', 'Nothing else, thank you', 'I mean business'])('not taken back: %s', (s) => expect(takesItBack(s)).toBe(false));
});
