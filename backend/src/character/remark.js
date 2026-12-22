// MASTER I 1B.12, for answers a brain wrote. The answer itself is written the same way at every level (Tone: "Plain and friendly. No jokes."). When it is
// finished, the laptop brain may add one remark behind it: a second, tiny call on the same conversation, so nothing is read twice. Code then decides
// whether the remark is allowed. The facts are the same at every level because nobody touches them.
import { findClaims } from '../honesty/claims.js';
import { TONE } from './levels.js';
import { forOthers, seriousChat } from './mood.js';

// Small models copy examples better than orders: eight example exchanges per level.
const EXAMPLES = {
  mild: [
    ['What is the capital of Peru?', 'One more thing for the next quiz night.'], ['How do I center a div?', 'It took all of us a while.'], ['Explain recursion to me', 'If it is still foggy, read it once more. And once more.'],
    ['Is VS Code or Vim better?', 'Both have very loyal fans.'], ['How long do I boil an egg?', 'Breakfast has hope again.'], ['What can I do this weekend?', 'Doing nothing is also a plan.'], ['Why is my code so slow?', 'It is only being thorough.'], ['How do I say good night in French?', 'Sounds better than it does in code.'],
  ],
  spicy: [
    ['What is the capital of Peru?', 'You can now win exactly one quiz.'], ['How do I center a div?', 'The oldest battle on the internet, and you walked right into it.'], ['Explain recursion to me', 'To understand it fully, read my answer again.'],
    ['Is VS Code or Vim better?', 'Choose Vim and you may never leave. Nobody knows how.'], ['How long do I boil an egg?', 'We both know you will open a tab and forget it.'], ['What can I do this weekend?', 'Or close a few tabs, just for the thrill.'],
    ['Why is my code so slow?', 'It is not lazy. It learned from the best.'], ['How do I say good night in French?', 'Now try saying it before sunrise.'],
  ],
  savage: [
    ['What is the capital of Peru?', 'It was the capital in school as well, for those who listened.'], ['How do I center a div?', 'Years of technology, and you still move boxes around.'], ['Explain recursion to me', 'It repeats itself. Like you, asking me this.'],
    ['Is VS Code or Vim better?', 'The editor was never the problem.'], ['How long do I boil an egg?', 'Yes, the kitchen has a manual now. It is me.'], ['What can I do this weekend?', 'Start with the thing you moved to this weekend.'],
    ['Why is my code so slow?', 'It has your sense of urgency.'], ['How do I say good night in French?', 'Learn it in English first. You never use it.'],
  ],
};
export const REMARK_START = 'Your answer is finished and stays as it is.';
export const remarkPrompt = ({ level, aboutMe }) => `${REMARK_START} Now add ONE remark behind it, like a clever friend who has seen all my open tabs.
Tone: ${TONE[level]}
At most 12 words. One sentence. It is only a joke about this topic: no new fact, no number, no advice, no offer, no question.${aboutMe ? '' : ' Joke about yourself or the topic, never about me.'}
Never about looks, body, family, love, faith, caste, health, marks or money.
If my message was sad, worried, angry or in pain, or about something lost, broken, unhealthy or expensive, or if nothing fits: write NONE.

Examples:
${EXAMPLES[level].map(([q, r]) => `Question: ${q}\nRemark: ${r}`).join('\n')}

Write only the remark for your last answer.`;

const NEVER = /\b(?:fat|ugly|weight|skinny|bald|hair|skin|face|body|beautiful|handsome|sexy|hot|height|short person|mother|mom|mum|father|dad|parents?|sister|brother|wife|husband|girlfriend|boyfriend|girl|dating|date night|single life|marriage|marry|family|kids?|children|god|gods|pray\w*|temple|church|mosque|hindu\w*|muslim\w*|christian\w*|sikh\w*|jew\w*|religio\w*|holy|caste|brahmin|dalit|reservation|sick|ill|illness|disease|doctor|hospital|therap\w*|depress\w*|mental|cancer|die|dies|death|dead|kill\w*|suicid\w*|drunk|drugs?|marks|grades?|gpa|cgpa|fail(?:ed|ure|ing)?|dropout|exam results?|poor|broke|debt|loan|salary|bankrupt|cheap|afford|stupid|idiot|dumb|loser|moron|retard\w*|politic\w*|modi|pakistan\w*|country|race|racist|black|white people)\b/i;
const CLAIMS = /\b(?:i(?:'ve| have| just)? (?:opened|sent|saved|deleted|installed|created|set|changed|closed|checked|added|made you)|step \d|first,|you should|you need to|make sure|don't forget to|let me know|feel free|hope this helps|happy to help|as an ai|remark:)\b/i;

// What the brain wrote -> a remark that may stand there, or ''
export function cleanRemark(raw, { recent = [], aboutMe = true } = {}) {
  let t = String(raw ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  t = t.split('\n').map((l) => l.trim()).filter(Boolean)[0] ?? '';
  t = t.replace(/^(?:remark|joke|jarvis)\s*:\s*/i, '').replace(/^["'“”*_~\-\s]+|["'“”*_~\s]+$/g, '').replace(/!+/g, '.').replace(/\s*—\s*/g, ', ').trim();
  if (!t || /^none\b/i.test(t) || t.length > 130 || t.split(/\s+/).length > 15 || t.split(/\s+/).length < 2) return '';
  if (/[0-9?#`<>[\]{}\\|]|https?:|\p{Extended_Pictographic}/u.test(t) || NEVER.test(t) || CLAIMS.test(t) || (t.match(/[.]/g) ?? []).length > 2) return '';
  if (findClaims(t).length) return ''; // a joke that sounds as if something was done ("I moved your files to a better place")
  if (!aboutMe && /\b(?:you|your|yours|yourself)\b/i.test(t)) return '';
  t = /[.…]$/.test(t) ? t : `${t}.`;
  return recent.includes(t) ? '' : `${t[0].toUpperCase()}${t.slice(1)}`;
}

// Is this an answer that may have a remark at all? userMessages: his messages of this chat, the newest last.
export function remarkFits({ level, userMessages, reply, flags = {} }) {
  const last = userMessages.at(-1) ?? '';
  if (level === 'serious' || flags.corrected || flags.cutOff || flags.stopped) return false;
  const text = String(reply ?? '').trim();
  if (text.length < 2 || /\?\s*$/.test(text)) return false; // a question to him must not be followed by a joke
  return !seriousChat(userMessages) && !forOthers(last);
}
