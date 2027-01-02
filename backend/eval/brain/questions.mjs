// 20 hard questions. Every answer is worked out here by code, not remembered.
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i); const prime = (n) => n > 1 && range(2, Math.floor(Math.sqrt(n))).every((d) => n % d);
const pow = (b, e, m) => { let r = 1n; for (let i = 0; i < e; i += 1) r = (r * b) % m; return Number(r); }; const fact = (n) => range(1, n).reduce((a, b) => a * b, 1);
const ways = (sum, coins) => { const w = [1, ...Array(sum).fill(0)]; for (const c of coins) for (let s = c; s <= sum; s += 1) w[s] += w[s - c]; return w[sum]; };
const orders = (left, last = '') => { const k = JSON.stringify(left) + last; orders.seen ??= new Map(); if (orders.seen.has(k)) return orders.seen.get(k); let n = Object.values(left).every((v) => !v) ? 1 : 0; for (const c of Object.keys(left)) if (left[c] && !(c === 'S' && last === 'S')) n += orders({ ...left, [c]: left[c] - 1 }, c); orders.seen.set(k, n); return n; };
const derange = (n) => { let c = 0; const go = (at, used) => { if (at === n) { c += 1; return; } for (let i = 0; i < n; i += 1) if (i !== at && !(used & (1 << i))) go(at + 1, used | (1 << i)); }; go(0, 0); return c; };
const paths = (n) => { const w = range(0, n).map(() => Array(n + 1).fill(0)); w[0][0] = 1; for (let x = 0; x <= n; x += 1) for (let y = 0; y <= x; y += 1) if (x || y) w[x][y] = (x > y ? w[x - 1][y] : 0) + (y ? w[x][y - 1] : 0); return w[n][n]; };
const f = (n) => (n < 3 ? n : f(n - 1) + 2 * f(n - 2) - f(n - 3)); const LETTERS = 'Seventeen elephants never forget the secret entrance between the seven eastern temples.';
const emi = (p, year, n) => { const r = year / 1200; return (p * r * (1 + r) ** n) / ((1 + r) ** n - 1); }; const snippet = () => { let s = 0; for (let i = 1; i < 50; i += i % 3 ? 4 : 2) { if (i % 5 === 0) continue; s += i % 7; } return s; };
const truth = () => range(0, 15).filter((m) => { const [a, b, c, d] = [1, 2, 4, 8].map((x) => Boolean(m & x)); const knights = a + b + c + d; return a === (b === d) && b === (!a || !c) && c === (knights >= 3) && d === !b; }); // every way the four could be that fits what they say
// n: the answer; near: how far off may it be
export const QUESTIONS = [
  { q: 'How many whole numbers from 1 to 1000 can be divided by none of 6, 10 and 15?', n: range(1, 1000).filter((x) => x % 6 && x % 10 && x % 15).length },
  { q: 'How many zeros stand at the end of 2027 factorial?', n: [5, 25, 125, 625].reduce((a, d) => a + Math.floor(2027 / d), 0) },
  { q: 'What are the last three digits of 7 to the power of 2027? Give them as a number.', n: pow(7n, 2027, 1000n) },
  { q: 'In how many ways can you pay exactly 100 rupees with coins of 1, 2, 5, 10 and 20 rupees? The order does not count.', n: ways(100, [1, 2, 5, 10, 20]) },
  { q: 'Seven letters and their seven envelopes are mixed up. In how many ways can it happen that no letter is in its own envelope?', n: derange(7) },
  { q: 'What is the sum of all prime numbers below 200?', n: range(2, 199).filter(prime).reduce((a, b) => a + b) },
  { q: 'In how many ways can the letters of MISSISSIPPI be arranged so that no two S stand next to each other?', n: orders({ M: 1, I: 4, S: 4, P: 2 }) },
  { q: 'How likely is it that at least two of 30 people share a birthday (365 days, all equally likely)? In percent, one decimal.', n: 100 * (1 - range(0, 29).reduce((p, i) => p * ((365 - i) / 365), 1)), near: 0.06 },
  { q: 'It is exactly 3 o’clock. After how many minutes do the two hands of the clock make a right angle again for the first time? One decimal.', n: 180 / 5.5, near: 0.06 },
  { q: '85,000 rupees lie at 7.5 percent a year, compounded every quarter, for 3 years and 6 months. How much is it at the end, in whole rupees?', n: 85000 * (1 + 0.075 / 4) ** 14, near: 1.5 },
  { q: 'A loan of 6,00,000 rupees at 9.2 percent a year (monthly rate = a twelfth) is paid back in 60 equal monthly payments. How much is one payment, in whole rupees?', n: emi(600000, 9.2, 60), near: 1.5 },
  { q: 'What does this JavaScript write?\n\nlet s = 0;\nfor (let i = 1; i < 50; i += i % 3 ? 4 : 2) {\n  if (i % 5 === 0) continue;\n  s += i % 7;\n}\nconsole.log(s);', n: snippet() },
  { q: 'f(0) = 0, f(1) = 1, f(2) = 2, and f(n) = f(n-1) + 2 f(n-2) - f(n-3) for n from 3 on. What is f(14)?', n: f(14) },
  { q: `How many times does the letter e (small or big) stand in this sentence: ${LETTERS}`, n: (LETTERS.match(/e/gi) ?? []).length },
  { q: 'You walk from the corner (0, 0) to (6, 6), each step one to the right or one up, and you never go above the line y = x. How many ways are there?', n: paths(6) },
  { q: 'What is the sum of the digits of 2 to the power of 200?', n: [...String(2n ** 200n)].reduce((a, d) => a + Number(d), 0) },
  { q: 'What is the smallest positive whole number that leaves 3 when divided by 7, 5 when divided by 11 and 8 when divided by 13?', n: range(1, 1001).find((x) => x % 7 === 3 && x % 11 === 5 && x % 13 === 8) },
  { q: 'How many Fridays fall on the 13th of a month in the years 2026 to 2030, both included?', n: range(2026, 2030).flatMap((y) => range(0, 11).map((m) => new Date(Date.UTC(y, m, 13)).getUTCDay())).filter((d) => d === 5).length },
  { q: 'On an island knights always tell the truth and liars always lie. A says: "B and D are of the same kind." B says: "At least one of A and C is a liar." C says: "At least three of us four are knights." D says: "B is a liar." How many of the four are knights?', n: [1, 2, 4, 8].filter((x) => truth()[0] & x).length, only: truth().length === 1 },
  { q: 'Three dice are thrown. How likely is it that the largest number shown is exactly 5? In percent, one decimal.', n: (100 * (5 ** 3 - 4 ** 3)) / 6 ** 3, near: 0.06 },
];
export const isRight = (x, end) => { const m = /-?\d+(?:\.\d+)?/.exec(String(end ?? '').replace(/(?<=\d),(?=\d)/g, '')); return Boolean(m) && Math.abs(Number(m[0]) - x.n) <= (x.near ?? 1e-9); };
export { derange, fact, orders };
