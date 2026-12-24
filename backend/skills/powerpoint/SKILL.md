---
title: PowerPoint slides
about: Clean slides with charts and speaker notes
when: powerpoint, power point, pptx, ppt, slides, slide deck, presentation
maybe: seminar
not: in python, with python, using python, python script for, python program for, script that, script to, program that, program to, tool that, tool to
files: .pptx
scripts: slides.py, ../_shared/jarvis_say.py, ../_shared/look.py
first: slides.py read
---
Do not write python-pptx code yourself.
1. write_file `slides.md`:
```
# <title of the talk>
<name and class of the speaker>
## <title of one slide>
- <one short point>
- <another short point>
notes: <what to say on this slide>
```
2. `python .skills/slides.py make slides.md "<title of the talk>.pptx"`
3. Its line lists the slides. Nothing more to check: save it.

Replace everything in <...>. Leave out a line you have nothing for.

- As many slides as he said. If he said nothing: a title and five to seven.
- One idea on a slide, three to five points, at most ten words each. The long version goes into `notes:`.
- A chart only with numbers from him, his file or a page you have read, on its own line: `chart: bar; <first name>=<first number>, <second name>=<second number>`. Name the source in the notes. Never invent numbers; numbers made up to show the idea are called "example".
- A picture: `![](<picture file name>)` alone on its line. One picture or chart on a slide.
- Only if he gave you slides: `python .skills/slides.py read "<his slides>.pptx"` first.
- If he asks for a colour: add its code after the file name (such as C2445A).
