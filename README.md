# Freya Web

![Freya Studio UI](docs/hero.jpg)

**Freya Studio UI** — the Vite/React frontend for [DataKnifeAI](https://dataknife.ai) Freya. Natural-language image sessions, gallery, LoRA/community browse, worker setup, and Settings live here. This repo builds Harbor image `library/freya-web`.

Talks to **[freya-api](https://github.com/DataKnifeAI/freya-api)** over HTTP **`/v1/*`** (plus `/healthz`). Meta compose/pins and the full stack stay in [freya](https://github.com/DataKnifeAI/freya).

## What it is

- Brand-forward Studio shell (sessions, Plan / Auto / YOLO, gallery, Guidelines ack)
- Dev mock mode for UI work without keys or a live API
- Production image: static Vite build served by nginx, proxying `/v1` and `/healthz` to freya-api

## API contract

| Expectation | Detail |
|-------------|--------|
| Backend | freya-api (OpenAPI-shaped JSON under `/v1`) |
| Local Vite | Proxies `/v1` and `/healthz` → `http://127.0.0.1:8080` |
| Docker | `FREYA_API_UPSTREAM` (default `http://freya-api:8080`) rewritten into nginx via envsubst |
| Auth | Browser sends `Authorization` from Settings / `VITE_FREYA_API_TOKEN` — nginx does not inject a bearer |
| Compat | Treat as **web ^0.1 requires api ^0.1** until the FOO-48 channel matrix is published from meta |

Sister components: [freya-api](https://github.com/DataKnifeAI/freya-api), [freya-worker](https://github.com/DataKnifeAI/freya-worker), [freya-mcp](https://github.com/DataKnifeAI/freya-mcp), [freya-operator](https://github.com/DataKnifeAI/freya-operator).

## Quick start

```bash
cp .env.example .env   # optional
npm ci

# UI mock only (no freya-api)
npm run dev:mock       # http://127.0.0.1:5173

# Live API — run freya-api on :8080 first
npm run dev
```

Build artifacts:

```bash
npm run build          # → dist/
npm run preview
```

## Docker / Harbor

```bash
docker build -t freya-web:local .
docker run --rm -p 8080:80 \
  -e FREYA_API_UPSTREAM=http://host.docker.internal:8080 \
  freya-web:local
```

Published image name: **`library/freya-web`** (Harbor). Operator / Compose pin via Studio `uiImage` or meta compose — this repo does not own cluster manifests.

## Guidelines

Freya is a tool: you supply keys and hardware, and you are liable for prompts and outputs. Third-party terms (OpenRouter, Civitai, Hugging Face) still apply. The in-app **Guidelines** tab is authoritative for operators of an instance.

## License

Apache License 2.0 — see [LICENSE](LICENSE).
