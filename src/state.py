selected_styles = set()
selected_types = set()
selected_materials = set()
selected_fit = set()
selected_occasion = set()
subcategory_buttons = []
selected_color = set()
labels = []
textboxs = []
selected_buttons = {}
text_inputs_data = {}
textbox_dict = {}
all_buttons = {}

# [{ "path": str, "depop_order": int | None }] — list order is Vinted order.
listing_photos: list[dict] = []


def clear_state():
    selected_buttons.clear()
    selected_styles.clear()
    selected_types.clear()
    selected_materials.clear()
    selected_fit.clear()
    selected_color.clear()
    selected_occasion.clear()
    text_inputs_data.clear()
    listing_photos.clear()
