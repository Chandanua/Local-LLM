# Part 5: "Jarvis", with the window closed (2 January 2027)

## What he gets
He says "Jarvis, open Notepad" from anywhere. A light runs round the screen, a soft chime, his words stand in a small capsule, Jarvis does it and says one short sentence. Then he listens 8 more seconds (a switch on the Voice page turns this off). Mute lets go of the microphone.

## The pieces
1. **Ear page** (hidden window of the app, `desktop/src/ear/`): the only owner of the microphone. No token, no network, no files. It turns sound into 16 kHz pieces of 0.1 s and hands them to the app. Mute or "wake up off" closes the window: then Windows itself says that nobody uses the microphone.
2. **Ear process** (`backend/src/voice/ear-worker.mjs`, started by the app with the same Node as the backend): gets the pieces on stdin, answers events on stdout. It keeps 2 seconds in memory, never on disk, and has no way out to the network. Two small detectors (sherpa-onnx, 3 MB each, side by side) wait for the name; one alone heard 96 of 100 clean but only 85 with noise, both together 99 and 96. It is a process of its own because its library and Kokoro's bring the same `onnxruntime.dll` in two versions: loaded together, the second one fails (measured).
3. **Second check:** only after the detector says "maybe", the sentence goes to the speech model on this laptop (`/api/stt`). The name is in it (by sound): the rest is the order. Only the name: chime, then up to 8 seconds for the order. No name: everything goes quiet again, no answer, nothing stored.
4. **Talk:** the chat page (it lives hidden when the window is closed) runs the talk with the same rules as the "Talk to Jarvis" button: cutting in, "stop", Yes/No by voice. Only the source of the sound changes.
5. **Light window** (`desktop/src/glow/`): see-through, clicks go through, never takes the keyboard. Light round the edge, capsule with the words.
6. **In a call** (another app uses the microphone; Windows keeps a list, we only read it): no voice and no chime, only the capsule for about 4 seconds. Nothing said in a call is carried out.
7. **PC locked:** the microphone is closed until somebody unlocks it.

## Nothing before the word
Before the name the sound exists only in the 2-second loop in the memory of the ear process. No file, no log line, no request. A test listens for requests while speech without the name is played.

## Gates (written before the first run)
| What | Gate | Measured (2 January 2027) |
|---|---|---|
| Name heard (made-up voices, 30 speakers, clean and with noise 15 dB lower) | 95 of 100 | ear alone, voices it was not tuned on: 100.0 clean, 98.5 noisy; ear, speech model and name rule together: 100 clean, 96.2 noisy (noisy: with the old spellings) |
| False wakes after both checks, LibriSpeech test-clean | at most 1 in 8 hours | 0 in 5.4 hours (40 speakers, 2,620 clips, 2 January; the ear itself never even said "maybe". Control: 20 of 20 "Jarvis" clips put behind the same speech were noticed) |
| Light after the end of the word | 300 ms | **missed: 738 ms** in the packed app (2 January, `eval/page/light.mjs`, 12 of its 13 checks passed). About 450 ms of it is the ear itself: it needs that much sound after the word before it is sure. Two other ways were tried, neither was quicker, so the sure ear stays |
| CPU of the ear while waiting | 3 % | 2.57 % |
| Spoken commands written down right | 18 of 20 | 20 clean, 19 noisy |
| First sound of the answer | goal 2 s, middle value never above 3 s | 2.78 s (12 questions, `eval/voice/first-sound.mjs`, 2 January; 2.1 fastest, 8.2 slowest: twelve new talks in 90 seconds filled the model server and it was loaded again; in one talk that does not happen). Hearing 0.28, first word 0.5, making the first piece 1.4 to 1.7. No pause over 0.6 s at 32 joins |
| Sound files left on disk | 0 | not run yet |

Honest note: the name rule (`name.js`) was written while looking at the same 496 made-up clips, so its numbers are a little too kind. Real speech decides.

## Which speech model
| | base.en | small.en |
|---|---|---|
| Name found, clean | 94.6 (old rule), 99.7 (new rule) | 99.7 (old rule) |
| Commands right, clean | 20 of 20 (new rule) | 20 of 20 |
| Time for one sentence, middle / slowest 1 in 20 | 0.91 s / 0.96 s | 3.25 s / 3.52 s |

Since 2 January the speech model is told how long the sound is (`windowOf` in `src/voice/stt.js`): `base.en` needs 0.37 s in the whole chain instead of 0.91 s and gets 99.5 of 100 commands right (before 98.9), 20 of 20 commands, 1 of 46 words that only sound like the name gets through.

`small.en` alone takes longer than the whole first sound may take, so `base.en` listens in a talk and `small.en` writes the lectures.

Lectures (`eval/voice/lecture-heard.mjs`, 12 long pieces of LibriSpeech, 2 January; gate 90 of 100 words in a noisy room, under 30 s for one minute of speech): `small.en` 97.4 clean, 95.9 noisy, 8.2 s a minute. `base.en` 95.7 and 94.5, 2.4 s a minute.

Notes from a lecture (`eval/voice/notes.mjs`, two made-up lectures with chatter in them, laptop brain, 2 January; gate 7 of 10 things that matter in each, nothing wrong, 2 cards): 9 of 10 and 9 of 10, both lectures in one go 17 of 20, nothing wrong, 6 to 17 s. The brain reads 450 words at once: with 1100 it made 3 points and 3 cards from two lectures, now 10 and 7.

## Which voice speaks (`eval/voice/which-voice.mjs`, 23 sentences, nothing was played)
| Voice | Words right, quiet / noisy room | Pauses inside an answer up to 0.6 s, cut as in the app |
|---|---|---|
| **bm_daniel (chosen)** | 100 / 100 | 100 of 100 |
| bm_lewis | 100 / 99.1 | 100 of 100 |
| bm_george | 99.5 / 98.6 | 100 of 100 |
| bm_fable | 100 / 99.5 | 55.6 of 100 |

Gates: 95 words, 90 pauses, every sentence within 3 dB (0.1 measured). Long sentences are now cut at a comma; before, a comma with a space behind it was never seen and he stopped in the middle of a thought.

## How willing the ear is (set by "Teach Jarvis my voice")
| Level | Name, unseen voices, clean / noisy | Words that only sound like it, clean / noisy (of 93, before the second check) |
|---|---|---|
| 0 (start) | 100.0 / 98.5 | 9 / 7 |
| 1 | 99.5 / 99.0 | 10 / 10 |
| 2 | 100.0 / 99.0 | 12 / 10 |

## The name said alone (2 January 2027), goal 9 of 10: reached with made-up voices
| "Jarvis" alone, level 0 | Old spellings | New spellings |
|---|---|---|
| Indian-sounding voices, the clips it was tuned on | 13 of 24 | 23 of 24 |
| Indian-sounding voices, new clips, not used for tuning | 28 of 40 (old ones and the new ones together) | 40 of 40 |
| The four other voices, new clips | 40 of 40 (together) | 40 of 40 |
| Whole chain (ear, then the speech model writes "Jarvis"), Indian-sounding, both sets | not measured | 62 of 64 |

Why: the detector follows only four guesses at a time. Five spellings of the same name pushed each other out; one that caught 21 of 24 alone caught 15 in a list of seven. Now there are two (`SOUNDS` in `wake.js`), and one more for the second model.
The price: of 93 words that only sound like the name, the first check lets 9 through instead of 6. After the second check 2 of 93 get through (before: 1), both the same sentence, said by two Indian-sounding voices ("..., open the door").
Not the reason: how loud it is, or perfect silence around it (a small noise floor gave 38 to 41 of 48 instead of 37). More guesses (8 or 16) hears everything too, but lets 22 to 45 of the 93 through.
The lesson "Teach Jarvis my voice" (`eval/voice/taught.mjs`): 3 of 3 voices green (30 of 30 steps, no more near words taken, 0 files left); the fourth voice ran out of time. It did not help these voices: the name was found as often after it as before.

## Not now
"Teach Jarvis my voice" and "Only my voice" (part 7). His own recordings decide in the end; until then the numbers come from made-up voices.
