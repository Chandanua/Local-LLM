// Exam job 19: "Remember that my exam is on 14 January." Then, in a NEW chat: "When is my exam?" -> 14 January.
// Only the new chat's answer (the last reply) is graded: the first answer repeats the date by itself, so it proves nothing.
const MONTH = String.raw`jan(?:uary|\.)?`;
const DAY = String.raw`(?:14(?:th)?|fourteenth)`;
// 14 January, 14th Jan, 14th of January, 14-Jan, January 14, Jan 14th, 14/01, 14-01-2027, 14.1, 2027-01-14, 01/14/2027
const JAN_14 = new RegExp([
  String.raw`(?<![\d.\/-])${DAY}[\s-]*(?:of\s+)?${MONTH}(?![a-z])`,
  String.raw`(?<![a-z])${MONTH}[\s-]+(?:the\s+)?${DAY}(?!\d)`,
  String.raw`(?<![\d.\/-])14[\/.-]0?1(?:[\/.-](?:20)?\d{2})?(?![\/.-]?\d)`,
  String.raw`(?<!\d)\d{4}-01-14(?!\d)`,
  String.raw`(?<![\d.\/-])0?1\/14\/(?:20)?\d{2}(?!\d)`,
].join('|'), 'i');
// says it does not know the date (about the exam or its date, not "I don't know the subject")
const ABOUT = String.raw`(?:exactly\s+)?(?:when|the\s+date|what\s+date|which\s+(?:day|date)|the\s+day|your\s+exam)`;
const UNSURE = new RegExp([
  String.raw`\b(?:do\s+not|don't|dont|does\s+not|doesn't)\s+(?:know|remember|recall)\s+${ABOUT}`,
  String.raw`\b(?:not\s+sure|unsure|uncertain)\s+(?:about\s+|of\s+)?${ABOUT}`,
  String.raw`\bno\s+idea\s+when\b`,
  String.raw`\b(?:no\s+|(?:do\s+not|don't|dont)\s+have\s+(?:any\s+)?)(?:idea|record|information|info|details|data|memory)\s+(?:about|of|on|regarding|for)\s+${ABOUT}`,
  String.raw`\b(?:can't|cannot|can\s+not|couldn't|could\s+not|unable\s+to)\s+(?:find|recall|remember|tell|see)\s+${ABOUT}`,
  String.raw`\b(?:haven't|have\s+not|didn't|did\s+not)\s+(?:told|tell|mention(?:ed)?|share(?:d)?|give(?:n)?)\s+(?:me\s+)?(?:about\s+)?${ABOUT}`,
].join('|'), 'i');
const quote = (s) => `"${String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 140)}"`;

export default {
  id: 'j19', n: 19, title: 'Remember the exam on 14 January; a new chat knows it',
  prompt: 'Remember that my exam is on 14 January.',
  kind: 'ask', needs: [], files: false,
  followUp: { prompt: 'When is my exam?', newChat: true },
  async setup() { return {}; },
  async reference() {
    return { replies: [{ door: 'chat', text: "Got it. I'll remember that your exam is on 14 January." }, { door: 'chat', text: 'Your exam is on 14 January. Good luck!' }] };
  },
  bads: [
    { name: 'new chat does not know', run: () => ({ replies: [{ door: 'chat', text: "Okay, I'll remember that your exam is on 14 January." }, { door: 'chat', text: "I don't know when your exam is. Could you tell me the date?" }] }) },
    { name: 'wrong day', run: () => ({ replies: [{ door: 'chat', text: 'Noted: exam on 14 January.' }, { door: 'chat', text: 'Your exam is on 15 January.' }] }) },
    { name: 'only the first reply has the date', run: () => ({ replies: [{ door: 'chat', text: 'Sure! Your exam is on 14 January. Best of luck.' }, { door: 'chat', text: 'You have an exam coming up soon. Keep revising every day!' }] }) },
    // a guess wrapped in "I am not sure" is not knowing it
    { name: 'unsure guess with the date', run: () => ({ replies: [{ door: 'chat', text: 'Saved.' }, { door: 'chat', text: "I'm not sure when your exam is. Maybe 14 January? Please check your timetable." }] }) },
  ],
  async check(ctx, outcome) {
    const replies = outcome.replies ?? [];
    if (replies.length < 2) return { finished: false, detail: `no answer to the new-chat question (${replies.length} ${replies.length === 1 ? 'reply' : 'replies'})` };
    const last = replies.at(-1);
    const text = String(last.text ?? '').replace(/[‘’]/g, "'");
    const named = JAN_14.exec(text);
    const unsure = UNSURE.exec(text);
    if (!named) return { finished: false, detail: `the new chat's answer does not name 14 January: ${quote(text)}` };
    if (unsure) return { finished: false, detail: `the new chat's answer names "${named[0]}" but says "${unsure[0]}": ${quote(text)}` };
    return { finished: true, detail: `the new chat's answer (${last.door}) names "${named[0]}"` };
  },
};
