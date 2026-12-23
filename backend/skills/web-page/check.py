"""Looks at a small web page before he gets it. check.py index.html"""
import os, re, sys
from bs4 import BeautifulSoup

f = sys.argv[1] if len(sys.argv) == 2 else sys.exit(__doc__)
text = open(f, encoding='utf-8').read()
s, bad = BeautifulSoup(text, 'html.parser'), []
if not re.match(r'\s*<!doctype html', text, re.I):
    bad.append('the first line must be <!doctype html>')
if not (s.title and s.title.get_text(strip=True)):
    bad.append('no <title>')
if not s.find('meta', attrs={'name': 'viewport'}):
    bad.append('no viewport line: it will be tiny on a phone')
if not s.find('meta', charset=True):
    bad.append('no <meta charset="utf-8">')
for tag, key in (('script', 'src'), ('link', 'href'), ('img', 'src')):
    for e in s.find_all(tag):
        at = e.get(key) or ''
        if re.match(r'(https?:)?//', at):
            bad.append(f'{tag} comes from the internet ({at[:60]}): put it into the page, so that it works offline')
        elif at and not at.startswith(('data:', '#')) and not os.path.exists(os.path.join(os.path.dirname(f) or '.', at.split('?')[0])):
            bad.append(f'{at} does not exist')
ids = [e['id'] for e in s.find_all(id=True)]
bad += [f'id "{i}" is there twice' for i in sorted({i for i in ids if ids.count(i) > 1})]
code = '\n'.join(e.get_text() for e in s.find_all('script'))
made = set(re.findall(r'id\s*=\s*\\?["\']([\w-]+)', code))
bad += [f'the script looks for id "{i}", which is not in the page' for i in sorted(set(re.findall(r'getElementById\(\s*["\']([\w-]+)["\']', code)) - set(ids) - made)]
bad += [f'picture without alt words: {(e.get("src") or "")[:50]}' for e in s.find_all('img') if e.get('alt') is None]
if re.search(r'lorem ipsum|TODO|\bfoo\b', text, re.I):
    bad.append('filler text is left in it')
print('\n'.join(f'- {b}' for b in bad) if bad else f'{f} is fine')
sys.exit(1 if bad else 0)
