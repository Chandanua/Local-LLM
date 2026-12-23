# 🧠 Local-LLM — Private AI Chat Assistant

A **fully local, privacy-first AI chat application** powered by [Ollama](https://ollama.com) and the Qwen3.5 4B model. The app itself calls no cloud APIs and no data leaves your machine — your conversations stay yours.

Built with a React + Vite frontend and a Node.js/Express backend, Local-LLM delivers a ChatGPT-style experience that runs on your own hardware. It is a work in progress: a private local assistant that is being grown step by step.

---

## ✨ Key Features

### 💬 Conversational Chat
- **Persistent chat history** — Conversations are saved to disk as JSON files and survive server restarts. Your message is saved before the model is called; if no answer comes, it stays in the chat with a Retry button.
- **Multi-chat support** — Create, rename, switch between, and delete chat sessions via a sidebar.
- **Typing animation** — The reply is generated in full first, then shown with a typing animation. Real token streaming is not built yet.
- **Context-aware** — Sends as much of the chat as fits the model's context window; older turns are folded into a short running summary.
- **Stop and Continue** — Stop an answer at any time; an answer cut off at the length limit can be continued.
- **Markdown answers** — Highlighted code blocks with a Copy button each, tables and lists. Raw HTML stays text and images are never fetched.

### 🎭 Developer Modes
Pick one of **five personality modes** in the chat box; each chat remembers its mode until the page is reloaded.

| Mode | What it does | Temperature |
|------|--------------|-------------|
| **Dev Buddy** | Working answer first, then one tip | 0.6 |
| **Mentor** | Plain explanation, code, a common mistake, one check question | 0.5 |
| **Code Reviewer** | Issues by severity with the fix as code; no padding | 0.2 |
| **Debugger** | Likely causes with evidence, the fastest check, then the fix | 0.2 |
| **Optimizer** | Unnecessary work and slow paths, with gain and cost | 0.3 |

The prompt texts are files in `backend/src/llm/prompts/`. Each answer records a `prompt_version` (a hash of those files).

### 📎 RAG (Retrieval-Augmented Generation)
Upload documents and ask questions grounded in their content:

- **Supported file types:**
  - 📄 **PDFs** — Extracted via `pdf-parse`
  - 🖼️ **Images** — offline OCR via `Tesseract.js` (screenshots, scanned pages saved as images)
  - 💻 **Code files** — `.js`, `.ts`, `.py`, `.java`, `.go`, `.rs`, `.rb`, `.php`, `.html`, `.css`, `.json`, `.sql`, `.sh`, and more
  - 📝 **Documents** — `.txt` and `.md` (Word and PowerPoint files are not parsed yet)
- **Smart chunking** — Content is split differently based on file type (code is grouped by function/class, documents by paragraph, OCR by cleaned lines).
- **Hybrid retrieval** — Combines vector similarity (via Ollama embeddings) with keyword scoring for more accurate results.
- **Confidence threshold** — If retrieval quality is too low, the system says "I don't have enough reliable information" instead of answering from weak matches.
- **Multi-file upload** — Attach up to 10 files (10 MB each) in a single upload. Each file shows whether it could be read; nothing is sent if one could not.
- **Attachments are kept in memory only** — after a backend restart, attach the files again.

### 🎤 Voice Input
- **Speech-to-text** — Click the microphone to dictate your messages using the browser's built-in Web Speech API.

### 📸 Screenshot Capture
- **Screen capture** — Take a screenshot directly from the chat input, which is then OCR'd and indexed for RAG.

### 🔒 Fully Local & Private
- All processing happens on `localhost` — the app makes no external API calls.
- The API listens only on `127.0.0.1` and every `/api` request needs a secret token.
- Chat history is stored as plain JSON files on your local drive.
- Embeddings are generated locally via Ollama.

---

## 🏗️ Architecture

```
Local-LLM/
├── backend/                 # Node.js + Express API server
│   ├── server.js            # Starts the app: config, listen, startup checks
│   ├── app.js               # Express app — routes, RAG pipeline, chat
│   ├── src/                 # config, chat (context, summary, titles), llm (incl. prompts), rag, lib, ocr, health
│   ├── test/                # Unit and route tests (npm test, no Ollama needed)
│   ├── eval/                # Measurement and security-check scripts
│   ├── .env.example         # Settings template (copy to .env)
│   ├── eng.traineddata      # Tesseract OCR language data (local copy, not in git)
│   └── package.json
│
├── frontend/                # React + Vite SPA
│   ├── src/
│   │   ├── App.jsx          # Root component — chat state management
│   │   ├── main.jsx         # React entry point
│   │   ├── index.css        # Global styles
│   │   ├── components/
│   │   │   ├── Sidebar.jsx      # Chat list, new chat, rename/delete
│   │   │   ├── ChatWindow.jsx   # Active chat view
│   │   │   ├── ChatInput.jsx    # Input bar — text, files, voice, modes
│   │   │   ├── MessageBubble.jsx# Individual message rendering
│   │   │   └── MessageList.jsx  # Scrollable message container
│   ├── vite.config.js       # Vite config with API proxy (adds the token)
│   ├── tailwind.config.cjs  # TailwindCSS configuration
│   ├── postcss.config.cjs   # PostCSS configuration
│   └── package.json
│
├── docs/                    # STATUS.md (progress) and worker log
├── tools/                   # worker.mjs - helper for free AI workers (development only)
├── LICENSE
├── THIRD_PARTY_NOTICES.md
└── README.md
```

### How It Works

```
┌──────────────┐     HTTP      ┌──────────────┐     HTTP      ┌──────────────┐
│   Frontend   │ ────────────► │   Backend    │ ────────────► │    Ollama    │
│  React/Vite  │ ◄──────────── │  Express.js  │ ◄──────────── │ (qwen3.5:4b) │
│  Port 5173   │    JSON       │  127.0.0.1   │    JSON       │  Port 11434  │
│              │               │  Port 3001   │               │              │
└──────────────┘               └──────┬───────┘               └──────────────┘
                                      │
                               ┌──────┴───────┐
                               │  Local Disk  │
                               │  D:\LLM storage\
                               │  ├── chats/  │
                               │  └── memory/ │
                               └──────────────┘
```

1. **Frontend** sends user messages to the backend via `/api/chat` (the Vite dev proxy adds the secret token).
2. **Backend** retrieves conversation history, builds a system prompt based on the selected mode, optionally injects RAG context from uploaded files, and forwards everything to Ollama.
3. **Ollama** runs the Qwen3.5 4B model locally and returns the response.
4. **Backend** saves your message before calling the model, then saves the answer and sends it back to the frontend.
5. **Frontend** renders the response with a typing animation.

---

## 🛠️ Tech Stack

### Backend
| Technology | Purpose |
|------------|---------|
| **Node.js** | Runtime environment |
| **Express.js** | HTTP API framework |
| **Ollama** | Local LLM inference (`qwen3.5:4b`) + embeddings (`embeddinggemma`) |
| **pdf-parse** | PDF text extraction |
| **Tesseract.js** | OCR for image files |
| **Multer** | Multipart file upload handling |
| **Crypto** | Session ID + chat ID generation |

### Frontend
| Technology | Purpose |
|------------|---------|
| **React 18** | UI component library |
| **Vite 4** | Fast dev server + bundler |
| **TailwindCSS 3** | Utility-first styling |
| **SWC** | Fast JSX compilation (via `@vitejs/plugin-react-swc`) |
| **Web Speech API** | Browser-native voice input |

---

## 📋 Prerequisites

Before running the project, ensure you have:

1. **Node.js** 22 or later — [Download](https://nodejs.org/)
2. **Ollama** 0.40 or later, running on `127.0.0.1:11434` (Docker or native) — [Install Ollama](https://ollama.com/download)
3. **Required Ollama models** pulled:

```bash
# Chat model
ollama pull qwen3.5:4b

# Embedding model (used for RAG)
ollama pull embeddinggemma
```

If Ollama runs in Docker, run the same commands inside the container, for example `docker exec ollama-local ollama pull qwen3.5:4b`.

4. **Storage directory** — Chats and the profile are stored in `D:\LLM storage` by default. Change it with `DATA_DIR` in `backend/.env`. The backend creates the folders it needs.

5. **OCR language data** (only for reading images) — download [`eng.traineddata`](https://github.com/tesseract-ocr/tessdata_fast) and put it in `<DATA_DIR>\tessdata\`. The app reads it from there and never downloads it itself.

---

## 🚀 Getting Started

### 1. Clone the Repository

```bash
git clone https://github.com/Chandanua/Local-LLM.git
cd Local-LLM
```

### 2. Configure the Backend

Copy the settings template and set a secret token (32 or more characters). The backend refuses to start without it.

```bash
cd backend
copy .env.example .env      # Windows (use cp on macOS/Linux)
```

Generate a token and paste it as `API_TOKEN` in `backend/.env`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

### 3. Install & Start the Backend

```bash
cd backend
npm install
npm start
```

The backend listens on **http://127.0.0.1:3001** only (not on your network) and needs the token for every `/api` request.

### 4. Install & Start the Frontend

Open a new terminal:

```bash
cd frontend
npm install
npm run dev
```

The frontend starts on **http://localhost:5173**. Its dev proxy forwards `/api` requests to the backend and adds the token automatically (read from `backend/.env`; it is never put in the browser bundle).

### 5. Open the App

Navigate to **http://localhost:5173** in your browser and start chatting!

---

## 🔌 API Endpoints### 3. Install & Start the Backend

```bash
cd backend
npm install
npm start
```

The backend will start on **http://localhost:3001**.

### 4. Install & Start the Frontend

Open a new terminal:

```bash
cd frontend
npm install
npm run dev
```

The frontend will start on **http://localhost:5173** and automatically proxy API requests to the backend.

### 5. Open the App

Navigate to **http://localhost:5173** in your browser and start chatting!

---

## 🔌 API Endpoints

All endpoints are under `/api` and need the header `Authorization: Bearer <API_TOKEN>`.

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | Status of Ollama, both models, the data folder (always HTTP 200; check `ok`) |
| `GET` | `/api/profile` | Your profile |
| `PATCH` | `/api/profile` | Change `name`, `assistantName`, `tone`, `timezone`, `style` or `role`; applies to the next message |
| `GET` | `/api/chats` | List all saved chat sessions |
| `GET` | `/api/chats/:id` | Get a specific chat with full message history |
| `POST` | `/api/chats` | Create a new chat session (the server issues the id) |
| `PATCH` | `/api/chats/:id` | Rename a chat session (body: `{ "title": "..." }`) |
| `DELETE` | `/api/chats/:id` | Delete a chat session |
| `POST` | `/api/chat` | Send a message and receive an AI response (`chatId` must be an existing chat) |
| `POST` | `/api/chat/reset` | Reset the current session (history + RAG) |
| `POST` | `/api/upload` | Upload files for RAG indexing; returns `{ files: [{ name, status, chunks, chars, warnings }] }` |

Errors are always `{ "error": { "code", "message", "requestId" } }`.

### Chat Request Body

```json
{
  "message": "How do I center a div?",
  "mode": "dev_buddy",
  "chatId": "uuid-of-chat",
  "ragDebug": false
}
```

### Chat Response (server-sent events)

`POST /api/chat` answers with `text/event-stream`:

| Event | Data |
|-------|------|
| `meta` | `{ chatId, userMessageId, model, mode, sources }` |
| `token` | `{ t }` — the next piece of the answer |
| `done` | `{ messageId, usage: { in, out, finishReason, ttftMs, tokPerSec } }` |
| `error` | `{ code, message, requestId }` |

`mode` is one of `dev_buddy` (default), `mentor`, `code_reviewer`, `debugger`, `optimizer`; anything else is refused with HTTP 400.

Closing the request stops the model; what was written is saved and marked as stopped. A request that is refused
before the answer starts (bad input, unknown chat) gets a normal JSON error with its HTTP status.

## 🧪 RAG Evaluation

`npm run eval:rag` measures how well document search finds the right text. It uploads the files in
`backend/eval/fixtures/` (fictional documents) into a new chat, asks the 30 questions in `backend/eval/cases/rag.json`
and writes recall@1, recall@5, MRR and the score distribution to `backend/eval/results/`. Run it against a test
backend, never the one that holds your chats:

```powershell
# terminal 1, in backend/ (NUM_PREDICT=32 only shortens the answers, which the eval does not read)
$env:PORT=3002; $env:DATA_DIR="$env:TEMP\llm-eval"; $env:NUM_PREDICT=32
$env:TESSDATA_DIR="D:\LLM storage\tessdata"; npm start

# terminal 2, in backend/
npm run eval:rag -- --label after-my-change
npm run eval:diff -- baseline after-my-change
```

A request with `"ragDebug": true` gets the ranked chunks and the confidence in the `done` event.

---

## ⚙️ Configuration

### RAG Tuning (in `backend/server.js`)

| Constant | Default | Description |
|----------|---------|-------------|
| `MAX_RAG_DOCUMENTS` | `1000` | Max in-memory chunks per session |
| `EMBEDDING_MODEL` | `embeddinggemma` | Ollama embedding model name (set with `EMBED_MODEL` in `.env`) |
| `INITIAL_RETRIEVAL_K` | `10` | Top-K candidates from vector search |
| `FINAL_CONTEXT_CHUNKS` | `4` | Chunks injected into the prompt |
| `RAG_CONFIDENCE_THRESHOLD` | `0.35` | Below this, falls back to "I don't know" |
| `MAX_HISTORY_MESSAGES` | `20` | Rolling context window size |

### Environment Variables

Set these in `backend/.env` (template: `backend/.env.example`).

| Variable | Default | Description |
|----------|---------|-------------|
| `API_TOKEN` | none (required) | Secret token, 32+ characters, sent as `Authorization: Bearer ...` |
| `PORT` | `3001` | Backend port (loopback only) |
| `OLLAMA_HOST` | `http://127.0.0.1:11434` | Ollama server URL |
| `CHAT_MODEL` | `qwen3.5:4b` | Chat model |
| `EMBED_MODEL` | `embeddinggemma` | Embedding model (runs on CPU) |
| `DATA_DIR` | `D:\LLM storage` | Folder for chats and profile |
| `NUM_CTX` | `32768` | Context window tokens |
| `NUM_PREDICT` | `2048` | Max tokens generated per reply |
| `KEEP_ALIVE` | `30m` | How long Ollama keeps models loaded |
| `MODEL_KEEPS_MB` | `1500` | The model server keeps old talks in memory. When Jarvis counts more than this, he loads the model again before the next talk (about 2 s). `0`: never, for a server that has its own limit (`LLAMA_ARG_CACHE_RAM`) |
| `ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Browser origins allowed to call the API |
| `HOST` | `127.0.0.1` | Listen address. Only `127.0.0.1`, `::1` or `localhost` are accepted |
| `OLLAMA_TIMEOUT_MS` | `120000` | Give up on an Ollama request after this many ms |
| `OCR_LANG` | `eng` | OCR language for images (for example `eng+deu`) |
| `TESSDATA_DIR` | `<DATA_DIR>\tessdata` | Folder with `<lang>.traineddata` files; OCR reads them locally and never downloads |
| `MAX_UPLOAD_MB` | `10` | Largest single upload in MB |
| `RAG_DEBUG` | `0` | Set to `1` (or `true`) to log, per question, which chunks document search ranked first (file names and scores) |

A wrong value (for example `NUM_CTX=abc`) stops the backend at startup with a message naming the variable.

---

## 📁 Data Storage

All data is stored locally on your machine, in `DATA_DIR` (default `D:\LLM storage`):

```
D:\LLM storage\
├── chats/                   # One JSON file per chat session (+ .tombstones.json for deleted ids)
│   ├── <uuid>.json
│   └── ...
└── memory/
    └── profile.json         # Persistent user profile (name, tone, style)
```

### Profile Memory

The backend keeps a profile file at `<DATA_DIR>\memory\profile.json`. It is created with defaults on first start. Change it
with `PATCH /api/profile` or by hand; the next message uses it. The model does not learn or update it by itself.

```json
{
  "name": "the user",
  "assistantName": "Jarvis",
  "tone": "smart, calm, practical, a little playful when it fits",
  "style": "clean, minimal, practical answers",
  "role": "",
  "timezone": "your system time zone"
}
```

`name`, `assistantName`, `tone` and `timezone` are part of the system prompt. `style` and `role` are stored for later.

---

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

---

## 📌 Project status

P0 done; P1 code done (P1.1 to P1.6), waiting for a browser check; see `docs/STATUS.md` for progress.

---

## 📄 License

MIT covers this repository's code. Models and language data are under their own licences; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---

<p align="center">
  Built with ❤️ for developers who value privacy and local-first AI.
</p>
