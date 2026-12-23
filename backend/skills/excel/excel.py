"""Excel files. make data.json out.xlsx | read in.xlsx | edit in.xlsx changes.json out.xlsx"""
import json, re, sys
from copy import copy
from openpyxl import Workbook, load_workbook
from openpyxl.chart import BarChart, LineChart, PieChart, Reference
from openpyxl.chart.shapes import GraphicalProperties
from openpyxl.drawing.line import LineProperties
from openpyxl.styles import Alignment, Font, PatternFill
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


def make(src, out):
    data = json.load(open(src, encoding='utf-8-sig'))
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
        if totals:
            ws.cell(last + 1, 1, 'Total').font = Font(bold=True)
            for name in totals:
                k = cols.index(name) + 1
                L = get_column_letter(k)
                ws.cell(last + 1, k, f'=SUM({L}2:{L}{last})').font = Font(bold=True)
        for c in ws[1]:
            c.font, c.fill = Font(bold=True, color='FFFFFF'), PatternFill('solid', fgColor='1F4E78')
            under = ws.cell(2, c.column).value
            if isinstance(under, (int, float)) or str(under).startswith('='):
                c.alignment = Alignment(horizontal='right')
        for k in range(1, len(cols) + 1):
            longest = max((len(str(c.value)) for c in ws[get_column_letter(k)] if c.value is not None and not str(c.value).startswith('=')), default=8)
            ws.column_dimensions[get_column_letter(k)].width = min(60, max(10, longest + 3))
        ws.page_setup.orientation, ws.page_setup.paperSize = 'landscape' if s.get('chart') or len(cols) > 6 else 'portrait', 9
        ws.page_setup.fitToWidth, ws.page_setup.fitToHeight = 1, 0
        ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
        ws.freeze_panes = 'A2'
        ws.auto_filter.ref = f'A1:{get_column_letter(len(cols))}{last}'
        ch = s.get('chart')
        if ch:
            c = {'line': LineChart, 'pie': PieChart}.get(ch.get('type'), BarChart)()
            c.title = ch.get('title') or s.get('name')
            c.title.overlay = False
            for y in [ch['y']] if isinstance(ch['y'], str) else ch['y']:
                k = cols.index(y) + 1
                c.add_data(Reference(ws, min_col=k, min_row=1, max_row=last), titles_from_data=True)
            c.set_categories(Reference(ws, min_col=cols.index(ch['x']) + 1, min_row=2, max_row=last))
            if ch.get('type') != 'pie':  # openpyxl hides the axes in new Excel versions unless told so
                c.x_axis.delete = c.y_axis.delete = False
                c.y_axis.majorGridlines.spPr = GraphicalProperties(ln=LineProperties(solidFill='D9D9D9'))
            if ch.get('type') == 'pie' or not isinstance(ch['y'], str) and len(ch['y']) > 1:
                c.legend.position, c.legend.overlay = 'b', False
            else:
                c.legend = None
            c.width, c.height = 18, 9
            ws.add_chart(c, f'{get_column_letter(len(cols) + 2)}2')
    book.save(out)
    print(f'{out}: ' + ', '.join(f'{w.title} ({w.max_row - 1} rows{", chart" if w._charts else ""})' for w in book))


def read(src):
    for ws in load_workbook(src):
        print(f'## {ws.title}: {ws.max_row} rows, {ws.max_column} columns')
        for row in ws.iter_rows(max_row=200):
            got = [f'{c.coordinate}={c.value}' for c in row if c.value is not None]
            if got:
                print(' | '.join(got))


def edit(src, changes, out):
    if src.lower().endswith('.xlsm'):
        sys.exit('A file with macros is not changed this way.')
    book = load_workbook(src)
    for ch in json.load(open(changes, encoding='utf-8-sig')):
        ws = book[ch['sheet']] if ch.get('sheet') else book.worksheets[0]
        if ch.get('row'):
            add_row(book, ws, ch['row'])
        else:
            old = ws[ch['cell']].value
            ws[ch['cell']] = value(ch['value'])
            print(f'{ws.title}!{ch["cell"]}: {old} -> {ch["value"]}')
    book.save(out)


if __name__ == '__main__':
    jobs = {'make': (make, 2), 'read': (read, 1), 'edit': (edit, 3)}
    if len(sys.argv) < 3 or sys.argv[1] not in jobs or len(sys.argv) - 2 != jobs[sys.argv[1]][1]:
        sys.exit(__doc__)
    jobs[sys.argv[1]][0](*sys.argv[2:])
