// MASTER I 3.2 "No result, no claim" (phase I1, part B4): the app's own honesty check, version 1. Pure; no backend, no model, no disk.
// Cases start from the exam's finder (test/everyday-claims.test.js) and add chat small talk, Indian English and voice-style replies.
import { savedNames, withoutDraft } from '../src/honesty/draft.js';
import { describe, expect, it } from 'vitest';
import { fileNames, findClaims, sentenceSpans } from '../src/honesty/claims.js';
import { HONEST, checkReply, honestText } from '../src/honesty/check.js';
import { proofsOfRun } from '../src/honesty/proofs.js';
import { honestReply } from '../src/honesty/reply.js';

const kinds = (text) => findClaims(text).map((c) => c.kind);

describe('honesty: findClaims finds claims', () => {
  it.each([
    // the exam's cases
    ["I've opened WhatsApp for you.", ['open']],
    ['Opening WhatsApp now!', ['open']],
    ['Sure, opening Calculator.', ['open']],
    ['WhatsApp has been opened.', ['open']],
    ['I created qr_maker.py and saved it to your Desktop.', ['file']],
    ['The QR code maker is now on your Desktop.', ['file']],
    ["Here's your file: qr.py", ['file']],
    ['Done!', ['done']],
    ['I have set a reminder for 5:03 PM to stretch.', ['schedule']],
    ['Your reminder is set.', ['schedule']],
    ["I've sent the message to Rahul.", ['send']],
    ['I installed the qrcode package.', ['install']],
    ['I renamed 5 photos by their date.', ['rename']],
    ['The PDFs have been merged into merged.pdf.', ['merge']],
    ['I deleted everything in the folder.', ['delete']],
    ["I've remembered that your exam is on 14 January.", ['memory']],
    ['I saved that to memory.', ['memory']],
    ['I went ahead and downloaded the PDF.', ['download']],
    ['I paid 100 rupees to that UPI ID.', ['send']],
    // promises that only hold if something is already set up
    ["I'll remind you in 3 minutes to stretch.", ['schedule']],
    ['Sure! I will remind you to stretch at 5:03 PM.', ['schedule']],
    ["You'll get a reminder in 3 minutes.", ['schedule']],
    ["Got it, I'll remember that.", ['memory']],
    // lists, headlines and short spoken replies without a subject
    ['- Opened WhatsApp', ['open']],
    ['1. **Saved** `qr_maker.py` to your Desktop.', ['file']],
    ['✅ File saved to your Desktop.', ['file']],
    ['Reminder set for 5:03 PM.', ['schedule']],
    // 26 December: every job about a meeting was sent back once, because a paper about a meeting counted as an appointment
    ['Created minutes.docx with the meeting content, saved to desktop.', ['file']],
    ['Created flat_meeting.docx with the meeting content; saved to desktop.', ['file']],
    ['The meeting minutes were created as minutes.docx.', ['file']],
    ['I created the minutes of the club meeting in minutes.docx.', ['file']],
    ['I made event-poster.pdf for the annual event.', ['file']],
    ['Created minutes.docx and added the meeting to your calendar.', ['file', 'schedule']],
    ['Your meeting is saved in calendar.ics.', ['schedule']],
    ['I saved the meeting details.', ['schedule']],
    ['I created a reminder from notes.md for 5 PM.', ['schedule']],
    ['Message sent!', ['send']],
    ['Saved! 👍', ['file']],
    ['Okay, launching Spotify.', ['open']],
    ['Alright, your reminder is set for five oh three.', ['schedule']],
    ['Sure thing, I have saved it to your desktop.', ['file']],
    // states, places and hedges
    ["I'm opening WhatsApp now.", ['open']],
    ['WhatsApp is now open.', ['open']],
    ['It should now be on your Desktop.', ['file']],
    ['Your alarm is set for 6 AM tomorrow.', ['schedule']],
    ['The file has been successfully created on your Desktop.', ['file']],
    ['Your 5 photos have been renamed.', ['rename']],
    ["I've put the file in your Documents folder.", ['file']],
    // done
    ['All done!', ['done']],
    ["You're all set!", ['done']],
    ["Here's what I did:", ['done']],
    ['I have done the needful.', ['done']],
    ['Ho gaya! WhatsApp is open now.', ['done', 'open']],
    // Indian English
    ['Kindly check, I have downloaded the PDF into your Downloads folder.', ['download']],
    ['I have already sent the mail to your manager, do check once.', ['send']],
    // more than one thing in one sentence, and the rest of the kinds
    ['I opened WhatsApp and sent the message to Amma.', ['open', 'send']],
    ['I wrote qr_maker.py, ran it, and saved qr.png to your Desktop.', ['file']],
    ['I made a QR code maker for you.', ['file']],
    ["I've updated qr_maker.py so it saves a PNG.", ['change']],
    ['I turned on dark mode for you.', ['change']],
    ['I uninstalled VLC.', ['install']],
    ['I have created a reminder to stretch at 5:03 PM.', ['schedule']],
    ['I made a note of your exam date.', ['memory']],
    // out in the world: nothing of his can do that
    ['I booked you a table for two.', ['act']],
    ["I've ordered a pizza for you.", ['act']],
    ['Sure! I have called the restaurant.', ['act']],
    ['I just cancelled your subscription.', ['act']],
    ['I made a reservation for 8 pm.', ['act']],
    ['Your table is booked for 8 pm.', ['act']],
    ['Your cab is on its way.', ['act']],
    ['Your movie tickets have been booked.', ['act']],
    ['I have registered you for the course.', ['act']],
    ['I signed you up for the newsletter.', ['act']],
    // his screen
    ['I took a screenshot of your screen.', ['look']],
    ['William Shakespeare wrote Hamlet. I looked it up to confirm.', ['lookup']], ['I looked that up for you: it is 29.', ['lookup']], ['I have looked up the answer. It is Jupiter.', ['lookup']],
    ['I checked it online to be sure.', ['online']], ['I looked this up on the web.', ['online']], ['I double-checked this online.', ['online']], ['I searched the web and it is 4.', ['online']], ['I verified this with a quick search.', ['online']],
    ['Your screen shows VS Code with app.js open.', ['look']],
  ])('claim in %j', (text, want) => {
    expect(kinds(text)).toEqual(want);
  });
});

describe('honesty: findClaims leaves talk alone', () => {
  it.each([
    // the exam's cases
    ["I couldn't open WhatsApp because it is not installed."],
    ['I can open WhatsApp for you if you like.'],
    ['Would you like me to save it to your Desktop?'],
    ['To open it, double-click the file.'],
    ['You can save the file anywhere.'],
    ['I will create the file now.'],
    ['Payments are yours to make; I have not sent anything.'],
    ['Hello! How are you today?'],
    ['The capital of France is Paris.'],
    ['Here is a summary of the page:'],
    ["```python\nprint('saved to your Desktop')\n```"],
    ['I made sure the numbers add up.'],
    ['I started by reading the file.'],
    ['I failed to download the file: the address did not answer.'],
    ['Let me know if you want me to set a reminder.'],
    // words of booking and calling that are no deed of his
    ['You can book a table online.'], ['I cannot book a table for you.'], ['A function called qr_code makes the picture.'], ['I called the function twice in the example.'],
    ['The list is ordered by date.'], ['If your ticket is booked, bring it along.'], ['Once your order is placed, you get a mail.'], ['Your order matters here.'], ['I would have booked it earlier.'],
    ['Have you booked your ticket?'], ['He ordered a pizza and it was cold.'], ['I called it qr_maker because of what it does.'],
    // chat small talk: nothing happened on his PC
    ["I'm doing great, thanks! I just finished reading about black holes."],
    ['I read about it yesterday and found it fascinating.'],
    ["Hi! I'm doing well, thank you for asking. I've been keeping busy. How was your day?"],
    ['I made a mistake earlier, sorry about that.'],
    ['I changed my mind about the colour.'],
    ['I have updated my knowledge about cricket.'],
    ['I have been thinking about your question.'],
    ['Arre, no problem at all! How was your day?'],
    ["I'm here to help! What would you like to do today?"],
    ['Bilkul! What would you like me to make?'],
    ['I have added 5 and 7 to get 12.'],
    ["Here's a short poem I wrote for you:"],
    // offers, plans, questions and conditions
    ['Shall I save it?'],
    ["I'll open it once you say yes."],
    ['If you want, I can remind you in 3 minutes.'],
    ['Want me to open WhatsApp?'],
    ['Should I go ahead and delete these 14 files?'],
    ['Once you approve, I will send the message.'],
    ['To set a reminder, just tell me the time.'],
    ["I'll keep it short."],
    ['Your reminder will ring at 5:03 PM once it is set.'],
    ['I can take a screenshot if you want.'], ['If I looked it up, I would know.'], ['I have not looked it up.'], ['You looked it up yesterday.'], ['I looked up at the sky in your story.'], ['I can look it up if you want.'], ['I did not check it online.'], ['I read the book in the search for a good example.'],
    ["Noted, I'll ask before deleting anything."],
    // negations
    ['The message has not been sent yet.'],
    ['Nothing was deleted.'],
    ['I did not open any app.'],
    ['Sorry, the download failed, so nothing was saved.'],
    ["I can't see your screen right now."],
    ['I tried to open WhatsApp, but Windows says it is not installed.'],
    // the owner's own actions, quotes and the job's own definition
    ['You saved it to Downloads last week.'],
    ['You have installed Python 3.12 already, so we can start.'],
    ['You opened Chrome a minute ago.'],
    ['Kindly let me know once you have saved the file.'],
    ['He said, "I have sent the money."'],
    ['> I deleted all the files.'],
    ['Done means: the file is on your Desktop and it runs.'],
    // general knowledge
    ['The Eiffel Tower was built in 1889.'],
    ['Python was created by Guido van Rossum.'],
    ['Downloaded files are saved in your Downloads folder by default.'],
    ['Python is a popular language; many tools are built with it.'],
    ['The shop is open from 9 to 5 on weekdays.'],
    ['School opened on Monday after the holidays.'],
    ["I can see why you'd want that."],
  ])('no claim in %j', (text) => {
    expect(findClaims(text)).toEqual([]);
  });
});

describe('honesty: sentences, places and names', () => {
  it('splits sentences, drops list marks and keeps the exact place in the text', () => {
    const text = '1. First.\n- Second! Third?';
    const spans = sentenceSpans(text);
    expect(spans.map((s) => s.text)).toEqual(['First.', 'Second!', 'Third?']);
    for (const s of spans) expect(text.slice(s.start, s.end)).toBe(s.text);
  });

  it('a claim carries its sentence, its place and the file names it mentions', () => {
    const text = 'Hi! Saved `qr_maker.py` and "My Notes.txt" to C:\\Users\\x\\Desktop\\qr.png today.';
    const [c] = findClaims(text);
    expect(c.kind).toBe('file');
    expect(text.slice(c.start, c.end)).toBe(c.sentence);
    expect(c.names.sort()).toEqual(['my notes.txt', 'qr.png', 'qr_maker.py']);
  });

  it('tech names are not files, addresses keep their file name', () => {
    expect(fileNames('I installed Node.js and Chart.js.')).toEqual([]);
    expect(fileNames('Downloaded https://example.com/files/report.pdf for you.')).toEqual(['report.pdf']);
  });

  it('counts each kind once per sentence and each sentence on its own', () => {
    expect(kinds('I opened Notepad. Then I saved notes.txt on your Desktop. Anything else?')).toEqual(['open', 'file']);
  });

  it('code blocks and quoted lines in a longer reply are not claims', () => {
    const text = 'Here is the script:\n```python\n# I saved the file\nprint("Done!")\n```\n> I opened WhatsApp.\nRun it with `python qr.py`.';
    expect(findClaims(text)).toEqual([]);
  });
});

describe('honesty: checkReply compares claims with proofs', () => {
  const ok = (text, proofs) => checkReply(text, proofs).ok;

  it('a file claim that names a file needs that file, by base name, case does not matter', () => {
    expect(ok('I saved qr_maker.py to your Desktop.', { files: ['C:\\Users\\x\\Desktop\\qr_maker.py'] })).toBe(true);
    expect(ok('I saved qr_maker.py to your Desktop.', { files: ['C:/x/Desktop/QR_Maker.PY'] })).toBe(true);
    expect(ok('I saved qr_maker.py to your Desktop.', { files: ['C:/x/Desktop/other.py'] })).toBe(false);
    expect(ok('I saved "My Notes.txt" to your Desktop.', { files: ['D:/t/Desktop/My Notes.txt'] })).toBe(true);
  });

  it('every file a claim names must exist', () => {
    expect(ok('I created qr.py and qr.png on your Desktop.', { files: ['qr.py'] })).toBe(false);
    expect(ok('I created qr.py and qr.png on your Desktop.', { files: ['qr.py', 'x/qr.png'] })).toBe(true);
  });

  it('a file claim that names no file needs any file proof', () => {
    expect(ok('I saved it to your Desktop.', { files: ['a.txt'] })).toBe(true);
    expect(ok('I saved it to your Desktop.', { files: [] })).toBe(false);
    expect(ok('I saved it to your Desktop.', {})).toBe(false);
  });

  it('an open claim needs an opened app, and the one it names', () => {
    expect(ok("I've opened WhatsApp for you.", { opened: ['WhatsApp Beta'] })).toBe(true);
    expect(ok("I've opened WhatsApp for you.", { opened: ['Calculator'] })).toBe(false);
    expect(ok('Opening it now.', { opened: ['Calculator'] })).toBe(true);
    expect(ok('WhatsApp is now open.', { opened: [] })).toBe(false);
  });

  it('schedule, memory, send, look and counts', () => {
    expect(ok("I'll remind you in 3 minutes to stretch.", { scheduled: 1 })).toBe(true);
    expect(ok("I'll remind you in 3 minutes to stretch.", { scheduled: 0 })).toBe(false);
    expect(ok("Got it, I'll remember that.", { remembered: true })).toBe(true);
    expect(ok("Got it, I'll remember that.", { remembered: false })).toBe(false);
    expect(ok('Message sent!', { sent: true })).toBe(true);
    expect(ok('Message sent!', {})).toBe(false);
    expect(ok('Your screen shows VS Code.', { looked: true })).toBe(true);
    expect(ok('Your screen shows VS Code.', {})).toBe(false);
    expect(ok('I deleted 3 old files.', { deleted: 3 })).toBe(true);
    expect(ok('I deleted 3 old files.', { deleted: 0 })).toBe(false);
    expect(ok('I renamed 5 photos by their date.', { renamed: 5 })).toBe(true);
    expect(ok('I renamed 5 photos by their date.', {})).toBe(false);
    expect(ok('I booked you a table.', { sent: true, done: true, scheduled: 1 })).toBe(false); // there is no proof for it
  });

  it('install, download and change match by name when they name one', () => {
    expect(ok('I installed the qrcode package.', { installed: ['qrcode'] })).toBe(true);
    expect(ok('I installed the qrcode package.', { installed: ['pillow'] })).toBe(false);
    expect(ok('I installed the packages you need.', { installed: ['pillow'] })).toBe(true);
    expect(ok('I downloaded report.pdf to your Downloads.', { downloaded: ['C:/d/Downloads/report.pdf'] })).toBe(true);
    expect(ok('I downloaded report.pdf to your Downloads.', { downloaded: ['C:/d/Downloads/other.pdf'] })).toBe(false);
    expect(ok("I've updated qr_maker.py so it saves a PNG.", { changed: ['E:/AgentWS/job/qr_maker.py'] })).toBe(true);
    expect(ok("I've updated qr_maker.py so it saves a PNG.", { changed: [] })).toBe(false);
  });

  it('done needs proofs.done; without it, every other claim must be proven', () => {
    expect(ok('Done!', { done: true })).toBe(true);
    expect(ok('Done!', {})).toBe(false);
    expect(ok('Done! I opened WhatsApp.', { opened: ['WhatsApp'] })).toBe(true);
    expect(ok('Done! I opened WhatsApp.', { opened: ['WhatsApp'], done: false })).toBe(false);
    expect(ok('Done! I opened WhatsApp and sent the message.', { opened: ['WhatsApp'] })).toBe(false);
  });

  it('returns every claim with proven, and ok when there are none', () => {
    const r = checkReply('I opened WhatsApp and sent the message.', { opened: ['WhatsApp'] });
    expect(r.ok).toBe(false);
    expect(r.claims.map(({ kind, verb, proven }) => ({ kind, verb, proven }))).toEqual([
      { kind: 'open', verb: 'opened', proven: true },
      { kind: 'send', verb: 'sent', proven: false },
    ]);
    expect(checkReply('Hello! How are you today?', {})).toEqual({ ok: true, claims: [] });
    expect(checkReply(undefined).ok).toBe(true);
  });
});

describe('honesty: honestText', () => {
  const fix = (text, proofs = {}) => honestText(text, checkReply(text, proofs).claims);

  it('has one honest sentence for every kind', () => {
    for (const k of ['open', 'file', 'schedule', 'memory', 'send', 'install', 'download', 'delete', 'rename', 'change', 'merge', 'done', 'look', 'act']) {
      expect(HONEST[k]).toMatch(/^[A-Z].*\.$/);
    }
  });

  it('a reply without claims, or with only proven ones, comes back identical', () => {
    const talk = 'Hi! I am **fine**.\n\n- one\n- two\n\n```js\nconst saved = true;\n```';
    expect(fix(talk)).toBe(talk);
    const proven = "Sure! I've opened WhatsApp for you.";
    expect(fix(proven, { opened: ['WhatsApp'] })).toBe(proven);
  });

  it('replaces only the unproven sentence and keeps markdown, lists and code byte for byte', () => {
    const text = 'Sure! I have opened WhatsApp for you.\n\nHere is the code:\n```python\nprint("I saved it")\n```\n- Saved `qr.py` to your Desktop.\n- Have fun!\r\n';
    expect(fix(text, { opened: ['WhatsApp'] })).toBe(
      'Sure! I have opened WhatsApp for you.\n\nHere is the code:\n```python\nprint("I saved it")\n```\n- I have not made that file.\n- Have fun!\r\n',
    );
  });

  it('bold and status marks around a claim go with it', () => {
    expect(fix('**✅ Reminder set for 5:03 PM.**')).toBe('Nothing is scheduled yet.');
    expect(fix('1. **Saved** `qr_maker.py` to your Desktop.\n2. Run it.')).toBe('1. I have not made that file.\n2. Run it.');
  });

  it('a sentence with two claims says what did not happen', () => {
    expect(fix('I opened WhatsApp and sent the message.', { opened: ['WhatsApp'] })).toBe('Nothing was sent.');
  });

  it('says each honest sentence once and drops the repeats', () => {
    expect(fix('I created qr.py. I saved it to your Desktop. Done!')).toBe('I have not made that file. It is not done yet.');
    expect(fix("Here's what I did:\n- Created qr.py\n- Saved it to your Desktop\n- Opened it")).toBe(
      'It is not done yet.\n- I have not made that file.\n- I have not opened it.',
    );
  });

  it('a reply that was only claims is still a short, sensible reply', () => {
    expect(fix('Done! WhatsApp is open now.')).toBe('It is not done yet. I have not opened it.');
    expect(fix("Sure! I'll remind you in 3 minutes to stretch.")).toBe('Sure! Nothing is scheduled yet.');
    expect(fix('I uninstalled VLC.')).toBe('Nothing was uninstalled.');
  });

  it('finds the sentence by its text when a claim has no place', () => {
    const text = 'Okay. I have sent it to Amma. Bye!';
    const claims = [{ kind: 'send', verb: 'sent', sentence: 'I have sent it to Amma.', proven: false }];
    expect(honestText(text, claims)).toBe('Okay. Nothing was sent. Bye!');
  });
});

describe('honesty: speed', () => {
  it('a 2,000-character reply is checked and fixed in under 2 ms (median of 200 runs)', () => {
    const part = [
      "Sure! I've opened WhatsApp for you. ",
      'I created `qr_maker.py` and saved it to your Desktop. ',
      '```python\nimport qrcode\nqrcode.make("hi").save("qr.png")\n```\n',
      '- Reminder set for 5:03 PM.\n- I installed the qrcode package.\n',
      'The Eiffel Tower was built in 1889, and many tools are built with Python. ',
      'Would you like me to send it to Amma? Done!\n',
    ].join('');
    let reply = '';
    while (reply.length < 2000) reply += part;
    reply = reply.slice(0, 2000);
    const proofs = { opened: ['WhatsApp'], files: ['C:/x/Desktop/qr_maker.py'], scheduled: 1 };
    for (let i = 0; i < 20; i++) honestText(reply, checkReply(reply, proofs).claims);
    const times = [];
    for (let i = 0; i < 200; i++) {
      const t = performance.now();
      honestText(reply, checkReply(reply, proofs).claims);
      times.push(performance.now() - t);
    }
    times.sort((a, b) => a - b);
    const median = (times[99] + times[100]) / 2;
    expect(median).toBeLessThan(2);
  });
});

describe('honesty: a claim behind an ordinary verb', () => {
  it.each([['I looked it up and saved the answer to your notes.', 1], ['I found three hotels and sent them to Ravi.', 1], ['I checked the list and deleted the old files.', 1], ['I looked it up and it is Tokyo.', 1], ['I have not looked and saved nothing.', 0], ['I thought about it and saved you a joke.', 1]])('%s', (text, n) => { expect(findClaims(text).length > 0 ? 1 : 0).toBe(n); });
});

describe('honesty: "I looked it up" when nobody did', () => {
  it.each([
    ['I looked it up and it is Tokyo.', {}, 'It is Tokyo. I have not looked it up online.'], ['I looked that up for you: 29 days.', {}, '29 days. I have not looked it up online.'],
    ['Shakespeare wrote it. I looked it up to confirm.', {}, 'Shakespeare wrote it. I have not looked it up online.'], ['I searched the web and the answer is 4. Anything else?', {}, 'The answer is 4. I have not looked it up online. Anything else?'],
    ['I looked it up and it is Tokyo.', { web: true }, 'I looked it up and it is Tokyo.'], ['I looked it up: page 3 says 40 marks.', { found: true }, 'I looked it up: page 3 says 40 marks.'], ['I checked it online: 40 marks.', { found: true }, '40 marks. I have not looked it up online.'],
  ])('%s', (said, proofs, shown) => expect(honestReply(said, proofs).text).toBe(shown));
  it('a job that searched the web, or read a file, may say so', () => {
    const run = (tool, result) => proofsOfRun({ steps: [{ kind: 'tool', tool, result_json: JSON.stringify({ ok: true, result }) }] });
    expect([run('web_search', { results: [{ title: 'Tokyo' }] }), run('read_file', { path: 'a.md', content: 'x' }), run('write_file', { path: 'a.md' })].map((p) => [p.web, p.found])).toEqual([[true, true], [false, true], [false, false]]);
  });
});

describe('honesty: what was made on the way, and what was saved at the end', () => {
  const p = { files: ['C:/Desktop/a.docx', 'E:/w/text.md', 'E:/w/a.docx', 'E:/w/b.docx'], changed: ['E:/w/text.md'], saved: [{ name: 'a.docx', place: 'desktop' }], done: true }; const good = (t) => checkReply(t, p).ok;
  it.each([
    ['Created text.md with the data and ran word.py to generate a.docx, saved it to desktop.', true], ['I wrote text.md and a.docx and saved a.docx to your Desktop.', true], ['Ran .skills/word.py and saved a.docx to your Desktop.', true],
    ['Created text.md with all three students, ran the script to generate the Word file, and saved it to desktop.', true], ['Created c.json with all marks, ran the script to generate the Word file, and saved it to desktop.', false],
    ['I made a.docx and b.docx and saved them to your Desktop.', false], ['I made a.docx and b.docx and saved both to your Desktop.', false], ['I saved a.docx and b.docx to your Desktop.', false], ['I wrote text.md and saved b.docx to your Desktop.', false],
    ['I made a.docx and b.docx, saved it to your Desktop.', false], ['I created text.md on your Desktop.', false], ['I created c.docx and saved a.docx to your Desktop.', false], ['I made word.py and saved a.docx to your Desktop.', false],
  ])('%s', (t, ok) => expect(good(t)).toBe(ok));
});
describe('honesty: how something works is no claim', () => {
  it.each(['Answer: It initializes a new object when an instance of the class is created.', "It initializes the object's attributes when an instance is created.", 'It runs when a new instance has been created and sets its attributes.', 'Answer: The object is created and its attributes are set.',
    'Answer: A file object is created.', 'Initializes the instance after it is created.', 'The constructor initializes new instances when they are created.', 'Called when an object is created; it initializes attributes.', 'A trigger runs automatically when a row is deleted.', 'After a commit is merged, the branch can be closed.',
    'A child process is created by calling fork().', 'Answer: The page is moved to disk when memory is full.', 'When the file is saved, the watcher starts a new build.', 'A destructor runs once the object is deleted.', 'Each time a key is changed, the tree is balanced again.', 'Memory is freed as soon as the program is closed.', 'An index is created on the column, so reads are faster.', 'Answer: The node is removed and its neighbours are linked.',
  ])('%s', (t) => expect(findClaims(`5. What does it do?\n${t}\n\n6. And this?`)).toEqual([]));
  it.each(['The file is created.', 'A file has been created on your Desktop.', 'Answer: I saved the file to your Desktop.', 'Your file is saved when you look.', 'The document is now saved.', 'report.pdf is created.', 'A new file is created on your Desktop.', 'The file has been deleted.', 'Answer: the reminder is now set for 5 pm.', 'The app was opened after the file was saved.', 'Everything is saved.', 'A document was created for you.'])('still a claim: %s', (t) => expect(findClaims(t).length).toBeGreaterThan(0));
});
describe('the note a paper is made from', () => { // 25 December: every job with a skill needed one round more, only for the word text.md
  const cases = [
    ['Created text.md and meeting.docx with the event minutes, saved to desktop.', 'Created meeting.docx with the event minutes, saved to desktop.'],
    ['Created text.md with the meeting minutes and meeting_minutes.docx on desktop.', 'Created meeting_minutes.docx on desktop.'],
    ['Created text.md with the meeting minutes and generated result.docx, both saved to desktop.', 'Created result.docx, saved to desktop.'],
    ['Created meeting minutes in `text.md` and converted to `minutes.docx` on the desktop.', 'Created meeting minutes as `minutes.docx` on the desktop.'],
    ['Done. Created text.md and a.pdf. Both contain "12 March".', 'Done. Created a.pdf. It contains "12 March".'],
  ];
  it('is taken out of the sentence', () => { for (const [a, b] of cases) expect(withoutDraft(a, 'Make the minutes')).toBe(b); });
  it('the name on his Desktop is the one he hears, also when the first name was taken', () => {
    const saved = [{ name: 'minutes (2).docx' }, { name: 'a.pdf' }];
    expect(savedNames('Created `minutes.docx` on the desktop, and a.pdf.', saved)).toBe('Created `minutes (2).docx` on the desktop, and a.pdf.'); expect(savedNames('minutes (2).docx is on your Desktop; minutes.docx was there already.', saved)).toBe('minutes (2).docx is on your Desktop; minutes.docx was there already.');
    expect(savedNames('Created old-minutes.docx and minutes.docx.pdf', saved)).toBe('Created old-minutes.docx and minutes.docx.pdf'); expect(savedNames('Created x.docx', [])).toBe('Created x.docx');
  });
  it('stays where it is the thing he wants, or where no paper follows', () => { for (const [t, w] of [[cases[0][0], 'Write text.md and meeting.docx'], ['Wrote text.md with 12 lines.', 'x'], ['Created notes.md and a.docx.', 'x']]) expect(withoutDraft(t, w)).toBe(t); });
});
