"""Listing photo selection helpers for Depop/Vinted queues."""

from __future__ import annotations

from pathlib import Path

DEPOP_MAX_PHOTOS = 8
VINTED_MAX_PHOTOS = 20

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".heic"}


def is_image_path(path: str) -> bool:
    return Path(path).suffix.lower() in IMAGE_EXTENSIONS


def depop_photo_paths(photos: list[dict]) -> list[str]:
    """Return Depop upload paths in check order (depop_order)."""
    marked = [
        photo
        for photo in photos
        if photo.get("depop_order") is not None and photo.get("path")
    ]
    marked.sort(key=lambda photo: int(photo["depop_order"]))
    return [str(photo["path"]) for photo in marked[:DEPOP_MAX_PHOTOS]]


def vinted_photo_paths(photos: list[dict]) -> list[str]:
    """Return Vinted upload paths in reverse thumbnail/list order."""
    paths = [str(photo["path"]) for photo in photos if photo.get("path")]
    return list(reversed(paths[:VINTED_MAX_PHOTOS]))


def next_depop_order(photos: list[dict]) -> int | None:
    marked = [photo for photo in photos if photo.get("depop_order") is not None]
    if len(marked) >= DEPOP_MAX_PHOTOS:
        return None
    return len(marked) + 1


def renumber_depop_orders(photos: list[dict]) -> None:
    marked = [
        photo
        for photo in photos
        if photo.get("depop_order") is not None
    ]
    marked.sort(key=lambda photo: int(photo["depop_order"]))
    for index, photo in enumerate(marked, start=1):
        photo["depop_order"] = index
