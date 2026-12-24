# TEACH 3.3 and 3.5: every maker with every sample and every ready look, measured back by code. In the work box, no brain:
#   python makers.py <folder with the skill scripts> <samples folder> <new empty folder>
# Gate, fixed before the first run: every file is made and opens; at least 90% of the points of a sample or look are right in every file of the same kind; nothing of the sample's words in it.
import json, os, subprocess, sys, time, zipfile
S, samples, out = (os.path.abspath(x) for x in sys.argv[1:4]); os.makedirs(out, exist_ok=True); os.chdir(out); sys.path.insert(0, S); import look
open('t.md', 'w').write('# Water tanks\n\nDate: 5 January 2027\n\n## Why\nRain is **free**, a tank costs ₹12,000 and lasts for many years when it is kept clean and covered well.\n\n- less hard water\n- a garden in summer\n\n## Costs\n\n| Part | Price |\n|---|---|\n| Tank | ₹12,000 |\n| Pipe | ₹1,500 |\n\n1. Measure the roof\n2. Buy the tank\n\n## Next\nAsk two shops for their price and compare what is in it, the pipe and the work.\n')
open('s.md', 'w').write('# Water tanks\n## A short talk\n## Why\n- Rain is free\n- Less hard water in the kitchen\n- A garden also in summer\n## Costs\n- Tank and pipe\nchart: bar; Tank=12000, Pipe=1500, Work=3000\n## Next\n- Ask two shops\n- Compare the prices\n')
json.dump({'name': 'Marks', 'columns': ['Name', 'Maths', 'Physics', 'Total', 'Average'], 'rows': [['Asha', 78, 82, None, None], ['Ravi', 65, 70, None, None]]}, open('d.json', 'w'))
MAKE = {'docx': ('word.py', 't.md'), 'pdf': ('pdf.py', 't.md'), 'pptx': ('slides.py', 's.md'), 'xlsx': ('excel.py', 'd.json')}
jobs = [(k, 'sample', os.path.join(samples, f)) for f in sorted(json.load(open(os.path.join(samples, 'truth.json')))) for k in MAKE] + [(k, 'ready', n) for n in look.LOOKS for k in MAKE]
bad = 0; low = []
for kind, how, name in jobs:
    short = f'{os.path.basename(name).split(".")[0]}-{kind}'; file = f'{short}.{kind}'; t = time.time(); want = name
    if how == 'sample':
        look.learn(name, f'look-{short}'); want = f'look-{short}/look.json'; made_for = json.load(open(want))
    r = subprocess.run([sys.executable, os.path.join(S, MAKE[kind][0]), 'make', MAKE[kind][1], file, '--look', want], capture_output=True, text=True)
    if r.returncode: bad += 1; print('BAD ', short, (r.stdout + r.stderr)[-500:]); continue
    given = dict(look.LOOKS[name]) if how == 'ready' else made_for; same = how == 'sample' and given['kind'] == kind
    if how == 'ready' and kind == 'pptx': given = {k: given[k] for k in ('ground',)} | {'title': {k: given['title'][k] for k in ('font', 'colour')}}
    if how == 'ready' and kind == 'xlsx': given = {'body': {k: v for k, v in given['body'].items() if k != 'colour'}}
    c = look.compare(given, file) if same or how == 'ready' else None; words = b''.join(zipfile.ZipFile(file).read(n) for n in zipfile.ZipFile(file).namelist()) if kind != 'pdf' else b''
    leak = any(w in words for w in (b'PRIVATE', b'Nitin', b'Leela', b'Suresh')); ok = not leak and (c is None or c['right'] >= 0.9 * c['of']); low.append(c['right'] / c['of'] if c else 1); bad += not ok
    print('ok  ' if ok else 'BAD ', short, f'{c["right"]} of {c["of"]}' if c else 'other kind, made', '; '.join(c['wrong'])[:300] if c else '', 'LEAK' if leak else '')
print(json.dumps({'made': len(jobs), 'bad': bad, 'lowest': round(min(low), 2)}), 'PASS' if not bad else 'NOT PASSED')
