"""Looks at a small web page before he gets it. check.py index.html"""
import os, re, sys
sys.dont_write_bytecode = True
import jarvis_say as say
from bs4 import BeautifulSoup

USE = 'python .skills/check.py index.html'


def at_once(code):  # what of a script runs right away: no words in quotes, no notes, no function that waits to be called
    code = re.sub(r'//[^\n]*|/\*.*?\*/|"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\'|`(?:\\.|[^`\\])*`', ' ', code, flags=re.S)
    while (m := re.search(r'\{[^{}]*\}', code)):
        before, at = code[:m.start()].rstrip(), 0
        if before.endswith(')'):
            for at in range(len(before) - 1, -1, -1):  # back to the bracket this one closes
                if before[at:].count('(') == before[at:].count(')'):
                    break
        waits = before.endswith('=>') or (before.endswith(')') and not re.search(r'\b(if|for|while|switch|catch|with)\s*$', before[:at]))
        code = code[:m.start()] + (' ' if waits else ' ' + m[0][1:-1] + ' ') + code[m.end():]
    return re.sub(r'=>[^;\n]*', ' ', code)


def main():
    if len(sys.argv) != 2:
        say.stop(f'It takes one page; use: {USE}', 2)
    f = say.need(sys.argv[1], ('.html', '.htm'), USE, guess=True)
    text = say.text(f, USE)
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
    for e in s.head.find_all('script') if s.head else []:
        if not any(k in e.attrs for k in ('src', 'defer', 'async')) and e.get('type', '') != 'module' and 'readyState' not in e.get_text():
            now = at_once(e.get_text())
            if re.search(r'\bdocument\s*\.\s*(body\s*\.|getElementById\s*\([^()]*\)\s*\.)', now) and not re.search(r'if\s*\(\s*document\.body', now):
                bad.append('a script in the <head> uses the page before it is there, so it stops with an error: take it out of the <head> and put it at the end, right before </body>')
    def beside(tag, key):  # the text of the files the page brings along
        at = [os.path.join(os.path.dirname(f) or '.', (e.get(key) or '').split('?')[0]) for e in s.find_all(tag) if e.get(key)]
        return ''.join('\n' + open(p, encoding='utf-8', errors='replace').read() for p in at if os.path.isfile(p) and p.endswith(('.css', '.js')))
    style, code = '\n'.join(e.get_text() for e in s.find_all('style')) + beside('link', 'href'), code + beside('script', 'src')
    away = any(re.match(r'(https?:)?//', e.get('src') or '') for e in s.find_all('script'))
    if not away and not re.search(r'addEventListener|\bon(click|pointer|mouse|touch|change|input)|\.on\(', code):
        for b in s.find_all('button'):
            if not b.find_parent(['form', 'a', 'label']) and not any(k.startswith('on') or k in ('popovertarget', 'command', 'commandfor', 'form', 'formaction', 'disabled') for k in b.attrs):
                bad.append(f'the button "{b.get_text(" ", strip=True)[:40]}" does nothing: no script listens to it. Write one before </body>')
    for c in sorted(set(re.findall(r'classList\.(?:add|toggle)\(\s*["\']([\w-]+)["\']', code))):
        if not re.search(r'\.' + re.escape(c) + r'(?![\w-])', style + re.sub(r'classList\.\w+\([^)]*\)', '', code)):
            bad.append(f'the script switches the class "{c}" on, but no style has .{c}, so nothing changes: add one, like body.{c} {{ background: #111; color: #eee; }}')
    if re.search(r'classList\.toggle\(\s*[^"\'`\s)][^,)]*[=!]==?', code):
        bad.append('classList.toggle needs the name of the class first: classList.toggle("dark", saved === "dark")')
    bad += [f'picture without alt words: {(e.get("src") or "")[:50]}' for e in s.find_all('img') if e.get('alt') is None]
    if re.search(r'lorem ipsum|TODO|\bfoo\b', text, re.I):
        bad.append('filler text is left in it')
    words = say.placeholders(re.sub(r'(?is)<(script|style)\b.*?</\1>', ' ', text))
    if words:
        bad.append(f'words still to replace: {", ".join(words[:6])}')
    print('\n'.join(f'- {b}' for b in bad) + f'\nRepair these and run: python .skills/check.py {f}' if bad else f'{f} is fine. {say.SAVE}')
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    say.run(main, USE)
