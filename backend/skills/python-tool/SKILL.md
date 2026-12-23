---
title: Small Python tool
about: A program that runs on its own and is tried before you get it
when: python, script, small program, small tool, command line tool, py file, automate
maybe: program, tool, code
files: .py
scripts: try.py
---
1. Write one file with a name that says what it does. Shape of it:
```python
"""What it does, in one line."""
import sys

def main():
    text = sys.argv[1] if len(sys.argv) > 1 else input('Text or link: ').strip()
    if not text:
        sys.exit('Nothing was given.')
    ...
    print('Saved: ...')

if __name__ == '__main__':
    main()
```
2. `python .skills/try.py tool.py "example words"` runs it with the words, without any, and with --help. Repair it until it does not say NOT RIGHT YET.
3. Look whether the file or the answer it should make is really there and right.

- It takes its input as arguments, and asks with `input()` when it is started without them (he double-clicks it).
- It writes next to itself or where he says, and never over a file that is there.
- Errors he can make (no such file, letters instead of a number) get one plain sentence, not a traceback.
- Use what Python has. A package only when it saves much; then name it in the summary with the line to install it.
- No window (tkinter) unless he asks for one: it cannot be tried here.
