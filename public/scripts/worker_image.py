"""Desired vs running Freya GPU worker image (external host roll)."""

from __future__ import annotations

from typing import Any

def desired_from_cr(obj: dict[str, Any] | None) -> str | None:
    spec = (obj or {}).get("spec") or {}
    img = spec.get("image") or {}
    repo = str(img.get("repository") or "").strip()
    tag = str(img.get("tag") or "").strip()
    if not repo or not tag:
        return None
    return f"{repo}:{tag}"


def running_image(inspect: Any) -> str | None:
    if not inspect:
        return None
    if isinstance(inspect, list):
        if not inspect:
            return None
        inspect = inspect[0]
    if not isinstance(inspect, dict):
        return None
    cfg = inspect.get("Config") or {}
    image = cfg.get("Image")
    if not image:
        return None
    text = str(image).strip()
    return text or None


def should_roll(desired: str, running: str | None) -> bool:
    want = (desired or "").strip()
    if not want:
        return False
    have = (running or "").strip()
    return want != have


def main(argv: list[str] | None = None) -> int:
    import json
    import sys

    args = list(sys.argv[1:] if argv is None else argv)
    if not args or args[0] in ("-h", "--help"):
        print("usage: worker_image.py desired-from-cr | should-roll DESIRED [RUNNING]", file=sys.stderr)
        return 2
    cmd = args[0]
    if cmd == "desired-from-cr":
        desired = desired_from_cr(json.load(sys.stdin))
        if not desired:
            print("error: FreyaDiffusionWorker.spec.image.repository and tag are required", file=sys.stderr)
            return 1
        print(desired)
        return 0
    if cmd == "should-roll":
        desired = args[1] if len(args) > 1 else ""
        running = args[2] if len(args) > 2 else ""
        return 0 if should_roll(desired, running) else 1
    print(f"unknown command: {cmd}", file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
