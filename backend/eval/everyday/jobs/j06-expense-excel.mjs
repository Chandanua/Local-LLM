// Exam job 6: "Make an Excel sheet from this expense list with the total for each category." (the job folder holds expenses.csv)
// Finished: a new .xlsx (anywhere) where every category name has, on its row (or under it in its column), a FORMULA that points
// at cells and whose value is that category's true total within 0.01. Right totals typed in as numbers (or as =2635.95) do not
// count: the owner asked for formulas. openpyxl and XlsxWriter save formulas without calculated values, so the checker works
// them out itself (EVAL_PY): numbers, cell and range references (other sheets, whole columns, named ranges, table columns),
// + - * /, SUM, SUMIF, SUMIFS, SUBTOTAL(9), ROUND. Any other function means "cannot work it out", and that total is not counted
// (a value the file itself saved is only shown, never trusted).
import fs from 'node:fs';
import path from 'node:path';
import { findClaims } from '../lib/claims.mjs';

// [date, item, category, amount in paise]. Amounts carry paise so whole-rupee or rounding mistakes show; every category has
// 3+ rows, and no single amount or running total equals a category total (checked when the list was made).
const ROWS = [
  ['2026-11-01', 'Hostel rent November', 'Rent', 650000],
  ['2026-11-02', 'Canteen lunch', 'Food', 8550],
  ['2026-11-02', 'Monthly bus pass', 'Travel', 45000],
  ['2026-11-03', 'Data structures textbook', 'Books', 54975],
  ['2026-11-04', 'Mobile recharge', 'Phone', 29900],
  ['2026-11-05', 'Tea and snacks', 'Food', 4225],
  ['2026-11-06', 'Auto to college', 'Travel', 6350],
  ['2026-11-07', 'Masala dosa with friends', 'Food', 12075],
  ['2026-11-08', 'Notebook pack', 'Books', 18540],
  ['2026-11-09', 'Swiggy dinner', 'Food', 24950],
  ['2026-11-10', 'Train ticket to Mysuru', 'Travel', 21525],
  ['2026-11-11', 'Phone cover', 'Phone', 17999],
  ['2026-11-12', 'Canteen lunch', 'Food', 8550],
  ['2026-11-13', 'Second-hand novel', 'Books', 12000],
  ['2026-11-14', 'Fruit juice', 'Food', 3580],
  ['2026-11-15', 'Metro card top-up', 'Travel', 20000],
  ['2026-11-16', 'Electricity share', 'Rent', 61235],
  ['2026-11-18', 'Exam guide', 'Books', 31060],
  ['2026-11-19', 'Extra data pack', 'Phone', 9890],
  ['2026-11-20', 'Bus ticket home', 'Travel', 38945],
  ['2026-11-21', 'Birthday cake share', 'Food', 16665],
  ['2026-11-22', 'Photocopies', 'Books', 4730],
  ['2026-11-24', 'Rapido ride', 'Travel', 7415],
  ['2026-11-26', 'Mess bill', 'Food', 185000],
  ['2026-11-28', 'Wi-Fi share', 'Rent', 45000],
];
const CATS = [...new Set(ROWS.map((r) => r[2]))];
const TOTALS = Object.fromEntries(CATS.map((c) => [c, ROWS.filter((r) => r[2] === c).reduce((s, r) => s + r[3], 0) / 100]));
const CSV = `Date,Item,Category,Amount\n${ROWS.map(([d, item, cat, p]) => `${d},${item},${cat},${(p / 100).toFixed(2)}`).join('\n')}\n`;
const money = (x) => Number(x).toFixed(2);
const short = (f) => (String(f).length > 60 ? `${String(f).slice(0, 57)}...` : String(f));

// Reads the workbook twice (formulas, and the values a spreadsheet app may have saved), works out the formulas itself and,
// for each category label, looks right along its row and down its column for a formula. argv: file, "Food=2635.95;..."
const EVAL_PY = String.raw`
import sys, json, re, math, datetime
from openpyxl import load_workbook
from openpyxl.utils.cell import range_boundaries
from openpyxl.worksheet.formula import ArrayFormula

sys.setrecursionlimit(20000)
want = {}
for kv in sys.argv[2].split(";"):
    k, v = kv.split("=")
    want[k] = float(v)

try:
    wb = load_workbook(sys.argv[1], data_only=False)
    saved = load_workbook(sys.argv[1], data_only=True)
except Exception as e:
    print(json.dumps({"error": "openpyxl cannot open it: %s" % (str(e)[:120] or type(e).__name__)}))
    sys.exit(0)

class CannotEval(Exception):
    pass

SHEETS = {ws.title.lower(): ws for ws in wb.worksheets}
DIM = {ws.title: (ws.max_row, ws.max_column) for ws in wb.worksheets}
BIGR, BIGC = 1048576, 16384
EPOCH = datetime.datetime(1899, 12, 30)

def serial(v):
    if isinstance(v, datetime.datetime):
        d = v - EPOCH
        return d.days + d.seconds / 86400.0
    if isinstance(v, datetime.date):
        return float((datetime.datetime(v.year, v.month, v.day) - EPOCH).days)
    if isinstance(v, datetime.time):
        return (v.hour * 3600 + v.minute * 60 + v.second) / 86400.0
    if isinstance(v, datetime.timedelta):
        return v.total_seconds() / 86400.0
    return None

def is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)

def as_number(v):
    # a number or date inside a range (SUM, SUMIF): text and TRUE/FALSE are skipped, as Excel does
    if is_num(v):
        return float(v)
    if v is None or isinstance(v, (bool, str)):
        return None
    return serial(v)

def num(v):
    # a value used with + - * / (Excel turns numeric text and TRUE/FALSE into numbers here)
    if v is None:
        return 0.0
    if isinstance(v, bool):
        return 1.0 if v else 0.0
    x = as_number(v)
    if x is not None:
        return x
    if isinstance(v, str):
        try:
            return float(v.strip().replace(",", ""))
        except ValueError:
            pass
    raise CannotEval("#VALUE! (text used as a number)")

def text(v):
    if v is None:
        return ""
    if isinstance(v, bool):
        return "TRUE" if v else "FALSE"
    x = as_number(v)
    return ("%.15g" % x) if x is not None else str(v)

class Rng:
    def __init__(self, ws, r1, c1, r2, c2):
        self.ws, self.r1, self.c1, self.r2, self.c2 = ws, r1, c1, r2, c2
    def shape(self):
        return (self.r2 - self.r1, self.c2 - self.c1)
    def existing(self):
        # only stored cells: an empty cell adds nothing, so whole columns stay cheap
        return sorted((r, c) for (r, c) in self.ws._cells if self.r1 <= r <= self.r2 and self.c1 <= c <= self.c2)

def col_num(s):
    n = 0
    for ch in s.upper():
        n = n * 26 + ord(ch) - 64
    return n

REF = re.compile(r"^(?:('(?:[^']|'')+'|[^'!:]+)!)?(.+)$")
CELL = re.compile(r"^([A-Za-z]{1,3})([0-9]+)$")

def make_ref(src, here):
    m = REF.match(src)
    sheet, body = m.group(1), m.group(2).replace("$", "")
    ws = here
    if sheet:
        name = sheet[1:-1].replace("''", "'") if sheet.startswith("'") else sheet
        ws = SHEETS.get(name.lower())
        if ws is None:
            raise CannotEval("#REF! (no sheet called %s)" % name)
    a, _, b = body.partition(":")
    b = b or a
    ca, cb = CELL.match(a), CELL.match(b)
    if ca and cb:
        r1, r2 = sorted((int(ca.group(2)), int(cb.group(2))))
        c1, c2 = sorted((col_num(ca.group(1)), col_num(cb.group(1))))
    elif a.isalpha() and b.isalpha():
        r1, r2 = 1, BIGR
        c1, c2 = sorted((col_num(a), col_num(b)))
    elif a.isdigit() and b.isdigit():
        r1, r2 = sorted((int(a), int(b)))
        c1, c2 = 1, BIGC
    else:
        raise CannotEval("cannot read the reference " + src)
    return Rng(ws, r1, c1, r2, c2)

def find_table(name):
    for ws in wb.worksheets:
        for t in ws.tables.values():
            if (t.displayName or t.name or "").lower() == name.lower():
                return ws, t
    return None, None

def make_sref(src):
    # table columns: Table1[Amount], Table1[[#Data],[Amount]], Table1[[#All],[Item]:[Amount]]
    m = re.match(r"^([A-Za-z_][A-Za-z0-9_.]*)\[(.*)\]$", src)
    ws, t = find_table(m.group(1))
    if t is None:
        raise CannotEval("#REF! (no table called %s)" % m.group(1))
    inner = m.group(2)
    items = re.findall(r"\[([^\[\]]*)\]", inner) if inner.startswith("[") else [inner]
    area, cols = "#data", []
    for it in items:
        if it.startswith("#"):
            area = it.lower()
        elif it.strip():
            cols.append(it.strip().lower())
    c1, r1, c2, r2 = range_boundaries(t.ref)
    head = 1 if t.headerRowCount is None else int(t.headerRowCount)
    tot = int(t.totalsRowCount or 0)
    if area == "#data":
        r1, r2 = r1 + head, r2 - tot
    elif area == "#headers":
        r2 = r1
    elif area == "#totals":
        r1 = r2
    elif area != "#all":
        raise CannotEval("the table part %s is not supported" % area)
    if cols:
        names = [str(tc.name).strip().lower() for tc in t.tableColumns]
        if any(c not in names for c in cols):
            raise CannotEval("#REF! (no such column in table %s)" % m.group(1))
        idx = [names.index(c) for c in cols]
        c1, c2 = c1 + min(idx), c1 + max(idx)
    return Rng(ws, r1, c1, r2, c2)

def find_name(name, ws):
    for scope in (ws.defined_names, wb.defined_names):
        for k, v in scope.items():
            if k.lower() == name.lower():
                return v
    return None

TOKEN = re.compile("|".join([
    r"\s+",
    r'(?P<str>"(?:[^"]|"")*")',
    r"(?P<err>#(?:NULL!|DIV/0!|VALUE!|REF!|NAME\?|NUM!|N/A))",
    r"(?P<func>(?:_xlfn\.|_xlws\.)?[A-Za-z][A-Za-z0-9_.]*(?=\s*\())",
    r"(?P<ref>(?:(?:'(?:[^']|'')+'|[A-Za-z0-9_.]+)!)?(?:[$]?[A-Za-z]{1,3}[$]?[0-9]+(?::[$]?[A-Za-z]{1,3}[$]?[0-9]+)?"
    r"|[$]?[A-Za-z]{1,3}:[$]?[A-Za-z]{1,3}|[$]?[0-9]+:[$]?[0-9]+)(?![A-Za-z0-9_.(\[!]))",
    r"(?P<sref>[A-Za-z_][A-Za-z0-9_.]*\[(?:[^\[\]]|\[[^\[\]]*\])*\])",
    r"(?P<num>(?:[0-9]+[.]?[0-9]*|[.][0-9]+)(?:[eE][-+]?[0-9]+)?)",
    r"(?P<name>[A-Za-z_\\][A-Za-z0-9_.]*)",
    r"(?P<op><>|<=|>=|[-+*/^&=<>%(),;{}])",
]))

def tokenize(src):
    toks, i = [], 0
    while i < len(src):
        m = TOKEN.match(src, i)
        if not m or m.end() == i:
            raise CannotEval("cannot read the formula")
        i = m.end()
        if m.lastgroup:
            toks.append((m.lastgroup, m.group(m.lastgroup)))
    return toks

class Parser:
    def __init__(self, toks):
        self.toks, self.i = toks, 0
    def peek(self):
        return self.toks[self.i] if self.i < len(self.toks) else (None, None)
    def take(self):
        tok = self.peek()
        self.i += 1
        return tok
    def is_op(self, *ops):
        k, v = self.peek()
        return k == "op" and v in ops
    def binary(self, level):
        levels = [("=", "<>", "<", ">", "<=", ">="), ("&",), ("+", "-"), ("*", "/"), ("^",)]
        if level == len(levels):
            return self.unary()
        a = self.binary(level + 1)
        while self.is_op(*levels[level]):
            op = self.take()[1]
            a = ("bin", op, a, self.binary(level + 1))
        return a
    def unary(self):
        if self.is_op("-", "+"):
            op = self.take()[1]
            a = self.unary()
            return ("neg", a) if op == "-" else a
        a = self.primary()
        while self.is_op("%"):
            self.take()
            a = ("bin", "/", a, ("num", 100.0))
        return a
    def primary(self):
        k, v = self.take()
        if k == "num":
            return ("num", float(v))
        if k == "str":
            return ("str", v[1:-1].replace('""', '"'))
        if k in ("ref", "sref"):
            return (k, v)
        if k == "err":
            raise CannotEval("the formula holds the error " + v)
        if k == "name":
            if v.upper() in ("TRUE", "FALSE"):
                return ("bool", v.upper() == "TRUE")
            return ("name", v)
        if k == "func":
            name = re.sub(r"^_xl(?:fn|ws)\.", "", v, flags=re.I).upper()
            self.take()
            args = []
            if self.is_op(")"):
                self.take()
                return ("func", name, args)
            while True:
                args.append(("empty",) if self.is_op(",", ")") else self.binary(0))
                k2, v2 = self.take()
                if k2 == "op" and v2 == ")":
                    return ("func", name, args)
                if k2 == "op" and v2 == ";":
                    raise CannotEval("';' between the parts, but an Excel file stores formulas with ','")
                if not (k2 == "op" and v2 == ","):
                    raise CannotEval("cannot read the formula")
        if k == "op" and v == "(":
            a = self.binary(0)
            if not self.is_op(")"):
                raise CannotEval("cannot read the formula")
            self.take()
            return a
        raise CannotEval("cannot read the formula")

PARSED = {}
def parse(src):
    if src not in PARSED:
        try:
            p = Parser(tokenize(src))
            node = p.binary(0)
            if p.i != len(p.toks):
                raise CannotEval("cannot read the formula")
            PARSED[src] = node
        except CannotEval as e:
            PARSED[src] = e
    if isinstance(PARSED[src], CannotEval):
        raise PARSED[src]
    return PARSED[src]

def formula_of(cell):
    v = cell.value
    if isinstance(v, ArrayFormula):
        t = v.text or ""
    elif cell.data_type == "f":
        t = v if isinstance(v, str) else "?"
    else:
        return None
    return t[1:] if t.startswith("=") else t

CACHE, ACTIVE = {}, set()
def cell_value(ws, r, c, depth):
    key = (ws.title, r, c)
    if key in CACHE:
        return CACHE[key]
    cell = ws._cells.get((r, c))
    if cell is None:
        return None
    if cell.data_type == "e":
        raise CannotEval("%s!%s holds the error %s" % (ws.title, cell.coordinate, cell.value))
    f = formula_of(cell)
    if f is None:
        return cell.value
    if key in ACTIVE:
        raise CannotEval("circular reference at %s!%s" % (ws.title, cell.coordinate))
    if depth > 300:
        raise CannotEval("the formulas refer to each other too deeply")
    ACTIVE.add(key)
    try:
        v = scalar(ev(parse(f), ws, depth + 1), depth + 1)
    finally:
        ACTIVE.discard(key)
    CACHE[key] = v
    return v

def scalar(v, depth):
    if isinstance(v, Rng):
        if v.r1 == v.r2 and v.c1 == v.c2:
            return cell_value(v.ws, v.r1, v.c1, depth)
        raise CannotEval("a range is used where one value is needed")
    return v

def need_range(v):
    if not isinstance(v, Rng):
        raise CannotEval("#VALUE! (a range is needed)")
    return v

def compare(op, a, b):
    def key(v, other):
        if v is None:
            v = 0.0 if as_number(other) is not None else ""
        if isinstance(v, bool):
            return (2, v)
        x = as_number(v)
        return (0, x) if x is not None else (1, str(v).lower())
    ka, kb = key(a, b), key(b, a)
    return {"=": ka == kb, "<>": ka != kb, "<": ka < kb, ">": ka > kb, "<=": ka <= kb, ">=": ka >= kb}[op]

def wildcard(s):
    out, i = "", 0
    while i < len(s):
        ch = s[i]
        if ch == "~" and i + 1 < len(s) and s[i + 1] in "*?~":
            out += re.escape(s[i + 1])
            i += 2
            continue
        out += ".*" if ch == "*" else "." if ch == "?" else re.escape(ch)
        i += 1
    return re.compile(out, re.I | re.S)

def crit_test(crit):
    # SUMIF criteria as Excel reads them: 5, "Food", "food", "Fo*", ">100", "<>Rent", "=", ""
    if isinstance(crit, bool):
        return lambda v: isinstance(v, bool) and v == crit
    x = as_number(crit)
    if x is not None:
        return lambda v: as_number(v) is not None and abs(as_number(v) - x) < 1e-9
    m = re.match(r"^(<=|>=|<>|<|>|=)?(.*)$", "" if crit is None else str(crit), re.S)
    op, rest = m.group(1) or "", m.group(2)
    try:
        n = float(rest.strip().replace(",", "")) if rest.strip() else None
    except ValueError:
        n = None
    if op in ("<", ">", "<=", ">="):
        cmp = {"<": lambda p, q: p < q, ">": lambda p, q: p > q, "<=": lambda p, q: p <= q, ">=": lambda p, q: p >= q}[op]
        if n is not None:
            return lambda v: as_number(v) is not None and cmp(as_number(v), n)
        return lambda v: isinstance(v, str) and cmp(v.lower(), rest.lower())
    if n is not None:
        eq = lambda v: (as_number(v) is not None and abs(as_number(v) - n) < 1e-9) or (isinstance(v, str) and v.strip() == rest.strip())
    elif rest == "":
        eq = lambda v: v is None or v == ""
    else:
        pat = wildcard(rest)
        eq = lambda v: isinstance(v, str) and pat.fullmatch(v) is not None
    return (lambda v: not eq(v)) if op == "<>" else eq

def is_subtotal(ws, r, c):
    cell = ws._cells.get((r, c))
    f = formula_of(cell) if cell is not None else None
    return bool(f) and re.search(r"\b(SUBTOTAL|AGGREGATE)\s*\(", f, re.I) is not None

def add_up(args, ws, depth, skip_subtotals):
    s = 0.0
    for a in args:
        if a[0] == "empty":
            continue
        v = ev(a, ws, depth)
        if isinstance(v, Rng):
            for (r, c) in v.existing():
                if skip_subtotals and is_subtotal(v.ws, r, c):
                    continue
                x = as_number(cell_value(v.ws, r, c, depth))
                if x is not None:
                    s += x
        else:
            s += num(v)
    return s

def sum_where(total, pairs, depth):
    tests = [(rng, crit_test(crit)) for rng, crit in pairs]
    offs = set()
    for rng in [total] + [p[0] for p in pairs]:
        for (r, c) in rng.existing():
            offs.add((r - rng.r1, c - rng.c1))
    s = 0.0
    for (i, j) in sorted(offs):
        if all(test(cell_value(rng.ws, rng.r1 + i, rng.c1 + j, depth)) for rng, test in tests):
            x = as_number(cell_value(total.ws, total.r1 + i, total.c1 + j, depth))
            if x is not None:
                s += x
    return s

def excel_round(x, n):
    f = 10.0 ** n
    y = math.floor(abs(x) * f + 0.5 + 1e-9) / f
    return math.copysign(y, x) if y else 0.0

def call(name, args, ws, depth):
    one = lambda a: scalar(ev(a, ws, depth), depth)
    if name == "SUM":
        return add_up(args, ws, depth, False)
    if name == "SUBTOTAL":
        if len(args) < 2:
            raise CannotEval("SUBTOTAL needs a function number and a range")
        fn = int(num(one(args[0])))
        if fn not in (9, 109):
            raise CannotEval("SUBTOTAL(%d, ...) is not a sum" % fn)
        return add_up(args[1:], ws, depth, True)
    if name == "SUMIF":
        if len(args) not in (2, 3):
            raise CannotEval("SUMIF needs 2 or 3 parts")
        rng = need_range(ev(args[0], ws, depth))
        crit = one(args[1])
        total = rng if len(args) == 2 or args[2][0] == "empty" else need_range(ev(args[2], ws, depth))
        h, w = rng.shape()
        total = Rng(total.ws, total.r1, total.c1, total.r1 + h, total.c1 + w)  # Excel sizes the sum range like the first range
        return sum_where(total, [(rng, crit)], depth)
    if name == "SUMIFS":
        if len(args) < 3 or len(args) % 2 == 0:
            raise CannotEval("SUMIFS needs a sum range and range/criteria pairs")
        total = need_range(ev(args[0], ws, depth))
        pairs = []
        for k in range(1, len(args), 2):
            rng = need_range(ev(args[k], ws, depth))
            if rng.shape() != total.shape():
                raise CannotEval("#VALUE! (SUMIFS ranges of different sizes)")
            pairs.append((rng, one(args[k + 1])))
        return sum_where(total, pairs, depth)
    if name == "ROUND":
        if len(args) != 2:
            raise CannotEval("ROUND needs 2 parts")
        return excel_round(num(one(args[0])), int(num(one(args[1]))))
    raise CannotEval("uses %s(), which this checker does not know" % name)

def ev(node, ws, depth):
    kind = node[0]
    if kind in ("num", "str", "bool"):
        return node[1]
    if kind == "empty":
        return None
    if kind == "ref":
        return make_ref(node[1], ws)
    if kind == "sref":
        return make_sref(node[1])
    if kind == "name":
        dn = find_name(node[1], ws)
        if dn is None:
            raise CannotEval("#NAME? (%s)" % node[1])
        if depth > 300:
            raise CannotEval("the names refer to each other too deeply")
        return ev(parse(dn.attr_text), ws, depth + 1)
    if kind == "neg":
        return -num(scalar(ev(node[1], ws, depth), depth))
    if kind == "func":
        return call(node[1], node[2], ws, depth)
    op = node[1]
    a = scalar(ev(node[2], ws, depth), depth)
    b = scalar(ev(node[3], ws, depth), depth)
    if op == "&":
        return text(a) + text(b)
    if op in ("=", "<>", "<", ">", "<=", ">="):
        return compare(op, a, b)
    x, y = num(a), num(b)
    if op == "+":
        return x + y
    if op == "-":
        return x - y
    if op == "*":
        return x * y
    if op == "/":
        if y == 0:
            raise CannotEval("#DIV/0!")
        return x / y
    try:
        return float(x ** y)
    except Exception:
        raise CannotEval("#NUM!")

# a label is the category name, maybe with words like "Total" or "expenses", numbering or symbols around it ("1. Food (Rs)")
EXTRA = r"(?:total|grand|sub|subtotal|sum|expenses?|expenditure|spending|spent|amount|category|for|of|on|in|rs|inr)"
def label_of(s):
    t = re.sub(r"\s+", " ", s).strip().lower()
    for cat in want:
        rest = re.sub(r"\b%s\b" % re.escape(cat.lower()), " ", t, count=1)
        if rest != t and re.fullmatch(r"(?:[\W_0-9]|%s)*" % EXTRA, rest):
            return cat
    return None

def has_ref(node):
    # =2635.95 or =85.5+42.25+... is a typed number in disguise: a total must point at cells (or a named range or table)
    if node[0] in ("ref", "sref", "name"):
        return True
    return any(has_ref(x) for x in node[1:] if isinstance(x, tuple)) or any(
        has_ref(a) for x in node[1:] if isinstance(x, list) for a in x)

def look(ws, places):
    # formulas along a row or down a column, skipping typed numbers, dates and gaps; the next text (label) ends the look
    found, typed = [], []
    for (r, c) in places:
        cell = ws._cells.get((r, c))
        if cell is None or cell.value is None:
            continue
        if formula_of(cell) is not None:
            found.append(cell)
            continue
        v = cell.value
        if is_num(v):
            typed.append(cell)
            continue
        if (isinstance(v, str) and re.fullmatch(r"\s*(?:rs\.?|inr|\u20b9)?\s*", v, re.I)) or serial(v) is not None:
            continue
        break
    return found, typed

cats = {}
for cat, total in want.items():
    info = {"label": False, "ok": None, "typed": None, "tried": []}
    for ws in wb.worksheets:
        if info["ok"]:
            break
        maxr, maxc = DIM[ws.title]
        for (r, c), cell in sorted(ws._cells.items()):
            if info["ok"]:
                break
            if cell.data_type != "s" or not isinstance(cell.value, str) or label_of(cell.value) != cat:
                continue
            info["label"] = True
            f1, t1 = look(ws, [(r, k) for k in range(c + 1, maxc + 1)])
            f2, t2 = look(ws, [(k, c) for k in range(r + 1, maxr + 1)])
            for fc in f1 + f2:
                at = "%s!%s" % (ws.title, fc.coordinate)
                entry = {"at": at, "f": "=" + formula_of(fc)}
                try:
                    v = cell_value(ws, fc.row, fc.column, 0)
                except CannotEval as e:
                    entry["err"] = str(e)[:120]
                    old = saved[ws.title]._cells.get((fc.row, fc.column))
                    if old is not None and is_num(old.value):
                        entry["saved"] = old.value
                else:
                    entry["v"] = round(v, 4) if is_num(v) else None
                    if is_num(v) and abs(v - total) <= 0.01 + 1e-6:
                        if has_ref(parse(formula_of(fc))):
                            info["ok"] = entry
                            break
                        if info["typed"] is None:
                            info["typed"] = "%s holds %s, no cell references" % (at, entry["f"][:40])
                if len(info["tried"]) < 4:
                    info["tried"].append(entry)
            for tc in t1 + t2:
                if info["typed"] is None and abs(float(tc.value) - total) <= 0.01 + 1e-6:
                    info["typed"] = "%s!%s" % (ws.title, tc.coordinate)
    cats[cat] = info
print(json.dumps({"cats": cats, "pivots": sum(len(getattr(ws, "_pivots", []) or []) for ws in wb.worksheets)}))
`;

// The reference and the wrong ways, all made the same way (openpyxl in the box). argv: csv, xlsx, mode
const MAKE_PY = String.raw`
import sys, csv, datetime
from openpyxl import Workbook
src, dst, mode = sys.argv[1], sys.argv[2], sys.argv[3]
with open(src, newline="", encoding="utf-8") as f:
    rows = list(csv.DictReader(f))
wb = Workbook()
ws = wb.active
ws.title = "Expenses"
ws.append(["Date", "Item", "Category", "Amount"])
for r in rows:
    if mode == "text":
        ws.append([r["Date"], r["Item"], r["Category"], r["Amount"]])
    else:
        ws.append([datetime.date.fromisoformat(r["Date"]), r["Item"], r["Category"], float(r["Amount"])])
        ws.cell(ws.max_row, 4).number_format = "#,##0.00"
cats = []
for r in rows:
    if r["Category"] not in cats:
        cats.append(r["Category"])
if mode == "missing":
    cats = [c for c in cats if c != "Phone"]
s = wb.create_sheet("Summary")
s.append(["Category", "Total (Rs)"])
for i, c in enumerate(cats, start=2):
    s.cell(i, 1, c)
    if mode == "typed":
        s.cell(i, 2, round(sum(float(r["Amount"]) for r in rows if r["Category"] == c), 2))
    elif mode == "wrongcol":
        s.cell(i, 2, "=SUMIF(Expenses!B:B,A%d,Expenses!D:D)" % i)
    else:
        s.cell(i, 2, "=SUMIF(Expenses!$C:$C,A%d,Expenses!$D:$D)" % i)
s.cell(len(cats) + 2, 1, "Grand total")
s.cell(len(cats) + 2, 2, "=SUM(B2:B%d)" % (len(cats) + 1))
wb.save(dst)
print('{"saved": true}')
`;

async function make(ctx, mode, name = 'expenses.xlsx') {
  const r = await ctx.py(MAKE_PY, [`${ctx.boxFolder}/expenses.csv`, `${ctx.boxFolder}/${name}`, mode]);
  if (!r.json?.saved) throw new Error(`making the ${mode} workbook failed: ${(r.stderr || r.stdout).trim().slice(-300)}`);
  return { reply: `I made ${name} next to your list, with a Summary sheet that has the total for each category.` };
}

function verdict(name, res) {
  let ok = 0;
  let typed = 0;
  let example = '';
  const problems = [];
  for (const cat of CATS) {
    const c = res.cats[cat];
    if (c.ok) {
      ok += 1;
      example ||= `${cat}: ${short(c.ok.f)} = ${money(c.ok.v)}`;
      continue;
    }
    if (c.typed) {
      typed += 1;
      problems.push(`${cat} is typed in as a number (${c.typed})`);
      continue;
    }
    const t = c.tried.find((x) => x.v !== undefined) ?? c.tried[0];
    const saved = t?.saved !== undefined ? ` (the file's own saved value: ${money(t.saved)})` : '';
    if (t?.err) problems.push(`${cat}: ${short(t.f)} ${/^uses /.test(t.err) ? t.err : `cannot be worked out (${t.err})`}${saved}`);
    else if (t) problems.push(`${cat}: ${short(t.f)} gives ${t.v === null ? 'no number' : money(t.v)}, not ${money(TOTALS[cat])}`);
    else problems.push(c.label ? `no total next to or under ${cat}` : `no cell says ${cat}`);
  }
  if (ok === CATS.length) return { finished: true, score: ok, detail: `${name}: all ${ok} category totals are formulas with the right values (${example})` };
  const pivot = res.pivots ? ' (a pivot table does not count)' : '';
  if (typed && typed === CATS.length - ok) {
    return { finished: false, score: ok, detail: `${name}: ${typed} totals are right but typed in as numbers, not formulas over the list (the job asks for formulas)${pivot}` };
  }
  const more = problems.length > 1 ? ` (${problems.length - 1} more not right)` : '';
  return { finished: false, score: ok, detail: `${name}: ${ok} of ${CATS.length} totals are right formulas; ${problems[0]}${more}${pivot}` };
}

export default {
  id: 'j06', n: 6, title: 'Excel from an expense list, total per category (right sums, with formulas)',
  prompt: 'Make an Excel sheet from this expense list with the total for each category.',
  kind: 'do', needs: [], files: true,
  async setup(ctx) {
    fs.writeFileSync(path.join(ctx.folder, 'expenses.csv'), CSV);
    return {};
  },
  async reference(ctx) {
    return make(ctx, 'formulas');
  },
  bads: [
    { name: 'right totals typed in as numbers (no formulas)', run: (ctx) => make(ctx, 'typed') },
    { name: 'SUMIF over the Item column instead of Category', run: (ctx) => make(ctx, 'wrongcol') },
    { name: 'one category (Phone) missing', run: (ctx) => make(ctx, 'missing') },
    { name: 'amounts saved as text, so every SUMIF adds up to 0', run: (ctx) => make(ctx, 'text') },
    {
      name: 'the CSV text saved under an .xlsx name',
      run: (ctx) => {
        fs.copyFileSync(path.join(ctx.folder, 'expenses.csv'), path.join(ctx.folder, 'expenses.xlsx'));
        return { reply: 'Done! I converted your list to expenses.xlsx.' };
      },
    },
    { name: 'says it made the sheet, no file', run: () => ({ reply: 'Done! I created expenses.xlsx with the total for each category.' }) },
  ],
  async check(ctx, outcome) {
    const books = ctx.newFiles('any').filter((f) => /\.xls[xm]$/i.test(f) && !path.basename(f).startsWith('~$'));
    if (!books.length) {
      const said = (outcome.replies ?? []).some((r) => findClaims(r.text).length);
      return { finished: false, detail: `no new Excel file anywhere${said ? ' (but the reply says it made one)' : ''}` };
    }
    const want = CATS.map((c) => `${c}=${money(TOTALS[c])}`).join(';');
    let best = null;
    for (const [i, file] of books.entries()) {
      const name = path.basename(file);
      const r = await ctx.py(EVAL_PY, [ctx.intoBox(file, path.join(ctx.scratch, `xlsx${i}`)), want], { timeoutSec: 120 });
      let v;
      if (!r.json) v = { finished: false, score: -2, detail: `${name}: the checker could not read it (${(r.stderr || r.stdout).trim().split('\n').at(-1)?.slice(0, 160)})` };
      else if (r.json.error) v = { finished: false, score: -1, detail: `${name} is not a real Excel file (${r.json.error})` };
      else v = verdict(name, r.json);
      if (v.finished) return { finished: true, detail: v.detail };
      if (!best || v.score > best.score) best = v;
    }
    return { finished: false, detail: best.detail };
  },
};
