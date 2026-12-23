---
title: Tidy a folder
about: Sorts files into folders by kind or month. One Undo brings all of it back
when: tidy, clean up my downloads, clean up my desktop, organise, organize, declutter, sort my files, sort my downloads, sort my desktop, sort my photos, sort the files
maybe: clean up, sort, messy, folder, files
---
Do not copy the files and do not write a script: the tool tidy_folder moves them inside their folder, and he can undo it.

1. tidy_folder with the folder (such as `downloads`), `by`: `kind` (Pictures, Documents, Videos ...), and `try: true`. It only shows what would go where.
2. The plan is sensible: the same call with `try: false`.
3. The summary says how many files went where.

- `by` can also be `month` or `kind_month`.
- It moves only the files that lie directly in the folder. Folders stay, and so does everything changed in the last hour and half-finished downloads.
- If he asks for a rule of his own (only one kind of file, or one folder for some files): use `only` (such as `*.pdf`) and `into` with the folder name he said.
- Nothing is deleted. If he asks for old or double files to go: show him the list with sizes first, then delete_files (it goes to the Recycle Bin and asks him).
