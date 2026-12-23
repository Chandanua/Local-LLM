"""Tries a small program like he will use it. try.py program.py [arguments]     It runs three times: with the arguments, without any (nobody types), and with --help."""
import ast, os, subprocess, sys

if len(sys.argv) < 2:
    sys.exit(__doc__)
f, args, bad = sys.argv[1], sys.argv[2:], []
src = open(f, encoding='utf-8').read()
try:
    tree = ast.parse(src)
except SyntaxError as e:
    sys.exit(f'{f}, line {e.lineno}: {e.msg}')
names = {n.name.split('.')[0] for x in ast.walk(tree) if isinstance(x, ast.Import) for n in x.names} | {(x.module or '').split('.')[0] for x in ast.walk(tree) if isinstance(x, ast.ImportFrom) and not x.level}
need = sorted(n for n in names if n and n not in sys.stdlib_module_names and not os.path.exists(n + '.py') and not os.path.isdir(n))


def run(a, says=''):
    try:
        r = subprocess.run([sys.executable, f, *a], input=says, capture_output=True, text=True, timeout=30)
        return r.returncode, (r.stdout + r.stderr).strip()
    except subprocess.TimeoutExpired:
        return -1, 'it was still running after 30 seconds'


for name, a, says in (('with the arguments', args, ''), ('without arguments, he presses Enter', [], '\n' * 5), ('--help', ['--help'], '\n' * 5)):
    code, out = run(a, says)
    crash = 'Traceback (most recent call last)' in out and 'EOFError' not in out
    print(f'== {name}: exit {code}\n{out[-1200:]}')
    if crash or code == -1 or (name == 'with the arguments' and code):
        bad.append(name)
if need:
    print('It needs these packages on his PC: ' + ', '.join(need) + '. Say so in the summary, with: py -m pip install ' + ' '.join(need))
sys.exit('NOT RIGHT YET: ' + ', '.join(bad) if bad else 0)
