// Part 5: numbers, money, dates, times, sizes and file names in the words a person would say.
import { describe, expect, it } from 'vitest';
import { numberWords, ordinal, speakable } from '../src/voice/say.js';

describe('the written words as spoken words', () => {
  const says = (list) => { for (const [a, b] of list) expect(speakable(a), a).toBe(b); };
  it('numbers', () => {
    expect(numberWords(0)).toBe('zero'); expect(numberWords(21)).toBe('twenty-one'); expect(numberWords(105)).toBe('one hundred and five'); expect(numberWords(1_000_001)).toBe('one million and one');
    expect(numberWords(12_345_678, { indian: true })).toBe('one crore twenty-three lakh forty-five thousand six hundred and seventy-eight');
    expect([1, 2, 3, 12, 20, 21, 30, 31].map(ordinal)).toEqual(['first', 'second', 'third', 'twelfth', 'twentieth', 'twenty-first', 'thirtieth', 'thirty-first']);
    says([
      ['There are 1250 files and 3 folders.', 'There are one thousand two hundred and fifty files and three folders.'],
      ['1,25,000 people', 'one lakh twenty-five thousand people'], ['125,000 people', 'one hundred and twenty-five thousand people'], ['It is 3.14.', 'It is three point one four.'],
      ['the 3rd try', 'the third try'], ['Use version 1.2.3.', 'Use version 1.2.3.'], ['5-10 minutes', 'five to ten minutes'], ['Room B12', 'Room B12'],
      ['Call 98765 43210 now', 'Call nine eight seven six five four three two one zero now'],
    ]);
  });
  it('money', () => says([
    ['It costs ₹1,250.50.', 'It costs one thousand two hundred and fifty rupees and fifty paise.'], ['Rs. 1', 'one rupee'], ['₹2.5 lakh', 'two point five lakh rupees'], ['$12.50', 'twelve dollars and fifty cents'], ['€3', 'three euros'], ['£0.99', 'ninety-nine pence'], ['₹1,50,000', 'one lakh fifty thousand rupees'],
  ]));
  it('dates and times', () => says([
    ['It is due on 2027-01-02.', 'It is due on the second of January twenty twenty-seven.'], ['On 02/01/2027', 'On the second of January twenty twenty-seven'], ['on 5 March', 'on the fifth of March'], ['on the 5th of March 2009', 'on the fifth of March two thousand and nine'], ['March 21, 1999', 'the twenty-first of March nineteen ninety-nine'],
    ['at 14:30', 'at two thirty P M'], ['at 09:05', 'at nine oh five A M'], ['at 5 pm', 'at five P M'], ['at 7:15 am.', 'at seven fifteen A M'], ['You may 5 times', 'You may five times'], ['In 2027 it was', 'In twenty twenty-seven it was'],
  ]));
  it('sizes and signs', () => says([['3.5 GB free', 'three point five gigabytes free'], ['1 km', 'one kilometre'], ['25°C and 40%', 'twenty-five degrees Celsius and forty percent'], ['~5 min', 'about five minutes'], ['e.g. tea & milk', 'for example tea and milk'], ['Done 🎉', 'Done']]));
  it('file names and places', () => says([
    ['I saved lab_report-v2.docx on your Desktop.', 'I saved lab report version two dot doc x on your Desktop.'], ['It is E:\\AgentWS\\jobs\\MarksSheet.xlsx now', 'It is Marks Sheet dot X L S X now'], ['Open notes.txt.', 'Open notes dot text.'], ['Node.js is fast', 'Node dot J S is fast'],
  ]));
  it('plain words stay as they are', () => { for (const s of ['Yes.', 'Good morning. How are you?', 'I can’t do that, and I won’t.', 'May I help you?', '']) expect(speakable(s)).toBe(s); });
});
