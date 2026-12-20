#!/usr/bin/env bash
# Companion loop on the GPU host: poll FreyaDiffusionWorker.spec.image and
# recreate freya-local-worker when the desired Harbor tag differs.
#
# Studio / GitLab cannot restart an external worker. This is the host-side
# sidecar — run as systemd (preferred) or a docker companion with docker.sock.
#
#   ./scripts/watch-local-worker.sh --from-cr freya-gpu --namespace freya
#   ./scripts/run-worker-updater.sh --from-cr freya-gpu
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FROM_CR="${FREYA_WORKER_CR:-freya-gpu}"
CR_NS="${FREYA_CR_NAMESPACE:-freya}"
NAME="${FREYA_WORKER_CONTAINER:-freya-local-worker}"
INTERVAL="${FREYA_WORKER_WATCH_INTERVAL:-60}"
UPDATE_ARGS=()

usage() {
  cat <<'EOF'
Usage: watch-local-worker.sh [options]

  --from-cr NAME      FreyaDiffusionWorker name (default: freya-gpu).
  --namespace NS      Namespace (default: freya).
  --name NAME         Docker container to compare/recreate (default: freya-local-worker).
  --interval SECONDS  Poll period (default: 60).
  --no-gpu            Pass through to update-local-worker.sh.
  -h, --help          Show this help.

Requires: docker, kubectl (same kubeconfig as --from-cr on update-local-worker.sh),
python3, and FREYA_WORKER_TOKEN via ~/.config/freya/local-worker.env.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --from-cr) FROM_CR="${2:-freya-gpu}"; shift 2 ;;
    --namespace) CR_NS="${2:-}"; shift 2 ;;
    --name) NAME="${2:-}"; shift 2 ;;
    --interval) INTERVAL="${2:-60}"; shift 2 ;;
    --no-gpu) UPDATE_ARGS+=(--no-gpu); shift ;;
    -h|--help) usage; exit 0 ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

if ! command -v kubectl >/dev/null 2>&1; then
  echo "error: kubectl required" >&2
  exit 1
fi
if ! command -v docker >/dev/null 2>&1; then
  echo "error: docker required" >&2
  exit 1
fi
if ! command -v python3 >/dev/null 2>&1; then
  echo "error: python3 required" >&2
  exit 1
fi

HELPER="$ROOT/scripts/worker_image.py"
UPDATE="$ROOT/scripts/update-local-worker.sh"

echo "watching FreyaDiffusionWorker/$FROM_CR ns=$CR_NS container=$NAME interval=${INTERVAL}s"

while true; do
  json="$(kubectl --request-timeout=15s -n "$CR_NS" get freyadiffusionworkers "$FROM_CR" -o json)" || {
    echo "warn: kubectl get fdiff failed; retry in ${INTERVAL}s" >&2
    sleep "$INTERVAL"
    continue
  }
  desired="$(printf '%s' "$json" | python3 "$HELPER" desired-from-cr)" || {
    echo "warn: spec.image incomplete or unreadable; retry in ${INTERVAL}s" >&2
    sleep "$INTERVAL"
    continue
  }
  running=""
  if docker inspect "$NAME" >/dev/null 2>&1; then
    running="$(docker inspect -f '{{.Config.Image}}' "$NAME" 2>/dev/null || true)"
  fi
  if python3 "$HELPER" should-roll "$desired" "$running"; then
    echo "roll: running=${running:-<none>} desired=$desired"
    cmd=("$UPDATE" --from-cr "$FROM_CR" --namespace "$CR_NS" --name "$NAME")
    if [[ ${#UPDATE_ARGS[@]} -gt 0 ]]; then
      cmd+=("${UPDATE_ARGS[@]}")
    fi
    "${cmd[@]}" || {
      echo "warn: update-local-worker failed; retry in ${INTERVAL}s" >&2
    }
  fi
  sleep "$INTERVAL"
done
