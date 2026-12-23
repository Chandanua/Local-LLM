---
title: Tidy a folder
about: Sorts files into folders by kind or month. One Undo brings all of it back
when: tidy, clean up my downloads, clean up my desktop, organise, organize, declutter, sort my files, sort my downloads, sort my desktop, sort my photos, sort the files
maybe: clean up, sort, messy, folder, files
---
Do not copy the files and do not write a script: the tool tidy_folder moves them inside their folder, and he can undo it.

1. look_in_folder shows what is there (path, for example `downloads`).
2. tidy_folder with `by`: `kind` (Pictures, Documents, Videos ...), `month` (2026-12) or `kind_month`. First with `try: true`: it only shows what would go where.
3. The plan is sensible: the same call with `try: false`.

- By itself it moves only the files that lie directly in the folder. Folders stay as they are, and so does everything changed in the last hour and half-finished downloads.
- He named a rule ("only the PDFs", "all bills into Bills"): use `only` (for example `*.pdf`) and `into` (`Bills`).
- Nothing is deleted. He wants old or double files gone: show him the list with sizes first, then delete_files (it goes to the Recycle Bin and asks him).
- The summary says how many files went where.
