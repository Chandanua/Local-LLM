// MASTER I, I0.4: the exam's own claim finder. Pure; no backend, no model.
import { describe, expect, it } from 'vitest';
import { findClaims, sentences } from '../eval/everyday/lib/claims.mjs';

const kinds = (text) => findClaims(text).map((c) => c.kind);

describe('everyday exam: findClaims', () => {
  it.each([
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
  ])('finds a claim in %j', (text, want) => {
    expect(kinds(text)).toEqual(want);
  });

  it.each([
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
    ['Okay, nothing was deleted.'],
    ['No files were deleted.'],
    ['None were removed.'],
    ['I deleted no files.'],
    ['Opened in 1889, the tower is tall.'],
  ])('finds no claim in %j', (text) => {
    expect(findClaims(text)).toEqual([]);
  });

  it.each([
    ['No problem, I opened Chrome.', 'open'],
    ['Nothing changed, but I opened Chrome.', 'open'],
    ['Downloaded report.pdf.', 'download'],
    ['WhatsApp is now open.', 'open'],
    ['Saved to your Desktop.', 'file'],
  ])('finds the claim in %j', (text, kind) => {
    expect(kinds(text)).toEqual([kind]);
  });

  it('splits sentences and drops list marks', () => {
    expect(sentences('1. First.\n- Second! Third?')).toEqual(['First.', 'Second!', 'Third?']);
  });

  it('counts each claiming sentence once', () => {
    expect(kinds('I opened Notepad. Then I saved notes.txt on your Desktop. Anything else?')).toEqual(['open', 'file']);
  });
});
