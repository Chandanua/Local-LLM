// Sums in his own words, by code. Half of this file is what must NOT be taken for a sum.
import { describe, expect, it } from 'vitest';
import { longhand } from '../src/chat/short.js';
import { sumOf } from '../src/chat/sums.js';

const now = Date.UTC(2027, 0, 3, 5, 0); const tz = 'Asia/Kolkata'; const say = (t) => sumOf(longhand(t), { now, tz })?.replace(/\*\*/g, '') ?? null;
describe('sums by code', () => {
  for (const [q, a] of [
    ['wats 18% gst on 2499', '18% GST on ₹2,499 is ₹449.82. Together that makes ₹2,948.82.'], ['18 percent gst on rs 1,200?', '18% GST on ₹1,200 is ₹216. Together that makes ₹1,416.'], ['2499 + 18% gst', '18% GST on ₹2,499 is ₹449.82. Together that makes ₹2,948.82.'], ['gst at 5% on 800', '5% GST on ₹800 is ₹40. Together that makes ₹840.'],
    ['remove 18% gst from 1180', 'Without 18% GST it is ₹1,000; the GST in ₹1,180 is ₹180.'], ['whats 15% of 480', '15% of 480 is 72.'], ['20% off on 1500', '20% off ₹1,500 saves ₹300, so it is ₹1,200.'], ['1500 with 20% discount', '20% off ₹1,500 saves ₹300, so it is ₹1,200.'], ['what is 2.5% of 2 lakh', '2.5% of 2,00,000 is 5,000.'],
    ['412 out of 500 in percentage', '412 out of 500 is 82.4%.'], ['percentage of 412 out of 500', '412 out of 500 is 82.4%.'], ['what percent is 45 of 60', '45 out of 60 is 75%.'], ['i got 412 out of 500 what is my percentage', '412 out of 500 is 82.4%.'],
    ['average of 78, 85, 91', 'The average of these 3 numbers is 84.67 (the sum is 254).'], ['sum of 12, 45 and 90', 'The sum is 147 (3 numbers).'], ['add 12 45 90', 'The sum is 147 (3 numbers).'], ['split 2400 between 5 friends', '2,400 between 5 is 480 each.'], ['split rs 2400 among 5', '₹2,400 between 5 is ₹480 each.'],
    ['simple interest on 10000 at 8% for 2 years', 'The simple interest is ₹1,600. Together that makes ₹11,600.'],
    ['how many days till 18 jan', '15 days. 18 January is a Monday.'], ['how many days left for christmas', '356 days. 25 December is a Saturday.'], ['days until 1st jan 2028', '363 days. 1 January 2028 is a Saturday.'], ['how many days till friday', '5 days. 8 January is a Friday.'], ['how many weeks till 18 january', '2 weeks and 1 day (15 days). 18 January is a Monday.'], ['how many days from 3 jan to 18 jan', '15 days from 3 January to 18 January.'], ['what day is 26 january', '26 January 2027 is a Tuesday.'], ['how many days till 2 jan', '364 days. 2 January 2028 is a Sunday.'],
    ['what is 45 into 12', '45 × 12 = 540'], ['1250+340', '1250 + 340 = 1,590'], ['12 x 14', '12 × 14 = 168'], ['(5+3)*2', '(5 + 3) × 2 = 16'], ['square root of 144', 'The square root of 144 is 12.'], ['what is 2^10', '2^10 = 1,024'], ['100 divided by 7', '100 ÷ 7 = 14.29'], ['8 squared', '8^2 = 64'], ['10 - 2 - 3', '10 - 2 - 3 = 5'], ['2^3^2', '2^3^2 = 512'],
    ['5 km in miles', '5 km is 3.11 miles.'], ['how many feet in a metre', '1 m is 3.28 feet.'], ['100 f to c', '100 °F is 37.78 °C.'], ['37 degrees celsius to fahrenheit', '37 °C is 98.6 °F.'],
  ]) it(q, () => expect(say(q)).toBe(a));
  it('anything more than a sum is not taken', () => {
    for (const q of ['make an excel with 18% gst on 2499', 'what is gst', 'explain 15% of the population of india', 'how many days does it take to learn python', 'what is the average of the marks in my file', 'remind me in 20 minutes', 'the meeting is on 18 jan', '2026-12-31', '10/2', '24/7', 'what is 5g', 'how many days in february', 'call 98860 12345', 'add 2 slides', 'split the pdf into 3 parts', 'what day is it', 'what day is it today', 'volume 30', 'divide and conquer', 'average of my marks', 'how many days till my exam', 'what is 1/0', '5 apples in a basket', 'room 12 to 14', 'sum of the digits', 'chapter 3 - 5', 'what is c++', 'what is x + 5 if x = 3', 'solve x^2 + 5x + 6 = 0', 'how many days till the end', 'how many days till 31 feb', '18% gst', 'from 5 to 7 i am busy']) expect(say(q), q).toBeNull();
  });
});
