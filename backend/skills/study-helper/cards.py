"""A quiz page and cards out of questions. cards.py questions.json out.html [cards.csv]
questions.json: {"title": "...", "questions": [{"q": "...", "a": "the right answer", "wrong": ["...", "...", "..."], "why": "one sentence", "from": "page 3"}]}     without "wrong" it becomes a card to turn.
cards.csv can be brought into Anki."""
import csv, html, json, random, sys
sys.dont_write_bytecode = True
import jarvis_say as say

PAGE = '''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>@TITLE@</title><style>
:root{color-scheme:light dark}body{font:17px/1.5 system-ui,sans-serif;max-width:680px;margin:0 auto;padding:24px 18px}h1{font-size:24px}#bar{height:6px;border-radius:3px;background:#8884}#bar i{display:block;height:100%;width:0;border-radius:3px;background:#2f7fd1;transition:width .2s}
.q{font-size:21px;font-weight:600;margin:26px 0 14px}button{font:inherit;color:inherit;display:block;width:100%;text-align:left;padding:12px 15px;margin:9px 0;border:1px solid #8886;border-radius:10px;background:#8881;cursor:pointer}button:hover{background:#8883}button:focus-visible{outline:3px solid #2f7fd1}
.good{border-color:#2e9e5b;background:#2e9e5b33}.bad{border-color:#d0483e;background:#d0483e33}.why{margin:14px 0;padding:12px 15px;border-left:4px solid #2f7fd1;background:#8881}.go{background:#2f7fd1;color:#fff;border:0;text-align:center}.go:hover{background:#2567ab}small{opacity:.7}</style></head><body>
<h1>@TITLE@</h1><div id="bar"><i></i></div><p id="count"></p><main id="m" aria-live="polite"></main><script>
const ALL=@DATA@;let list,at,right,missed;const m=document.querySelector('#m');const el=(t,x,c)=>{const e=document.createElement(t);if(x!=null)e.textContent=x;if(c)e.className=c;return e};
const mix=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};
function begin(l){list=mix(l);at=right=0;missed=[];show()}
function show(){document.querySelector('#bar i').style.width=100*at/list.length+'%';document.querySelector('#count').textContent=at<list.length?`Question ${at+1} of ${list.length}, ${right} right`:'';m.replaceChildren();if(at>=list.length)return end();
const x=list[at];m.append(el('div',x.q,'q'));const after=ok=>{ok?right++:missed.push(x);const w=el('div',null,'why');w.append(el('b',x.a));if(x.why)w.append(el('div',x.why));if(x.from)w.append(el('small',x.from));m.append(w);const b=el('button','Next','go');b.onclick=()=>{at++;show()};m.append(b);b.focus()};
if(x.wrong&&x.wrong.length){const bs=mix([x.a,...x.wrong]).map(t=>{const b=el('button',t);b.onclick=()=>{bs.forEach(c=>{c.disabled=true;if(c.textContent===x.a)c.classList.add('good')});if(t!==x.a)b.classList.add('bad');after(t===x.a)};m.append(b);return b})}
else{const b=el('button','Show the answer','go');b.onclick=()=>{b.remove();const w=el('div',null,'why');w.append(el('b',x.a));if(x.why)w.append(el('div',x.why));m.append(w);[['I knew it',true],['Not yet',false]].forEach(([t,ok])=>{const c=el('button',t);c.onclick=()=>{ok?right++:missed.push(x);at++;show()};m.append(c)})};m.append(b)}}
function end(){m.append(el('div',`${right} of ${list.length} right`,'q'));if(missed.length){const b=el('button',`Only the ${missed.length} you missed`,'go'),l=missed;b.onclick=()=>begin(l);m.append(b)}const b=el('button','All again');b.onclick=()=>begin(ALL);m.append(b)}
begin(ALL)</script></body></html>'''

USE = 'python .skills/cards.py questions.json quiz.html cards.csv'


def main():
    if len(sys.argv) not in (3, 4):
        say.stop(f'It needs the questions file and the new page; use: {USE}', 2)
    try:
        data = json.loads(say.text(sys.argv[1], USE, listed=('.json',)))
    except json.JSONDecodeError as e:
        say.stop(f'{sys.argv[1]} is not valid JSON (line {e.lineno}: {e.msg}); write it again with write_file, then: {USE}')
    say.out(sys.argv[2], ('.html', '.htm'), USE, sys.argv[1])
    if len(sys.argv) == 4:
        say.out(sys.argv[3], ('.csv',), USE, sys.argv[1])
    say.refuse(json.dumps(data, ensure_ascii=False), where=sys.argv[1])
    if not (isinstance(data, list) or isinstance(data, dict) and isinstance(data.get('questions'), list)):
        say.stop(f'{sys.argv[1]} has no list "questions"; write it again with write_file, then: {USE}')
    title, qs = (data.get('title') or 'Quiz', data['questions']) if isinstance(data, dict) else ('Quiz', data)
    bad = []
    for n, x in enumerate(qs, 1):
        wrong = x['wrong'] = [str(w) for w in x.get('wrong') or []]
        x['q'], x['a'] = str(x.get('q') or '').strip(), str(x.get('a') or '').strip()
        if not x['q'] or not x['a']:
            bad.append(f'question {n} has no question or no answer')
        if x['a'].lower() in [w.lower() for w in wrong] or len({w.lower() for w in wrong}) != len(wrong):
            bad.append(f'question {n}: a wrong answer is the right one, or is there twice')
    if len({x['q'].lower() for x in qs}) != len(qs):
        bad.append('a question is there twice')
    if bad or not qs:
        sys.exit('\n'.join(bad) or 'no questions')
    safe = json.dumps(qs, ensure_ascii=False).replace('<', '\\u003c').replace('\u2028', ' ').replace('\u2029', ' ')
    open(sys.argv[2], 'w', encoding='utf-8').write(PAGE.replace('@TITLE@', html.escape(title)).replace('@DATA@', safe))
    if len(sys.argv) == 4:
        with open(sys.argv[3], 'w', encoding='utf-8-sig', newline='') as f:
            csv.writer(f).writerows([x['q'], x['a'] + (f' ({x["why"]})' if x.get('why') else '')] for x in qs)
    quiz = sum(1 for x in qs if x['wrong'])
    print(f'{sys.argv[2]}: {len(qs)} questions ({quiz} with answers to pick, {len(qs) - quiz} cards to turn)' + (f', {sys.argv[3]} for Anki' if len(sys.argv) == 4 else '') + f'. {say.SAVE}')


if __name__ == '__main__':
    say.run(main, USE)
