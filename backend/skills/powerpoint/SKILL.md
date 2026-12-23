---
title: PowerPoint slides
about: Clean slides with charts and speaker notes
when: powerpoint, power point, pptx, ppt, slides, slide deck, presentation
maybe: seminar
files: .pptx
scripts: slides.py
---
Do not write python-pptx code yourself. Write the words, let the script build the slides.

1. write_file `slides.md`:
```
# Solar Energy
Class 10 seminar
## Why the sun
- Free after the panels are paid
- No smoke, no noise
notes: Start with the electricity bill at home.
## Power through the day
- Most around noon
chart: bar; 8am=1.2, 12pm=4.8, 4pm=2.1
```
2. `python .skills/slides.py make slides.md "Solar Energy.pptx"` (a colour can follow: `1F4E78`)

What makes it good:
- As many slides as he said. If he said nothing: a title and five to seven.
- One idea on a slide, three to five points, at most ten words each. The long version goes into `notes:`.
- A chart only with numbers from him, from his file or from a page you have read; name the source in the notes. Never invent numbers. Example numbers are called "example" on the slide.
- A picture: `![](file.png)` alone on its line. One picture or chart on a slide.
- He gave you slides: `python .skills/slides.py read in.pptx`.
