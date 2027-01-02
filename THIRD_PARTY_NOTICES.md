# Third-party notices

Local-LLM's own code is MIT-licensed (see `LICENSE`). The items below are separate works under their own licences.
Versions are the ones installed on 2 January 2027.

## Models used at runtime

These models are downloaded by the user through Ollama. They are not part of this repository.

| Model | Used for | Licence |
|-------|----------|---------|
| `qwen3.5:4b` | Chat model | Apache License 2.0 (as shown by `ollama show qwen3.5:4b --license`) |
| `qwen3.5:9b`, `granite4.2:3b`, `gemma4:e2b-it-qat` | Tried out in the contest of MASTER I 1B.8 (qwen3.5:9b only partly fits on the graphics card) | Apache License 2.0 (as shown by `ollama show <model> --license`, 24 December 2026) |
| `embeddinggemma` | Embeddings for RAG | Gemma Terms of Use, last modified March 24, 2025 (as shown by `ollama show embeddinggemma --license`). Read the full terms before redistributing the model. |

If Meta Llama 3 is ever configured, its licence requires the notice "Built with Meta Llama 3".

## Pages that are asked for fresh facts (MASTER I 3.10)

Only when he asks for such a fact, and never with anything but the words of the question. The answer names the page.

| Source | What for | Terms |
|--------|----------|-------|
| Open-Meteo (api.open-meteo.com) | Weather, places | Data under CC BY 4.0; free for non-commercial use |
| GeoJS (get.geojs.io) | The town of the internet connection, only when he has not told his; at most every six hours. It sees only the internet address | Free of charge, no key, "you must not use an excessive amount"; its data comes from MaxMind's GeoLite database |
| endoflife.date, PyPI, npm, GitHub | Version numbers | Open interfaces, no key |
| frankfurter.dev | Bank rates of the European Central Bank | Open interface, no key |
| The Hindu, BBC | News, from their public RSS feeds: title and link | For personal reading |
| Wikipedia, Stack Overflow | Facts, the text of an error | Texts under CC BY-SA 4.0 |

## Voice (all of it runs on the laptop)

Models and programs lie outside this repository (`D:\whisper`, `D:\kokoro`, `D:\sherpa`).

| Item | Used for | Licence |
|------|----------|---------|
| whisper.cpp (`whisper-server.exe`), models `ggml-base.en.bin` and `ggml-small.en.bin` (OpenAI Whisper, converted by ggerganov) | Speech to text | MIT |
| Kokoro-82M v1.0, ONNX (onnx-community) | His voice | Apache-2.0 |
| kokoro-js 1.2.1, @huggingface/transformers 3.8.1 | Run Kokoro | Apache-2.0 |
| phonemizer 1.2.1 (npm) | Letters to sounds for Kokoro | Apache-2.0; it carries eSpeak NG, which is GPL-3.0-or-later |
| sherpa-onnx-node 2.0.4, sherpa-onnx-win-x64 (k2-fsa) | Hears the word "Jarvis" | Apache-2.0 (brings ONNX Runtime, MIT) |
| `sherpa-onnx-kws-zipformer-zh-en-3M-2025-12-20` and `sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01` (k2-fsa) | Models for that word | Apache-2.0 |
| Silero VAD (`silero_vad.onnx`, and the copy inside @ricky0123/vad-web 0.0.31) | Speech or silence | MIT (vad-web: ISC) |
| LibriSpeech test-clean (openslr.org/12) | Test only: 5 hours of read books, to count false wakes | CC BY 4.0 (V. Panayotov, G. Chen, D. Povey, S. Khudanpur) |

## OCR language data

| Item | Licence | Notes |
|------|---------|-------|
| Tesseract `eng.traineddata` (English) | Apache-2.0 | Installed by the user into the data folder; read locally, not downloaded by the app; not committed to git (`*.traineddata` is ignored). |

## npm dependencies

Installed packages directly listed in `backend/package.json` and `frontend/package.json`. Their own sub-dependencies carry their own licences; run `npm ls` in each folder to list them. All of them were looked at on 2 January 2027: free licences only. The one with a condition is the picture library libvips inside `sharp` (LGPL-3.0-or-later): it is a separate file that anyone may exchange, and it is not changed here.

| Package             | Version       | Licence  | Used by         |
|---------------------|---------------|----------|-----------------|
| cors                | 2.8.6         | MIT      | backend (runtime) |
| express             | 4.22.3        | MIT      | backend (runtime) |
| multer              | 1.4.5-lts.2   | MIT      | backend (runtime) |
| pdf-parse           | 1.1.4         | MIT      | backend (runtime) |
| tesseract.js        | 4.1.4         | Apache-2.0 | backend (runtime) |
| @anthropic-ai/sdk   | 1.22.0        | Apache-2.0 | backend (runtime), loaded only when he has connected Claude with his own key (MASTER I 1B.9). Brings json-schema-to-ts, ts-algebra, standardwebhooks, @stablelib/base64, @babel/runtime (MIT) and fast-sha256 (Unlicense) |
| @modelcontextprotocol/sdk | 1.32.2 | MIT | backend (runtime) |
| @modelcontextprotocol/server-filesystem | 2.2.0 | "SEE LICENSE IN LICENSE", a file the package does not bring; the project (github.com/modelcontextprotocol/servers) is moving from MIT to Apache-2.0 | backend (runtime) |
| @playwright/mcp | 0.0.88 | Apache-2.0 | backend (runtime) |
| better-sqlite3 | 13.2.0 | MIT | backend (runtime) |
| croner | 11.1.0 | MIT | backend (runtime) |
| diff | 9.0.0 | BSD-3-Clause | backend (runtime) |
| jsonrepair | 3.15.0 | ISC | backend (runtime) |
| mammoth | 1.13.1 | BSD-2-Clause | backend (runtime) |
| sqlite-vec | 0.1.9 | MIT or Apache-2.0 | backend (runtime) |
| zod | 4.6.7 | MIT | backend (runtime) |
| highlight.js | 11.11.2 | BSD-3-Clause | frontend (runtime) |
| onnxruntime-web | 1.22.0 | MIT | frontend (runtime) |
| react-markdown | 10.1.0 | MIT | frontend (runtime) |
| rehype-highlight | 7.0.2 | MIT | frontend (runtime) |
| remark-gfm | 4.0.1 | MIT | frontend (runtime) |
| react               | 18.3.1        | MIT      | frontend (runtime) |
| react-dom           | 18.3.1        | MIT      | frontend (runtime) |
| @fontsource-variable/geist | 6.0.2 | OFL-1.1 | frontend (runtime) |
| @fontsource-variable/geist-mono | 6.0.2 | OFL-1.1 | frontend (runtime) |
| @fontsource-variable/sora | 6.0.2 | OFL-1.1 | frontend (runtime) |
| @vitejs/plugin-react-swc | 3.11.0 | MIT      | frontend (dev) |
| autoprefixer        | 10.4.24       | MIT      | frontend (dev) |
| postcss             | 8.5.6         | MIT      | frontend (dev) |
| tailwindcss         | 3.4.19        | MIT      | frontend (dev) |
| vite                | 4.5.14        | MIT      | frontend (dev) |
## Desktop app (desktop/, P5.4)

- Electron 45.8.2 (MIT): the desktop shell. The installer contains the Electron runtime, which includes Chromium and Node.js under their own licences (the licence files are inside the built app folder, `LICENSES.chromium.html`).
- electron-builder 26.18.0 (MIT): builds the Windows installer. Development-only; downloads the NSIS packaging tools when it runs.

## Python in the agent box (MASTER I, phase I1)

Installed inside the WSL distro `LocalLLM-Agent` as the user `agent` (no root) by `tools/agent-sandbox/setup-python.sh`, on 2026-12-22.
Nothing here is committed to this repository or shipped in the app; the box's own Python 3.12 comes with Ubuntu 24.04.

- uv 0.14.0 (MIT OR Apache-2.0), from the astral-sh/uv GitHub release, sha256-pinned: makes the environment and adds packages.
- Packages (wheels only, from pypi.org), in `/home/agent/.jarvis/py`:

| Package | Version | Licence |
|---------|---------|---------|
| qrcode | 8.3.1 | BSD-3-Clause |
| pillow | 13.0.0 | MIT-CMU (HPND) |
| pandas | 3.1.2 | BSD-3-Clause |
| numpy | 2.5.5 | BSD-3-Clause (bundled parts: 0BSD, MIT, Zlib, CC0-1.0) |
| openpyxl | 3.1.5 | MIT |
| XlsxWriter | 3.3.7 | BSD-2-Clause |
| python-docx | 1.2.0 | MIT |
| python-pptx | 1.0.2 | MIT |
| pypdf | 7.4.2 | BSD-3-Clause |
| pdfplumber | 0.11.11 | MIT |
| reportlab | 5.1.3 | BSD-3-Clause |
| matplotlib | 3.11.2 | Matplotlib License (PSF-based, BSD-compatible) |
| requests | 2.34.2 | Apache-2.0 |
| beautifulsoup4 | 4.15.0 | MIT |
| lxml | 6.2.1 | BSD-3-Clause |
| opencv-python-headless | 5.1.0.95 | Apache-2.0 (the wheel bundles FFmpeg under LGPL-2.1, used as a shared library) |
| imageio-ffmpeg | 0.8.2 | BSD-2-Clause (bundles an FFmpeg program, LGPL/GPL, run as its own program) |

Pulled in by those: certifi 2026.11.20 (MPL-2.0), cffi 2.1.1 (MIT-0), charset-normalizer 3.5.3 (MIT), contourpy 1.4.0 (BSD-3-Clause),
cryptography 51.0.1 (Apache-2.0 OR BSD-3-Clause), cycler 0.12.1 (BSD-3-Clause), et_xmlfile 2.0.0 (MIT), fonttools 4.69.1 (MIT),
idna 3.22 (BSD-3-Clause), kiwisolver 1.5.1 (BSD-3-Clause), packaging 26.4 (Apache-2.0 OR BSD-2-Clause), pdfminer.six 20260107 (MIT),
pycparser 3.12 (BSD-3-Clause), pyparsing 3.3.4 (MIT), pypdfium2 5.16.0 (BSD-3-Clause, Apache-2.0; bundles PDFium), python-dateutil 4.0.0
(BSD-3-Clause), soupsieve 4.1.6 (MIT), typing_extensions 4.16.0 (PSF-2.0), tzdata 2026.6 (Apache-2.0), urllib3 2.8.1 (MIT).

## Development-only tools

Not shipped with the app and not needed to run it.

- playwright-core (Apache-2.0), already in `backend/node_modules`: drives the packed app and a headless Microsoft Edge in the everyday exam
  (`backend/eval/everyday/`). Uses the Edge that is installed on the PC; downloads no browser.

- `qwen2.5-coder:7b` via Ollama: a local helper model used during development. It keeps its own licence.
- OmniRoute free cloud models (for example Google Gemini free tier, Groq, OpenRouter free models): used only for plain-text development questions, under each provider's terms.
