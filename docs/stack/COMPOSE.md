# Single-system Docker Compose

Run Freya on **one machine** without Kubernetes, kind, or the Freya operator. API + UI (+ optional MCP) and a local GPU worker share a Compose network. Host directories hold gallery, models, and secrets.

The old ComfyUI / SwarmUI / Ollama stack remains historical under the [freya mono `legacy/`](https://github.com/DataKnifeAI/freya/tree/main/legacy) tree — do not mix the two.

## Compose vs k8s + external worker

| Path | What runs where | When to use |
|------|-----------------|-------------|
| **Compose (this doc)** | API, nginx UI, worker (+ optional MCP) on one host via `deploy/compose/` | Laptop / single GPU box; no cluster |
| **k8s + external worker** | Operator + FreyaStudio (API/UI/MCP/Ingress) in cluster; worker on the GPU host by URL | Shared cluster + lab GPU; see [LOCAL.md](LOCAL.md) / [ARCHITECTURE.md](ARCHITECTURE.md) |
| **Local peel checkouts** | freya-api + this repo’s Vite UI (+ freya-worker) | Day-to-day UI/API development |

Compose does **not** use FreyaStudio / FreyaDiffusionWorker CRDs. Admin login is env-based (`FREYA_ADMIN_USER` / `FREYA_ADMIN_PASSWORD`).

## Quick start

```bash
cp deploy/compose/.env.example deploy/compose/.env
# edit: OPENROUTER_API_KEY, FREYA_ADMIN_PASSWORD (openssl rand -base64 24)
# optional: CIVITAI_API_KEY, FREYA_API_TOKEN, FREYA_WORKER_TOKEN

# Host data dirs. Distroless images run as UID 65532.
mkdir -p deploy/compose/data/{gallery,models,secrets}
sudo chown -R 65532:65532 deploy/compose/data/gallery deploy/compose/data/secrets deploy/compose/data/models

make compose-up          # pull Harbor pins + start api, web, worker
# make compose-up-gpu    # same + nvidia device reservation (set FREYA_WORKER_GPU_IMAGE)
# make compose-up-mcp    # also start freya-mcp (:8090)
```

Equivalent without Make:

```bash
docker compose -f deploy/compose/compose.yaml --env-file deploy/compose/.env pull
docker compose -f deploy/compose/compose.yaml --env-file deploy/compose/.env up -d
```

Stop (always include the MCP profile if you ever started it):

```bash
make compose-down
# Direct (profile-aware — matches Make):
docker compose -f deploy/compose/compose.yaml -f deploy/compose/compose.gpu.yaml \
  --env-file deploy/compose/.env --profile mcp down
# Confirm nothing still listens (especially after containing exposure):
#   ss -ltn | grep -E ':8080|:8090'   # expect empty
```

A plain `docker compose … down` **without** `--profile mcp` can leave `freya-mcp` running.

## Ports

| Service | Host port (default) | Notes |
|---------|---------------------|--------|
| **freya-web** (nginx UI) | **127.0.0.1:8080** | Proxies `/v1/` → `freya-api:8080`. Override bind with `FREYA_UI_BIND` |
| **freya-worker** | (not published) | API uses `http://freya-worker:8091` on the Compose network |
| **freya-mcp** (profile `mcp`) | **127.0.0.1:8090** | Streamable HTTP at `/mcp`. Requires `FREYA_API_TOKEN` |
| freya-api | (internal only) | Reachable as `http://freya-api:8080` on the Compose network |

Open **http://127.0.0.1:8080/** → Sign in with `FREYA_ADMIN_USER` / `FREYA_ADMIN_PASSWORD`. The API already has `FREYA_DIFFUSION_WORKER_URL=http://freya-worker:8091`. The worker port is not published on the host.

**Bind / TLS:** default `FREYA_UI_BIND=127.0.0.1` keeps the UI (and proxied `/v1`) on loopback. Setting `FREYA_UI_BIND=0.0.0.0` publishes nginx’s **plain HTTP** listener on all interfaces — this Compose path does **not** terminate TLS. Do not expose that bind across an untrusted network; put TLS in front (reverse proxy / Ingress) or stay on loopback.

## Volumes / host paths

| Env | Default (portable) | Container mount |
|-----|--------------------|-----------------|
| `FREYA_GALLERY_DIR` | `./data/gallery` | `/data/gallery` |
| `FREYA_MODELS_DIR` | `./data/models` | `/data/models` |
| `FREYA_SECRETS_DIR` | `./data/secrets` | `/data/secrets` (runtime → `.freya-runtime.json`) |

Paths in `.env` are relative to `deploy/compose/`. Lab absolute paths under `/mnt/...` still work if you set them explicitly.

## Auth (no operator)

| Mechanism | Compose |
|-----------|---------|
| Admin UI login | Set `FREYA_ADMIN_PASSWORD` in `.env` (and optional `FREYA_ADMIN_USER`) |
| Machine bearer | `FREYA_API_TOKEN` — required for MCP (`/mcp` returns 401 when empty). UI can also rotate via Worker → Generate API token (persists under secrets dir) |
| Worker bearer | Optional `FREYA_WORKER_TOKEN` — same value on API + worker |

Empty tokens + empty admin password leave `/v1` open (local/dev warning). Prefer at least an admin password for anything beyond loopback.

## GPU

Default `make compose-up` runs the **stub** worker (no NVIDIA devices; generate returns placeholder PNGs; VRAM may be null).

With [nvidia-container-toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html):

```bash
# Set FREYA_WORKER_GPU_IMAGE in deploy/compose/.env to a Diffusers/CUDA Harbor pin
make compose-up-gpu
```

That merges [`deploy/compose/compose.gpu.yaml`](../../deploy/compose/compose.gpu.yaml), sets `FREYA_ENGINE_URL`, reserves a GPU, and points the worker at `/data/models` (same volume as default compose). Meta Compose **pulls** `FREYA_WORKER_GPU_IMAGE` — local CUDA image builds live in [freya-worker](https://github.com/DataKnifeAI/freya-worker). Do not use a non-Diffusers Harbor worker pin with the GPU overlay; the overlay expects the engine on `:8092`. Weights load on demand from the compose models volume and unload after generate unless `FREYA_ENGINE_KEEP_LOADED=1`.

Standalone GPU host (Studio elsewhere): freya-worker’s `run-local-worker` script → container `freya-local-worker` on `:8091`.

## MCP (optional)

```bash
make compose-up-mcp
# Cursor / agents: http://127.0.0.1:8090/mcp
# Set FREYA_API_TOKEN in .env. Empty token is rejected. Host check stays on localhost.
```

## Images

This repo **pulls** prebuilt Harbor images from the peel pipelines (see [GITLAB_DEPLOY.md](GITLAB_DEPLOY.md)). Override with `FREYA_*_IMAGE` in `.env` — prefer explicit `v0.1.N` tags. Current blessed peel tags live in [`channels/manifest.json`](../../channels/manifest.json).

`make compose-up` / `compose-up-gpu` print the currently running service→image mapping (when containers already exist) **before** pull/recreate so you can restore pins if an interrupted update leaves a mixed stack. Prefer pinning explicit peel tags in `.env` rather than floating `:latest` for anything beyond a throwaway lab box.

`make compose-up` refuses an empty or sample (`changeme`) `FREYA_ADMIN_PASSWORD`. UI bind defaults to loopback (`FREYA_UI_BIND=127.0.0.1`).

| Service | Default image |
|---------|---------------|
| freya-api | `harbor.dataknife.net/library/freya-api:latest` |
| freya-web | `harbor.dataknife.net/library/freya-web:latest` |
| freya-worker | `harbor.dataknife.net/library/freya-diffusion-worker:latest` |
| freya-mcp | `harbor.dataknife.net/library/freya-mcp:latest` |

Component source/build lives in `DataKnifeAI/freya-{api,web,worker,mcp,operator}` — Compose here only pins images.

## Makefile targets

| Target | Action |
|--------|--------|
| `compose-up` | Pull pins + start api, web, worker |
| `compose-up-gpu` | Same + GPU overlay (requires `FREYA_WORKER_GPU_IMAGE`) |
| `compose-up-mcp` | Same + MCP profile |
| `compose-down` | Stop and remove containers |
| `compose-logs` | Follow logs |
| `compose-ps` | `docker compose ps` |
| `compose-config` | Validate Compose files (`docker compose config`) |
