---
title: Fix code
about: Finds why code fails, repairs it and shows that it works
when: fix the bug, fix my code, fix this code, fix the error, traceback, exception, failing test, debug, syntax error
maybe: bug, error, fix, crash, does not work, not working, code
files: .py, .js, .ts, .java, .c, .cpp
---
1. See it fail first. Run the program or its test and read the last lines of the error: file, line, reason. No error to see: write a tiny call that shows the wrong result.
2. Read that place and who calls it. Say to yourself in one sentence why it happens. If you cannot, look further, do not guess.
3. Repair the cause with the smallest change (apply_patch). Do not hide it: no empty `except`, no deleted or changed test, no number put in so that the test passes.
4. Run the same thing again. Then all tests, if there are any.
5. Another error now: that is a new round, start at 1. The same error twice after your change: your reason was wrong, take another one.

- Keep his style, names and comments. Do not tidy up what is not broken; mention it in the summary instead.
- A package is missing: add_package. A project with its own list of packages has them already.
- No Java or C compiler in the box: say that you could not run it.
- The summary: what was wrong, what you changed (file and line), and what you ran to see that it works. If it was not run, say that.
