# Concepts from legacy Freya

Source material lives in the historical [freya mono `legacy/`](https://github.com/DataKnifeAI/freya/tree/main/legacy) tree (Compose, ComfyUI, SwarmUI, Ollama, MagicPrompt docs).

| Old Freya (`legacy/`) | This stack (peels) |
|-----------|------------|
| MagicPrompt (Ollama) | `/v1/assist` + OpenRouter (or vLLM chat URL) |
| ComfyUI / SwarmUI | Single Freya UI — no node graphs |
| Civitai manual download | Settings **Civitai API key** + search/install onto worker |
| Ollama chat models | OpenRouter chat models + Freya **router** (Llama 3.1 8B-class when Auto) |
| GPU UIs in-cluster | **External** `FreyaDiffusionWorker` URL → local GPU host (recommended); optional in-cluster GPU only if the cluster has one |

### Modality routing (legacy alignment)

Freya’s light **request router** classifies each chat/run/generate ask the way the old stack split work:

| Modality | Legacy | Freya today |
|----------|--------|-------------|
| **chat** | MagicPrompt Chat / local LLM | Agent converse / assist — no generate |
| **picture** | ComfyUI stills; Flux for NL, SDXL ecosystem for LoRAs | OpenRouter `/images` or local worker |
| **gif** | SwarmUI **video** output — not still-image | Classified; Diffusers multi-frame and/or OpenRouter short video |
| **video** | SwarmUI T2V/I2V | Discovery via `GET /v1/models` → `video`; OpenRouter T2V when configured |

Settings defaults (all **Auto**): Agent `openrouter/auto`, Image `auto` → Flux NL default, Router `auto` → a light instruct model. Pinned models always win over router suggestions.

Automation north star: user provides intent (and optionally API keys); Freya installs LoRAs and generates without folder clicking.

### Agent platform vs Studio

| Path | Who | Interview | Generate |
|------|-----|-----------|----------|
| **Studio UI** | Human | Chat / Agent chips | Same `/v1/generate` |
| **Freya MCP** (`/mcp`) | Grok or any MCP client | Caller asks; MCP does not chat | Direct `generate_image` — prefer **local**, `backend=cloud` when capabilities say the kind is cloud-only |

`GET /v1/capabilities` lists local vs cloud kinds, still presets (`concept`, `bust`, `sprite`, `tile`, `icon`, `albedo`), and agent rules (`explicitLoras`, `enhanceDefault=off`). `GET`/`PUT` `/v1/job-pack` stores a dest prefix and size contract. MCP `loras` must be explicit (`[]` for none).

### Prompt assembly (local stills)

Pinned LoRA **activation** is the first `trainedWords` token (not the whole author dump). Covering-pin generate fetches ~12 community posts for that `modelVersionId` via Civitai’s API (`withMeta=true`) and ranks tags against the **user line** (lift + classifier). Body/figure tags come from matching posts when Show NSFW is on — not a Freya default list. Checkpoints usually have empty `trainedWords`. Tag **roles** (what a tag is for) are meant to be pulled from [freya-tags](https://github.com/DataKnifeAI/freya-tags) `dist/freya-tags.json`. Do not scrape Civitai HTML or commit community prompts.
