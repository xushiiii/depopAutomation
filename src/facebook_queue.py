"""Local queue used by the listing form and the Facebook Marketplace Chrome extension."""

from __future__ import annotations

import threading
import uuid
from collections import deque

from src.depop_automation.csv_upload import adjusted_marketplace_price
from src.depop_automation.description_writer import compose_listing_description


_queue: deque[dict] = deque()
_lock = threading.Lock()

FB_CONDITION_MAP = {
    "Brand new": "New",
    "Like new": "Used - Like New",
    "Used - Excellent": "Used - Like New",
    "Used - Good": "Used - Good",
    "Used - Fair": "Used - Fair",
}


def _first_selected(selected_buttons: dict, key: str) -> str:
    value = selected_buttons.get(key)
    if isinstance(value, list):
        return (value[0] if value else "").strip()
    return (value or "").strip()


def _facebook_price(text_input: dict) -> str:
    # Form Listing Price is eBay comps; Marketplace gets 15% off, rounded up.
    return adjusted_marketplace_price(
        text_input.get("Listing Price"), keep_fraction=0.85
    )


def build_facebook_payload(
    selected_buttons: dict,
    text_input: dict,
    photos: list[str] | None = None,
) -> dict:
    condition_key = _first_selected(selected_buttons, "Condition")
    condition = FB_CONDITION_MAP.get(condition_key)
    if not condition:
        raise ValueError(f"Unsupported condition for Facebook: {condition_key!r}")

    title = str(text_input.get("Title") or "").strip()
    if not title:
        raise ValueError("Enter a Title before queuing Facebook Marketplace.")

    photo_paths = [str(path).strip() for path in (photos or []) if str(path).strip()]

    return {
        "id": uuid.uuid4().hex,
        "title": title,
        "price": _facebook_price(text_input),
        "description": compose_listing_description(
            text_input,
            selected_buttons,
            include_tail=False,
            include_hashtags=False,
            include_measurements_header=False,
        ),
        "sku": str(text_input.get("Location") or "").strip(),
        "condition": condition,
        "color": _first_selected(selected_buttons, "Color"),
        "material": _first_selected(selected_buttons, "Material"),
        # Same Depop-marked photos (max 10 is a safe Marketplace batch).
        "photos": photo_paths[:10],
    }


def enqueue_facebook_draft(
    selected_buttons: dict,
    text_input: dict,
    photos: list[str] | None = None,
) -> dict:
    payload = build_facebook_payload(selected_buttons, text_input, photos=photos)
    with _lock:
        _queue.append(payload)
        queued = len(_queue)
    print(
        f"[Facebook] Queued draft {payload['id'][:8]} "
        f"({payload['title']!r}); price ${payload['price']} (15% off eBay, rounded up); "
        f"{len(payload['photos'])} photos; {queued} waiting."
    )
    return payload


def peek() -> dict | None:
    with _lock:
        return dict(_queue[0]) if _queue else None


def get_photo_path(item_id: str, index: int) -> str | None:
    with _lock:
        for item in _queue:
            if item.get("id") != item_id:
                continue
            photos = item.get("photos") or []
            if not isinstance(photos, list) or index < 0 or index >= len(photos):
                return None
            path = str(photos[index] or "").strip()
            return path or None
    return None


def complete(item_id: str) -> bool:
    with _lock:
        if not _queue or _queue[0].get("id") != item_id:
            return False
        _queue.popleft()
        return True


def count() -> int:
    with _lock:
        return len(_queue)
