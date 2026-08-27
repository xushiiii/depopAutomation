"""Which measurement fields apply for a category/subcategory."""

from __future__ import annotations


# Long-sleeve knit tops where pit-to-sleeve is useful.
TOPS_WITH_SLEEVE = frozenset({"Hoodies", "Sweatshirts", "Jumpers", "Cardigans"})

# Full-length bottoms where leg opening applies (not shorts/leggings).
BOTTOMS_WITH_LEG_OPENING = frozenset({"Jeans", "Sweatpants", "Trousers"})


def measurement_fields_for(category: str | None, subcategory: str | None) -> list[str]:
    cat = (category or "").strip()
    sub = (subcategory or "").strip()

    if cat == "Footwear" or not cat:
        return []

    if cat == "Bottoms":
        fields = ["Waist", "Inseam", "Rise"]
        if sub in BOTTOMS_WITH_LEG_OPENING:
            fields.append("Leg Opening")
        return fields

    if cat == "Tops":
        fields = ["Pit-to-pit", "Top-to-bottom"]
        if sub in TOPS_WITH_SLEEVE:
            fields.append("Pit-to-sleeve")
        return fields

    if cat == "Coats and jackets":
        return ["Pit-to-pit", "Top-to-bottom", "Pit-to-sleeve"]

    return ["Pit-to-pit", "Top-to-bottom"]


def clear_inapplicable_measurements(
    text_input: dict, category: str | None, subcategory: str | None
) -> None:
    """Drop stored values for measurement fields that don't apply to the selection."""
    allowed = set(measurement_fields_for(category, subcategory))
    all_measurement_keys = {
        "Pit-to-pit",
        "Top-to-bottom",
        "Pit-to-sleeve",
        "Waist",
        "Inseam",
        "Rise",
        "Leg Opening",
        "Leg opening",
    }
    for key in list(text_input.keys()):
        if key in all_measurement_keys and key not in allowed:
            text_input.pop(key, None)
