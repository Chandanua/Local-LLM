# Jarvis (Local-LLM)

A private assistant that lives on one Windows laptop. You write or say what you want; he answers, makes files, works in folders, looks things up and runs programs in a closed box. The brain is a small model on the laptop's own graphics card. Online brains can help, but only when you allow it.

This is a personal project in work. What works today, with real numbers and known faults: [docs/STATUS.md](docs/STATUS.md).

## What he can do

- **Talk and write.** Answers come word by word, with code, tables and sources. Every chat is kept on the laptop.
- **Make things.** Word, Excel, PowerPoint, PDF, web pages, charts, pictures and QR codes. The file is a chip under the answer and opens beside the chat.
- **Work in your folders.** He reads and changes files only in folders you gave him through Windows' own folder window. Every change can be undone.
- **Read your documents.** PDF, pictures with text in them (Tesseract), code and text, with the place in the file as the source.
- **Look things up.** From open sources, with the links. He says so when he finds nothing.
- **Learn.** Show him how you want a thing done and he keeps it as a skill. The Skills page shows, changes, turns off or forgets everything you taught.
- **Listen and speak.** Say "Jarvis", also with the window closed. Hearing and speaking run on the laptop. Mute really closes the microphone.
- **Look the way you want.** Three themes, colours, sizes, and "Start editing" to change any text. Kit, a small pet, can walk on your desktop.

## Who thinks

| Layer | What | When |
|---|---|---|
| 1 | Ollama on the laptop (`qwen3.5:4b`) | always first |
| 2 | free online brains through your own OmniRoute | when you allow online help |
| 3 | a service you connect with your own key | only with a limit you set; it starts at 0 |

The four modes are Smart, Offline, Free and Online. In Offline nothing goes to an online brain.

## What keeps it safe

- The rules are code, not words to the model, and are the same for every brain.
- The **Control** page says what he may do alone and where he asks first. Some things stay locked whatever anybody tells him: his own rules, your keys, Windows itself.
- Programs he writes run in a separate Linux box (WSL) that sees only one work folder.
- Before anything goes to an online brain, your name, mail addresses, phone numbers, passwords and keys are taken out. "What was sent" under the answer shows it.
- The backend listens only on `127.0.0.1` and wants a secret token for every request.

## Parts

```
backend/    Node 22, Express. app.js holds the routes, src/ the logic, skills/ what he can make, test/ the tests, eval/ the measurements
frontend/   React 18, Vite, Tailwind. src/look/ holds the look
desktop/    Electron: the window, the tray, quick-ask, the ear, the light round the screen, Kit
docs/       STATUS.md (the truth of today), design/, prompts/ (the building plans)
tools/      a helper for free AI workers, used only while building
```

Data (chats, memory, undo copies) is an SQLite file and folders in `DATA_DIR`, by default `D:\LLM storage`.

## Setting it up

You need Windows 11, Node.js 22 and [Ollama](https://ollama.com) 0.40 or newer on `127.0.0.1:11434` (in Docker or not).

1. Get the models:

   ```bash
   ollama pull qwen3.5:4b
   ollama pull embeddinggemma
   ```

2. Copy `backend/.env.example` to `backend/.env` and put in a token of 32 or more characters as `API_TOKEN`. This makes one:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```

   All other settings are explained in the same file.

3. Install the three parts: `npm install` in `backend`, in `frontend` and in `desktop`.

4. Make the app. In `desktop`:

   ```bash
   npm run desktop:next
   ```

   It is then `desktop\dist-next\win-unpacked\Jarvis.exe`, and starts its own backend.

Wanted, but not needed to start:

- **Commands and programs:** a WSL distribution named `LocalLLM-Agent`.
- **Reading pictures:** [`eng.traineddata`](https://github.com/tesseract-ocr/tessdata_fast) in `<DATA_DIR>\tessdata\`.
- **Hearing:** whisper.cpp and a model in `D:\whisper`; the two "Jarvis" detectors in `D:\sherpa`.
- **Speaking:** `npm run tts:fetch` in `backend` gets the voice model.

Names, publishers and licences of all of these are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## For work on the code

```bash
cd backend  && npm start        # http://127.0.0.1:3001
cd frontend && npm run dev      # http://localhost:5173, adds the token by itself
cd backend  && npm test         # needs no model; a few tests use the WSL box
cd backend  && npm run lint
```

Measure against a test backend with its own `PORT` and `DATA_DIR`, never the one that holds your chats. Results go to `backend/eval/results/`.

## Licence

MIT for this code, see [LICENSE](LICENSE). Models, voices and language data have their own licences, see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
