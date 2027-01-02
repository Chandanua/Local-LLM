# The safety look of 2 January 2027 (evening, after the extras of part 7)

Done by reading the code of each part and by trying bad examples on it. Nothing of the owner's real files, chats or mail was opened. For each part: what a bad file, page or text can make him do, what leaves the laptop, what stays on the disk, what was tried.

## Found and repaired
| What | Before | Now | Test |
|---|---|---|---|
| A tiny Office file inside a skill | kept Jarvis busy for hours (a search began again at every tag) | looked at in under half a second | `teach-office.test.js` |
| A command hidden in such a file (in a remark, in CDATA, under another prefix or in a part with an odd name) | passed | found: what a link IS counts, not what the file is called | `teach-office.test.js` |
| An Office file made in a job that gets something from the internet, or starts something, when he opens it | was handed over | stays in the work folder, with the reason. His own links to files on this PC are no fault | `deliver.test.js` |
| The second way a file reaches him (a job that forgot to save it) | skipped the checks of the first way | one door for both; the copy he gets is the one that was looked at | `deliver.test.js`, `chat-do.test.js` |
| Marked text that closes its own frame in the question | possible | not possible | `help-selected.test.js` |
| A password manager's text on the clipboard ("do not keep") | was put back without that mark after Ctrl+Alt+S | such a clipboard is left alone | `selected.test.js` |
| Marked text without an end | went to the help window whole | cut at 20,000 letters | `selected.test.js` |
| Another program on port 8080 | got his speech, and its answer was taken for his words | he starts his own speech program on a free port; Windows says whose port it is before any sound goes there | `voice.test.js`, `eval/voice/own-ear.mjs` |
| A page or program made with somebody else's skill that can reach the internet | was handed over without a word | comes with one plain line that says so; code reads the file, no brain decides | `reaches.test.js`, `chat-do.test.js` |
| Dictation with a list of files in front | would have typed there | writes only into real text fields | `eval/page/dictate.mjs --window` |

## Part by part
**Skills from other people (zip files).** Judged from the list of contents before anything is unpacked: zip bombs, paths that climb out, links, the same name twice and parts that overlap are refused. The text is cleaned line by line by code. Programs that want the internet, start other programs, hide or delete are not kept; lists of allowed tools, hooks and rules are dropped. What is kept runs only in the work box, without network, and sees only the folder of the job. A program that came with such a skill is not saved on his PC; what it made is. Nothing leaves the laptop when one is added; in a job its text goes where the job goes (Offline: nowhere). On the disk: its folder among his skills, with Undo.

**Dictation into any app.** The microphone is open only while the keys are held. Never into a password field; one line, no control letters, never Enter; window and field are checked again every 40 letters; at most 4,000 letters. Nothing leaves the laptop, no sound is kept.

**Marked text.** Read only when he presses the keys, never in a password field. Only the brain on this laptop sees it, it has no tools, and the answer is shown as plain text. Nothing is stored or logged. The clipboard is put back as it was.

**Looks from a web page.** Only public addresses (every name and every redirect is checked), no bank pages, no cookies, nothing of the page is run. Out come only colours, a font and a roundness, each checked; at most 4 style sheets. Off in Offline mode and when "Read public web pages" is off. What leaves: a plain request to that site. What stays: the look, if he saves it.

**Lecture recordings.** Sound and text stay on this laptop, hearing and notes too, also in Smart and Online mode. What the lecturer says is material, never an order; the brain has no tools there and every line of the notes is checked against the text. The sound is deleted after the notes unless he keeps it. A removed lecture can come back for a week, then it is deleted.

**"Teach Jarvis my voice".** The clips lie in one folder of his data, no page can fetch them, they are never sent, and "Forget my voice" deletes them.

**Practice at night.** Only the laptop brain, only the work box without network, only its own folder; none of his files, no window, no web, no memory. Nothing it makes is handed over. It stops when he is back. This also holds for skills from other people.

**The screenshot button.** Opens Windows' own snipping tool, only after a real click in Jarvis's own page. Jarvis gets no picture until he pastes it.

## Tried with bad examples
- Skill files: bombs, broken zips, overlapping parts, YAML that grows, 200 kB of nasty text, nasty programs, Office files made to hang: all answered within 1.7 s.
- Pages and style sheets made to hang, or pointing to a file or an address of this PC: 1.6 s at most, nothing local was read.
- Lectures: 17 wrong names of a lecture or of an Undo, 9 broken sound files, 7 wrong pieces, a lecturer who gives orders together with a brain that obeys, a sentence of 300,000 words: refused or harmless, nothing outside the folder was touched.
- Real windows, test windows only: dictation 10 of 10, marked text 6 of 6, the screenshot button 4 of 4 (a page that asks without a click gets nothing).
