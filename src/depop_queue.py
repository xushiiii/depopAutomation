"""Local queue used by the listing form and the Depop Chrome extension."""

from __future__ import annotations

import re
import threading
import uuid
from collections import deque

from src.depop_automation.csv_upload import adjusted_marketplace_price
from src.depop_automation.description_writer import compose_listing_description
from src.queue_store import load_queue, save_queue


_queue: deque[dict] = deque(load_queue("depop"))
_lock = threading.Lock()


def _save_locked() -> None:
    save_queue("depop", list(_queue))


def _as_list(value) -> list[str]:
    if not value:
        return []
    if isinstance(value, (list, tuple, set)):
        return [str(item).strip() for item in value if str(item).strip()]
    return [str(value).strip()]


def normalize_depop_size(
    value,
    *,
    category: str = "",
    subcategory: str = "",
) -> str:
    """Normalize form size for Depop dropdown matching.

    Bottoms waist sizes must include inches (e.g. 33"), not bare 33.
    """
    text = str(value or "").strip()
    if not text:
        return ""
    if re.fullmatch(r"[A-Za-z]+", text):
        return text.upper() if len(text) <= 3 else text

    match = re.search(r"\d+(?:\.\d+)?", text.replace(",", ""))
    if not match:
        return text

    number = match.group(0)
    if str(category or "").strip().lower() == "bottoms":
        return f'{number}"'

    return number


def _normalize_size(value, *, category: str = "", subcategory: str = "") -> str:
    return normalize_depop_size(value, category=category, subcategory=subcategory)


def _normalize_source(labels: list[str]) -> list[str]:
    allowed = {
        "vintage": "Vintage",
        "preloved": "Preloved",
        "deadstock": "Deadstock",
    }
    out: list[str] = []
    for label in labels:
        mapped = allowed.get(str(label or "").strip().lower())
        if mapped and mapped not in out:
            out.append(mapped)
    return out[:2]


def build_depop_payload(
    selected_buttons: dict,
    text_input: dict,
    photos: list[str] | None = None,
) -> dict:
    category = str(selected_buttons.get("Category") or "").strip()
    subcategory = str(selected_buttons.get("Subcategory") or "").strip()
    gender = str(selected_buttons.get("Gender") or "").strip()

    if not gender or not category or not subcategory:
        raise ValueError(
            "Select Gender, Category, and Subcategory before queuing Depop."
        )

    photo_paths = [str(path).strip() for path in (photos or []) if str(path).strip()]

    return {
        "id": uuid.uuid4().hex,
        "description": compose_listing_description(
            text_input,
            selected_buttons,
            include_tail=True,
            include_hashtags=True,
        ),
        "gender": gender,
        "category": category,
        "subcategory": subcategory,
        "types": _as_list(selected_buttons.get("Type"))[:3],
        "fits": _as_list(selected_buttons.get("Fit"))[:2],
        "occasions": _as_list(selected_buttons.get("Occasion"))[:3],
        "materials": _as_list(selected_buttons.get("Material"))[:3],
        "brand": str(text_input.get("Brand") or "").strip(),
        "condition": str(selected_buttons.get("Condition") or "").strip(),
        "size": _normalize_size(
            text_input.get("Size"),
            category=category,
            subcategory=subcategory,
        ),
        "sku": str(text_input.get("Location") or "").strip(),
        "colors": _as_list(selected_buttons.get("Color"))[:2],
        "sources": _normalize_source(_as_list(selected_buttons.get("Source"))),
        "age": str(selected_buttons.get("Age") or "").strip(),
        "styles": _as_list(selected_buttons.get("Style"))[:3],
        "price": adjusted_marketplace_price(
            text_input.get("Listing Price"), keep_fraction=0.90
        ),
        # Always Depop USPS + Small for now (photos later drive parcel AI).
        "shipping": "Depop",
        "packageSize": "Small",
        "photos": photo_paths[:8],
    }


def enqueue_depop_draft(
    selected_buttons: dict,
    text_input: dict,
    photos: list[str] | None = None,
) -> dict:
    payload = build_depop_payload(selected_buttons, text_input, photos=photos)
    with _lock:
        _queue.append(payload)
        queued = len(_queue)
        _save_locked()
    print(
        f"[Depop] Queued draft {payload['id'][:8]} "
        f"({payload['gender']} / {payload['category']} / {payload['subcategory']}); "
        f"price ${payload['price']} (90% of eBay, rounded up); "
        f"{len(payload['photos'])} photos; {queued} waiting."
    )
    return payload


def peek() -> dict | None:
    with _lock:
        return dict(_queue[0]) if _queue else None


def get_photo_path(item_id: str, index: int) -> str | None:
    """Return an absolute photo path for a queued Depop draft."""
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
        _save_locked()
        return True


def clear() -> int:
    with _lock:
        cleared = len(_queue)
        _queue.clear()
        _save_locked()
        return cleared


def count() -> int:
    with _lock:
        return len(_queue)
