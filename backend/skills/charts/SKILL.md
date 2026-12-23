---
title: Charts
about: A clear picture out of numbers
when: chart, pie chart, bar chart, line chart, line graph, bar graph, plot, visualize, visualise
maybe: graph, diagram, numbers
not: in python, with python, using python, python script for, python program for, script that, script to, program that, program to, tool that, tool to, chart maker, chart generator, graph maker
scripts: chart.py, ../_shared/jarvis_say.py
---
1. The numbers in a file: his .csv or .xlsx, or write_file `data.csv` with a head line `<name column>,<number column>` and one line for each.
2. `python .skills/chart.py data.csv chart.png --type bar --x "<name column>" --y "<number column>" --title "<what the numbers are>"`

Replace everything in <...>. The script's line says the highest and lowest value: check your words against it.

- `--type`: `bar` to compare, `line` for time, `barh` for long names, `pie` only for parts of one whole and at most six, `scatter` for two numbers.
- The title only names what the numbers are. No claim that they rose or fell.
- Several number columns: `--y "<first number column>,<second number column>"`. Rows with the same name: `--sum`. Only the biggest: add `--top` and how many.
- Never invent numbers. If he gave none and none can be looked up, say what you need. Numbers made up to show the idea are called "example" in the title.
- The script says how many rows had no number: tell him.
- Titles and labels cannot be in Kannada, Hindi or other Indian scripts: use a chart inside Excel or PowerPoint.
- If he asks for the chart inside Excel or PowerPoint: those hold a real chart, use their way instead of a picture.
