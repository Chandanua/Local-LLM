---
title: Excel tables
about: Tables with real formulas, totals and charts. Reads and changes your files
when: excel, xlsx, xls, spreadsheet, budget sheet, expense tracker, expense sheet, mark sheet, marks list, attendance sheet, invoice, timetable
maybe: table, sheet, budget, expenses, attendance, csv
files: .xlsx, .xls, .csv
scripts: excel.py
---
Do not write openpyxl code yourself. Write the data, let the script build the file.

New table:
1. write_file `data.json`:
`{"sheets": [{"name": "Marks", "columns": ["Name", "Maths", "Physics", "Sum"], "rows": [["Asha", 81, 77, "=B2+C2"], ["Ravi", 64, 70, "=B3+C3"]], "total": ["Maths"], "chart": {"type": "bar", "x": "Name", "y": ["Maths", "Physics"], "title": "Marks"}}]}`
2. `python .skills/excel.py make data.json Marks.xlsx`

- Row 1 is the head, so the first data row is row 2. Leave `total` or `chart` out when he did not ask for them.
- What can be worked out is a formula, never a number you worked out yourself. Numbers are numbers, not text.

His file:
1. `python .skills/excel.py read in.xlsx` shows every cell with its place.
2. write_file `changes.json`: `[{"sheet": "Marks", "cell": "B3", "value": 71}, {"sheet": "Marks", "row": ["Kiran", 55, 61]}]`
3. `python .skills/excel.py edit in.xlsx changes.json out.xlsx`

A new row goes above a Total row and is counted in it. In its formulas use the row number that `read` shows for Total. Tell him every WARNING line. Lists (`3,7,12`) and phone numbers stay text.

A question about the numbers in a big file: use pandas in a short script and print only the answer.
