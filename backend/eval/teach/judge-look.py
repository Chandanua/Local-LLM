# TEACH 3.8: the measured look against the truth. python judge-look.py <folder with samples and truth.json> <folder with look.py>
# A point: a font, a size (0.5 pt), a colour (each channel within 8), a page side (1 mm), a margin (2 mm, must be right in every file), a text, a list of parts, logo yes/no.
import json, os, sys
sys.path.insert(0, sys.argv[2]); import look
base = lambda f: ''.join(ch for ch in f.lower() if ch.isalnum())
def same(k, a, b):
    if a is None or b is None: return a == b
    if k in ('colour', 'fill', 'ground', 'tableHead'): return all(abs(int(a[i:i + 2], 16) - int(b[i:i + 2], 16)) <= 8 for i in (0, 2, 4))
    if k == 'font': return base(a) == base(b)
    if isinstance(b, bool) or isinstance(b, str): return a == b
    return abs(a - b) <= {'size': 0.5, 'margins': 2, 'page': 1, 'titleBox': 2, 'widths': 1, 'headRow': 0}.get(k, 0)
def points(k, got, want):
    if isinstance(want, dict): return [p for x in want for p in points(k if k in ('margins', 'titleBox') else x, (got or {}).get(x), want[x])] if want else []
    if isinstance(want, list) and want and not isinstance(want[0], str): return [p for i, x in enumerate(want) for p in points(k, got[i] if got and i < len(got) else None, x)]
    if k == 'kind': return []
    return [(k, same(k, got, want) if not isinstance(want, list) else got == want, got, want)]
truth = json.load(open(os.path.join(sys.argv[1], 'truth.json'))); good = total = 0; margins = True; private = 0
for name, want in truth.items():
    got = look.measure(os.path.join(sys.argv[1], name)); p = [x for k in want for x in points(k, got.get(k), want[k])]; ok = sum(x[1] for x in p); good += ok; total += len(p)
    margins &= all(x[1] for x in p if x[0] == 'margins'); private += 'PRIVATE' in json.dumps(got)
    print(f'{name}: {ok} of {len(p)}', '; '.join(f'{k}: {g!r} instead of {w!r}' for k, o, g, w in p if not o)[:600])
share = good / total; print(json.dumps({'right': good, 'of': total, 'share': round(share, 3), 'marginsOk': bool(margins), 'privateKept': private}), 'PASS' if share >= 0.9 and margins and not private else 'NOT PASSED')
