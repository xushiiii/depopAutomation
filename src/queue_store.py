"""Save listing queues so unfinished drafts survive closing the app."""

from __future__ import annotations

import json
from pathlib import Path


_DIR = Path(__file__).resolve().parent.parent / "data" / "queues"


def load_queue(name: str) -> list[dict]:
    path = _DIR / f"{name}.json"
    if not path.is_file():
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        print(f"[Listing Queue] Could not read saved {name} drafts: {exc}")
        return []
    if not isinstance(data, list):
        return []
    items = [item for item in data if isinstance(item, dict) and item.get("id")]
    if items:
        print(f"[Listing Queue] Restored {len(items)} saved {name} draft(s).")
    return items


def save_queue(name: str, items: list[dict]) -> None:
    _DIR.mkdir(parents=True, exist_ok=True)
    path = _DIR / f"{name}.json"
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(items, indent=2), encoding="utf-8")
    tmp.replace(path)
