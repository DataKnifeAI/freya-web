# Local development

## Single-system Docker Compose (no k8s)

One machine, no operator/CRDs: API + nginx UI + local worker (+ optional MCP).

```bash
cp deploy/compose/.env.example deploy/compose/.env
# set OPENROUTER_API_KEY + FREYA_ADMIN_PASSWORD
make compose-up          # UI :8080  (worker stays on the compose network)
# make compose-up-gpu    # NVIDIA overlay (set FREYA_WORKER_GPU_IMAGE)
# make compose-up-mcp    # + MCP on 127.0.0.1:8090 (needs FREYA_API_TOKEN)
```

See **[COMPOSE.md](COMPOSE.md)** for volumes, auth, and Compose vs k8s+external-worker. Legacy Comfy/Swarm Compose remains under the [mono `legacy/`](https://github.com/DataKnifeAI/freya/tree/main/legacy) tree only.

## Default story (shared k8s + local GPU worker)

| In cluster | Out of cluster |
|------------|----------------|
| Operator, FreyaStudio (API / UI / MCP), Ingress | GPU worker on this host (freya-worker local run / Docker `freya-local-worker`) |

Apply an **external** worker sample from [freya-operator samples](https://github.com/DataKnifeAI/freya-operator/tree/main/config/samples) and point `externalEndpoint` (or the Worker tab Host/Port / Advanced URL) at the GPU process — LAN IP, FQDN, `localhost` when the API can see the host, or an ExternalName/Endpoints bridge. Freya does **not** need a dedicated cluster or an in-cluster GPU. See [ARCHITECTURE.md](ARCHITECTURE.md).

## Kind / Ingress (local **dev** path)

Local kind can map host ports **80/443** to ingress-nginx. Sample FreyaStudio Ingress hosts are lab-specific (for example a `*.dataknife.net` wildcard). Production-shaped is the **same CRs** on shared k8s + a worker URL — not “Freya owns kind forever.”

TLS and hosts overrides live with the operator / gitops samples. If public DNS still points at a shared ingress and you need loopback, map the Ingress host to `127.0.0.1` in `/etc/hosts` and disable browser Secure DNS (DoH) so hosts files are honored.

### Freya MCP (Cursor / agents)

Operator deploys MCP with the Studio (`mcpEnabled: true` by default). Public endpoint shape:

```text
https://<ingress.host>/mcp
```

Cursor MCP config (Streamable HTTP):

```json
{
  "mcpServers": {
    "freya": {
      "url": "https://<ingress.host>/mcp"
    }
  }
}
```

Local without cluster: run freya-api then freya-mcp → `http://127.0.0.1:8090/mcp` (set `FREYA_API_TOKEN` if the API requires it). Tools include capabilities, job pack, health, settings, generate (explicit `loras`, prefer local), gallery, Civitai search, worker stats, and models. Studio UI is the click-path; MCP is the job API.

### Studio admin login (game-operator style)

With `generateAdminSecrets: true` (default), the operator creates Secret `freya-admin`
(`username` + `admin-password`). Open the UI → **Sign in**, or:

```bash
kubectl -n freya get secret freya-admin -o jsonpath='{.data.admin-password}' | base64 -d; echo
```

Machine MCP keeps using Secret `freya-api-token`. See [AUTH.md](AUTH.md).

## Interactive UI mock (no API)

Iterate on Freya UI without OpenRouter, Civitai, or a worker:

```bash
npm ci && npm run dev:mock
# http://127.0.0.1:5173
```

Also: open the normal UI with `?mock=1`, or click **Remember mock** in the banner (stores `localStorage.freya.mock=1`).

Mock covers Generate, Enhance, Styles, Civitai search/install flow, Gallery remix, Settings, and agentic **Plan / Auto / YOLO** sessions — in-memory with SVG placeholders.

## Full local stack (peel checkouts)

```bash
# freya-api checkout
cp .env.example .env   # fill OPENROUTER_API_KEY (required); others optional
# run freya-api on :8080

# this repo (freya-web)
npm ci && npm run dev   # Vite → proxies /v1 to :8080

# freya-worker checkout — GPU worker on this host (recommended; out of cluster)
# Worker tab → Host/Port → http://127.0.0.1:8091 (or LAN IP / FQDN from in-cluster Studio)
# Settings → paste Civitai API key → Civitai tab → Install to worker
```

In the UI, session automation modes:

| Mode | Behavior |
|------|----------|
| **Plan** | Proposes generate/install until Confirm; still interviews when the draft is incomplete |
| **Auto** | Interviews when incomplete; runs when ready; pauses on ambiguous multi-install |
| **YOLO** | Same draft judgment as Auto (interview when incomplete); when ready, runs installs/generates freely (no Confirm, no multi-install pause) |

Worker is optional: cloud generate uses OpenRouter; LoRA install needs `FREYA_DIFFUSION_WORKER_URL` + Civitai.

### Local GPU worker (recommended) vs optional in-cluster GPU

| Path | URL / endpoint | Models |
|------|----------------|--------|
| **This machine (recommended)** | freya-worker local / `freya-local-worker` → `http://127.0.0.1:8091` (binds `0.0.0.0:8091`); from in-cluster Studio use LAN IP, FQDN, or ExternalName | `FREYA_MODELS_DIR` on the GPU host; SD/SDXL/Pony/Flux live here |
| **Cluster Studio → external worker** | `FreyaDiffusionWorker` `placement: external` + `externalEndpoint` — same URL the Worker tab saves | Operator sets `FREYA_DIFFUSION_WORKER_URL` from the CR; no in-cluster GPU required |
| **Optional in-cluster GPU** | `placement: incluster` sample — only when the cluster has `nvidia.com/gpu` | Operator Deployment + models PVC; **not** the default story |

#### Models on disk (`FREYA_MODELS_DIR`)

```
models/
  loras/           *.safetensors + optional *.safetensors.meta.json  (baseModel, versionId, …)
  checkpoints/     *.safetensors + optional *.meta.json
  embeddings/      (TextualInversion)
  vae/
  active-base.json   { "model": "checkpoints/<name>.safetensors", "baseModel": "<family>" }
```

Install from the Civitai UI writes into these folders. Sidecar `.meta.json` stores Civitai `baseModel` so generate can pick a compatible checkpoint. Only **one** active base is selected at a time (VRAM); swap via Settings or `PUT /v1/worker/base-model`.

Worker health/stats:

| Endpoint | Notes |
|----------|--------|
| Worker `GET /health` | Liveness only: `{ ok, service }`. No GPU, disk, or inventory |
| Worker `GET /v1/stats` | Authenticated inventory: models dir, loras, checkpoints, uptime, VRAM, disk |
| Worker `GET /v1/checkpoints` | List installed checkpoints (+ `baseModel` from sidecar) |
| Worker `GET\|PUT /v1/base-model` | Active base selection (persisted as `active-base.json`) |
| API `GET /v1/worker/stats` | Proxies `/v1/stats` |
| API `GET /v1/worker/checkpoints` | Proxies checkpoint list |
| API `GET\|PUT /v1/worker/base-model` | Proxies active base |
| API `GET /v1/base-models` | Static family catalog (SD 1.5 / SDXL / Pony / Flux hints) — no Civitai traffic |
| API `POST /v1/worker/start\|stop` | Local docker (`FREYA_WORKER_CONTAINER`) or systemd unit |

**Worker tab** (not Settings): host/port (defaults `localhost`/`8091`), Setup copy for LAN / FQDN / k8s DNS bridge, Generate API token, VRAM bar, **active base** picker, Start / Stop. Local vs Cloud chooses whether generation uses the worker. Settings keeps OpenRouter/Civitai keys only — the diffusion URL lives on Worker.

**GPU engine (this host):** freya-worker’s local-worker script builds/runs Docker `freya-local-worker` with `--gpus all`. Inside the container, freya-worker proxies generate to a **Diffusers** sidecar (`FREYA_ENGINE_URL=http://127.0.0.1:8092`). Checkpoints + Civitai LoRAs under `FREYA_MODELS_DIR` load **on demand** into VRAM and unload after each generate unless `FREYA_ENGINE_KEEP_LOADED=1`. Compose: `make compose-up-gpu` with `FREYA_WORKER_GPU_IMAGE` set. Without `FREYA_ENGINE_URL`, generate still returns a stub PNG for wiring tests.

**Worker image updates (GPU host):** Studio cannot restart an external URL. GitLab `deploy` patches `FreyaDiffusionWorker.spec.image`. In-cluster `placement: incluster` rolls the operator-managed Deployment. For **external** workers, `setup-local-worker.sh` installs a systemd `--user` unit (`freya-worker-updater`) that polls that CR and recreates `freya-local-worker` when `repository:tag` differs. Pass `--no-watch` to skip. Companion scripts are copied under `~/.config/freya/scripts` (or fetched over **https** `--api-url` when Studio `curl | bash`s the setup). One-shot remains `update-local-worker --from-cr <name>`. Channel tips / compat: [`channels/`](../../channels/).

### Civitai in the UI

- Search/Suggest returns installable types (LoRA, LoCon, DoRA, Checkpoint, TextualInversion, VAE) with thumbnails and type badges — not LoRA-only.
- **Pin** = session-scoped (current generate). **★ Favorite** = persistent library in `localStorage`.
- Click a card for details (previews, **activation** = first `trainedWords` token, base model, related checkpoints). Author dumps after that comma are default look, not extra triggers.
- Install / pin forward `baseModel` (+ `versionId` / `modelType`) to the worker; generate sends `path` + `baseModel` so the API can select a matching active base.
- Covering-pin **generate** also `GET`s community images for that version (`withMeta=true`, official API). Ranked tags merge into the stamped prompt. Show NSFW on selects the adult community slice by prompt keywords (not Civitai `nsfwLevel` alone). First page is popularity-shaped — matching posts are not a complete tag bible.
- Show NSFW / uncensored gates **local** adult generate only. Cloud is unchanged.
- API: `GET /v1/civitai/search`, `GET /v1/civitai/models/{id}`, `GET /v1/civitai/images`, `POST /v1/civitai/install`. No HTML scrape (including unofficial mirrors).

### Intent router (picture / gif / video / chat)

`POST /v1/chat`, `/v1/run`, and `/v1/generate` run Freya’s light router first. Defaults: Agent / Image / Video / Router pickers **Auto**. GIF/video asks **execute** (OpenRouter T2V and/or local Diffusers GIF) when a backend is available. See [CONCEPTS.md](CONCEPTS.md) and [OPENROUTER.md](OPENROUTER.md).

### Video / GIF

| Path | Behavior |
|------|----------|
| **OpenRouter video** | `POST /videos` → poll → gallery `video/mp4` (UI `<video>`); gif modality may convert with host `ffmpeg` |
| **Local GIF** | GPU worker `POST /v1/videos/generations` `format=gif` — multi-frame Diffusers animation under `FREYA_MODELS_DIR` |
| **VRAM** | Stills/GIF: on-demand load into VRAM, unload after generate unless `FREYA_ENGINE_KEEP_LOADED=1`. OpenRouter video uses cloud GPUs (no local VRAM). |

### API / worker auth (non-dev)

By default `FREYA_API_TOKEN` / `FREYA_WORKER_TOKEN` are empty and `/v1` routes are open — both binaries log a warning (local/dev). For anything exposed beyond localhost:

```bash
export FREYA_API_TOKEN='long-random-secret'
export FREYA_WORKER_TOKEN='long-random-secret'   # same value on freya-api + freya-worker
# optional: restrict browser origins (comma-separated)
export FREYA_CORS_ORIGINS='https://freya.example.com,http://127.0.0.1:5173'
# optional for Vite UI: VITE_FREYA_API_TOKEN=$FREYA_API_TOKEN
# or Settings → Generate API token (preferred) / Advanced paste
```

**UI:** Worker tab → **Generate API token** calls `POST /v1/auth/token`. The UI **re-applies** the bearer to `localStorage.freya.apiToken` immediately so this tab does not 401 after rotate. In-cluster the operator sets `FREYA_SECRETS_FILE` on the gallery PVC so rotates survive API pod restarts. Other browsers: Worker → Advanced → paste → **Apply token**.

Send `Authorization: Bearer $FREYA_API_TOKEN` on `/v1` calls. The UI forwards a token from Worker/Settings / `VITE_FREYA_API_TOKEN` / `localStorage.freya.apiToken` (nginx does not inject one). Gallery image GETs stay open so `<img src>` works; list/search/settings require the bearer when the token is set.

**Worker tab endpoint:** host + port (defaults `localhost` / `8091`) composed to `http://host:port` — same forms as `FreyaDiffusionWorker.spec.externalEndpoint`. Full URL override is under Advanced (https).

In-cluster Studio: set `FreyaStudio.spec.apiTokenSecretRef` and `FreyaDiffusionWorker.spec.authSecretRef`. Container UI proxies via `FREYA_API_UPSTREAM` (operator sets this; see this repo’s `nginx.conf`).
