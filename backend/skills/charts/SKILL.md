---
title: Charts
about: A clear picture out of numbers
when: chart, pie chart, bar chart, line chart, line graph, bar graph, plot, visualize, visualise
maybe: graph, diagram, numbers
scripts: chart.py
---
1. The numbers in a file: his .csv or .xlsx, or write_file `data.csv` with a head line (`Month,Sales`).
2. `python .skills/chart.py data.csv chart.png --type bar --x Month --y Sales --title "Sales went up in June"`

- `--type`: `bar` to compare, `line` for time, `barh` for long names, `pie` only for parts of one whole and at most six, `scatter` for two numbers.
- Several lines or bars: `--y "Maths,Physics"`. Rows with the same x: `--sum`. Only the biggest: `--top 10`.
- The title says what one sees, not only what it is.
- Never invent numbers. If he gave none and none can be looked up, say what you need. Example numbers are called "example" in the title.
- The script says how many rows had no number: tell him.
- Titles and labels cannot be in Kannada, Hindi or other Indian scripts: use a chart inside Excel or PowerPoint.
- He wants the chart inside Excel or PowerPoint: those can hold a real chart, use their way instead of a picture.
