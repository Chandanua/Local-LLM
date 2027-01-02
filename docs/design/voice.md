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
| What | Gate |
|---|---|
| Name heard (made-up voices, 30 speakers, clean and with noise 15 dB lower) | 95 of 100 |
| False wakes after both checks, LibriSpeech test-clean | at most 1 in 8 hours |
| Light after the end of the word | 300 ms |
| CPU of the ear while waiting | 3 % |
| Spoken commands written down right | 18 of 20 |
| First sound of the answer | goal 2 s, middle value never above 3 s |
| Sound files left on disk | 0 |

## Not now
"Teach Jarvis my voice" and "Only my voice" (part 7). His own recordings decide in the end; until then the numbers come from made-up voices.
