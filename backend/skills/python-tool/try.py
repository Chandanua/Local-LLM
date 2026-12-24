"""Tries a small program like he will use it. try.py program.py [arguments]
It runs in an empty folder that holds only this program, three times: with the arguments, without any (nobody types), and with --help."""
import ast, os, re, shutil, subprocess, sys, tempfile
sys.dont_write_bytecode = True
import jarvis_say as say

USE = 'python .skills/try.py program.py "example words"'
FILE = re.compile(r'[^\s\'"`:=<>|*?()\[\],]+\.(?:png|jpe?g|gif|webp|pdf|docx|xlsx|pptx|csv|txt|json|md|html|zip|wav|mp3|log|db|sqlite)\b', re.I)
SAYS = re.compile(r'(?i)\b(saved|created|written|wrote|made|generated|exported)\b')


def imports(tree):
    return {n.name.split('.')[0] for x in ast.walk(tree) if isinstance(x, ast.Import) for n in x.names} | {(x.module or '').split('.')[0] for x in ast.walk(tree) if isinstance(x, ast.ImportFrom) and not x.level}


def main():
    if len(sys.argv) < 2:
        say.stop(f'It needs the program; use: {USE}', 2)
    f, args, bad = say.need(sys.argv[1], ('.py', '.pyw'), USE, guess=True), sys.argv[2:], []
    src = say.text(f, USE)
    try:
        tree = ast.parse(src)
    except SyntaxError as e:
        say.stop(f'{f}, line {e.lineno}: {e.msg}. Repair that line and run: python .skills/try.py {f}')
    here = os.getcwd()
    names = imports(tree) - set(sys.stdlib_module_names) - {''}
    local = {n: p for n in names for p in (f'{n}.py', f'.skills/{n}.py', n) if os.path.exists(p)}
    packages = sorted(names - set(local))
    given = {os.path.abspath(a) for a in args if os.path.exists(a)}
    alone = tempfile.mkdtemp(prefix='alone-')
    program = os.path.join(alone, os.path.basename(f))
    shutil.copy(f, program)
    a_full = [os.path.abspath(a) if os.path.exists(a) else a for a in args]

    def run(a, says=''):
        try:
            r = subprocess.run([sys.executable, program, *a], input=says, cwd=alone, capture_output=True, text=True, errors='replace', timeout=30)
            return r.returncode, (r.stdout + r.stderr).strip()
        except subprocess.TimeoutExpired:
            return -1, 'it was still running after 30 seconds'

    said, out_all = [], ''
    try:
        for name, a, says in (('with the arguments', a_full, ''), ('without arguments, he presses Enter', [], '\n' * 5), ('--help', ['--help'], '\n' * 5)):
            code, out = run(a, says)
            crash = 'Traceback (most recent call last)' in out and 'EOFError' not in out
            out = out.replace(alone + os.sep, '').replace(here + os.sep, '')
            print(f'== {name}: exit {code}\n{out[-1200:]}')
            out_all += out + '\n'
            if crash or code == -1 or (name == 'with the arguments' and code):
                bad.append(name)
            if not code:
                said += [m for line in out.splitlines() if SAYS.search(line) for m in FILE.findall(line)]
        made = sorted(os.path.relpath(os.path.join(d, n), alone).replace(os.sep, '/') for d, _, ns in os.walk(alone) for n in ns if '__pycache__' not in d and os.path.join(d, n) != program)
        # what it took from the work folder: names it holds as words and did not make itself, and what it could not find
        words = [n.value for n in ast.walk(tree) if isinstance(n, ast.Constant) and isinstance(n.value, str) and len(n.value) < 200]
        needs = set(local.values())
        needs |= {m for w in words for m in re.findall(r'\.skills/\w+\.py', w)}
        for w in [*words, *re.findall(r"No such file or directory: '([^']+)'", out_all), *re.findall(r"can't open file '([^']+)'", out_all)]:
            rel = os.path.relpath(w, here) if os.path.isabs(w) else os.path.normpath(w)
            if w and not rel.startswith('..') and rel != '.' and ('.' in w) and os.path.exists(rel) and os.path.abspath(rel) not in given \
                    and os.path.abspath(rel) != os.path.abspath(f) and not os.path.exists(os.path.join(alone, rel)):
                needs.add(rel.replace(os.sep, '/'))
        if '.skills' in needs and any(n.startswith('.skills/') for n in needs):
            needs.discard('.skills')
        ghost = sorted({n for n in said if not any(os.path.exists(os.path.join(base, n)) for base in (alone, here))})
    finally:
        shutil.rmtree(alone, ignore_errors=True)

    if packages:
        print('It needs these packages on his PC: ' + ', '.join(packages) + '. Say so in the summary, with: py -m pip install ' + ' '.join(packages))
    problems = [', '.join(bad)] if bad else []
    if needs:
        problems.append(f'it needs {", ".join(sorted(needs))}, and that is not on his PC: write that part into the program itself')
    if ghost:
        problems.append(f'it says it made {", ".join(ghost)}, but there is no such file: save it for real')
    if problems:
        sys.exit('NOT RIGHT YET: ' + '; '.join(problems) + f'. Repair {f} and run try.py again.')
    print(f'{f} works on its own' + (f' and made {", ".join(made[:6])}' if made else '') + '. ' + say.SAVE)


if __name__ == '__main__':
    say.run(main, USE)
