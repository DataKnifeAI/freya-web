# Freya channel / compat manifest (FOO-48 scaffold)

This directory is the **meta** home for Freya’s channel tips and compatibility matrix after the peel split.

| Concern | Owner |
|---------|--------|
| Harbor channel tip tags (`:stable` / `:latest` / `:experimental` per image) | Peel CI retags — **poll target** for the update checker |
| Compat ranges + optional blessed tuples | **`manifest.json` here** — consulted before auto/manual apply |
| Compose image pins | [`deploy/compose/`](../deploy/compose/) |

## Design summary

Locked update model (game-server style):

1. Each product image (**api / web / mcp / worker / operator**) publishes independently.
2. **Operator** (in-cluster) and **host agent** (external worker) poll Harbor channel tips, then check this manifest’s compat ranges before apply.
3. Per-component `manual` vs `auto` lives on FreyaStudio / FreyaDiffusionWorker CRs — not in this file.
4. Peel CI **publishes + retags channel tips only**; faceless deploy is **operator-only**.

See Project docs `freya-update-system.md` / FOO-48 for the full design. This scaffold ships schema + current peel tags so checkers have a stable path.

## Files

| Path | Role |
|------|------|
| [`manifest.json`](manifest.json) | Current tips + compat ranges + optional blessed tuple |
| This README | Schema notes for humans and future validators |

## Schema (`manifest.json`)

```jsonc
{
  "schemaVersion": 1,                 // bump on breaking shape changes
  "updatedAt": "YYYY-MM-DD",          // date the tips/ranges were last edited
  "channels": ["stable", "latest", "experimental"],
  "components": {
    "<id>": {
      "repo": "DataKnifeAI/freya-<id>",
      "image": "harbor.dataknife.net/library/<image>",
      "tags": {
        "stable": "vX.Y.Z",           // production-recommended peel tag
        "latest": "vX.Y.Z",           // newest successful publish tip
        "experimental": "vX.Y.Z"      // optional pre-release; may equal latest
      }
    }
  },
  "compat": [
    {
      "left": "web",
      "right": "api",
      "rule": "semver-caret",         // left ^major.minor requires right ^major.minor
      "leftRange": "^0.1",
      "rightRange": "^0.1",
      "onFail": "refuse"              // refuse | warn
    }
  ],
  "blessed": {                        // optional known-good tuple for “update everything”
    "channel": "stable",
    "components": { "web": "v…", "api": "v…", "mcp": "v…", "operator": "v…", "worker": "v…" }
  }
}
```

### Component ids

Must match peel product names: **`web`**, **`api`**, **`mcp`**, **`operator`**, **`worker`**.

Harbor image names differ slightly (`freya-diffusion-worker` for worker); the `image` field is authoritative for pulls.

### Compat rules (MVP)

| Pair | Default gate |
|------|----------------|
| web ↔ api | **Refuse** outside `/v1` window (`^0.1` ↔ `^0.1`) |
| mcp ↔ api | **Refuse** MCP ahead of API; refuse breaking API with incompatible MCP when enabled |
| api ↔ worker | Two gates: `semver-caret` + `onFail: refuse` for hard incompat; `additive-lag` + `onFail: warn` when still in-window but worker trails |
| operator ↔ CRD | In-cluster auto **refuses** if CRD too old (checker-enforced; not fully encoded here yet) |

Do **not** collapse api↔worker into a single `onFail` value — refuse and warn are separate outcomes.

## Updating tips

When a peel cuts a production-recommended release:

1. Retag Harbor `:stable` (and `:latest` as appropriate) from peel CI.
2. Edit `components.<id>.tags` here to match.
3. Refresh `blessed` when the known-good tuple should move together.
4. Bump `updatedAt`.

Compose `.env` / `FREYA_*_IMAGE` pins may trail the channel tip intentionally — prefer explicit `v0.1.N` tags for single-box runs ([COMPOSE.md](../docs/stack/COMPOSE.md)).
