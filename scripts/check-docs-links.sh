#!/usr/bin/env bash
# Verify relative markdown links under docs/ and channels/ resolve in-tree.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

fail=0
checked=0

check_file() {
  local file="$1"
  local dir
  dir="$(dirname "$file")"
  # Match markdown links ](path) skipping http(s), mailto, anchors-only, and absolute URLs
  while IFS= read -r target; do
    checked=$((checked + 1))
    # Strip optional title ("..." or '...')
    target="${target%% \"*}"
    target="${target%% \'*}"
    # Drop fragment
    local path="${target%%#*}"
    [[ -z "$path" ]] && continue
    case "$path" in
      http://*|https://*|mailto:*|//* ) continue ;;
    esac
    local resolved
    if [[ "$path" == /* ]]; then
      resolved="$ROOT$path"
    else
      resolved="$dir/$path"
    fi
    if [[ ! -e "$resolved" ]]; then
      echo "BROKEN: $file → $target" >&2
      fail=1
    fi
  done < <(grep -oE '\[[^]]*\]\([^)]+\)' "$file" | sed -E 's/^\[[^]]*\]\((.*)\)$/\1/' || true)
}

while IFS= read -r -d '' f; do
  check_file "$f"
done < <(find docs channels -type f \( -name '*.md' -o -name '*.json' \) -print0 2>/dev/null)

# Also check README relative links into docs/stack, deploy, channels
check_file "README.md"

echo "Checked $checked relative link(s)"
if [[ "$fail" -ne 0 ]]; then
  echo "docs link check failed" >&2
  exit 1
fi
echo "docs link check OK"
