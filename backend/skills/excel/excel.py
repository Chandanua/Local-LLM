"""Excel files. make data.json out.xlsx | read in.xlsx | edit in.xlsx changes.json out.xlsx"""
import json, re, sys
from openpyxl import Workbook, load_workbook
from openpyxl.chart import BarChart, LineChart, PieChart, Reference
from openpyxl.chart.shapes import GraphicalProperties
from openpyxl.drawing.line import LineProperties
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.properties import PageSetupProperties


def value(v):
    """Numbers written as text become numbers ("1,200", "45%"), so that sums work."""
    if not isinstance(v, str) or v.startswith('='):
        return v
    t = v.strip().replace(',', '')
    if re.fullmatch(r'-?(0|[1-9]\d*)(\.\d+)?', t):
        return float(t) if '.' in t else int(t)
    if re.fullmatch(r'-?\d+(\.\d+)?%', t):
        return float(t[:-1]) / 100
    return v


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
            ws.append([value(v) for v in ch['row']])
            print(f'{ws.title}: new row {ws.max_row}')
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
