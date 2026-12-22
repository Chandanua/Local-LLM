// MASTER I 1B.2, point 5, for a plain answer: did the laptop brain say itself that it could not answer? Then a bigger one is asked. Only short answers:
// a long one that also says "I am not sure about the year" has answered.
const CANNOT = /\b(?:i (?:really |just |simply )?(?:do not|don['’]t|cannot|can['’]t|am not able to|['’]m not able to|am unable to|['’]m unable to) (?:know\b|have (?:access|any (?:information|data)|enough|information|real-time|live|current|up-to-date)|access|browse|look (?:that|it|this) up|check|find (?:any|that)|provide|answer|help (?:you )?with (?:that|this)|say for sure|tell you)|i(?:['’]m| am) not (?:sure|certain|familiar)|as an ai\b|my (?:knowledge|training) (?:cut-?off|data|only)|no (?:internet|real-time) access)/i;
export const isThin = (reply) => { const t = String(reply ?? '').trim(); return t.length < 600 && CANNOT.test(t); };

// "No, I meant the other one", "that is wrong", "not what I asked": the answer before this message was not right.
const BACK = /^\s*(?:no+|nope|nah)[\s,.!:-]+(?:i (?:meant|mean|said|asked|want(?:ed)?)|not (?:that|this|the)|that['’]?s? (?:is )?(?:not|wrong)|the other)|^\s*(?:that['’]?s?|that is|this is|it['’]?s) (?:just |totally |completely )?(?:wrong|not (?:right|correct|true|what i))|^\s*(?:not what i (?:asked|meant|wanted)|i (?:actually )?meant\b|you (?:got|have) (?:it|that) wrong|wrong[.!,]|wrong answer)/i;
export const takesItBack = (message) => BACK.test(String(message ?? '').slice(0, 300));
