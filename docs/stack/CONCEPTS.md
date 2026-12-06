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
