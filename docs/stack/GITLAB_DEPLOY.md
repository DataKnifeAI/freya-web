# GitLab deploy & versioning (per-component)

GitHub peels mirror to GitLab under [`dk-raas/dkai/tools`](https://gitlab.com/dk-raas/dkai/tools). Harbor publish, semver release, and **selective** faceless deploy run in each peel’s `.gitlab-ci.yml`.

Meta Compose / pin / channel home is **[`DataKnifeAI/freya-web`](https://github.com/DataKnifeAI/freya-web)** (`deploy/compose/`, `docs/stack/`, `channels/`). The historical monorepo [`DataKnifeAI/freya`](https://github.com/DataKnifeAI/freya) (mirror [`dk-raas/dkai/tools/freya`](https://gitlab.com/dk-raas/dkai/tools/freya)) no longer owns live product pins — monorepo multi-image Harbor publish and lockstep faceless deploy are **EOL**.

## Peel mirrors

| Component | GitHub | GitLab | Harbor image | Deploy patches |
|-----------|--------|--------|--------------|----------------|
| UI | [freya-web](https://github.com/DataKnifeAI/freya-web) | [tools/freya-web](https://gitlab.com/dk-raas/dkai/tools/freya-web) | `library/freya-web` | FreyaStudio `uiImage` |
| Worker | [freya-worker](https://github.com/DataKnifeAI/freya-worker) | [tools/freya-worker](https://gitlab.com/dk-raas/dkai/tools/freya-worker) | `library/freya-diffusion-worker` | FreyaDiffusionWorker `spec.image` |
| API | [freya-api](https://github.com/DataKnifeAI/freya-api) | [tools/freya-api](https://gitlab.com/dk-raas/dkai/tools/freya-api) | `library/freya-api` | FreyaStudio `apiImage` |
| MCP | [freya-mcp](https://github.com/DataKnifeAI/freya-mcp) | [tools/freya-mcp](https://gitlab.com/dk-raas/dkai/tools/freya-mcp) | `library/freya-mcp` | FreyaStudio `mcpImage` |
| Operator | [freya-operator](https://github.com/DataKnifeAI/freya-operator) | [tools/freya-operator](https://gitlab.com/dk-raas/dkai/tools/freya-operator) | `library/freya-operator` | `freya-system` Deployment `freya-operator` (+ CRD/kustomize apply) |

GHA on each peel: `push-to-gitlab` → `DataKnifeAI/github-workflows/.../reusable-gitlab-mirror-push.yml@main` with `gitlab_mirror_path: dk-raas/dkai/tools/<name>` and `secrets: inherit` (`GITLAB_TOKEN`).

## Group variables (`dk-raas/dkai`)

| Name | Purpose | Flags |
|------|---------|-------|
| `HARBOR_*` | Registry push | Protected / Masked as appropriate |
| `PRD_APPS_KUBECONFIG` | Base64 kubeconfig for `prd-apps` | Protected, Masked |
| `FACELESS_CONFIG` | Non-secret YAML routing for deploy (see each peel’s faceless example / operator docs) | Protected, not Masked |

Create/update under [Group CI/CD variables](https://gitlab.com/groups/dk-raas/dkai/-/settings/ci_cd). Peels inherit these group vars.

## Per-component pipeline

1. **docker (main)** — Build/push that component only to Harbor (`:latest`, `:$CI_COMMIT_SHORT_SHA`).
2. **release (main)** — Creates semver tag `v0.1.$CI_PIPELINE_IID` **for that project alone**.
3. **docker (tag)** — Crane retag `:$sha` → `:$tag` + `:latest` (no rebuild).
4. **deploy (semver tags)** — Reads `FACELESS_CONFIG`, loads kubeconfig, patches **only** that component (table above). Does not retag/deploy the other four.

### Component targeting (`FACELESS_CONFIG`)

| Key | Default | Purpose |
|-----|---------|---------|
| `namespace` | `freya-system` | Operator Deployment |
| `studio_namespace` | `freya` | FreyaStudio + FreyaDiffusionWorker namespace |
| `studio_name` | `freya` | FreyaStudio CR name |
| `worker_name` | `freya-gpu` | FreyaDiffusionWorker CR name |

Missing CRs fail the selective deploy job for that component (operator/Studio/worker as applicable).

Studio / worker waits poll until Deployment container images include `$CI_COMMIT_TAG` (operator reconcile), then `rollout status`. External worker (`placement: external`) updates the CR desired image only; GPU host still runs freya-worker’s `update-local-worker --from-cr <name>`.

## Meta compose pins

`deploy/compose/` pulls Harbor `library/freya-*` images by default (`FREYA_API_IMAGE`, `FREYA_WEB_IMAGE`, `FREYA_WORKER_IMAGE`, `FREYA_MCP_IMAGE`). Prefer pinning explicit `v0.1.N` tags from the peel that owns each image. See [COMPOSE.md](COMPOSE.md) and [`channels/manifest.json`](../../channels/manifest.json).

## Lint `.gitlab-ci.yml` on GitHub (shareable)

GitHub Actions catches YAML footguns (especially **duplicate job keys**) via [DataKnifeAI/github-workflows](https://github.com/DataKnifeAI/github-workflows) `reusable-lint-gitlab-ci.yml`.

## Channel / update-checker (FOO-48 scaffold)

Harbor channel tips (`stable` / `latest` / `experimental`) are the poll target for the update checker. Compat ranges and optional blessed tuples live in this repo under [`channels/`](../../channels/) — see [`channels/README.md`](../../channels/README.md). Faceless lockstep across all five is intentionally gone; blessed tuples belong in the channel manifest.

## Legacy

Historical ComfyUI/SwarmUI CI under the mono `legacy/` tree is unrelated to Freya Studio Harbor images.
