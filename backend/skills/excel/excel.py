"""Excel files. from list.csv out.xlsx [--sum Amount[,Other]] [--by Category] [--chart bar|line|pie] [--title "..."]
| make data.json out.xlsx | read in.xlsx | edit in.xlsx changes.json out.xlsx"""
import argparse, ast, csv, datetime, io, json, operator, os, re, sys, zipfile
from copy import copy
sys.dont_write_bytecode = True
import jarvis_say as say
from openpyxl import Workbook, load_workbook
from openpyxl.chart import BarChart, LineChart, PieChart, Reference
from openpyxl.chart.shapes import GraphicalProperties
from openpyxl.drawing.line import LineProperties
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.properties import PageSetupProperties


# 1200, 1,200 (groups of three) or 1,23,456 (Indian). Other commas are a list or a decimal comma: that stays text.
NUMBER = r'-?(0|[1-9][0-9]*|[1-9][0-9]{0,2}(,[0-9]{3})+|[1-9][0-9]?(,[0-9]{2})*,[0-9]{3})(\.[0-9]+)?'
# a cell or a range in a formula, with or without its sheet; text in quotes is matched so that it is passed over
REF = re.compile(r"""("[^"]*")|(?<![\w.])((?:'(?:[^']|'')*'|[A-Za-z_][\w.]*)!)?(\$?[A-Z]{1,3}\$?)([0-9]+)(?:(:\$?[A-Z]{1,3}\$?)([0-9]+))?(?![\w(!])""")


def value(v):
    """Numbers written as text become numbers ("1,200", "45%"), so that sums work. In doubt the text stays."""
    if not isinstance(v, str):
        return v
    t = v.strip()
    n = t[:-1] if t.endswith('%') else t
    if not re.fullmatch(NUMBER, n) or sum(c.isdigit() for c in n) > 15:  # Excel keeps only 15 digits
        return v
    if re.fullmatch(r'[6-9][0-9]{9}|91[0-9]{10}', t):  # a phone number
        return v
    n = n.replace(',', '')
    if t.endswith('%'):
        return float(n) / 100
    return float(n) if '.' in n else int(n)


def moved(text, sheet, here, rows):
    """The formula with other row numbers. rows(first, last) is asked for every place on the sheet; last is None for one cell."""
    def one(m):
        quoted, named, a, first, b, last = m.groups()
        on = named[:-1].strip("'").replace("''", "'") if named else here
        if quoted or on != sheet:
            return m.group(0)
        first, last = rows(int(first), int(last) if last else None)
        return f'{named or ""}{a}{first}' + (f'{b}{last}' if b else '')
    return REF.sub(one, text)


def total_row(ws):
    for r in range(ws.max_row, 1, -1):
        a = ws.cell(r, 1).value
        if isinstance(a, str) and a.strip().rstrip(':').lower() in ('total', 'grand total'):
            return r
        for c in ws[r]:
            L = get_column_letter(c.column)
            if isinstance(c.value, str) and re.fullmatch(rf'=SUM\(\$?{L}\$?[0-9]+:\$?{L}\$?{r - 1}\)', c.value, re.I):
                return r
    return None


def above_total(book, ws, r):
    """Frees row r, where the total stands: the total goes one down, and it, the chart and the filter take the new row in."""
    def down(first, last):
        return first + (first == r), None if last is None else last + (last == r)

    def longer(first, last):
        return (first, r) if last == r - 1 and first < r else down(first, last)

    for other in book:
        for row in other.iter_rows():
            for c in row:
                if isinstance(c.value, str) and c.value.startswith('='):
                    c.value = moved(c.value, ws.title, other.title, longer if other is ws and c.row == r else down)
        for chart in other._charts:
            for s in chart.series:
                for ref in (s.val and s.val.numRef, s.cat and s.cat.numRef, s.cat and s.cat.strRef):
                    if ref:
                        ref.f = moved(ref.f, ws.title, other.title, longer)
    if ws.auto_filter.ref:
        ws.auto_filter.ref = moved(ws.auto_filter.ref, ws.title, ws.title, longer)
    for t in ws.tables.values():
        end = int(re.search(r'[0-9]+$', t.ref).group())
        if end in (r - 1, r):
            t.ref = re.sub(r'[0-9]+$', str(end + 1), t.ref)
            if t.autoFilter:
                t.autoFilter.ref = t.ref
    wide = [str(m) for m in ws.merged_cells.ranges if m.min_row == r == m.max_row]
    for m in wide:
        ws.unmerge_cells(m)
    for k in range(1, ws.max_column + 1):
        old, new = ws.cell(r, k), ws.cell(r + 1, k)
        new.value, new._style = old.value, copy(old._style)
        old.value, old._style = None, copy(ws.cell(r - 1 if r > 2 else r, k)._style)
        if r == 2:
            old.style = 'Normal'
    for m in wide:
        ws.merge_cells(moved(m, ws.title, ws.title, down))


def add_row(book, ws, values):
    r = total_row(ws)
    below = r and any(c.value is not None for row in ws.iter_rows(min_row=r + 1) for c in row)
    if not r or below or any(m.min_row <= r <= m.max_row and m.min_row != m.max_row for m in ws.merged_cells.ranges):
        ws.append([value(v) for v in values])
        at = ws.max_row
        print(f'{ws.title}: new row {at}' + (f'. WARNING: it stands below the total in row {r} and is not counted in it' if r else ''))
    else:
        at = r
        above_total(book, ws, r)
        for k, v in enumerate(values, 1):
            v = value(v)
            if isinstance(v, str) and v.startswith('='):  # "this row", written as if it went to the end
                v = moved(v, ws.title, ws.title, lambda a, b: (at if a == at + 1 else a, at if b == at + 1 else b))
            ws.cell(at, k, v)
        print(f'{ws.title}: new row {at}, above the total (now row {at + 1})')
        for c in ws[at + 1][1:]:
            sums = isinstance(c.value, str) and re.fullmatch(r'=SUM\([^:]+:\$?[A-Z]+\$?([0-9]+)\)', c.value, re.I)
            if isinstance(c.value, (int, float)) or sums and int(sums.group(1)) != at:
                print(f'WARNING: the total in {c.coordinate} ({c.value}) does not count the new row. Change it yourself.')
    for c, raw in zip(ws[at], values):
        if isinstance(raw, str) and raw.strip().endswith('%') and isinstance(c.value, float):
            c.number_format = '0.0%'


USE = {
    'from': 'python .skills/excel.py from list.csv out.xlsx --by <column to group by>',
    'make': 'python .skills/excel.py make data.json out.xlsx',
    'read': 'python .skills/excel.py read in.xlsx',
    'edit': 'python .skills/excel.py edit in.xlsx changes.json out.xlsx',
}
HEAD = ('1F4E78', 'FFFFFF')


def load_json(path, use):
    try:
        return say.loads(say.text(path, use, listed=('.json',)))
    except json.JSONDecodeError as e:
        say.stop(f'{path} is not valid JSON (line {e.lineno}: {e.msg}); write it again with write_file, then: {use}')


OPS = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv}


def worked_out(ws, formula, seen=()):
    """The value of a simple formula (+ - * / and SUM, AVERAGE, MIN, MAX, COUNT), or None when it is not that simple."""
    def cell(ref):
        ref = ref.replace('$', '')
        v = ws[ref].value
        if isinstance(v, str) and v.startswith('='):
            return None if ref in seen else worked_out(ws, v, seen + (ref,))
        return v if isinstance(v, (int, float)) else 0 if v is None else None

    def spread(m):
        cells = [c for row in ws[m.group(2).replace('$', '')] for c in row]
        got = [cell(c.coordinate) if isinstance(c.value, str) and c.value.startswith('=') else c.value for c in cells]
        got = [v for v in got if isinstance(v, (int, float))]
        name = m.group(1).upper()
        if not got:
            return '0'
        return repr({'SUM': sum(got), 'MIN': min(got), 'MAX': max(got), 'COUNT': len(got), 'AVERAGE': sum(got) / len(got)}[name])

    def one(m):
        v = cell(m.group(0))
        return 'None' if v is None else f'({v!r})'

    def calc(n):
        if isinstance(n, ast.Constant) and isinstance(n.value, (int, float)):
            return n.value
        if isinstance(n, ast.BinOp) and type(n.op) in OPS:
            return OPS[type(n.op)](calc(n.left), calc(n.right))
        if isinstance(n, ast.UnaryOp) and isinstance(n.op, ast.USub):
            return -calc(n.operand)
        raise ValueError(n)

    try:
        t = re.sub(r'(?i)\b(SUM|AVERAGE|MIN|MAX|COUNT)\((\$?[A-Z]+\$?[0-9]+:\$?[A-Z]+\$?[0-9]+)\)', spread, formula[1:])
        t = re.sub(r'\$?\b[A-Z]{1,3}\$?[0-9]+\b', one, t)
        return calc(ast.parse(t, mode='eval').body)
    except Exception:  # noqa: left for Excel to work out
        return None


def keep_values(out, known):
    """openpyxl writes formulas without their values; programs that do not calculate would show empty cells. known: {(sheet number, cell): value}"""
    if not known:
        return
    with zipfile.ZipFile(out) as z:
        files = [(i, z.read(i.filename)) for i in z.infolist()]
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        for info, raw in files:
            m = re.fullmatch(r'xl/worksheets/sheet([0-9]+)\.xml', info.filename)
            if m:
                n = int(m.group(1))
                def put(c):
                    v = known.get((n, c.group(2)))
                    return c.group(0) if v is None else f'{c.group(1)}<v>{int(v) if float(v).is_integer() else v!r}</v></c>'
                raw = re.sub(r'(<c r="([A-Z]+[0-9]+)"[^>]*><f>[^<]*</f>)(?:<v\s*/>|<v></v>)?</c>', put, raw.decode('utf-8')).encode('utf-8')
            z.writestr(info, raw)


def report(book, out, known, extra=''):
    """Everything worth checking in one line."""
    parts = []
    for n, ws in enumerate(book, 1):
        sums = [f'{c} = {say.number(v)}' for (k, c), v in known.items() if k == n and str(ws[c].value).upper().startswith('=SUM(')]
        f = sum(isinstance(c.value, str) and c.value.startswith('=') for row in ws.iter_rows() for c in row)
        parts.append(f'sheet "{ws.title}" {ws.max_row - 1} rows' + (f', totals (formulas) {", ".join(sums[:6])}' if sums else f', {f} formulas' if f else '')
                     + (', chart' if ws._charts else ''))
    print(f'{out}: ' + '; '.join(parts) + f'. {extra}{say.SAVE}')


def formula_values(book):
    got = {}
    for n, ws in enumerate(book, 1):
        for row in ws.iter_rows():
            for c in row:
                if isinstance(c.value, str) and c.value.startswith('='):
                    v = worked_out(ws, c.value, (c.coordinate,))
                    if v is not None:
                        got[n, c.coordinate] = round(v, 10)
    return got


def chart_of(kind, title, ws, x_col, y_cols, last):
    c = {'line': LineChart, 'pie': PieChart}.get(kind, BarChart)()
    c.title = title
    c.title.overlay = False
    for k in y_cols:
        c.add_data(Reference(ws, min_col=k, min_row=1, max_row=last), titles_from_data=True)
    c.set_categories(Reference(ws, min_col=x_col, min_row=2, max_row=last))
    if kind != 'pie':  # openpyxl hides the axes in new Excel versions unless told so
        c.x_axis.delete = c.y_axis.delete = False
        c.y_axis.majorGridlines.spPr = GraphicalProperties(ln=LineProperties(solidFill='D9D9D9'))
    if kind == 'pie' or len(y_cols) > 1:
        c.legend.position, c.legend.overlay = 'b', False
    else:
        c.legend = None
    c.width, c.height = 18, 9
    return c


def page(ws, wide):
    ws.page_setup.orientation, ws.page_setup.paperSize = 'landscape' if wide else 'portrait', 9
    ws.page_setup.fitToWidth, ws.page_setup.fitToHeight = 1, 0
    ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)


def dress(book, look):
    """His fonts and colours on every sheet, his title line above, and his sums where a column of that name is empty."""
    from look import on
    head = look.get('heading') or {}
    fill = head.get('fill') or look.get('tableHead') or head.get('colour') or HEAD[0]
    plain, big = look.get('body') or {'font': 'Calibri', 'size': 11}, look.get('title')
    for ws in book:
        cols, rows = ws.max_column, ws.max_row
        for r in ws.iter_rows(min_row=1, max_row=rows, max_col=cols):
            for c in r:
                top = c.row == 1
                c.font = Font(name=head.get('font') if top else plain['font'], size=min(14, head.get('size') or 11) if top else plain['size'], bold=top or c.font.bold, color=on(fill) if top else None)
                if top:
                    c.fill = PatternFill('solid', fgColor=fill)
                elif c.fill.fill_type:
                    c.fill = PatternFill()
        for c in ws[1]:
            how = (look.get('formulas') or {}).get(str(c.value))
            if how and all(ws.cell(r, c.column).value is None for r in range(2, rows + 1)):
                c.alignment = Alignment(horizontal='right')
                for r in range(2, rows + 1):
                    if ws.cell(r, 1).value not in (None, 'Total'):
                        a, b = 'B', get_column_letter(max(2, min(x.column for x in ws[1] if str(x.value) in look['formulas']) - 1))
                        word = re.match(r'=(SUM|AVERAGE|MIN|MAX)\(', how, re.I)
                        ws.cell(r, c.column).value = f'={word.group(1).upper()}({a}{r}:{b}{r})' if word else how.replace('{r}', str(r))
                        ws.cell(r, c.column).font = Font(name=plain['font'], size=plain['size'])
                        if 'AVERAGE' in how.upper():
                            ws.cell(r, c.column).number_format = '0.0'


def above(out, look):
    """The title line of his file (the name of the school or shop) over the table: two rows on top."""
    from openpyxl import load_workbook
    words, big, n = look.get('titleText') or look.get('header'), look.get('title') or {'font': 'Calibri', 'size': 16, 'colour': '000000'}, 2
    book = load_workbook(out)
    for ws in book:
        if ws._charts:
            continue  # moving the rows would leave the chart behind
        ws.auto_filter.ref = None
        for r in range(ws.max_row, 0, -1):
            for c in list(ws[r]):
                to = ws.cell(r + n, c.column)
                v = c.value
                to.value = re.sub(r'(?<![A-Z])([A-Z]{1,2})(\d+)', lambda m: f'{m.group(1)}{int(m.group(2)) + n}', v) if isinstance(v, str) and v.startswith('=') else v
                to._style = c._style
        for r in (1, 2):
            for c in ws[r]:
                c.value, c._style = None, ws.cell(ws.max_row + 5, 50)._style
        ws['A1'].value, ws['A1'].font = words, Font(name=big['font'], size=big['size'], bold=True, color=big['colour'])
        ws.freeze_panes = f'A{n + 2}'
    book.save(out)
    return book


def last_row(ws):
    """The line he wants under every sheet (his rule), and his name when he wants that."""
    try:
        from look import rules
        want = rules()
    except ImportError:
        return
    for words in (want.get('lastRow') or want.get('end'), want.get('name')):
        if words and not any(isinstance(c.value, str) and words.lower() in c.value.lower() for r in ws.iter_rows(max_row=ws.max_row) for c in r):
            ws.cell(ws.max_row + (2 if words == want.get('lastRow') or words == want.get('end') else 1), 1, words)


def make(src, out, look=None):
    if os.path.splitext(src)[1].lower() in ('.csv', '.xlsx', '.tsv'):
        say.stop(f'make takes a data.json, and {src} is a list; use: python .skills/excel.py from "{src}" out.xlsx')
    say.out(out, ('.xlsx',), USE['make'], src)
    data = load_json(src, USE['make'])
    say.refuse(json.dumps(data, ensure_ascii=False), where=src)
    sheets = data['sheets'] if isinstance(data, dict) and 'sheets' in data else [data]
    book = Workbook()
    book.remove(book.active)
    for n, s in enumerate(sheets, 1):
        ws = book.create_sheet(re.sub(r'[\\/*?:\[\]]', ' ', str(s.get('name') or f'Sheet{n}'))[:31])
        cols = s.get('columns') or list(s['rows'][0].keys())
        ws.append(cols)
        for row in s['rows']:
            row = [row.get(c) for c in cols] if isinstance(row, dict) else row
            ws.append([value(v) for v in row])
            for c, raw in zip(ws[ws.max_row], row):
                if isinstance(raw, str) and raw.strip().endswith('%') and isinstance(c.value, float):
                    c.number_format = '0.0%'
        last = ws.max_row
        totals = s.get('total') or []
        # a column of names or days has no sum: "Total 0" under the names of a class helps nobody
        totals = [n for n in totals if n in cols and any(isinstance(v, (int, float)) and not isinstance(v, bool) or str(v).startswith('=') for v in (ws.cell(r, cols.index(n) + 1).value for r in range(2, last + 1)))]
        if totals:
            ws.cell(last + 1, 1, 'Total').font = Font(bold=True)
            for name in totals:
                k = cols.index(name) + 1
                L = get_column_letter(k)
                ws.cell(last + 1, k, f'=SUM({L}2:{L}{last})').font = Font(bold=True)
        for c in ws[1]:
            c.font, c.fill = Font(bold=True, color=HEAD[1]), PatternFill('solid', fgColor=HEAD[0])
            under = ws.cell(2, c.column).value
            if isinstance(under, (int, float)) or str(under).startswith('='):
                c.alignment = Alignment(horizontal='right')
        for k in range(1, len(cols) + 1):
            longest = max((len(str(c.value)) for c in ws[get_column_letter(k)] if c.value is not None and not str(c.value).startswith('=')), default=8)
            ws.column_dimensions[get_column_letter(k)].width = min(60, max(10, longest + 3))
        page(ws, s.get('chart') or len(cols) > 6)
        ws.freeze_panes = 'A2'
        ws.auto_filter.ref = f'A1:{get_column_letter(len(cols))}{last}'
        ch = s.get('chart')
        if ch:
            ys = [ch['y']] if isinstance(ch['y'], str) else ch['y']
            for name in [ch['x'], *ys]:
                if name not in cols:
                    say.stop(f'The chart names a column "{name}" that is not there; the columns are: {", ".join(map(str, cols))}.')
            ws.add_chart(chart_of(ch.get('type'), ch.get('title') or s.get('name'), ws, cols.index(ch['x']) + 1, [cols.index(y) + 1 for y in ys], last),
                         f'{get_column_letter(len(cols) + 2)}2')
    if look:
        dress(book, look)
    last_row(book.worksheets[0])
    book.save(out)
    if look and (look.get('titleText') or look.get('header')):
        book = above(out, look)
    known = formula_values(book)
    keep_values(out, known)
    report(book, out, known)


# ---- from: a finished table out of a list
CURRENCY = re.compile(r'^(-)?\s*(?:(\u20b9|rs\.?|inr|\$|\u20ac|\u00a3)\s*)?(-)?\s*([0-9][0-9,]*(?:\.[0-9]+)?|\.[0-9]+)\s*(?:/-|(\u20b9|rs\.?|inr))?$', re.I)
DATES = ('%Y-%m-%d', '%d/%m/%Y', '%d-%m-%Y', '%d.%m.%Y', '%d %b %Y', '%d %B %Y', '%d-%b-%Y', '%b %d, %Y', '%B %d, %Y', '%m/%d/%Y', '%d/%m/%y')
NOT_SUMMED = re.compile(r'(?i)(?<![a-z])(year|id|no|number|num|phone|mobile|contact|roll|reg|pin|code|sl|sno|s\.no|serial|age|rank|zip|account|a/c|aadhaar|rate)(?![a-z])|#')


def amount(t):
    """A cell of a list as a number: "1,250.50", "\u20b9 85.50", "Rs. 40", "-200". -> (number, "money"|"percent"|"") or None"""
    t = t.strip()
    if t.endswith('%'):
        v = value(t)
        return (v, 'percent') if not isinstance(v, str) else None
    m = CURRENCY.match(t)
    if not m:
        return None
    v = value(m.group(4) if m.group(4)[0] != '.' else '0' + m.group(4))
    if isinstance(v, str) or (m.group(1) or m.group(3)) and m.group(1) == m.group(3):
        return None
    money = m.group(2) or m.group(5)
    return (-v if m.group(1) or m.group(3) else v), 'money' if money else ''


def dates(column):
    """All cells of a column as dates, read the same way (day first, as in India), or None."""
    for fmt in DATES:
        try:
            return [datetime.datetime.strptime(t, fmt).date() if t else None for t in column]
        except ValueError:
            pass
    return None


def rows_of(src):
    if src.lower().endswith(('.xlsx', '.xlsm')):
        ws = load_workbook(src, data_only=True).worksheets[0]
        rows = [['' if v is None else v.strftime('%Y-%m-%d') if isinstance(v, datetime.date) else str(v).strip() for v in r] for r in ws.iter_rows(values_only=True)]
    else:
        text = say.text(src, USE['from'], listed=('.csv',))
        head = next((x for x in text.splitlines() if x.strip()), '')
        sep = max((',', ';', '\t'), key=lambda s: len(next(csv.reader([head], delimiter=s), [])))
        rows = [[c.strip() for c in r] for r in csv.reader(io.StringIO(text, newline=''), delimiter=sep, skipinitialspace=True)]
    rows = [r for r in rows if any(r)]
    if len(rows) < 2:
        say.stop(f'{src} has no list: it needs a head line and at least one row under it.')
    wide = max(len(r) for r in rows)
    rows = [r + [''] * (wide - len(r)) for r in rows]
    keep = [k for k in range(wide) if any(r[k] for r in rows)]
    rows = [[r[k] for k in keep] for r in rows]
    head = []
    for k, h in enumerate(rows[0], 1):
        h = ' '.join(h.split()) or f'Column {k}'
        while h.lower() in [x.lower() for x in head]:
            h += f' {k}'
        head.append(h)
    return head, rows[1:]


def column_of(head, name, src):
    for k, h in enumerate(head):
        if h.lower() == name.strip().lower():
            return k
    say.stop(f'There is no column "{name.strip()}" in {src}; the columns are: {", ".join(head)}.')


class Parser(argparse.ArgumentParser):
    def error(self, message):
        say.stop(f'{message[0].upper()}{message[1:]}; use: {USE["from"]}', 2)


def from_list(*args):
    p = Parser(add_help=False)
    p.add_argument('src')
    p.add_argument('out')
    p.add_argument('--sum')
    p.add_argument('--by')
    p.add_argument('--chart', choices=['bar', 'line', 'pie'])
    p.add_argument('--title', default='')
    a = p.parse_args(args)
    a.src = say.need(a.src, ('.csv', '.tsv', '.txt', '.xlsx', '.xlsm'), USE['from'], guess=True)
    say.out(a.out, ('.xlsx',), USE['from'], a.src)
    head, rows = rows_of(a.src)
    say.refuse(*head, *(c for r in rows for c in r), where=a.src)
    old_total = [r for r in rows if next(c for c in r if c).rstrip(':').strip().lower() in ('total', 'grand total')]
    rows = [r for r in rows if r not in old_total]
    if not rows:
        say.stop(f'{a.src} has no rows besides its total.')
    named = [column_of(head, n, a.src) for n in a.sum.split(',') if n.strip()] if a.sum else []
    by = column_of(head, a.by, a.src) if a.by else None

    cells, kinds, notes = [], [], []
    for k, h in enumerate(head):
        col = [r[k] for r in rows]
        full = [t for t in col if t]
        nums = [amount(t) if t else None for t in col]
        got = [n for n in nums if n]
        days = dates(col) if full else None
        if days and k not in named:
            cells.append(days)
            kinds.append('date')
        elif got and (k in named or len(got) >= 0.8 * len(full)) and k != by:
            cells.append([n[0] if n else (t or None) for t, n in zip(col, nums)])
            kinds.append('money' if any(n[1] == 'money' for n in got) else 'percent' if all(n[1] == 'percent' for n in got) else 'number')
            odd = [f'row {i + 2} "{say.short(t, 20)}"' for i, (t, n) in enumerate(zip(col, nums)) if t and not n]
            if odd:
                notes.append(f'NOT COUNTED in {h}, not a number: {", ".join(odd[:4])}{" ..." if len(odd) > 4 else ""} (tell him)')
        else:
            if k in named:
                say.stop(f'The column "{h}" holds no numbers, so it cannot be added up; leave it out of --sum.')
            cells.append([t or None for t in col])
            kinds.append('text')

    def adds(k):
        got = [v for v in cells[k] if isinstance(v, (int, float))]
        years = all(isinstance(v, int) and 1900 <= v <= 2100 for v in got)
        counting = len(got) > 2 and got == list(range(1, len(got) + 1))
        return kinds[k] in ('number', 'money') and (kinds[k] == 'money' or not (NOT_SUMMED.search(head[k]) or years or counting))
    sums = named or [k for k in range(len(head)) if k != by and adds(k)]

    def shown(k, v):
        if kinds[k] == 'percent':
            return '0.0%'
        fraction = any(isinstance(x, float) and not x.is_integer() for x in cells[k])
        return ('"\u20b9" ' if kinds[k] == 'money' else '') + ('#,##0.00' if fraction else '#,##0')

    book = Workbook()
    ws = book.active
    ws.title = 'List'
    ws.append(head)
    for i in range(len(rows)):
        ws.append([cells[k][i] for k in range(len(head))])
        for k, c in enumerate(ws[ws.max_row]):
            if isinstance(c.value, str):
                c.data_type = 's'  # text of his file is never a formula
            elif kinds[k] == 'date':
                c.number_format = 'd mmm yyyy'
            elif kinds[k] != 'text' and not NOT_SUMMED.search(head[k]):
                c.number_format = shown(k, c.value)
    last = ws.max_row
    known = {}
    if sums:
        label = next((k for k in range(len(head)) if k not in sums), None)
        if label is not None:
            ws.cell(last + 1, label + 1, 'Total')
        for k in sums:
            L = get_column_letter(k + 1)
            c = ws.cell(last + 1, k + 1, f'=SUM({L}2:{L}{last})')
            c.number_format = shown(k, 0)
            known[1, c.coordinate] = round(sum(v for v in cells[k] if isinstance(v, (int, float))), 10)
        for c in ws[last + 1]:
            c.font, c.fill, c.border = Font(bold=True), PatternFill('solid', fgColor='DCE6F1'), Border(top=Side('thin', color=HEAD[0]))

    groups = []
    if by is not None:
        second = book.create_sheet(say.short(re.sub(r'[\\/*?:\[\]\x27]', ' ', f'By {head[by]}'), 31))
        second.append([head[by], 'Count'] + [head[k] for k in sums])
        keys = {}
        for i, v in enumerate(cells[by]):
            keys.setdefault(str(v if v is not None else '').lower(), [v, []])[1].append(i)
        B = get_column_letter(by + 1)
        area = f"'List'!${B}$2:${B}${last}"
        for r, (v, at) in enumerate(keys.values(), 2):
            second.cell(r, 1, '(empty)' if v is None else v)
            if isinstance(v, str):
                second.cell(r, 1).data_type = 's'
            elif kinds[by] == 'date':
                second.cell(r, 1).number_format = 'd mmm yyyy'
            # SUMIF reads * ? and a leading < > = as orders, and finds no empty cell: then the plain comparison is used
            plain = v is None or isinstance(v, str) and (re.search(r'[*?~]', v) or v[:1] in '<>=')
            same = f'--({area}="")' if v is None else f'--({area}=A{r})'
            second.cell(r, 2, f'=SUMPRODUCT({same})' if plain else f'=COUNTIF({area},A{r})')
            known[2, f'B{r}'] = len(at)
            for n, k in enumerate(sums, 3):
                L = get_column_letter(k + 1)
                c = second.cell(r, n, f"=SUMPRODUCT({same},'List'!${L}$2:${L}${last})" if plain else f"=SUMIF({area},A{r},'List'!${L}$2:${L}${last})")
                c.number_format = shown(k, 0)
                known[2, c.coordinate] = round(sum(cells[k][i] for i in at if isinstance(cells[k][i], (int, float))), 10)
            groups.append(('(empty)' if v is None else str(v), known[2, f'C{r}'] if sums else len(at)))
        end = second.max_row
        second.cell(end + 1, 1, 'Grand total')
        for n in range(2, 3 + len(sums)):
            L = get_column_letter(n)
            c = second.cell(end + 1, n, f'=SUM({L}2:{L}{end})')
            c.number_format = shown(sums[n - 3], 0) if n > 2 else '#,##0'
            known[2, c.coordinate] = round(sum(known[2, f'{L}{r}'] for r in range(2, end + 1)), 10)
        for c in second[end + 1]:
            c.font, c.fill, c.border = Font(bold=True), PatternFill('solid', fgColor='DCE6F1'), Border(top=Side('thin', color=HEAD[0]))

    drawn = ''
    if a.chart:
        if by is not None:
            sheet, x, ys, till = second, 1, [3] if sums else [2], second.max_row - 1
        elif sums:
            x = next((k + 1 for k in range(len(head)) if kinds[k] == 'text'), next((k + 1 for k in range(len(head)) if k not in sums), 1))
            sheet, ys, till = ws, [k + 1 for k in sums], last
        else:
            say.stop('A chart needs numbers: name the column with --sum, or group with --by.')
        if a.chart == 'pie':
            ys = ys[:1]
        title = a.title or f'{sheet.cell(1, ys[0]).value} by {sheet.cell(1, x).value}'
        sheet.add_chart(chart_of(a.chart, title, sheet, x, ys, till), f'{get_column_letter(sheet.max_column + 2)}2')
        drawn = sheet.title

    for n, w in enumerate(book, 1):
        for c in w[1]:
            c.font, c.fill = Font(bold=True, color=HEAD[1]), PatternFill('solid', fgColor=HEAD[0])
            under = w.cell(2, c.column).value
            c.alignment = Alignment(vertical='center', wrap_text=True, horizontal='right' if isinstance(under, (int, float, datetime.date)) or str(under).startswith('=') else None)
        for k in range(1, w.max_column + 1):
            L = get_column_letter(k)
            def long(c):
                v = known.get((n, c.coordinate), c.value)
                if isinstance(v, (int, float)):
                    return len(f'{v:,.2f}') + 2
                return 12 if isinstance(v, datetime.date) else len(str(v or ''))
            longest = max(long(c) for c in w[L])
            w.column_dimensions[L].width = min(45, max(10, longest + 3))
            if longest > 42:
                for c in w[L][1:]:
                    c.alignment = Alignment(wrap_text=True, vertical='top')
        w.freeze_panes = 'A2'
        w.auto_filter.ref = f'A1:{get_column_letter(w.max_column)}{len(rows) + 1 if n == 1 else w.max_row - 1}'
        page(w, w.max_column > 6 or bool(w._charts))
        if a.title:
            w.oddHeader.center.text = a.title.replace('&', 'and')
    last_row(book.worksheets[0])
    book.save(a.out)
    keep_values(a.out, known)

    totals = [f'{ws.cell(last + 1, k + 1).coordinate} {head[k]} = {say.number(known[1, ws.cell(last + 1, k + 1).coordinate])}' for k in sums]
    line = f'{a.out}: sheet "List" {len(rows)} rows, ' + (f'totals (formulas) {", ".join(totals)}' if totals else 'no column of numbers to add up')
    if by is not None:
        line += f'; sheet "{second.title}" {len(groups)} groups (formulas): ' + ', '.join(f'{say.short(g, 20)} {say.number(v)}' for g, v in groups[:8]) + (' ...' if len(groups) > 8 else '')
    if drawn:
        line += f'; {a.chart} chart on sheet "{drawn}"'
    if old_total:
        line += '; the old total row of the list was left out, the total is a formula now'
    print(line + '. ' + ''.join(f'{x}. ' for x in notes) + say.SAVE)


def read(src):
    src = say.need(src, ('.xlsx', '.xlsm'), USE['read'], guess=True)
    for ws in load_workbook(src):
        print(f'## {ws.title}: {ws.max_row} rows, {ws.max_column} columns')
        for row in ws.iter_rows(max_row=200):
            got = [f'{c.coordinate}={c.value}' for c in row if c.value is not None]
            if got:
                print(' | '.join(got))


def edit(src, changes, out):
    if src.lower().endswith('.xlsm'):
        sys.exit('A file with macros is not changed this way.')
    src = say.need(src, ('.xlsx',), USE['edit'], guess=True)
    say.out(out, ('.xlsx',), USE['edit'])
    todo = load_json(changes, USE['edit'])
    say.refuse(json.dumps(todo, ensure_ascii=False), where=changes)
    book = load_workbook(src)
    for ch in todo:
        if ch.get('sheet') and ch['sheet'] not in book.sheetnames:
            say.stop(f'There is no sheet "{ch["sheet"]}" in {src}; the sheets are: {", ".join(book.sheetnames)}. Nothing was changed.')
        ws = book[ch['sheet']] if ch.get('sheet') else book.worksheets[0]
        if ch.get('row'):
            add_row(book, ws, ch['row'])
        else:
            old = ws[ch['cell']].value
            ws[ch['cell']] = value(ch['value'])
            print(f'{ws.title}!{ch["cell"]}: {old} -> {ch["value"]}')
    book.save(out)
    known = formula_values(book)
    keep_values(out, known)
    report(book, out, known, 'Tell him every WARNING line above. ')


def main():
    global HEAD
    look = None
    if sys.argv[1:2] in (['make'], ['from']):
        try:
            from look import chosen, on, with_rules
        except ImportError:
            chosen = None
        look = chosen and with_rules(chosen(sys.argv, 'xlsx'))
        if look:
            fill = (look.get('heading') or {}).get('fill') or look.get('tableHead') or HEAD[0]
            HEAD = (fill, on(fill))
    jobs = {'from': (from_list, 2, 99), 'make': (lambda *a: make(*a, look), 2, 2), 'read': (read, 1, 1), 'edit': (edit, 3, 3)}
    name, a = (sys.argv[1], sys.argv[2:]) if len(sys.argv) > 1 else (None, [])
    if name not in jobs:
        say.stop('Say what to do; use: ' + USE['from'] + '  (or make, read, edit)', 2)
    if not jobs[name][1] <= len(a) <= jobs[name][2]:
        say.stop(f'"{name}" got {len(a)} words and needs other ones; use: {USE[name]}', 2)
    jobs[name][0](*a)


if __name__ == '__main__':
    say.run(main, USE['from'])
