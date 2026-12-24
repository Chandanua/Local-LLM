"""Shared by the scripts of the skills: one plain sentence and the right command instead of a traceback."""
import datetime, os, re, sys

SAVE = 'Nothing to check, save it now.'
# <title of the talk>: at least two words. Not a tag with attributes (=), an e-mail address (@) or "a < b and c > d" (spaces at the ends)
HOLDER = re.compile(r"(?<![\w<])<(?![\s/!?])([^<>=@\"{}|;*\n]{1,80}?)(?<!\s)>")
TAGS = set('a abbr address area article aside audio b body br button canvas caption code col data dd details dialog div dl dt em embed fieldset figure footer form h1 h2 h3 h4 head header hr html i iframe img input label legend li link main map mark menu meta meter nav object ol optgroup option output p param pre progress q s samp script section select slot small source span strong style sub summary sup svg table tbody td template textarea tfoot th thead time title tr track u ul var video'.split())
FLAGS = set('async autofocus autoplay checked controls defer disabled download hidden loop multiple muted novalidate open playsinline readonly required reversed selected'.split())
SKIP = {'.skills', '.output', '.tries', '.packages', '.git', 'node_modules', '__pycache__'}


def stop(sentence, code=1):
    sys.exit(sentence)


def me():
    return os.path.basename(sys.argv[0])


def placeholders(*texts):
    found = []
    for text in texts:
        for m in HOLDER.finditer(str(text)):
            words = m.group(1).split()
            if sum(bool(re.search(r'[^\W\d_]', w)) for w in words) < 2:
                continue
            if words[0].lower() in TAGS and all(w.lower().rstrip('/') in FLAGS or w == '/' for w in words[1:]):
                continue
            if m.group(0) not in found:
                found.append(m.group(0))
        for x in re.findall(r'(?m)^[^\n:<>]{1,30}:[ \t]*(<[a-z]{2,20}>)[ \t]*$', str(text)):  # "To: <to>"
            if x.lower() != '<today>' and x not in found:
                found.append(x)
    return found


GAP = re.compile(r"\[([A-Za-z][A-Za-z'\u2019 /,&-]{2,60})\](?!\()")
KEYS = re.compile(r"(?i)\b(names?|date|address|phone|mobile|number|e-?mail|your|insert|company|firm|city|signature|reason|class|office|recipient|receiver|sender|school|college|department|position|amount|time|details?)\b")
HIS_NAME = re.compile(r"(?i)\[(?:(?:your|my)(?: full)? name|(?:the )?sender(?:['\u2019]s)?(?: full)? name|(?:full )?name of (?:the )?sender|(?:your )?signature|name)\]")
ROLE = re.compile(r"(?i)\b(teacher|principal|manager|warden|professor|landlord|uncle|aunt|friend|editor|doctor)\b")


def is_gap(m):
    return bool(KEYS.search(m.group(1))) or (m.group(1)[0].islower() and ' ' in m.group(1).strip())


def gaps(text, where='it'):
    """What he did not say is left out, it never stands in his letter as [date of return]. His name is put in when it is known (me.txt); a line that is only a gap goes;
    a sentence with a gap is sent back once, and is left out the second time, so that this always comes to an end."""
    here = os.path.dirname(os.path.abspath(__file__))
    try:
        me_ = open(os.path.join(here, 'me.txt'), encoding='utf-8').read().strip()
    except OSError:
        me_ = ''
    seen = os.path.join(here, 'gaps.txt')
    lines, out, bad, i = text.replace('\r\n', '\n').split('\n'), [], [], 0
    while i < len(lines):
        block = code_at(lines, i)
        if block:
            out += lines[i:block[1]]
            i = block[1]
            continue
        line = HIS_NAME.sub(lambda m: me_ or '[your name]', lines[i])
        i += 1
        hello = re.match(r'(?i)\s*(dear|respected)\s+\[([^\]]+)\]', line)
        if hello:
            role = ROLE.search(hello.group(2))
            line = f'{hello.group(1)} {role.group(1).capitalize() if role else "Sir or Madam"}{line[hello.end():]}'
        found = [m for m in GAP.finditer(line) if is_gap(m)]
        if not found or line.strip() == '[your name]':
            out.append(line)
            continue
        rest = GAP.sub('', line)
        if '|' not in line and (not re.search(r'\w', rest) or re.fullmatch(r'\s*[^:]{1,30}:[\s,.;]*', rest)):
            continue  # "[address of sender]", "Phone: [your number]"
        parts = re.split(r'(?<=[.!?])\s+', line)
        bad += [p for p in parts if any(is_gap(m) for m in GAP.finditer(p))]
        out.append(' '.join(p for p in parts if not any(is_gap(m) for m in GAP.finditer(p))))
    if bad and not os.path.exists(seen):
        try:
            open(seen, 'w').write('1')
        except OSError:
            pass
        stop(f'Not made: he did not say what belongs into {", ".join(dict.fromkeys(m.group(0) for p in bad for m in GAP.finditer(p) if is_gap(m)))}, and nothing is made up. Write these sentences without it in {where}, then run the same command again: ' + ' / '.join(short(p, 120) for p in bad[:4]))
    return re.sub(r'\n{3,}', '\n\n', '\n'.join(out))


def refuse(*texts, where='it'):
    found = placeholders(*(prose(t) for t in texts))
    if found:
        stop(f'Not made: {where} still holds words to replace: {", ".join(found[:6])}. Put the real words there, or take the line out if he did not say it, and run the same command again.')


def there(kinds):
    """Files of these kinds here and one folder deeper, at most 8."""
    got = []
    for folder in ['.'] + sorted(d for d in os.listdir('.') if os.path.isdir(d) and d not in SKIP and not d.startswith('.')):
        try:
            names = sorted(os.listdir(folder))
        except OSError:
            continue
        for n in names:
            p = n if folder == '.' else f'{folder}/{n}'
            if os.path.isfile(p) and (not kinds or os.path.splitext(n)[1].lower() in kinds):
                got.append(p)
    return got[:8]


def meant(path):
    """A small brain names the right file from the wrong folder. The file it means, or None when that is not certain."""
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # the work folder: .skills lies in it
    if os.path.isabs(path) or '..' in path.replace('\\', '/').split('/'):
        return None
    at = os.path.join(root, path)
    if not os.path.isfile(at):
        if os.path.dirname(path):
            return None
        hits = {os.path.realpath(p) for folder in {root, os.getcwd()} for d in os.listdir(folder) if d not in SKIP and not d.startswith('.')
                for p in [os.path.join(folder, d, path)] if os.path.isfile(p)}
        if len(hits) != 1:
            return None
        at = hits.pop()
    return os.path.relpath(at).replace(os.sep, '/')


def need(path, kinds, use, listed=None, guess=False):
    """The file that is read must be there and of the right kind. listed: the kinds to name when it is not there.
    guess: the caller goes on with the path that comes back, so a file named from the wrong folder may be found."""
    what = ' or '.join(kinds) if kinds else ''
    if os.path.isdir(path):
        stop(f'{path} is a folder, not a file. Use: {use}')
    if guess and not os.path.isfile(path) and meant(path):
        path, given = meant(path), path
        print(f'(There is no {given} in this folder; this is {path}.)')
    if not os.path.isfile(path):
        got = there(listed or kinds)
        what = ' or '.join(listed or kinds)
        stop(f'There is no file {path}; ' + (f'the {what} files here: {", ".join(got)}' if got else f'there is no {what} file here') + f'. Use: {use}')
    ext = os.path.splitext(path)[1].lower()
    if kinds and ext not in kinds:
        stop(f'{path} is not a {what} file. Use: {use}')
    with open(path, 'rb') as f:
        head = f.read(1024)
    if ext == '.pdf' and b'%PDF' not in head or ext in ('.docx', '.xlsx', '.pptx', '.xlsm') and not head.startswith(b'PK'):
        stop(f'{path} is not a real {ext[1:]} file (it is damaged, or another kind with this name). Use: {use}')
    return path


def text(path, use, making='', listed=('.md', '.txt')):
    """A text file the script turns into something else. making: what the caller turns it into."""
    if not os.path.isfile(path):
        path = need(path, (), use, listed, guess=True)
    ext = os.path.splitext(path)[1].lower()
    if os.path.isfile(path):
        with open(path, 'rb') as f:
            head = f.read(4096)
        if ext in ('.pdf', '.docx', '.xlsx', '.pptx') or head.startswith((b'%PDF', b'PK\x03\x04')) or b'\0' in head and head[:2] not in (b'\xff\xfe', b'\xfe\xff'):
            kind = {'.pdf': 'a PDF', '.docx': 'a Word file', '.xlsx': 'an Excel file', '.pptx': 'a PowerPoint file'}.get(ext, 'not a text file')
            reader = {'.pdf': 'pdf.py', '.docx': 'word.py', '.xlsx': 'excel.py', '.pptx': 'slides.py'}.get(ext)
            stop(f'{making or me() + " takes a text file"}, and {path} is {kind}' + (' already. To read it: python .skills/' + reader + f' read "{path}"' if reader else f'. Use: {use}'))
    path = need(path, (), use, listed)
    raw = open(path, 'rb').read()
    if raw[:2] in (b'\xff\xfe', b'\xfe\xff'):
        return raw.decode('utf-16', errors='replace')
    try:
        return raw.decode('utf-8-sig')
    except UnicodeDecodeError:
        return raw.decode('cp1252', errors='replace')


def out(path, kinds, use, *sources):
    """The file that is made: the right ending, and never over the file it is made from."""
    if os.path.splitext(path)[1].lower() not in kinds:
        stop(f'The new file must end in {" or ".join(kinds)}, not be called {path}. Use: {use}')
    for s in sources:
        if os.path.exists(path) and os.path.exists(s) and os.path.samefile(path, s):
            stop(f'{path} is the file that is read; give the new file another name. Use: {use}')
    os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
    return path


def today():
    """In his time zone: the box itself runs on UTC. tz.txt holds the minutes his PC is ahead."""
    try:
        ahead = int(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tz.txt')).read())
    except (OSError, ValueError):
        ahead = 330
    d = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(minutes=ahead)
    return f'{d.day} {d:%B %Y}'


def short(text, most=40):
    text = ' '.join(str(text).split())
    return text if len(text) <= most else text[:most - 3] + '...'


def number(v):
    """1234.5 -> 1,234.50; 1200 -> 1,200"""
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return str(v)
    return f'{int(v):,}' if float(v).is_integer() else f'{v:,.2f}'


def run(main, use):
    """Whatever goes wrong: one sentence, never a traceback."""
    try:
        refuse(*sys.argv[1:], where='the command')
        main()
    except SystemExit:
        raise
    except Exception as e:  # noqa: a small brain cannot use a traceback
        why = ' '.join(str(e).split())[:200]
        stop(f'{me()} could not do this ({type(e).__name__}: {why}). Use: {use}')


def code_at(lines, i):
    """A block of code that starts at line i: between two lines of ```, or four spaces in from the left (not behind a list, there it is a list in a list). -> (its lines, the next line) or None"""
    import textwrap
    if lines[i].strip().startswith('```'):
        end = next((k for k in range(i + 1, len(lines)) if lines[k].strip().startswith('```')), len(lines))
        return textwrap.dedent('\n'.join(lines[i + 1:end]).expandtabs(4)).strip('\n').split('\n'), end + 1
    if not lines[i].expandtabs(4).startswith('    ') or not lines[i].strip():
        return None
    before = next((x for x in reversed(lines[:i]) if x.strip()), '')
    if re.match(r'\s*([-*]|\d+[.)])\s', before):
        return None
    end = i
    while end < len(lines) and (not lines[end].strip() or lines[end].expandtabs(4).startswith('    ')):
        end += 1
    return textwrap.dedent('\n'.join(lines[i:end]).expandtabs(4)).strip('\n').split('\n'), end


def prose(text):
    """The text without its listings: in code <class 'int'> and <title> are no places to fill in; only "<the whole code ...>" still is one."""
    if not isinstance(text, str):
        return text
    lines, out, i = text.replace('\r\n', '\n').split('\n'), [], 0
    while i < len(lines):
        block = code_at(lines, i)
        if block:
            out += [x for x in block[0] if re.match(r'\s*<(the|your|real|head|first|what) [^<>]*>\s*$', x)]
            i = block[1]
            continue
        out.append(lines[i])
        i += 1
    return '\n'.join(out)
