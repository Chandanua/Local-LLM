# Training the brain on this laptop (only when it pays)

Recipes and practice (Settings, Brain, "Practise at night") are the real training and cost nothing. A training of the model itself is for a habit that recipes do not fix,
and only with **500 good examples or more**. Settings count them. Your graphics card (6 GB) is too small: Unsloth names about 10 GB for a 4B model and
[advises against the 4-bit way for Qwen3.5](https://unsloth.ai/docs/models/qwen3.5/fine-tune). A free Google Colab computer is big enough.

**Not tried yet.** The notebook was written from Unsloth's own pages on 23 December 2026 and only checked for valid Python. No training has been run with it.

## Which jobs count as a good example
A finished job in a folder of its own (never one of your projects), done from start to end by one brain that may teach, with few wrong turns, not corrected by you afterwards,
and with nothing private in it: no name, mail, phone number, key or address, nothing from the screen or the clipboard, nothing about health, money troubles or sad things.

| Brain | May teach? | Why |
|---|---|---|
| Qwen and Granite on this laptop | yes | Apache 2.0 |
| Qwen 3.8 27B at Groq | yes | [Apache 2.0](https://www.eweek.com/news/alibaba-qwen3-8-27b-license-apac-china/); at Groq [the answers belong to you](https://console.groq.com/docs/legal/services-agreement) |
| Nemotron 3 Ultra and 3.5 at OpenRouter | yes | [OpenMDW 1.1](https://www.linuxfoundation.org/press/linux-foundation-releases-openmdw-1.1-nvidia-adopts-openmdw-for-cosmos-isaac-gr00t-ising-and-nemotron-ai-model-families) sets no rules for what the model writes |
| GPT-OSS, Gemini, Gemma, Claude | no | your rule: never answers from OpenAI, Google or Claude |
| GLM 5.3 | no | [a licence of its own](https://thenewstack.io/zai-glm-weights-license/), not read in full |
| services you connected | no | their terms are not checked |

## The steps
1. Settings, Brain, "Write the examples into a folder" (it appears at 500). Jarvis makes `training\` in its data folder: `examples.jsonl`, `start.json`, the notebook and this page.
2. **Open `examples.jsonl` and look through it.** From step 3 on your examples are on a computer of Google. That is your decision, Jarvis never sends them.
3. Open https://colab.research.google.com, upload `jarvis-training.ipynb`, choose Runtime, Change runtime type, T4 GPU, and run the cells from top to bottom. It ends with a download, a `.gguf` file of about 2.7 GB.
4. Put it beside the old brain. The old one stays. In PowerShell, in the folder with the file (here called `jarvis.gguf`):
   ```powershell
   docker cp jarvis.gguf ollama-local:/tmp/jarvis.gguf
   docker exec ollama-local sh -c "ollama show qwen3.5:4b --modelfile | sed '0,/^FROM .*/s||FROM /tmp/jarvis.gguf|' > /tmp/Modelfile && ollama create jarvis:4b -f /tmp/Modelfile && rm /tmp/jarvis.gguf /tmp/Modelfile"
   ```
   Only the first `FROM` line changes. The second one is the part that sees pictures, and the rest are the settings of the old brain.
5. Let the exam decide, on an evening when the laptop is free:
   ```powershell
   cd E:\Projects\Local-LLM\backend; node eval/everyday/contest.mjs --base qwen3.5:4b --others jarvis:4b
   ```
   It wins only with **at least 2 more finished jobs**, no more false claims and not more than 25% slower. Then write `CHAT_MODEL=jarvis:4b` into `backend\.env`.
   If it does not win: `docker exec ollama-local ollama rm jarvis:4b`, and nothing has changed.
