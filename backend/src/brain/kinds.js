// MASTER I 1B.2: what kind of job is this? Only the score table and the order of the brains depend on it, so a wrong guess costs a little time, never
// a permission. Fixed rules, the first that fits wins; what no rule knows is "talk". (I3's router gives the unclear ones to a model.)
export const KINDS = Object.freeze(['talk', 'files', 'code', 'documents', 'research', 'pictures', 'windows', 'study']);

const w = (list) => `\\b(?:${list})\\b`;
const any = (...lists) => new RegExp(lists.join('|'), 'i');

const THINGS = w('files?|folders?|photos|pictures|images|screenshots|songs|videos|mp3s?|downloads|drive|pen ?drive|usb|ppts?|docs|duplicates?') + '|\\.(?:pdf|docx?|xlsx?|pptx?|txt|zip|jpe?g|png|mp[34]|csv)\\b';
const HANDLE = w('move|copy|sort|tidy|clean|organi[sz]e|find|where|which|list|biggest|largest|delete|remove|put|clear|empty|search|undo');
const MAKE = '\\b(?:make|build|create|write|develop|code)\\b.{0,60}';

const RULES = [
  ['pictures', any(w('(?:on|at) (?:my|the) screen'), w('(?:this|that|the|my) (?:photo|pic|picture|image|screenshot|whiteboard|sign|label|packet)'), w('(?:written|printed) on (?:this|that|the)'), w('identify this')),
    { not: new RegExp(`${HANDLE}.*(?:${THINGS})`, 'i') }],
  ['research', any(`${w('newest|latest|current')}.{0,60}${w('version|release|price|news')}`)],
  ['code', any(w('python|javascript|typescript|java|html|css|sql|react|flask|django|node|npm|json|regex|rust|golang|php|git|github|api|script|function|loop|bug|debug|compile|compiler|unit tests?|failing tests?|stack trace|exception|div|component|algorithm|snippet|web ?pages?|web ?sites?|landing page|coding|source code'), 'c\\+\\+',
    MAKE + w('app|game|tool|bot|extension|program|site'), w('(?:this|my|the) (?:code|program|project)'))],
  ['files', any(w('rename|unzip|zip|recycle bin|duplicates?|download'), `${HANDLE}.{0,80}(?:${THINGS})`, w('space on [a-z]'), w('where (?:did i|have i|is my).{0,40}(?:save|saved|put|keep|kept)'))],
  ['documents', any(MAKE + w('excel|spreadsheets?|xlsx|csv|word|docx|power ?points?|pptx|slides?|presentation|pdfs?|letter|resume|cv|invoice|certificate|poster|brochure'))], // "an Excel sheet of my costs" is no research
  ['windows', any('^\\s*(?:please |can you |could you |jarvis,? )?(?:open|launch|close|quit|kill|start)\\s+(?!a\\b|an\\b)',
    w('volume|brightness|brighter|dimmer|mute|unmute|battery|wi-?fi|bluetooth|shut ?down|restart|reboot|sleep mode|night (?:mode|light)|lock the pc|(?:un)?install|updates?|update (?:all|my)|startup|task manager|my (?:pc|laptop|computer)|start with windows|in windows|printer|wallpaper|next (?:song|track)|(?:play|pause) (?:the )?music|internet (?:working|down|slow)'),
    w('turn (?:on|off|up|down)'))],
  ['study', any(w('explain|teach|quiz|mcqs?|flash ?cards?|homework|solve|derivative|integral|integration|equation|prove|theorem|physics|chemistry|biology|algebra|definition of|define|main points of|history of|syllabus|numericals?'),
    w('(?:difference|relation) between'), w('prepare for|revise for|questions? (?:about|on)|value of pi|in simple terms|do not understand|don\'t understand'),
    '^\\s*(?:how do(?:es)?\\b.{1,60}\\bwork)', '^\\s*why (?:is|are|do|does) (?:the|a|an|we|people|some)\\b', '^\\s*what (?:is|are) (?:an? )(?!good|nice|cool|name)'),
    { not: /\bpdfs?\b|\bexcel\b|\bslides?\b/i }],
  ['research', any(w('weather|rain|forecast|news|newest|latest|right now|today\'s|currently|prices?|costs?|cheapest|top rated|near me|nearby|who won|score|yesterday|exchange rate|release date|come out|train|flight|bus|metro|reviews?|compare|look up|google|search|research|papers on'),
    w('(?:gold|dollar|interest|petrol) rate|rate in'), w('best .{1,60} (?:under|below|for|in)'), w('which .{1,40} should i (?:buy|get|take)'), w('who is the .{1,60} now'), w('(?:open|closed) (?:today|now|tomorrow|on)'))],
  ['documents', any(w('excel|spreadsheets?|sheet|xlsx|csv|word|docx?|power ?points?|pptx?|slides?|slide deck|presentation|pdfs?|letter|leave application|application (?:for|to)|e-?mail|mail|resume|cv|invoice|report|essay|chart|graph|poster|brochure|certificate|minutes|timetable|table|column|headings?|note to'))],
];

export function kindOf(message, { images = false } = {}) {
  if (images) return 'pictures';
  const t = String(message ?? '').slice(0, 1000); // the wish is at the start; a long paste behind it does not change the kind
  return RULES.find(([, re, { not } = {}]) => re.test(t) && !not?.test(t))?.[0] ?? 'talk';
}
