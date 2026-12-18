"""Local queue server for Vinted + Depop + Facebook Chrome extension drafts."""

from __future__ import annotations

import io
import json
import mimetypes
import re
import threading
import uuid
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

from PIL import Image, ImageOps

from src import depop_queue
from src import facebook_queue
from src.depop_automation.csv_upload import adjusted_marketplace_price
from src.depop_automation.description_writer import compose_listing_description
from src.queue_store import load_queue, save_queue


HOST = "127.0.0.1"
PORT = 8765

# Vinted rejects uploads over ~9 MB; stay well under that.
VINTED_MAX_PHOTO_BYTES = int(6.5 * 1024 * 1024)
VINTED_MAX_PHOTO_DIM = 2048

_vinted_queue: deque[dict] = deque(load_queue("vinted"))
_vinted_lock = threading.Lock()


def _save_vinted_locked() -> None:
    save_queue("vinted", list(_vinted_queue))
_server: ThreadingHTTPServer | None = None


def _as_list(value) -> list[str]:
    if not value:
        return []
    if isinstance(value, (list, tuple, set)):
        return [str(item).strip() for item in value if str(item).strip()]
    return [str(value).strip()]


def normalize_vinted_size(value, *, category: str = "") -> str:
    """Vinted pants use W33 — not Depop's 33\" waist format."""
    text = str(value or "").strip()
    if not text:
        return ""
    text = re.sub(
        r'["\u2033\u201d]|\s*in(?:ches)?\.?\s*$',
        "",
        text,
        flags=re.IGNORECASE,
    ).strip()
    if re.fullmatch(r"[A-Za-z]+", text):
        return text.upper() if len(text) <= 3 else text
    if str(category or "").strip().lower() == "bottoms":
        match = re.search(r"\d+(?:\.\d+)?", text.replace(",", ""))
        if match:
            return f"W{match.group(0)}"
    return text.upper() if text else text


def _normalize_measurement(value) -> str:
    """Vinted measurement inputs are whole inches (23.5 -> 24, half up)."""
    text = str(value or "").strip()
    if not text:
        return ""
    match = re.search(r"\d+(?:\.\d+)?", text.replace(",", ""))
    if not match:
        return ""
    number = float(match.group(0))
    # Half up, same rule for every measurement field.
    rounded = int(number + 0.5) if number >= 0 else int(number - 0.5)
    return str(rounded)


def prepare_vinted_photo_bytes(file_path: Path) -> tuple[bytes, str]:
    """
    Return JPEG bytes under VINTED_MAX_PHOTO_BYTES.

    Vinted rejects files over ~9 MB; oversized camera/PNG files break upload and
    then category AI has nothing to work from.
    """
    raw = file_path.read_bytes()
    suffix = file_path.suffix.lower()
    if len(raw) <= VINTED_MAX_PHOTO_BYTES and suffix in {".jpg", ".jpeg"}:
        return raw, "image/jpeg"

    with Image.open(file_path) as image:
        image = ImageOps.exif_transpose(image)
        if image.mode not in ("RGB", "L"):
            image = image.convert("RGB")
        elif image.mode == "L":
            image = image.convert("RGB")

        width, height = image.size
        longest = max(width, height)
        if longest > VINTED_MAX_PHOTO_DIM:
            scale = VINTED_MAX_PHOTO_DIM / float(longest)
            image = image.resize(
                (max(1, int(width * scale)), max(1, int(height * scale))),
                Image.Resampling.LANCZOS,
            )

        quality = 85
        best: bytes | None = None
        for _ in range(14):
            buffer = io.BytesIO()
            image.save(buffer, format="JPEG", quality=quality, optimize=True)
            data = buffer.getvalue()
            best = data
            if len(data) <= VINTED_MAX_PHOTO_BYTES:
                return data, "image/jpeg"
            if quality > 55:
                quality -= 7
                continue
            width, height = image.size
            if max(width, height) <= 1200:
                break
            image = image.resize(
                (max(1, int(width * 0.82)), max(1, int(height * 0.82))),
                Image.Resampling.LANCZOS,
            )
            quality = 80

    if best and len(best) <= VINTED_MAX_PHOTO_BYTES:
        return best, "image/jpeg"
    if best and len(best) < len(raw) and len(best) <= int(8.5 * 1024 * 1024):
        return best, "image/jpeg"
    raise ValueError(
        f"Could not compress {file_path.name} under Vinted's size limit "
        f"({len(raw)} bytes → {len(best or b'')} bytes)."
    )


def build_vinted_payload(
    selected_buttons: dict,
    text_input: dict,
    photos: list[str] | None = None,
) -> dict:
    """Translate the current Depop-oriented form into extension-friendly data."""
    category = str(selected_buttons.get("Category") or "").strip()
    subcategory = str(selected_buttons.get("Subcategory") or "").strip()
    gender = str(selected_buttons.get("Gender") or "").strip()

    if not category or not subcategory:
        raise ValueError("Select a Category and Subcategory before queuing Vinted.")

    photo_paths = [str(path).strip() for path in (photos or []) if str(path).strip()]

    return {
        "id": uuid.uuid4().hex,
        "title": str(text_input.get("Title") or "").strip(),
        "description": compose_listing_description(
            text_input,
            selected_buttons,
            include_tail=True,
            include_hashtags=True,
        ),
        "price": adjusted_marketplace_price(
            text_input.get("Listing Price"), keep_fraction=0.90
        ),
        "gender": gender,
        "category": category,
        "subcategory": subcategory,
        "types": _as_list(selected_buttons.get("Type")),
        "fits": _as_list(selected_buttons.get("Fit")),
        "brand": str(text_input.get("Brand") or "").strip(),
        "size": normalize_vinted_size(
            text_input.get("Size"),
            category=category,
        ),
        "measurements": {
            "shoulderWidth": _normalize_measurement(text_input.get("Pit-to-pit")),
            "length": _normalize_measurement(text_input.get("Top-to-bottom")),
        },
        "condition": str(selected_buttons.get("Condition") or "").strip(),
        "colors": _as_list(selected_buttons.get("Color")),
        "materials": _as_list(selected_buttons.get("Material")),
        "packageSize": "1-package-size--cell",
        "photos": photo_paths[:20],
    }


def enqueue_vinted_draft(
    selected_buttons: dict,
    text_input: dict,
    photos: list[str] | None = None,
) -> dict:
    payload = build_vinted_payload(selected_buttons, text_input, photos=photos)
    with _vinted_lock:
        _vinted_queue.append(payload)
        queued = len(_vinted_queue)
        _save_vinted_locked()
    print(
        f"[Vinted] Queued draft {payload['id'][:8]} "
        f"({payload['gender'] or 'Male'} / {payload['category']} / {payload['subcategory']}); "
        f"price ${payload['price']} (90% of eBay, rounded up); "
        f"{len(payload['photos'])} photos; {queued} waiting."
    )
    return payload


def _vinted_peek() -> dict | None:
    with _vinted_lock:
        return dict(_vinted_queue[0]) if _vinted_queue else None


def _vinted_get_photo_path(item_id: str, index: int) -> str | None:
    with _vinted_lock:
        for item in _vinted_queue:
            if item.get("id") != item_id:
                continue
            photos = item.get("photos") or []
            if not isinstance(photos, list) or index < 0 or index >= len(photos):
                return None
            path = str(photos[index] or "").strip()
            return path or None
    return None


def _vinted_complete(item_id: str) -> bool:
    with _vinted_lock:
        if not _vinted_queue or _vinted_queue[0].get("id") != item_id:
            return False
        _vinted_queue.popleft()
        _save_vinted_locked()
        return True


def _vinted_clear() -> int:
    with _vinted_lock:
        cleared = len(_vinted_queue)
        _vinted_queue.clear()
        _save_vinted_locked()
        return cleared


def _vinted_count() -> int:
    with _vinted_lock:
        return len(_vinted_queue)


# Re-export enqueue helpers for main.py convenience.
enqueue_depop_draft = depop_queue.enqueue_depop_draft
enqueue_facebook_draft = facebook_queue.enqueue_facebook_draft


class _QueueHandler(BaseHTTPRequestHandler):
    def _cors_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header(
            "Access-Control-Allow-Headers",
            "Content-Type, Access-Control-Request-Private-Network",
        )
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Cache-Control", "no-store")

    def _send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self._cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self._cors_headers()
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/vinted/next":
            self._send_json(
                200, {"item": _vinted_peek(), "queued": _vinted_count()}
            )
            return
        if path == "/vinted/status":
            self._send_json(200, {"queued": _vinted_count()})
            return
        if path == "/depop/next":
            self._send_json(
                200, {"item": depop_queue.peek(), "queued": depop_queue.count()}
            )
            return
        if path == "/depop/status":
            self._send_json(200, {"queued": depop_queue.count()})
            return
        if path == "/facebook/next":
            self._send_json(
                200,
                {"item": facebook_queue.peek(), "queued": facebook_queue.count()},
            )
            return
        if path == "/facebook/status":
            self._send_json(200, {"queued": facebook_queue.count()})
            return

        photo_match = re.fullmatch(
            r"/(depop|facebook|vinted)/photo/([0-9a-fA-F]+)/(\d+)", path
        )
        if photo_match:
            platform = photo_match.group(1)
            item_id = photo_match.group(2)
            index = int(photo_match.group(3))
            if platform == "depop":
                photo_path = depop_queue.get_photo_path(item_id, index)
            elif platform == "facebook":
                photo_path = facebook_queue.get_photo_path(item_id, index)
            else:
                photo_path = _vinted_get_photo_path(item_id, index)
            if not photo_path:
                self._send_json(404, {"error": "Photo not found in queue"})
                return
            file_path = Path(photo_path)
            if not file_path.is_file():
                self._send_json(404, {"error": f"Missing file: {file_path.name}"})
                return
            try:
                if platform == "vinted":
                    data, content_type = prepare_vinted_photo_bytes(file_path)
                else:
                    data = file_path.read_bytes()
                    content_type = (
                        mimetypes.guess_type(str(file_path))[0]
                        or "application/octet-stream"
                    )
            except OSError as exc:
                self._send_json(500, {"error": str(exc)})
                return
            except ValueError as exc:
                self._send_json(500, {"error": str(exc)})
                return

            self.send_response(200)
            self._cors_headers()
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        self._send_json(404, {"error": "Not found"})

    def do_POST(self) -> None:  # noqa: N802
        if self.path == "/vinted/complete":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                data = json.loads(self.rfile.read(length) or b"{}")
                item_id = str(data.get("id") or "")
            except (ValueError, json.JSONDecodeError):
                self._send_json(400, {"error": "Invalid JSON"})
                return

            if not item_id or not _vinted_complete(item_id):
                self._send_json(409, {"error": "Queue head did not match item id"})
                return
            self._send_json(200, {"ok": True, "queued": _vinted_count()})
            return

        if self.path == "/depop/complete":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                data = json.loads(self.rfile.read(length) or b"{}")
                item_id = str(data.get("id") or "")
            except (ValueError, json.JSONDecodeError):
                self._send_json(400, {"error": "Invalid JSON"})
                return

            if not item_id or not depop_queue.complete(item_id):
                self._send_json(409, {"error": "Queue head did not match item id"})
                return
            self._send_json(200, {"ok": True, "queued": depop_queue.count()})
            return

        if self.path == "/facebook/complete":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                data = json.loads(self.rfile.read(length) or b"{}")
                item_id = str(data.get("id") or "")
            except (ValueError, json.JSONDecodeError):
                self._send_json(400, {"error": "Invalid JSON"})
                return

            if not item_id or not facebook_queue.complete(item_id):
                self._send_json(409, {"error": "Queue head did not match item id"})
                return
            self._send_json(200, {"ok": True, "queued": facebook_queue.count()})
            return

        if self.path == "/vinted/clear":
            cleared = _vinted_clear()
            self._send_json(200, {"ok": True, "cleared": cleared, "queued": _vinted_count()})
            return

        if self.path == "/depop/clear":
            cleared = depop_queue.clear()
            self._send_json(200, {"ok": True, "cleared": cleared, "queued": depop_queue.count()})
            return

        if self.path == "/facebook/clear":
            cleared = facebook_queue.clear()
            self._send_json(
                200, {"ok": True, "cleared": cleared, "queued": facebook_queue.count()}
            )
            return

        if self.path == "/queues/clear":
            cleared = {
                "depop": depop_queue.clear(),
                "facebook": facebook_queue.clear(),
                "vinted": _vinted_clear(),
            }
            self._send_json(200, {"ok": True, "cleared": cleared})
            return

        self._send_json(404, {"error": "Not found"})

    def log_message(self, _format: str, *_args) -> None:
        return


def start_vinted_queue_server() -> ThreadingHTTPServer:
    """Start the shared listing-queue HTTP server (Vinted + Depop + Facebook)."""
    global _server
    if _server is not None:
        return _server

    _server = ThreadingHTTPServer((HOST, PORT), _QueueHandler)
    threading.Thread(
        target=_server.serve_forever,
        name="listing-queue-server",
        daemon=True,
    ).start()
    print(f"[Listing Queue] Server listening at http://{HOST}:{PORT}")
    return _server


def stop_vinted_queue_server() -> None:
    global _server
    if _server is None:
        return
    try:
        _server.shutdown()
        _server.server_close()
    finally:
        _server = None
        print("[Listing Queue] Server stopped.")


# Aliases for clearer call sites.
start_listing_queue_server = start_vinted_queue_server
stop_listing_queue_server = stop_vinted_queue_server
