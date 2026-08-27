"""
Append one row per UI submission to a Depop bulk-upload CSV in Downloads.

Format matches Depop's "Template version: 6" CSV. Each submit just appends
another row; upload the file on Depop when you're ready to publish.

This replaces the Selenium draft flow without removing it. To switch back,
re-import and pass `create_depop_draft` in `src/main.py`.
"""
import csv
import math
import threading
from pathlib import Path

from src.machine_paths import get_paths

TEMPLATE_VERSION_ROW = ["Template version: 6"] + [""] * 25

HEADER_ROW = [
    "Description",
    "Category",
    "Price",
    "Brand",
    "Condition",
    "Size",
    "Color 1",
    "Color 2",
    "Source 1",
    "Source 2",
    "Age",
    "Style 1",
    "Style 2",
    "Style 3",
    "Location",
    "Picture Hero url",
    "Picture 2 url",
    "Picture 3 url",
    "Picture 4 url",
    "Picture 5 url",
    "Picture 6 url",
    "Picture 7 url",
    "Picture 8 url",
    "Domestic Shipping price",
    "International Shipping price",
    "SKU",
]

HELP_ROW = [
    "Must be no more than 1,000 characters. Max. 5 hashtags.",
    "Select a category from the dropdown menu. You can type to search as well.",
    "Enter a price without a currency symbol. We'll use the currency you usually list in.",
    "Select a brand from the dropdown menu",
    "Select a condition from the dropdown menu",
    "Select a size from the dropdown menu",
    "Select a color from the dropdown menu",
    "Select a color from the dropdown menu",
    "Select a source from the dropdown menu",
    "Select a source from the dropdown menu",
    "Select an age from the dropdown menu",
    "Select a style from the dropdown menu",
    "Select a style from the dropdown menu",
    "Select a style from the dropdown menu",
    "Select the location you're shipping from",
    "Enter the url for the picture that will appear first",
    "Enter the url for the picture that will appear second",
    "Enter the url for the picture that will appear third",
    "Enter the url for the picture that will appear fourth",
    "Enter the url for the picture that will appear fifth",
    "Enter the url for the picture that will appear sixth",
    "Enter the url for the picture that will appear seventh",
    "Enter the url for the picture that will appear eighth",
    "Enter a shipping price without a currency symbol",
    "Enter a shipping price without a currency symbol",
    "Enter the SKU",
]

CONDITION_MAP = {
    "Brand new": "brand_new",
    "Like new": "used_like_new",
    "Used - Excellent": "used_excellent",
    "Used - Fair": "used_fair",
    "Used - Good": "used_good",
}

# Maps form Gender -> Depop CSV gender slug.
GENDER_SLUG_MAP = {
    "Male": "menswear",
    "Female": "womenswear",
    "Men": "menswear",
    "Women": "womenswear",
    "Kids": "kids",
}

# Maps form Gender -> Depop's display label used in the category path.
GENDER_LABEL_MAP = {
    "Male": "Men",
    "Female": "Women",
    "Men": "Men",
    "Women": "Women",
    "Kids": "Kids",
}

# Codes whose label != naive slug. Add overrides here as you discover them.
AGE_CODE_OVERRIDES = {
    "00s": "y2k",
}

# Subcategory slug overrides (Depop uses non-obvious codes for some).
SUBCATEGORY_SLUG_OVERRIDES = {
    "T-shirts": "tshirts",
    "Sweatpants": "joggers-tracksuits",
}

STYLE_CODE_OVERRIDES = {
    "Y2K": "y2_k",
    "Utility": "techwear",
}

LOCATION = "Minneapolis, United States"

_write_lock = threading.Lock()


def _norm_code(value) -> str:
    """Lowercase, trim, spaces -> underscores. Matches Depop's CSV codes."""
    if not value:
        return ""
    return str(value).strip().lower().replace(" ", "_")


def _slugify(value) -> str:
    """Lowercase, trim, spaces -> hyphens. Matches Depop's category slug format."""
    if not value:
        return ""
    return str(value).strip().lower().replace(" ", "-")


def _sentence_case(text: str) -> str:
    """'Polo Shirts' -> 'Polo shirts', 'T-shirts' -> 'T-shirts'."""
    if not text:
        return ""
    text = str(text).strip()
    if not text:
        return ""
    return text[0].upper() + text[1:].lower()


def _subcategory_slug(category: str, subcategory: str) -> str:
    """Depop CSV subcategory code in the category path tuple."""
    if subcategory.strip().lower() == "other":
        if category.strip().lower() == "tops":
            return "other-tops"
        return "other-bottoms"
    return SUBCATEGORY_SLUG_OVERRIDES.get(subcategory) or _slugify(subcategory)


def _build_category_path(selected_buttons: dict) -> str:
    """
    Build Depop's CSV 'Category' value, e.g.
        Male / Tops / Polo Shirts ->
            'Men >> Tops >> Polo shirts (menswear, tops, polo-shirts)'
        Female / Coats and jackets / Jackets ->
            'Women >> Coats and jackets >> Jackets (womenswear, coats-and-jackets, jackets)'
    """
    gender_form = (selected_buttons.get("Gender") or "").strip()
    category = (selected_buttons.get("Category") or "").strip()
    subcategory = (selected_buttons.get("Subcategory") or "").strip()

    if not (gender_form and category and subcategory):
        return ""

    gender_label = GENDER_LABEL_MAP.get(gender_form, gender_form)
    subcategory_label = _sentence_case(subcategory)

    gender_slug = GENDER_SLUG_MAP.get(gender_form, _slugify(gender_form))
    category_slug = _slugify(category)
    subcategory_slug = _subcategory_slug(category, subcategory)

    label_path = f"{gender_label} >> {category} >> {subcategory_label}"
    code_path = f"{gender_slug}, {category_slug}, {subcategory_slug}"
    return f"{label_path} ({code_path})"


def _norm_list(values, n: int):
    """Return exactly n normalized codes (padded with empty strings)."""
    if values is None:
        items = []
    elif isinstance(values, str):
        items = [values]
    else:
        items = list(values)
    out = [_norm_code(v) for v in items if v]
    out += [""] * (n - len(out))
    return out[:n]


def _label_code(value, code_overrides: dict | None = None) -> str:
    """Format a single value as 'Label (code)', e.g. 'Blue (blue)'."""
    if not value:
        return ""
    label = str(value).strip()
    if not label:
        return ""
    overrides = code_overrides or {}
    code = overrides.get(label) or _norm_code(label)
    if not code:
        return ""
    return f"{label} ({code})"


def _label_code_list(values, n: int, code_overrides: dict | None = None):
    """Return exactly n 'Label (code)' strings (padded with empty strings)."""
    if values is None:
        items = []
    elif isinstance(values, str):
        items = [values]
    else:
        items = list(values)
    out = [_label_code(v, code_overrides) for v in items if v]
    out += [""] * (n - len(out))
    return out[:n]


def _format_price(value) -> str:
    """11 -> '11.00', '11.5' -> '11.50'. Leaves unparseable values untouched."""
    if value is None:
        return ""
    raw = str(value).strip()
    if not raw:
        return ""
    cleaned = raw.replace("$", "").replace(",", "").strip()
    try:
        return f"{float(cleaned):.2f}"
    except ValueError:
        return raw


def adjusted_marketplace_price(value, *, keep_fraction: float) -> str:
    """
    Form Listing Price is the eBay sold/comps price.
    Apply keep_fraction (e.g. 0.90 / 0.85) and round UP to the nearest dollar.
    """
    formatted = _format_price(value)
    if not formatted:
        return ""
    try:
        amount = float(formatted)
    except ValueError:
        return formatted
    if amount <= 0:
        return "0"
    return str(int(math.ceil(amount * keep_fraction)))


def _build_description(text_input: dict, selected_buttons: dict) -> str:
    from src.depop_automation.description_writer import compose_listing_description

    return compose_listing_description(text_input, selected_buttons)


def _depop_csv_path() -> Path:
    return get_paths().depop_csv_path


def _ensure_csv_exists() -> None:
    csv_path = _depop_csv_path()
    if csv_path.exists():
        return
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(TEMPLATE_VERSION_ROW)
        writer.writerow(HEADER_ROW)
        writer.writerow(HELP_ROW)


def _build_row(selected_buttons: dict, text_input: dict) -> list:
    description = _build_description(text_input, selected_buttons)
    category = _build_category_path(selected_buttons)
    price = _format_price(text_input.get("Listing Price"))
    brand = ""  # Depop CSV: leave Brand empty (set manually after import).
    size = (text_input.get("Size") or "").strip()
    sku = (text_input.get("Location") or "").strip()

    # Also put SKU in the description (after hashtags) — Depop's SKU column
    # often doesn't surface after import.
    if sku:
        suffix = f"\n\n{sku}"
        description = (description[: max(0, 1000 - len(suffix))] + suffix).strip()


    condition_label = (selected_buttons.get("Condition") or "").strip()
    condition_code = CONDITION_MAP.get(condition_label, "")
    condition = (
        f"{condition_label} ({condition_code})"
        if condition_label and condition_code
        else ""
    )

    color_1, color_2 = _label_code_list(selected_buttons.get("Color"), 2)
    source_1, source_2 = _label_code_list(selected_buttons.get("Source"), 2)
    style_1, style_2, style_3 = _label_code_list(
        selected_buttons.get("Style"), 3, STYLE_CODE_OVERRIDES
    )

    age_label = (selected_buttons.get("Age") or "").strip()
    if age_label:
        age_code = AGE_CODE_OVERRIDES.get(age_label) or _norm_code(age_label)
        age = f"{age_label} ({age_code})"
    else:
        age = ""

    return [
        description,
        category,
        price,
        brand,
        condition,
        size,
        color_1,
        color_2,
        source_1,
        source_2,
        age,
        style_1,
        style_2,
        style_3,
        LOCATION,
        "", "", "", "", "", "", "", "",
        "", "",
        sku,
    ]


def append_depop_csv_row(selected_buttons: dict, text_input: dict) -> None:
    """Drop-in replacement for create_depop_draft: writes a CSV row instead."""
    with _write_lock:
        _ensure_csv_exists()
        row = _build_row(selected_buttons, text_input)
        csv_path = _depop_csv_path()
        with open(csv_path, "a", newline="", encoding="utf-8") as f:
            csv.writer(f).writerow(row)
    print(f"[Depop CSV] Appended row -> {csv_path}")
