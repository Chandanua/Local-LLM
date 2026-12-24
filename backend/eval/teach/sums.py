"""TEACH 3: sums in a table are worked out by code. python sums.py <folder of the makers>. Gate: every case right."""
import io, os, sys, contextlib
sys.stdout.reconfigure(encoding='utf-8')
sys.path.insert(0, sys.argv[1]); import jarvis_say as s
HEAD = '| Description | HSN Code | Quantity | Rate | Taxable Value | GST Rate | CGST | SGST | Total |\n|---|---|---|---|---|---|---|---|---|\n'
ROW = '=[Quantity]*[Rate] | {r} | =[Taxable Value]*[GST Rate]/2 | =[Taxable Value]*[GST Rate]/2 | =[Taxable Value]+[CGST]+[SGST] |\n'
BILL = '# Tax invoice\n\n## Items\n' + HEAD + '| Steel bottle | | 10 pcs | \u20b9300 | ' + ROW.format(r='18%') + '| Chair | 9401 | 2 | 45,000.50 | ' + ROW.format(r='18') + '\n'
CASES = [
    ('a bill', BILL + 'Taxable value: =sum(Taxable Value)\n**Tax:** =sum(CGST)+sum(SGST)\nGrand total: =[Taxable value]+[Tax]\nNote: a = b',
     ['| 3,000 | 18% | 270 | 270 | 3,540 |', '| 90,001 | 18 | 8,100.09 | 8,100.09 | 1,06,201.18 |', 'Taxable value: 93,001', '**Tax:** 16,740.18', 'Grand total: 1,09,741.18', 'Note: a = b']),
    ('a total row', '| Item | Price |\n|---|---|\n| Pen | 10 |\n| Book | 55.5 |\n| Total | =sum(Price) |', ['| Total | 65.50 |']),
    ('columns the other way round', '| A | B | C |\n|---|---|---|\n| =[B]+1 | =[C]*2 | 4 |', ['| 9 | 8 | 4 |']),
    ('dollars', '| Item | Price |\n|---|---|\n| Car | 1234567.5 |\n\nTotal: =sum(Price)', ['Total: 1,234,567.50']),
    ('nothing to work out', 'x = 3\n| a | b |\n|---|---|\n| 1 | c=d |', ['x = 3', '| 1 | c=d |']),
    ('code stays', '```\n| a | b |\n|---|---|\n| 1 | =[a] |\ny: = 5\n```', ['| 1 | =[a] |', 'y: = 5']),
    ('no such column', BILL.replace('=[Taxable Value]+[CGST]', '=[Foo]+[CGST]'), 'there is no column "Foo"'), ('a ring', '| A | B |\n|---|---|\n| =[B] | =[A] |', 'needs itself'),
    ('no number there', '| A | B |\n|---|---|\n| x | =[A]*2 |', 'has no number under "A"'), ('nothing but sums', '| A | B |\n|---|---|\n| 1 | =__import__("os") |', 'only numbers'),
    ('a power', '| A | B |\n|---|---|\n| 1 | =9**9**9 |', 'only numbers'), ('by nothing', '| A | B |\n|---|---|\n| 0 | =5/[A] |', 'division by zero'),
]
bad = 0
# the sums of the skill count, whatever the brain wrote in their place
WRONG = '# Tax invoice\n' + HEAD + '| Bottle | | 10 | 300 | =10*300 | 18 | =3000*18/2 | 5 | 9 |\n\nTotal CGST: 1\nTotal SGST: 2\nGrand total: 77\n'
FAR = '| Description | Quantity | Rate | Taxable Value | GST Rate | IGST | Total |\n|---|---|---|---|---|---|---|\n| Bottle | 10 | 300 | 1 | 18% | 1 | 1 |\n\nTotal CGST: 1\nTotal SGST: 2\nGrand total: 77\n'
TAUGHT = {'columns': {'Taxable value': '=[Quantity]*[Rate]', 'CGST': '=[Taxable value]*[GST rate]/2', 'SGST': '=[Taxable value]*[GST rate]/2', 'Total': '=[Taxable value]+[CGST]+[SGST]'}, 'lines': {'Total CGST': '=sum(CGST)', 'Total SGST': '=sum(SGST)', 'Grand total': '=sum(Total)'}}
CASES += [('the taught sums count', WRONG, ['| 3,000 | 18 | 270 | 270 | 3,540 |', 'Total CGST: 270', 'Grand total: 3,540']), ('to another state', FAR, ['| 3,000 | 18% | 540 | 3,540 |', 'Total IGST: 540', 'Grand total: 3,540']), ('a row without a price', WRONG.replace('| 10 | 300 |', '| 10 | |'), 'has no number under "Rate"')]
import json; kept = s.beside
for name, text, want in CASES:
    told = io.StringIO(); got = None
    s.beside = (lambda f: json.dumps(TAUGHT) if f == 'sums.json' else '') if name.startswith(('the taught', 'to another', 'a row')) else kept
    try:
        with contextlib.redirect_stderr(told), contextlib.redirect_stdout(told):
            got = s.sums(text)
    except SystemExit as e:
        told.write(str(e))
    ok = (got is None and want in told.getvalue()) if isinstance(want, str) else (got is not None and all(w in got for w in want))
    bad += not ok
    print('ok ' if ok else 'BAD', name, '' if ok else f'\n{got}\n{told.getvalue()}')
print(f'{len(CASES) - bad} of {len(CASES)} right:', 'FAIL' if bad else 'PASS')
sys.exit(1 if bad else 0)
