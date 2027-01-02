// "see hall ticket", "my marks", "the os assignment pdf": files of his, found by the words he says instead of their names. Made-up folders with the mess of a student.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createByWords } from '../src/files/by-words.js';

let base; let by; let clean; let asked = 0;
const FILES = {
  Downloads: ['expenses december.csv', 'marks sem3.csv', 'DBMS unit 2 notes.txt', 'hall ticket.pdf', 'hall ticket (1).pdf', 'os assignment.pdf', 'todo.txt', 'old/big setup file.bin'],
  Documents: ['College/timetable.csv', 'College/project idea.txt', 'letter to warden.txt'], Desktop: [],
};
const MESS = {
  Downloads: ['IMG_20261203_101010.jpg', 'IMG_20261204_111213.jpg', 'Screenshot (12).png', 'WhatsApp Image 2026-12-01.jpeg', 'invoice_2231.pdf', 'setup-node-v22.exe', 'archive.zip', 'document.pdf', 'download.pdf', 'react cheat sheet.pdf', 'Computer Networks unit 1.pdf', 'bus pass.jpg', 'fee receipt sem 4.pdf', 'song - night drive.mp3', 'python for beginners.pdf', 'movie list.txt'],
  Documents: ['resume_final.pdf', 'JavaProjectReport.docx', 'College/lab record cover.docx', 'College/seminar topic list.docx', 'passwords.txt', 'notes.txt', 'app.py', 'node_modules/time table.js', 'myapp/package.json', 'myapp/weather data.json'], Desktop: ['plan for goa trip.docx', 'wallpaper.png'],
};
const fill = (at, ...sets) => { for (const set of sets) for (const [top, names] of Object.entries(set)) { fs.mkdirSync(path.join(at, top), { recursive: true }); for (const [i, n] of names.entries()) { const f = path.join(at, top, n); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, n.replace(' (1)', '')); const t = new Date(2026, 11, 20, 9, i); fs.utimesSync(f, t, t); } } };
const made = (at) => { const known = { desktop: path.join(at, 'Desktop'), documents: path.join(at, 'Documents'), downloads: path.join(at, 'Downloads') }; return createByWords({ knownFolders: { get: async () => { asked += 1; return known; } } }); };
beforeAll(() => { base = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-words-')); const a = path.join(base, 'a'); const b = path.join(base, 'b'); fill(a, FILES, MESS); fill(b, FILES); by = made(a); clean = made(b); });
afterAll(() => { fs.rmSync(base, { recursive: true, force: true }); });
const names = async (finder, text, how) => ((await finder.find(text, how))?.files ?? []).map((f) => path.basename(f.path)).sort();

describe('a file named by its words', () => {
  const HIT = {
    'when is my dbms exam see hall ticket': ['hall ticket.pdf'], 'when is my dbms exam': ['hall ticket.pdf'], 'summarise the os assignment pdf': ['os assignment.pdf'], 'make excel of my december expenses total by kind': ['expenses december.csv'],
    'marks sem3 csv to excel with total and percentage': ['marks sem3.csv'], 'merge hall ticket and os assignment in one pdf': ['hall ticket.pdf', 'os assignment.pdf'], 'which subject did i score least in sem 3': ['marks sem3.csv'], 'what class do i have on wednesday 11 15': ['timetable.csv'],
    'how much did i spend on food': ['expenses december.csv'], 'how much did i spend in december': ['expenses december.csv'], 'what did i get in maths in sem 3': ['marks sem3.csv'], 'do i have a lab on friday? check my time table': ['timetable.csv'], "what's on my to do list": ['todo.txt'], 'what is left in my todo': ['todo.txt'],
    'read the letter to warden and make it more polite': ['letter to warden.txt'], 'make flashcards from my dbms notes': ['DBMS unit 2 notes.txt'], 'make ppt from dbms unit 2 notes': ['DBMS unit 2 notes.txt'], 'explain my project idea in 3 lines': ['project idea.txt'], 'make a word file out of the project idea': ['project idea.txt'],
    'what does my timetable say for monday': ['timetable.csv'], 'convert the hall ticket to word': ['hall ticket.pdf'], 'is the duplicate hall ticket the same': ['hall ticket (1).pdf', 'hall ticket.pdf'], 'what is the big setup file': ['big setup file.bin'],
  };
  for (const [text, want] of Object.entries(HIT)) it(text, async () => { expect(await names(clean, text)).toEqual(want); expect(await names(by, text)).toEqual(want); });
  const MORE = { 'improve my resume': ['resume_final.pdf'], 'make my cv shorter': ['resume_final.pdf'], 'summarise the java project report': ['JavaProjectReport.docx'], 'what is in the goa trip plan': ['plan for goa trip.docx'], 'show me my bus pass': ['bus pass.jpg'], 'how much was the sem 4 fee receipt': ['fee receipt sem 4.pdf'], 'questions from computer networks unit 1 pdf': ['Computer Networks unit 1.pdf'] };
  for (const [text, want] of Object.entries(MORE)) it(text, async () => { expect(await names(by, text)).toEqual(want); });
});
describe('wishes that name no file of his', () => {
  for (const text of ['make ppt on dbms normalization 8 slides', 'write 1 page on cyber security in word for college', 'leave letter to hod 2 days fever from monday', 'write a letter to my landlord', 'make a word file about photosynthesis half page and put it in documents', 'diff between process and thread in short', 'remind me tomorrow 9am exam', 'how many days till 18 jan',
    'translate to kannada i will come late today', 'python code to check palindrome', 'make a calculator in html', 'gm', 'can you make me a small document about the advantages and disadvantages of social media and save it on my desktop please', 'what is a hall', 'who won the match', 'what should i do today', 'i have to do my homework', 'i am tired', 'my name is ravi',
    'tell me a joke about exams', 'what is an operating system', 'explain time complexity', 'make an excel sheet for my gym plan', 'make a timetable for my exam preparation', 'create a todo app in html', 'write a project report on solar energy', 'play some music', 'what is the time', 'what is the score of the match', 'open whatsapp', 'make a resume for a fresher', 'write an essay on my school', 'i want to learn react', 'good night', 'what can you do',
    'make a note on desktop call mom at 6', 'how do i write a cover letter', 'give me ideas for a seminar topic', 'what are the types of computer networks', 'make a list of 10 movies to watch', 'how to get a bus pass', 'what is unit testing', 'i will go to goa next month'])
    it(text, async () => { expect(await names(by, text)).toEqual([]); });
});
describe('a part of a name, when he says what to do with it', () => {
  const phrase = async (t) => (await by.named(t)).map((f) => path.basename(f.path)).sort();
  it('all his words stand in the name', async () => {
    expect(await phrase('the os assignment')).toEqual(['os assignment.pdf']); expect(await phrase('os assignment pdf')).toEqual(['os assignment.pdf']); expect(await phrase('the setup')).toEqual(['big setup file.bin', 'setup-node-v22.exe']); expect(await phrase('the big setup file')).toEqual(['big setup file.bin']);
    expect(await phrase('hall ticket')).toEqual(['hall ticket.pdf']); expect(await phrase('hall ticket (1)')).toEqual(['hall ticket (1).pdf']); expect(await phrase('hall ticket (1).pdf')).toEqual(['hall ticket (1).pdf']); expect(await phrase('java report')).toEqual(['JavaProjectReport.docx']);
    expect(await phrase('my resume')).toEqual(['resume_final.pdf']); expect(await phrase('the')).toEqual([]); expect(await phrase('some unknown thing')).toEqual([]); expect(await phrase('timetable in documents')).toEqual(['timetable.csv']);
  });
  it('copies of one file: only when he asks for them', async () => { expect((await by.copies('hall ticket')).map((f) => path.basename(f.path)).sort()).toEqual(['hall ticket (1).pdf', 'hall ticket.pdf']); expect(await by.copies('os assignment')).toHaveLength(1); });
});
it('never a name that may hold passwords, nothing inside a program folder, and the folders are read once for a few seconds', async () => {
  for (const t of ['show my passwords', 'the weather data', 'my passwords file']) expect(await names(by, t)).toEqual([]);
  const before = asked; await by.find('see hall ticket'); await by.find('my marks'); expect(asked - before).toBeLessThanOrEqual(2);
});
it('a place he names comes first; what he dictates names no file', async () => {
  expect(await names(by, 'write a note saying the hall ticket is lost')).toEqual([]);
  expect((await by.find('open the hall ticket in downloads')).files[0].path).toMatch(/Downloads/);
});
