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
ROLE = re.compile(r"(?i)\b(teacher|principal|manager|warden|professor|landlord|uncle|aunt|friend|editor|doctor|librarian|grandfather|grandmother|neighbour|cousin)\b")
HELLO = re.compile(r'(?i)^\W*(dear|respected)\b|^(sir|madam|sir\s*/\s*madam)\s*[,:!]?$')
BYE = re.compile(r'(?i)^\W*(yours\b|sincerely\b|regards\b|(warm|kind|best) (regards|wishes)\b|with (regards|love|thanks|(?:warm|kind|best) (?:regards|wishes))\b|thanking you\b|thank you\s*,|love\s*,|lovingly\b)')
FIELD = re.compile(r'(?i)^(\W*(?:to|from|customer|client|buyer|seller|billed? to|name|phone|mobile|e-?mail|address|gst ?in(?: (?:no|number))?|(?:invoice|bill|quotation|account|roll|register)(?: (?:no|number))?|signature|signed(?: by)?|prepared by|place of supply)\W*:[^\w\[<+]*)(\S.*)$')
STREET = re.compile(r'(?i)\b\d+[a-z]?,? (?:\w+ ){0,3}(street|st|road|rd|avenue|ave|lane|cross|main|block|sector|layout|drive)\b|\b(street|avenue)\b|\b\d{5,6}\b|\S@\S')
# words with a capital that name nobody
PLAIN = set("""a an the to of and for at in on by from with re dear respected sir madam mr mrs ms miss dr prof i i'm i've i'd subject sub date team all everyone students parents members manager branch bank banking department dept office officer
 principal headmaster headmistress head teacher professor hod class school college university library librarian electricity water gas board company corporation bus transport service services customer care support club secretary president
 chairman committee hostel warden landlord owner uncle aunt friend editor doctor hospital clinic shop store firm district municipal council police station post human resources hr admin administration accounts account
 section division society association apartment flat number passbook certificate bonafide sincerely faithfully truly yours regards warm kind best wishes love thanks thank god internet english hindi kannada maths science covid""".split())
MONTHS = 'january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec'.split()


def pieces(line):
    """The sentences of a line; "Mr. Rao" and "No. 5" are no end of one."""
    return re.split(r'(?<=[.!?])(?<!\bMr\.)(?<!\bMs\.)(?<!\bDr\.)(?<!\bSt\.)(?<!\bMrs\.)(?<!\bNo\.)(?<!\bRs\.)(?<!\bProf\.)\s+(?=\W*[A-Z])', line)


def is_gap(m):
    return bool(KEYS.search(m.group(1))) or (m.group(1)[0].islower() and ' ' in m.group(1).strip())


def beside(name):
    try:
        return open(os.path.join(os.path.dirname(os.path.abspath(__file__)), name), encoding='utf-8').read().strip()
    except OSError:
        return ''


def made_up(piece, said, middle=False, names=()):
    """Names, days and numbers that he never said. said: his own words; middle: a sentence, so its first word has a capital anyway."""
    known = {w.lower().strip(".'\u2019") for w in re.findall(r"[^\W\d_][\w'\u2019.-]*", said)}
    known |= {re.sub(r"['\u2019]s$", '', w) for w in known}  # "my sister's wedding": sister is his word too
    now = re.findall(r'\w+', today().lower())
    out = []
    reckoned = [m.span(1) for m in DAY_OF_WEEK.finditer(piece)]  # the weekday in front of a date is no invention: the calendar says it. The date itself is looked at.
    for k, m in enumerate(re.finditer(r"[^\W_][\w'\u2019-]*", piece)):
        if any(a <= m.start() < b for a, b in reckoned):
            continue
        w = re.sub(r"['\u2019]s$", '', m.group(0))
        low = w.lower()
        if w[0].isdigit():
            if low not in now and not re.search(rf'(?<!\d){re.escape(re.match(r"[0-9]+", w).group(0).lstrip("0") or "0")}(?!\d)', said):
                out.append(w)
        elif low in MONTHS and middle:
            if not any(x[:3] == low[:3] for x in known) and low not in now:
                out.append(w)
        elif w in names:
            out.append(w)  # "Arjun has been attending": as a first word it could be any word, but it is a name elsewhere in this letter
        elif w[0].isupper() and not (middle and (k == 0 or re.search(r'[.!?:"\u201c]\s*$', piece[:m.start()]))) and not (w.isupper() and len(w) < 6):
            if not any(x in known or x in PLAIN for x in (low, low.rstrip('s'), low + 's')):
                out.append(w)
    return out


DAY = rf"(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day,? )?(?:the )?(?:\d{{1,2}}(?:st|nd|rd|th)?(?: of)? (?:{'|'.join(MONTHS)})\b|(?:{'|'.join(MONTHS)})\b\.? \d{{1,2}}(?:st|nd|rd|th)?)(?:,? \d{{4}})?"
WHEN = re.compile(rf",? \b(?:on|since|from|to|by|at|in|around|until|till|before|after|dated) {DAY}", re.I)
WHERE = re.compile(r",? \b(?:at|from|to|with|in|for)(?: the)? (?:(?:Mr|Mrs|Ms|Dr|St|Prof)\.? )?[A-Z][\w'\u2019-]+(?: (?:of |the )?[A-Z\d][\w'\u2019-]*)*")
LONG = re.compile(r",? \b(?:(?:for|over|in|within|since) (?:the )?(?:(?:past|last) )?(?:few|several|many|two|three|four|five|six|seven|eight|nine|ten|\d+) (?:days?|weeks?|months?|years?|hours?|nights?)|since (?:yesterday|last (?:night|week|month|year|\w+day)))\b", re.I)


DAY_OF_WEEK = re.compile(rf"(?i)\b((?:mon|tues|wednes|thurs|fri|satur|sun)day),? (?:the )?(?:(\d{{1,2}})(?:st|nd|rd|th)?(?: of)? ({'|'.join(MONTHS)})|({'|'.join(MONTHS)})\.? (\d{{1,2}})(?:st|nd|rd|th)?)\b(?:,? (\d{{4}}))?")


def right_weekday(line):
    """"Monday, 5 January 2027" -> "Tuesday, 5 January 2027". Without a year it is the coming one."""
    def put(m):
        now = datetime.datetime.strptime(today(), '%d %B %Y')
        month = [x[:3] for x in MONTHS[:12]].index((m.group(3) or m.group(4)).lower()[:3]) + 1
        try:
            d = datetime.datetime(int(m.group(6) or now.year), month, int(m.group(2) or m.group(5)))
            d = d if m.group(6) or d >= now else d.replace(year=now.year + 1)
        except ValueError:  # 31 February
            return m.group(0)
        return d.strftime('%A') + m.group(0)[len(m.group(1)):]
    return DAY_OF_WEEK.sub(put, line)


def cut_out(line, said):
    """"I lost the old one on December 24th." -> "I lost the old one.": what he never said goes, the sentence stays."""
    line = right_weekday(line)
    for rule in (WHEN, WHERE):
        days = [m.start(1) for m in DAY_OF_WEEK.finditer(line)]  # "from Tuesday" is half of "from Tuesday, 5 January": the whole was looked at already
        line = rule.sub(lambda m: '' if made_up(m.group(0), said) and not (rule is WHERE and any(m.start() <= k < m.end() for k in days)) else m.group(0), line)
    return LONG.sub(lambda m: m.group(0) if m.group(0).strip(' ,').lower() in said.lower() or re.search(r'(?i)\b(two|three|four|five|six|seven|eight|nine|ten|\d+|yesterday|last \w+)\b', m.group(0)) and re.search(r'(?i)\b(two|three|four|five|six|seven|eight|nine|ten|\d+|yesterday|last \w+)\b', m.group(0)).group(0).lower() in said.lower() else '', line)


BUSINESS = re.compile(r'(?im)^#\s.*\b(quotation|quote|estimate|offer|invoice|bill|receipt|notice|order|agreement|contract)\b')
COUNTS = r'(?:\d+|one|two|three|four|five|six|seven|ten|fourteen|fifteen|thirty|sixty|ninety)'
TERM = re.compile(rf'(?i)\b({COUNTS})(?:\s*\(\d+\))?[- ](?:(?:working|business|calendar)[- ])?(day|week|month|year|hour)s?\b|\b(\d{{1,2}})(?::\d\d)?\s?([ap])\.?m\b')
REACH = re.compile(r'(?i:\b(?:ext|extn|extension|tel|phone|mobile)\b)[.: ]*(?:no\.? ?)?\d+|(?<!\w)\+?\d(?:[ -]?\d){7,}(?!\w)|\S+@\S+\.\w+|\b(?:https?://|www\.)\S+|\b(?:Mr|Mrs|Ms|Dr|Prof)\. ?[A-Z]\w+')
DATED = re.compile(rf'(?i)\b{DAY}')
NOTHING = re.compile(r'(?i)^\W*(?:n/?a|none given|not (?:given|provided|known|available|specified|mentioned)|(?:no )?[\w ]{0,30}(?:information|details?)(?: (?:was|were|is|are))? ?(?:not )?(?:given|provided|available|specified|known)?)\W*$')


def terms(piece, said):
    """What binds him and what he never said: a time to pay, a day until which a price holds, a phone number, a person to ask. Sums and rates are counted out and stay."""
    out, low = [], said.lower()
    for m in TERM.finditer(piece):
        n, unit = (m.group(1), m.group(2)) if m.group(1) else (m.group(3), m.group(4) + r'\.?m')
        if not re.search(rf'(?i)\b{n}(?::\d\d)?[- ]?(?:\w+[- ])?{unit}', low):
            out.append(m.group(0))
    for m in DATED.finditer(piece):
        d, mon = re.search(r'\d{1,2}', m.group(0)).group(0), next(x for x in re.findall(r'[a-z]+', m.group(0).lower()) if x in MONTHS)[:3]
        if not (re.search(rf'(?<!\d)0?{d}(?!\d)', low) and re.search(rf'\b{mon}', low)):
            out.append(m.group(0))
    figures = re.sub(r'(?<=\d)[ -](?=\d)', '', low)  # "98450 12345" and "9845012345" are the same number
    return out + [m.group(0) for m in REACH.finditer(piece) if m.group(0).lower().rstrip('.,') not in low and not ('@' not in m.group(0) and re.search(r'\d{3,}$', m.group(0)) and re.sub(r'\D', '', m.group(0)) in figures)]


REASON = re.compile(r'(?i),?\s+(?:due to|because of|owing to|on account of|in view of)\s+[^.,;:!?|()]+')
SMALL = set('the a an of to in on for and or our your his her their its with some any this that these those very own bad good other certain reasons reason circumstances conditions condition situation issues issue work'.split())


def no_reason(line, said):
    """He said that the sports day moves; "due to weather conditions" is nobody's reason. It stays when one of its words is his."""
    low = said.lower()
    return REASON.sub(lambda m: m.group(0) if any(w[:5] in low for w in re.findall(r'[^\W\d_]{3,}', re.sub(r'(?i)^,?\s+(?:due to|because of|owing to|on account of|in view of)', '', m.group(0)).lower()) if w not in SMALL) else '', line)


def paper(lines, said):
    """A quotation, a bill or a notice: no terms he never gave, and a part without anything in it becomes a line to write on. -> (lines, what was taken out)"""
    out, gone, i, business = [], [], 0, bool(BUSINESS.search('\n'.join(lines)))
    while i < len(lines):
        block = code_at(lines, i)
        if block:
            out += lines[i:block[1]]
            i = block[1]
            continue
        line = lines[i]
        i += 1
        s = line.strip()
        if business and s and not s.startswith(('#', '|', '!', '---')) and not re.match(r'(?i)\W*(?:date|dated|issued(?: on)?)\W', s) and not is_day(s):
            keep = [p for p in pieces(no_reason(line, said)) if not terms(p, said) or gone.append(p.strip())]
            if not re.search(r'\w', ' '.join(keep)):
                continue
            line = ' '.join(keep)
        out.append(line)
    full = []
    for k, line in enumerate(out):  # an empty part
        full.append(line)
        if re.match(r'##+ ', line):
            under = []
            for x in out[k + 1:]:
                if re.match(r'#+ ', x):
                    break
                under.append(x)
            words = [x for x in under if x.strip()]
            if not words and not (k + 1 < len(out) and any(re.match(r'#{3,} ', x) for x in out[k + 1:][:len(under) + 1])):
                full.append('____________________')
    return [('____________________' if business and NOTHING.match(x) and k and any(re.match(r'##+ ', y) for y in full[max(0, k - 2):k]) else x) for k, x in enumerate(full)], gone


def worth(cell, head=''):
    """"Rs. 4,500.50" -> 4500.5, "18%" -> 0.18, 18 under "GST rate" -> 0.18; None when there is no number in it"""
    m = re.search(r'-?\d[\d,]*(?:\.\d+)?|-?\.\d+', str(cell))
    if not m:
        return None
    v = float(m.group(0).replace(',', ''))
    return v / 100 if '%' in str(cell) or re.search(r'(?i)%|percent|\b(?:tax|gst|cgst|sgst|igst|vat|discount) rate\b|\brate of (?:tax|gst)\b', head) else v


def money(v, indian=False):
    """1234567.5 -> 1,234,567.50, or 12,34,567.50 where rupees stand"""
    v = round(v + (1e-9 if v >= 0 else -1e-9), 2)
    whole, _, rest = f'{abs(v):.2f}'.partition('.')
    if indian and len(whole) > 3:
        whole = re.sub(r'(?<=\d)(?=(?:\d\d)+$)', ',', whole[:-3]) + ',' + whole[-3:]
    else:
        whole = f'{int(whole):,}'
    return ('-' if v < 0 else '') + whole + ('' if rest == '00' else '.' + rest)


def reckon(rule, cell, column):
    """Numbers, + - * / and brackets, nothing else. [Head] is the cell of this row, sum(Head) a whole column."""
    import ast
    import operator as op
    rule = re.sub(r'(?i)\bsum\(\s*\[?([^\[\]()]+?)\]?\s*\)', lambda m: repr(column(m.group(1))), rule)
    rule = re.sub(r'\[([^\[\]]+)\]', lambda m: repr(cell(m.group(1))), rule)
    rule = re.sub(r'(\d+(?:\.\d+)?)\s*%', r'(\1/100)', rule).replace('\u00d7', '*').replace('\u00f7', '/')
    if not re.fullmatch(r'[\d\s.+\-*/()e]{1,300}', rule):
        raise ValueError('only numbers, + - * / and names of columns')
    do = {ast.Add: op.add, ast.Sub: op.sub, ast.Mult: op.mul, ast.Div: op.truediv}

    def of(n):
        if isinstance(n, ast.Constant) and isinstance(n.value, (int, float)):
            return n.value
        if isinstance(n, ast.BinOp) and type(n.op) in do:
            return do[type(n.op)](of(n.left), of(n.right))
        if isinstance(n, ast.UnaryOp) and isinstance(n.op, ast.USub):
            return -of(n.operand)
        raise ValueError('only numbers, + - * / and names of columns')
    return of(ast.parse(rule.strip(), mode='eval').body)


SUM_LINE = re.compile(r'^(\W*[^|:=\n]{1,40}:[^\w=]*)=\s*(.+?)([*_ ]*)$')


def as_taught(text):
    """sums.json: the sums of the skill, { columns: { head: sum }, lines: { name: sum } }. They count, whatever stands there: a small brain wrote =3000*18/2 where 18 per cent was meant."""
    try:
        import json
        his = json.loads(beside('sums.json') or '{}')
    except ValueError:
        his = {}
    if not his.get('columns'):
        return text
    same = lambda a: re.sub(r'[^a-z0-9%]+', ' ', re.sub(r'\([^)]*\)', '', str(a).lower())).strip()
    cut = lambda x: [c.strip() for c in x.strip().strip('|').split('|')]
    cols, under = {same(k): v for k, v in his['columns'].items()}, {same(k): v for k, v in (his.get('lines') or {}).items()}
    out, names, far = [], None, False
    for k, line in enumerate(text.split('\n')):
        bar = line.lstrip().startswith('|')
        if not bar:
            m, names = re.match(r'^(\W*([^|:\n]{1,40}?)\W*:)', line), None
            n = same(m.group(2)) if m else None
            if n in under and far and 'cgst' in n:  # to another state: IGST in place of the two halves
                line = m.group(1).replace('CGST', 'IGST') + ' =sum(IGST)'
            elif n in under and far and 'sgst' in n:
                continue
            elif n in under:
                line = f'{m.group(1)} {under[n]}'
            out.append(line)
            continue
        row = cut(line)
        if names is None:
            names = [same(h) for h in row] if any(same(h) in cols for h in row) else []
            far = far or ('igst' in names and 'cgst' not in names)
        elif names and not re.fullmatch(r'[\s:|-]+', line) and not re.match(r'(?i)\W*(?:grand |sub[- ]?)?total\b', row[0]):
            row += [''] * (len(names) - len(row))
            for j, n in enumerate(names):
                rule = cols.get('cgst', '').replace('/2', '') if n == 'igst' and far else cols.get(n)
                if rule and far:
                    rule = rule.replace('+[CGST]+[SGST]', '+[IGST]')
                if rule and all(same(x) in names for x in re.findall(r'\[([^\]]+)\]', rule)):
                    row[j] = rule
            line = '| ' + ' | '.join(row) + ' |'
        out.append(line)
    return '\n'.join(out)


def sums(text, where='it'):
    """A cell that starts with = is worked out here, not by a brain: =[Quantity]*[Price], and under the table "Total: =sum(Amount)". A sum it cannot do is said in one sentence."""
    text = as_taught(text)
    lines, indian = text.split('\n'), bool(re.search(r'(?i)\u20b9|\brs\b|\brupees?\b|\binr\b|\bgst', text))
    if not any('=' in x for x in lines):
        return text
    same = lambda a: re.sub(r'[^a-z0-9%]+', ' ', re.sub(r'\([^)]*\)', '', str(a).lower())).strip()
    cut = lambda x: [c.strip() for c in x.strip().strip('|').split('|')]
    wrong, table, i = [], None, 0
    while i < len(lines):
        block = code_at(lines, i)
        if block:
            i = block[1]
            continue
        if lines[i].lstrip().startswith('|') and i + 1 < len(lines) and re.fullmatch(r'\s*\|?[\s:|-]*-{2,}[\s:|-]*', lines[i + 1]):
            head, rows, k = cut(lines[i]), [], i + 2
            while k < len(lines) and lines[k].lstrip().startswith('|'):
                rows.append((k, cut(lines[k])))
                k += 1
            names = [same(h) for h in head]

            def at(name):
                n = same(name)
                if n in names:
                    return names.index(n)
                near = [j for j, h in enumerate(names) if n and h and (n in h or h in n)]
                if len(near) != 1:
                    raise ValueError(f'there is no column "{name}", the columns are {", ".join(head)}')
                return near[0]
            table = (head, rows, at)
            todo = [(row, j) for _, row in rows for j, c in enumerate(row) if c.startswith('=') and j < len(head)]
            for turn in range(len(head) + 1):  # one column may need another one
                left = []
                for row, j in todo:
                    def cell(name, row=row, j=j):
                        a = at(name)
                        v = row[a] if a < len(row) else ''
                        if v.startswith('='):
                            raise KeyError(name)
                        n = worth(v, head[a])
                        if n is None:
                            raise ValueError(f'the row "{short(row[0])}" has no number under "{head[a]}"')
                        return n

                    def column(name, row=row):
                        a, me_ = at(name), next(x for x, r in enumerate(rows) if r[1] is row)
                        return total(rows[:me_], a, head[a])
                    try:
                        row[j] = money(reckon(row[j][1:], cell, column), indian)
                    except KeyError:
                        left.append((row, j))
                    except (ValueError, SyntaxError, ZeroDivisionError) as e:
                        wrong.append(f'"{row[j]}": {e}')
                        row[j] = ''
                if not left or len(left) == len(todo):
                    wrong += [f'"{row[j]}" needs itself' for row, j in left]
                    break
                todo = left
            for n, row in rows:
                lines[n] = '| ' + ' | '.join(row) + ' |'
            i = k
            continue
        m = SUM_LINE.match(lines[i])
        if m and table and re.search(r'(?i)\bsum\(|\[|\d', m.group(2)):
            head, rows, at = table
            before = {same(x.group(1)): worth(x.group(2)) for x in (re.match(r'\W*([^|:=\n]{1,40}?)\W*:\W*?([\u20b9$\u20ac\u00a3]?\s*(?:Rs\.?\s*)?-?\d[\d,.]*)\W*$', y) for y in lines[:i]) if x}

            def line_or_column(name):
                n = same(name)
                return before[n] if before.get(n) is not None else total(rows, at(name), head[at(name)])
            try:
                lines[i] = m.group(1) + ('' if m.group(1).endswith((' ', '*')) else ' ') + money(reckon(m.group(2), line_or_column, line_or_column), indian) + m.group(3)
            except (ValueError, SyntaxError, ZeroDivisionError) as e:
                wrong.append(f'"{lines[i].strip()}": {e}')
        i += 1
    if wrong:
        stop(f'Not made, a sum in {where} cannot be worked out: {"; ".join(dict.fromkeys(wrong[:4]))}. Write the number there, or a sum like =[Quantity]*[Price], then run the same command again.')
    return '\n'.join(lines)


def total(rows, a, head):
    """What stands in one column, without a row that is itself a total."""
    return sum(worth(r[a], head) or 0 for _, r in rows if a < len(r) and not r[a].startswith('=') and not re.match(r'(?i)\W*(?:grand |sub[- ]?)?total\b', r[0]))


RITUAL = re.compile(r'(?i)\b(?:call(?:ed)? to order|unanimous(?:ly)?|(?:no|general) (?:objections?|consent|absentees?)|adjourned|quorum|(?:opening|closing) remarks|(?:read|taken) and approved|minutes (?:were|was)? ?(?:read|approved)|(?:moved|proposed|seconded|approved|chaired|recorded|submitted|certified|witnessed|verified) by|respectfully)\b')
COMMON = set("""the and was were for with from that this will have has had been are not but all any our their his her its they them who what when where which into onto over under about after before then than each every date time place name names people person persons
 members member attendees attendee present absent absentees team group item items task tasks action actions decision decisions decided discussion discussed agenda topic topics next meeting held details list summary note notes following motion passed proposed status part responsible person owner deadline due""".split())


VOTES = re.compile(r'(?i)\b(?:for|against|yes|no|abstain\w*)\s*[:=]?\s*\d+\s*(?:,|;|/|and|votes?\b)|\b\d+\s*(?:for|against|in favou?r|votes?)\b')


# what stands there when nobody knew it: in a record it is simply left out
EMPTY = re.compile(r'(?i)\b(?:tb[dca]|n/?a|unknown|unspecified|to be (?:decided|determined|announced|confirmed|added)|(?:(?:was|were|is|are) )?not (?:yet )?(?:specified|recorded|provided|stated|mentioned|given|known|available|applicable|set|noted|listed|told|named|scheduled))\b')
KEYED = re.compile(r'^(\W*([^:|\n]{2,40})(?<!\d):\W*)(\S.*)?$')  # ("adjourned at 12:00" is no name of a line)
MONTH3 = ('jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec')
A_DAY = re.compile(rf'(?i)\b(?:(\d{{1,2}})(?:st|nd|rd|th)?\s+(?:of\s+)?((?:{"|".join(MONTH3)})[a-z]*)|((?:{"|".join(MONTH3)})[a-z]*)\.?\s+(\d{{1,2}})(?:st|nd|rd|th)?)\b(?:,?\s+(\d{{4}}))?')


def unsaid(text):
    """A record with a place nobody filled in ("Signature: <signature>"): what he did not tell is not there, and that needs no second try."""
    return re.sub(r'<(?!/?(?:br|b|i|u|sub|sup)\b|https?:)[^<>\n]{2,120}>', '', text) if beside('record.txt') else text


def first_day(wish, whole):
    """The day his record is about: the first one he names, as "3 February". None: he names none, or it stands in the paper already ("we meet again on 12 January")."""
    m = A_DAY.search(wish)
    if not m:
        return None
    d, mon, year = int(m.group(1) or m.group(4)), (m.group(2) or m.group(3)).lower(), m.group(5)
    if re.search(rf'(?i)\b0?{d}(?:st|nd|rd|th)?\s+(?:of\s+)?{mon[:3]}|\b{mon[:3]}[a-z]*\.?\s+0?{d}\b|\b\d{{4}}-0?{MONTH3.index(mon[:3]) + 1}-0?{d}\b', whole):
        return None
    full = next(x for x in MONTHS if x.startswith(mon[:3]))
    return f'{d} {full.capitalize()}' + (f' {year}' if year else '')


WEEKDAY = r'(?:mon|tues|wednes|thurs|fri|satur|sun)day'
ISO = re.compile(r'\b\d{4}-\d\d-\d\d\b')


def told_day(value, low, near=True):
    """Is this day one he told: its number, "tomorrow", or the coming one of a weekday he named? near=False: the paper is about another day than today, so the coming Friday is not his Friday."""
    m = re.search(r'\b(\d{4})-(\d\d)-(\d\d)\b', value)
    n = int(m.group(3)) if m else next((int(x) for x in re.findall(r'\b(\d{1,2})(?:st|nd|rd|th)?\b(?!:)', value)), None)
    if n is None or re.search(rf'\b0?{n}(?:st|nd|rd|th)?\b', low):
        return True
    if not near:
        return False
    d0 = datetime.datetime.strptime(today(), '%d %B %Y').date()
    near = [d0 + datetime.timedelta(days=k) for k in range(8)]
    month = next((k for k, w in enumerate(MONTH3, 1) if re.search(rf'\b{w}', value.lower())), int(m.group(2)) if m else d0.month)
    return any(d.day == n and d.month == month and (d.strftime('%A').lower() in low or (k == 1 and 'tomorrow' in low) or (k == 0 and 'today' in low)) for k, d in enumerate(near))


def tight(lines):
    """A column nobody told anything for ("Voting result") is no column; one column alone is a list."""
    out, i = [], 0
    while i < len(lines):
        if not lines[i].strip().startswith('|'):
            out.append(lines[i])
            i += 1
            continue
        rows = []
        while i < len(lines) and lines[i].strip().startswith('|'):
            rows.append([c.strip() for c in lines[i].strip().strip('|').split('|')])
            i += 1
        body = [r for r in rows[1:] if not re.fullmatch(r'[\s:|-]*', '|'.join(r))]
        used = [k for k in range(len(rows[0])) if any(k < len(r) and r[k] for r in body)]
        if not used:
            continue
        if len(used) == 1:
            out += [f'- {r[used[0]]}' for r in body if used[0] < len(r) and r[used[0]]]
        else:
            row = lambda r: '| ' + ' | '.join(r[k] if k < len(r) else '' for k in used) + ' |'
            out += [row(rows[0]), '|' + '---|' * len(used)] + [row(r) for r in body]
    return out


def told(lines, wish, title=''):
    """The minutes of a meeting, a receipt, a certificate: they say what happened, so only what he told stands in them. record.txt: his wish. A sentence without one word of his goes,
    a line at the top that he said nothing for becomes a line to write on, a part with nothing left goes with its heading. -> (lines, what went)"""
    low, gone = wish.lower(), []
    own = {w[:5] for w in re.findall(r'[^\W\d_]{3,}', f'{title} {next((x for x in lines if x.startswith("# ")), "")}'.lower())}
    his = {w[:4] for w in re.findall(r'[^\W\d_]{3,}', low) if w not in COMMON and w[:5] not in own}
    nums = {str(int(n)) for n in re.findall(r'\d+', low)}
    days = [w for w in re.findall(r'\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|\btomorrow\b', low)]
    voted = re.search(r'\bvot(?:e|ed|es|ing)\b|\bagainst\b', low)
    ritual = lambda t: [m.group(0) for m in RITUAL.finditer(t) if m.group(0).lower().split()[0][:5] not in low] or ([] if voted else VOTES.findall(t))

    def from_him(t):
        return not ritual(t) and (any(w[:4] in his for w in re.findall(r'[^\W\d_]{3,}', t.lower()) if w not in COMMON) or any(str(int(n)) in nums for n in re.findall(r'\d+', t)))

    today_too = not A_DAY.search(wish) or 'today' in low

    def undated(t):
        """"by Friday, 1 January 2027": he said by Friday; the day behind it is somebody's reckoning."""
        for m in sorted([*A_DAY.finditer(t), *ISO.finditer(t)], key=lambda m: -m.start()):
            if told_day(m.group(0), low, today_too):
                continue
            before = t[:m.start()]
            w = re.search(rf'(?i)\b({WEEKDAY}),?\s+(?:the\s+)?$', before)
            before = before[:w.end(1)] if w and w.group(1).lower() in low else re.sub(rf'(?i)[\s,(]*(?:\b(?:on|by|until|till|for|from|before|since|the|of|planned|scheduled|held|dated)\s+)*(?:{WEEKDAY},?\s+)?$', '', before)
            gone.append(m.group(0))
            t = before + t[m.end():]
        return t

    def his_part(t):
        """"Mr Rao asks for prices - motion moved, outcome TBD" keeps its first clause, "9 people (no absentees)" loses its bracket."""
        t = undated(t)
        t = re.sub(r'\s*\(([^()]*)\)', lambda b: '' if ritual(b.group(1)) or EMPTY.search(b.group(1)) else b.group(0), t)
        bits, kept = re.split(r'(\s+[-\u2013\u2014]\s+|;\s+)', t), []
        for k in range(0, len(bits), 2):
            c = ', '.join(x for x in re.split(r',\s+', bits[k]) if not EMPTY.search(x)) if EMPTY.search(bits[k]) else bits[k]
            if c.strip() and (len(bits) == 1 or from_him(c)):
                kept.append((bits[k - 1] if kept else '') + c)
            if c != bits[k] or not c.strip() or len(bits) > 1 and not from_him(c):
                gone.append(bits[k].strip())
        return re.sub(r'[\s,;:\u2013\u2014-]+$', '', ''.join(kept))
    date_line = lambda x: bool(re.match(r'(?i)\W*(?:(?:date|day)(?: and time| & time)?(?: of (?:the )?\w+)?|dated|held on|(?:meeting|issue) date)\W*$', x)) and 'birth' not in x.lower()
    top = next((k for k, x in enumerate(lines) if x.startswith('##')), len(lines))
    first = first_day(wish, '\n'.join(x for k, x in enumerate(lines) if not (k < top and (m := KEYED.match(x)) and date_line(m.group(2)))))
    out, i, part, head = [], 0, False, []
    while i < len(lines):
        block = code_at(lines, i)
        if block:
            out += lines[i:block[1]]
            i = block[1]
            continue
        line = re.sub(r'\[(?!your name\])[^\]\n]{2,60}\](?!\()', '', lines[i])
        line = line if line == lines[i] else re.sub(r'^[ ,;]+(?=\w)|(?<=\w)[ ,;]+$', '', line)
        s = line.strip()
        i += 1
        if lines[i - 1].strip() and not re.search(r'\w', s) and not s.startswith(('|', '---', '___')):
            continue
        part = part or s.startswith('##')
        if not s.startswith('|'):
            head = []
        m = KEYED.match(line)
        if m and not part and date_line(m.group(2)):  # the day it took place, and never the day it was typed, when he says one
            value = m.group(3) or ''
            out.append(m.group(1).rstrip() + ' ' + (first if first and not (value and told_day(value, low) and is_day(value)) else value if value and is_day(value) and (told_day(value, low) or value == today() or today() in value) else today()))
            continue
        if not s or s.startswith(('#', '!', '---', '___')) or is_day(s) and (not part or ':' not in s and told_day(s, low + ' today')):
            out.append(line)
            continue
        if s.startswith('|'):
            row = [c.strip() for c in s.strip('|').split('|')]
            if not head or re.fullmatch(r'[\s:|-]+', s):
                head = head or row
                out.append(line)
                continue
            now = [c if not c or c.startswith('=') else (lambda q: q if from_him(q) or q.lower() in days else '')(his_part(c)) for c in row]
            if any(now):
                out.append('| ' + ' | '.join(now) + ' |')
            gone += [c for c, n in zip(row, now) if c and not n]
            continue
        if m and not re.search(r'[.!?]\s', m.group(2)) and len(m.group(2).split()) < 5:
            value = m.group(3) or ''
            value = value if is_day(value) else his_part(value)
            if re.search(r'(?i)\bsign(?:ed|ature)?\b', m.group(2)) and not re.search(r'\bsign', low):  # nobody signs in another one's name
                out.append(m.group(1).rstrip() + ' ____________________')
                continue
            if part and is_day(value) and not told_day(value, low, today_too):  # "we meet again on Thursday" is no 15 January
                named = next((d for d in days if d in value.lower()), None)
                if named:
                    out.append(m.group(1) + named.capitalize())
                else:
                    gone.append(s)
                continue
            where = re.search(r'(?i)\b(?:location|venue|place|where|room)\b', m.group(2))  # "Club meeting room": he named a club and no room
            fine = from_him(value) and not ritual(m.group(2) + ' ') and not (where and any(w[:4] not in his for w in re.findall(r'[^\W\d_]{3,}', value.lower()) if w not in ('the', 'and'))) or (re.match(r'(?i)\W*(?:date|dated)\W*$', m.group(2)) and is_day(value) and not made_up(value, wish + ' ' + today()))
            if fine and value:
                out.append(m.group(1) + value)
            elif not part:
                out.append(m.group(1).rstrip() + ' ____________________')
            else:
                gone.append(s)
            continue
        lead = re.match(r'\s*(?:[-*]|\d+[.)])\s+|\s*', line).group(0)
        keep = [q for p in pieces(line[len(lead):]) for q in [his_part(p)] if re.search(r'\w', q) and from_him(q) or gone.append(p.strip())]
        if keep:
            out.append(lead + ' '.join(keep))
    out, full = tight(out), []
    for k, line in enumerate(out):  # a heading with nothing under it
        if re.match(r'##+ ', line):
            under = next((x for x in out[k + 1:] if x.strip()), None)
            if under is None or re.match(r'##+ ', under):
                continue
        full.append(line)
    return full, gone


def note(before, after):
    """For the line behind a finished paper: what code has taken out must not come back in the summary ("a letter to Mr. Anderson")."""
    names = lambda t: [w for w in re.findall(r"[A-Z][a-z][\w'\u2019-]+", t) if w.lower() not in PLAIN and w.lower() not in MONTHS and not re.match(r'(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day$', w)]
    lost = beside('terms.txt')
    gone = [w for w in dict.fromkeys(names(before)) if w not in after]
    said = f' He never said {", ".join(gone[:6])}, so that was taken out: do not write it in the summary.' if gone else ''
    if lost and beside('record.txt'):
        wish = beside('record.txt').split('\n@')[0]
        his = [w for w in dict.fromkeys(names(wish)) if w in lost and w not in after]
        said = f' It holds only what he told; this was taken out: {short(lost, 160)} Do not write it in the summary.'
        said += f' {" and ".join(his)} stood only in such a line: write in text.md where he told of them (who was there, who decided or does what), then make the file again.' if his else ''
    elif lost:
        said += f' He never said this, so it was taken out: {short(lost, 160)} Say in the summary that he adds his own terms there.'
    blank = re.findall(r'(?m)^\W*([^:|\n_]{2,40}):\W*_{5,}\s*$', after)
    said += f' Left blank for him: {", ".join(dict.fromkeys(blank))}.' if blank else ''
    return said + (' Say in the summary that his name is still to be written at the end, where [your name] stands.' if '[your name]' in after else '')


CODE_HEAD = re.compile(r'(?i)\b(?:hsn|sac|gst ?in|code|(?:account|serial|batch|roll|register|phone|mobile|id|part|model) (?:no|number)|phone|mobile|e-?mail|address)\b')


def cells(lines, said):
    """In a table a gap is an empty cell, and so is a code or a number of somebody that he never said ("HSN 7323")."""
    out, head = [], []
    for k, line in enumerate(lines):
        if not line.lstrip().startswith('|') or re.fullmatch(r'[\s:|-]+', line):
            out.append(line)
            head = head if line.lstrip().startswith('|') else []
            continue
        row = [c.strip() for c in line.strip().strip('|').split('|')]
        if not head:
            head = row
            out.append(line)
            continue
        now = ['' if any(is_gap(m) for m in GAP.finditer(c)) or HOLDER.fullmatch(c) or re.fullmatch(r'(?i)<[a-z ]{2,30}>|n/?a|not (?:given|provided|said)|unknown|x{3,}', c) or (said and j < len(head) and CODE_HEAD.search(head[j]) and made_up(c, said)) else c for j, c in enumerate(row)]
        out.append(line if now == row else '| ' + ' | '.join(now) + ' |')
    return out


def gaps(text, where='it'):
    """What he did not say does not stand in his paper, not as [date of return] and not as John Smith, 123 Main Street. His name is put in when it is known (me.txt); a line that is only
    a gap or an invented name goes; an empty field of a bill becomes a line to write on; a sentence with a gap or an invented day is sent back once, and is left out the second time, so
    that this always comes to an end. said.txt: his own words. Without it (he gave files, the facts may stand there) only the gaps are looked at."""
    me_, said = beside('me.txt'), beside('said.txt')
    seen = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'gaps.txt')
    lines, out, bad, i = cells(text.replace('\r\n', '\n').split('\n'), said), [], [], 0
    bye = next((k for k in range(len(lines) - 1, -1, -1) if BYE.match(lines[k].strip())), None)
    hellos = [k for k, x in enumerate(lines[:bye]) if HELLO.match(x.strip()) and len(x) < 60]
    hello = hellos[-1] if hellos else None  # "Dear Mr. Anderson, St James School" above the subject is no greeting, the last one is
    letter = hello is not None and bye is not None and hello < bye
    names = {w for x in lines for m in re.finditer(r'(?<![.!?] )(?<=[a-z,] )[A-Z][a-z]+', x) for w in [m.group(0)] if made_up('x ' + w, said, True)} if letter and said else set()
    signed = next((x.strip() for x in lines[bye + 1:] if x.strip()), '') if letter else ''
    while i < len(lines):
        block = code_at(lines, i)
        if block:
            out += lines[i:block[1]]
            i = block[1]
            continue
        at, line = i, HIS_NAME.sub(lambda m: me_ or '[your name]', lines[i])
        i += 1
        plain = line.strip()
        own = plain in ('[your name]', me_)
        if letter and at in hellos[:-1]:
            continue
        if letter and said and hello < at < bye:
            line = cut_out(no_reason(line, said), said)
            plain = line.strip()
        if letter and said and at < hello and re.match(r'(?i)\W*sub(ject)?\s*:', plain):
            line = cut_out(line, said)
            plain = line.strip()
        if letter and at < hello and plain == '[your name]':
            continue  # it stands at the end already
        if letter and said and at > bye and plain and any(x.strip() for x in out[-6:] if x.strip() == (me_ or '[your name]')) and not all(w.lower() in said.lower() for w in re.findall(r'\w+', plain)):
            continue  # "Post: Student" under the name
        if letter and not own and plain:
            first = at < hello and not is_day(plain) and not re.match(r'(?i)\W*sub(ject)?\s*:', plain)
            if at == hello and (re.search(r'\[[^\]]+\]', line) or (said and made_up(re.sub(r'(?i)^\W*(dear|respected)', '', plain), said))):
                role = ROLE.search(plain) or ROLE.search(said)
                line = f'{re.match(r"[A-Za-z]*", plain).group(0) or "Dear"} {role.group(1).capitalize() if role else "Sir or Madam"},'
            elif said and first and (his := [c.strip() for c in plain.split(',') if c.strip() and not made_up(c, said) and not STREET.search(c)]) and ',' in plain and made_up(plain, said) and any(w[:5] in said.lower() for c in his for w in re.findall(r'[^\W\d_]{3,}', c.lower())):
                line = ', '.join(his)  # "BCA Second Year, Department of Computer Applications": his half stays
            elif said and (first or at > bye) and (made_up(plain, said) or (first and STREET.search(plain) and plain not in said)):
                if plain == signed or at > bye:
                    if at > bye and any(x.strip() in (me_ or '[your name]', '[your name]') for x in out[-3:]):
                        continue
                    line = me_ or ('[your name]' if at > bye else '')
                    if not line:
                        continue
                else:
                    continue
            plain = line.strip()
            if at == hello or at > bye:
                out.append(line)
                continue
        found = [m for m in GAP.finditer(line) if is_gap(m)]
        field = None if letter or '|' in line else FIELD.match(line)
        if field and (found or (said and not own and (made_up(field.group(2), said) or STREET.search(field.group(2))) and not is_day(field.group(2)))) and field.group(2).strip() != me_:
            out.append(field.group(1) + '____________________')
            continue
        if said and not letter and FIELD.match(line + ' x') and re.fullmatch(r'\W*[\w ]{1,20}:\W*', line):
            out.append(line.rstrip() + ' ____________________')  # "To:" with nothing behind it
            continue
        if found and plain != '[your name]':
            rest = GAP.sub('', line)
            if '|' not in line and (not re.search(r'\w', rest) or re.fullmatch(r'\s*[^:]{1,30}:[\s,.;]*', rest)):
                continue  # "[address of sender]", "Phone: [your number]"
        body = letter and hello < at < bye and said
        if not plain or plain == '[your name]' or not (found or body):
            out.append(line)
            continue
        keep = []
        for piece in pieces(line):
            holes = [m.group(0) for m in GAP.finditer(piece) if is_gap(m)] or (made_up(piece, said, True, names) if body else [])
            if holes:
                bad.append((piece, holes))
            else:
                keep.append(piece)
        out.append(' '.join(keep))
    record = beside('record.txt')
    if bad and not record and not os.path.exists(seen):
        try:
            open(seen, 'w').write('1')
        except OSError:
            pass
        stop(f'Not made: he never said {", ".join(dict.fromkeys(h for _, holes in bad for h in holes))}, and nothing is made up in his name. Write these sentences without it in {where}, then run the same command again: ' + ' / '.join(short(p, 140) for p, _ in bad[:4]))
    if said and not letter:
        out, gone = told(out, *record.split('\n@', 1)) if record else paper(out, said)
        try:
            open(os.path.join(os.path.dirname(seen), 'terms.txt'), 'w', encoding='utf-8').write(' '.join(gone))
        except OSError:
            pass
    return re.sub(r'\n{3,}', '\n\n', '\n'.join(out)).lstrip('\n')


def is_day(line):
    """A line that is only a date, also "Fri Dec 25 2026"; "12345" is none (it passed as a number of an invoice)."""
    words = re.findall(r'[A-Za-z]+|\d+', re.sub(r'(?i)^\W*date\W*', '', line))
    return 1 < len(words) < 6 and any(w.isdigit() for w in words) and all(len(w) < 5 for w in words if w.isdigit()) and all(w.isdigit() or w.lower() in ('st', 'nd', 'rd', 'th') or w.lower() in MONTHS or re.match(r'(?i)(mon|tue|wed|thu|fri|sat|sun)[a-z]*$', w) for w in words)


def one_date(text):
    """Today, however the brain has written it ("Fri Dec 25 2026"), stands there the way he writes a date."""
    d, m, y = today().lower().split()
    def mine(line):
        w = re.findall(r'[a-z]+|\d+', line.lower())
        return is_day(line) and y in w and d.lstrip('0') in [x.lstrip('0') for x in w] and any(x[:3] == m[:3] for x in w)
    return '\n'.join(('Date: ' if re.match(r'(?i)\W*date\W', x) else '') + today() if mine(x) else x for x in text.split('\n'))


def loads(text):
    """JSON with a stray mark behind it, or with the last bracket missing: what is meant is clear, so it is read. Anything else raises as before."""
    import json
    t = text.strip().strip('`').strip()
    t = t[4:].strip() if t.startswith('json') else t
    try:
        return json.loads(t)
    except json.JSONDecodeError as first:
        try:
            data, end = json.JSONDecoder().raw_decode(t)
            if re.fullmatch(r'[\s`}\];.]*', t[end:]) and isinstance(data, (dict, list)):
                return data
        except json.JSONDecodeError:
            for add in ('}', ']', ']}', '}]', '}]}', ']}]}'):
                for cut in (t, re.sub(r'[\]}\s]+$', '', t)):
                    try:
                        return json.loads(cut + add)
                    except json.JSONDecodeError:
                        pass
        raise first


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
