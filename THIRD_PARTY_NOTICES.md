# Third-party notices

Local-LLM's own code is MIT-licensed (see `LICENSE`). The items below are separate works under their own licences.
Versions are the ones installed on 2026-12-12.

## Models used at runtime

These models are downloaded by the user through Ollama. They are not part of this repository.

| Model | Used for | Licence |
|-------|----------|---------|
| `qwen3.5:4b` | Chat model | Apache License 2.0 (as shown by `ollama show qwen3.5:4b --license`) |
| `embeddinggemma` | Embeddings for RAG | Gemma Terms of Use, last modified March 24, 2025 (as shown by `ollama show embeddinggemma --license`). Read the full terms before redistributing the model. |

If Meta Llama 3 is ever configured, its licence requires the notice "Built with Meta Llama 3".

## OCR language data

| Item | Licence | Notes |
|------|---------|-------|
| Tesseract `eng.traineddata` (English) | Apache-2.0 | Installed by the user into the data folder; read locally, not downloaded by the app; not committed to git (`*.traineddata` is ignored). |

## npm dependencies

Installed packages directly listed in `backend/package.json` and `frontend/package.json`. Their own sub-dependencies carry their own licences; run `npm ls` in each folder to list them.

| Package             | Version       | Licence  | Used by         |
|---------------------|---------------|----------|-----------------|
| cors                | 2.8.6         | MIT      | backend (runtime) |
| express             | 4.22.1        | MIT      | backend (runtime) |
| multer              | 1.4.5-lts.2   | MIT      | backend (runtime) |
| pdf-parse           | 1.1.4         | MIT      | backend (runtime) |
| tesseract.js        | 4.1.4         | Apache-2.0 | backend (runtime) |
| react               | 18.3.1        | MIT      | frontend (runtime) |
| react-dom           | 18.3.1        | MIT      | frontend (runtime) |
| @vitejs/plugin-react-swc | 3.11.0 | MIT      | frontend (dev) |
| autoprefixer        | 10.4.24       | MIT      | frontend (dev) |
| postcss             | 8.5.6         | MIT      | frontend (dev) |
| tailwindcss         | 3.4.19        | MIT      | frontend (dev) |
| vite                | 4.5.14        | MIT      | frontend (dev) |
## Desktop app (desktop/, P5.4)

- Electron 45.8.2 (MIT): the desktop shell. The installer contains the Electron runtime, which includes Chromium and Node.js under their own licences (the licence files are inside the built app folder, `LICENSES.chromium.html`).
- electron-builder 26.18.0 (MIT): builds the Windows installer. Development-only; downloads the NSIS packaging tools when it runs.

## Development-only tools

Not shipped with the app and not needed to run it.

- `qwen2.5-coder:7b` via Ollama: a local helper model used during development. It keeps its own licence.
- OmniRoute free cloud models (for example Google Gemini free tier, Groq, OpenRouter free models): used only for plain-text development questions, under each provider's terms.
