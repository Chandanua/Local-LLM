---
title: Small Python tool
about: A program that runs on its own and is tried before you get it
when: python, script, small program, small tool, command line tool, py file, automate
maybe: program, tool, code
files: .py
scripts: try.py, ../_shared/jarvis_say.py
---
1. Write one file with a name that says what it does. Shape:
```python
"""<what it does, one line>"""
import sys

def main():
    text = sys.argv[1] if len(sys.argv) > 1 else input('Text: ').strip()
    if not text:
        sys.exit('Nothing was given.')
    result = text  # the work of the program goes here

    print(result)

if __name__ == '__main__':
    main()
```
2. `python .skills/try.py "<name of program>.py" "<words to try>"`
3. Repair what it names and run it again. When it says the program works on its own: save it.

Replace everything in <...>.

- It runs alone on his PC: it never uses .skills, or a file of this folder that he did not ask for. try.py runs it in an empty folder to see that.
- It takes its input as arguments, and asks with `input()` when started without them (he double-clicks it).
- It writes next to itself or where he says, never over a file that is there. Say "Saved: ..." only after it is saved.
- Errors he can make (no such file, letters instead of a number) get one plain sentence, not a traceback.
- Use what Python has. A package only when it saves much; then name it in the summary with the line to install it.
- No window (tkinter) unless he asks for one: it cannot be tried here.
