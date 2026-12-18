# src/screens/listing.py
import re
import tkinter as tk
from pathlib import Path
from tkinter import filedialog, messagebox

from PIL import Image, ImageDraw, ImageFont, ImageTk
from tkinterdnd2 import DND_FILES

from src.helpers.tab_nav import focus_next_widget
from src.listing_measurements import (
    clear_inapplicable_measurements,
    measurement_fields_for,
)
from src.listing_photos import (
    DEPOP_MAX_PHOTOS,
    VINTED_MAX_PHOTOS,
    depop_photo_paths,
    is_image_path,
    next_depop_order,
    renumber_depop_orders,
    vinted_photo_paths,
)
from src.options import (
    options,
    subcategory_options,
    type_options,
    fit_options,
)
from src import state


class ListingScreen(tk.Frame):
    DEPOP_FORM_ORDER = [
        "button", "Category",
        "button", "Subcategory",
        "text", "Title",
        "text", "Description",
        "text", "Hashtags",
        "text", "Size", 
        "text", "Brand",
        "text", "Bought For Price",
        "text", "Location",
        "text", "Listing Price",
        "button", "Shipping",
        "measurement", "Measurement",
        "button", "Gender",
        "button", "Condition",
        "button", "Color",
        "button", "Occasion",
        "button", "Material",
        "button", "Source",
        "button", "Age",
        "button", "Style",
    ]
    # Measurement fields are driven by measurement_fields_for(category, subcategory).

    BG_COLOR = "#f0f0f0"
    ACCENT_COLOR = "#4a7abc"
    TEXT_COLOR = "#333333"
    BUTTON_COLOR = "#ffffff"
    SELECTED_BUTTON_COLOR = "#dbeafe"  # nicer light blue
    FONT_FAMILY = "Segoe UI"

    def __init__(self, parent, controller):
        super().__init__(parent, bg=self.BG_COLOR)
        self.controller = controller

        self.ebay_enabled = tk.BooleanVar(master=controller, value=False)
        self.facebook_enabled = tk.BooleanVar(master=controller, value=False)
        self.vinted_enabled = tk.BooleanVar(master=controller, value=False)
        self.depop_enabled = tk.BooleanVar(master=controller, value=True)
        self.sheets_enabled = tk.BooleanVar(master=controller, value=True)
        self._photo_images: list[ImageTk.PhotoImage] = []
        self._photo_base_cache: dict[str, Image.Image] = {}
        self._photo_tk_cache: dict[tuple[str, int | None], ImageTk.PhotoImage] = {}
        self._photo_thumb_buttons: list[tk.Button] = []
        try:
            self._photo_badge_font = ImageFont.truetype("arial.ttf", 14)
        except OSError:
            self._photo_badge_font = ImageFont.load_default()

        self.row_index = 0
        self._bought_for_original: float | None = None
        self._bought_for_discount: int | None = None
        self._discount_buttons: dict[int, tk.Button] = {}
        self._build_ui()

    def _build_ui(self):
        top = tk.Frame(self, bg=self.BG_COLOR)
        top.pack(fill="x")

        tk.Button(
            top,
            text="← Back",
            command=lambda: self.controller.show("HomeScreen"),
            bd=1,
            relief="solid",
        ).pack(side="left", padx=10, pady=10)

        tk.Label(
            top,
            text="User Input Form",
            font=(self.FONT_FAMILY, 16, "bold"),
            bg=self.BG_COLOR,
            fg=self.TEXT_COLOR,
        ).pack(side="left", padx=10)

        self.main_container = tk.Frame(self, bg=self.BG_COLOR, padx=20, pady=20)
        self.main_container.pack(fill="both", expand=True)

        # Canvas + scrollbar
        self.canvas = tk.Canvas(self.main_container, bg=self.BG_COLOR, highlightthickness=0)
        self.scrollbar = tk.Scrollbar(self.main_container, orient="vertical", command=self.canvas.yview)
        self.canvas.configure(yscrollcommand=self.scrollbar.set)

        self.scrollbar.pack(side="right", fill="y", padx=5)
        self.canvas.pack(side="left", fill="both", expand=True)

        self.scrollable_frame = tk.Frame(self.canvas, bg=self.BG_COLOR, padx=20, pady=20)
        self._canvas_window_id = self.canvas.create_window((0, 0), window=self.scrollable_frame, anchor="nw")

        # keep scrollregion updated
        self.scrollable_frame.bind("<Configure>", lambda e: self.canvas.configure(scrollregion=self.canvas.bbox("all")))
        # prevent horizontal clipping: match inner frame width to canvas width
        self.canvas.bind("<Configure>", self._on_canvas_configure)

        # Mouse wheel
        self.controller.bind_all("<MouseWheel>", self._on_mouse_wheel)
        self.controller.bind_all("<FocusIn>", self._scroll_focused_widget_into_view)

        self.main_frame = tk.Frame(self.scrollable_frame, bg=self.BG_COLOR)
        self.main_frame.pack(fill="x", pady=10)

        # Platform toggles live outside the form grid so they don't steal width
        # from text fields (four columns in row 0 was cropping inputs).
        self.checkbox_frame = tk.Frame(self.main_frame, bg=self.BG_COLOR)
        self.checkbox_frame.pack(fill="x", padx=10, pady=(0, 4))

        cb_kw = dict(
            font=(self.FONT_FAMILY, 12, "bold"),
            bg=self.BG_COLOR,
            fg=self.TEXT_COLOR,
            selectcolor=self.BG_COLOR,
            activebackground=self.BG_COLOR,
            activeforeground=self.TEXT_COLOR,
        )

        self.sheets_checkbox = tk.Checkbutton(
            self.checkbox_frame,
            text="Track Expenses in Sheets?",
            variable=self.sheets_enabled,
            **cb_kw,
        )
        self.depop_checkbox = tk.Checkbutton(
            self.checkbox_frame,
            text="Draft on Depop?",
            variable=self.depop_enabled,
            **cb_kw,
        )
        self.ebay_checkbox = tk.Checkbutton(
            self.checkbox_frame,
            text="Draft on Ebay?",
            variable=self.ebay_enabled,
            command=self.build_form,
            **cb_kw,
        )
        self.facebook_checkbox = tk.Checkbutton(
            self.checkbox_frame,
            text="Facebook Marketplace?",
            variable=self.facebook_enabled,
            **cb_kw,
        )
        self.vinted_checkbox = tk.Checkbutton(
            self.checkbox_frame,
            text="Draft on Vinted?",
            variable=self.vinted_enabled,
            **cb_kw,
        )

        self.sheets_checkbox.grid(row=0, column=0, sticky="w", padx=(0, 16), pady=2)
        self.depop_checkbox.grid(row=0, column=1, sticky="w", padx=(0, 16), pady=2)
        self.ebay_checkbox.grid(row=0, column=2, sticky="w", padx=0, pady=2)
        self.facebook_checkbox.grid(row=1, column=0, sticky="w", padx=(0, 16), pady=2)
        self.vinted_checkbox.grid(row=1, column=1, sticky="w", padx=0, pady=2)

        self._build_photos_section()

        self.form_frame = tk.LabelFrame(
            self.main_frame,
            text="Item Details",
            font=(self.FONT_FAMILY, 12, "bold"),
            bg=self.BG_COLOR,
            fg=self.TEXT_COLOR,
            padx=15,
            pady=15,
        )
        self.form_frame.pack(fill="x", padx=10, pady=10)

        self.form_frame.grid_columnconfigure(0, weight=0)
        self.form_frame.grid_columnconfigure(1, weight=1)

        self.build_form()

        submit_frame = tk.Frame(self.main_frame, bg=self.BG_COLOR)
        submit_frame.pack(fill="x", padx=10, pady=20)

        tk.Button(
            submit_frame,
            text="Create Listing",
            font=(self.FONT_FAMILY, 12, "bold"),
            bg=self.ACCENT_COLOR,
            fg="white",
            padx=18,
            pady=10,
            bd=0,
            relief="flat",
            command=self.on_submit,
        ).pack(pady=10)

    # ----------------------------
    # EVENT HANDLERS / HELPERS
    # ----------------------------
    def _on_canvas_configure(self, event):
        self.canvas.itemconfigure(self._canvas_window_id, width=event.width)

    def _on_mouse_wheel(self, event):
        self.canvas.yview_scroll(-1 * (event.delta // 120), "units")

    def _sync_scroll_region(self):
        """Force the scrollable form to shrink/grow after photos or form rebuild."""
        self.update_idletasks()
        bbox = self.canvas.bbox("all")
        if bbox:
            self.canvas.configure(scrollregion=bbox)
        else:
            self.canvas.configure(scrollregion=(0, 0, 0, 0))

    def _scroll_form_to_top(self):
        """Jump the listing form back to the top after submit/reset."""
        self._sync_scroll_region()
        self.canvas.yview_moveto(0)
        # Layout can settle one tick later after rebuild; scroll again then.
        self.after_idle(lambda: self.canvas.yview_moveto(0))

    def _scroll_focused_widget_into_view(self, event):
        """Keep the Tab target on screen when it lands outside the canvas."""
        widget = event.widget
        frame = self.scrollable_frame
        node = widget
        inside = False
        while node is not None:
            if node == frame:
                inside = True
                break
            node = getattr(node, "master", None)
        if not inside:
            return

        self.update_idletasks()
        content_height = frame.winfo_height()
        view_height = self.canvas.winfo_height()
        if content_height <= view_height or content_height <= 1 or view_height <= 1:
            return

        y = widget.winfo_rooty() - frame.winfo_rooty()
        widget_height = max(widget.winfo_height(), 1)
        top = self.canvas.yview()[0] * content_height
        bottom = top + view_height
        pad = 20
        visible_span = min(widget_height, max(1, view_height - 2 * pad))

        if y >= top + pad and y + visible_span <= bottom - pad:
            return

        if y < top + pad:
            target = y - pad
        else:
            target = y + visible_span - view_height + pad

        self.canvas.yview_moveto(min(1, max(0, target / content_height)))

    def on_text_change(self, label_name: str, textbox: tk.Text):
        state.text_inputs_data[label_name] = textbox.get("1.0", "end-1c").strip()
        if label_name == "Bought For Price":
            # Manual edits become the new base price; clear active discount.
            self._bought_for_original = None
            self._bought_for_discount = None
            self._refresh_discount_button_styles()

    def create_button(self, parent_frame, row, col, category, button_text):
        btn = tk.Button(
            parent_frame,
            text=button_text,
            font=(self.FONT_FAMILY, 11),
            bg=self.BUTTON_COLOR,
            fg=self.TEXT_COLOR,
            relief="solid",
            bd=1,
            padx=12,
            pady=6,
            width=12,
            command=lambda c=category, v=button_text: self.on_button_click(c, v),
        )
        btn.grid(row=row, column=col, padx=6, pady=6, sticky="w")
        state.all_buttons[btn] = (category, button_text)
        return btn

    def _set_button_selected(self, btn: tk.Button, selected: bool):
        if selected:
            btn.config(bg=self.SELECTED_BUTTON_COLOR, relief="solid", bd=1)
        else:
            btn.config(bg=self.BUTTON_COLOR, relief="solid", bd=1)

    def update_all_buttons(self):
        for btn, (category, value) in list(state.all_buttons.items()):
            if not btn.winfo_exists():
                del state.all_buttons[btn]
                continue

            selected = (
                (category == "Style" and value in state.selected_styles) or
                (category == "Color" and value in state.selected_color) or
                (category == "Type" and value in state.selected_types) or
                (category == "Fit" and value in state.selected_fit) or
                (category == "Occasion" and value in state.selected_occasion) or
                (category == "Material" and value in state.selected_materials) or
                (category == "Subcategory" and state.selected_buttons.get("Subcategory") == value) or
                (state.selected_buttons.get(category) == value)
            )
            self._set_button_selected(btn, selected)

    def on_button_click(self, category, value):
        if category == "Category":
            previous_category = state.selected_buttons.get("Category", "")
            if previous_category and previous_category != value:
                state.selected_styles.clear()
                state.selected_types.clear()

            state.selected_buttons["Category"] = value
            state.selected_buttons.pop("Subcategory", None)
            state.selected_buttons.pop("Type", None)

        elif category == "Style":
            if value in state.selected_styles:
                state.selected_styles.remove(value)
            elif len(state.selected_styles) < 3:
                state.selected_styles.add(value)
            else:
                return
            state.selected_buttons[category] = list(state.selected_styles)

        elif category == "Fit":
            if value in state.selected_fit:
                state.selected_fit.remove(value)
            elif len(state.selected_fit) < 2:
                state.selected_fit.add(value)
            else:
                return
            state.selected_buttons[category] = list(state.selected_fit)

        elif category == "Occasion":
            if value in state.selected_occasion:
                state.selected_occasion.remove(value)
            elif len(state.selected_occasion) < 3:
                state.selected_occasion.add(value)
            else:
                return
            state.selected_buttons[category] = list(state.selected_occasion)

        elif category == "Color":
            if value in state.selected_color:
                state.selected_color.remove(value)
            elif len(state.selected_color) < 2:
                state.selected_color.add(value)
            else:
                return
            state.selected_buttons[category] = list(state.selected_color)

        elif category == "Material":
            if value in state.selected_materials:
                state.selected_materials.remove(value)
            elif len(state.selected_materials) < 3:
                state.selected_materials.add(value)
            else:
                return
            state.selected_buttons[category] = list(state.selected_materials)

        elif category == "Type":
            selected_cat = state.selected_buttons.get("Category")
            if selected_cat == "Bottoms":
                type_limit = 3
            elif selected_cat == "Coats and jackets":
                type_limit = 1
            else:
                type_limit = 2

            if value in state.selected_types:
                state.selected_types.remove(value)
            elif len(state.selected_types) < type_limit:
                state.selected_types.add(value)
            else:
                return
            state.selected_buttons["Type"] = list(state.selected_types)

        elif category == "Subcategory":
            if state.selected_buttons.get("Subcategory") == value:
                del state.selected_buttons["Subcategory"]
            else:
                state.selected_buttons["Subcategory"] = value

        else:
            if state.selected_buttons.get(category) == value:
                del state.selected_buttons[category]
            else:
                state.selected_buttons[category] = value

        self.update_all_buttons()

        # Rebuild form if category/subcategory changes to prevent overlapping widgets
        if category in ("Category", "Subcategory"):
            self.build_form()
            self.update_all_buttons()

    # ----------------------------
    # FORM BUILDING
    # ----------------------------
    def build_form(self):
        # Clear form fields only (checkbox_frame is separate).
        for widget in self.form_frame.grid_slaves():
            widget.destroy()

        # Drop leftover row/column minsizes so the form can shrink after a reset.
        rows, cols = self.form_frame.grid_size()
        for r in range(rows):
            self.form_frame.grid_rowconfigure(r, minsize=0, weight=0)
        for c in range(max(cols, 2)):
            self.form_frame.grid_columnconfigure(c, minsize=0, weight=(1 if c == 1 else 0))

        # Keep selections, but remove old button refs
        for btn in list(state.all_buttons.keys()):
            if not btn.winfo_exists():
                del state.all_buttons[btn]

        # Preserve text
        preserved_text_values = dict(state.text_inputs_data)

        # Clear text state
        state.text_inputs_data.clear()
        state.textbox_dict.clear()

        self._preserved_text_values = preserved_text_values
        self.row_index = 0

        i = 0
        while i < len(self.DEPOP_FORM_ORDER):
            item_type = self.DEPOP_FORM_ORDER[i]
            item_name = self.DEPOP_FORM_ORDER[i + 1]

            if item_type == "text":
                self.create_text_input(self.form_frame, item_name)

            elif item_type == "button":
                if item_name in ("Subcategory", "Type", "Fit"):
                    self._insert_dynamic_buttons_if_needed(item_name)
                elif item_name in options:
                    self._create_button_group(self.form_frame, item_name)

            elif item_type == "measurement":
                self.add_measurements()
            i += 2

        # Restore text values
        for key, value in self._preserved_text_values.items():
            if key in state.textbox_dict and state.textbox_dict[key].winfo_exists():
                state.textbox_dict[key].delete("1.0", "end")
                state.textbox_dict[key].insert("1.0", value)
                state.text_inputs_data[key] = value

        delattr(self, "_preserved_text_values")
        self._sync_scroll_region()

    def _insert_dynamic_buttons_if_needed(self, button_type):
        cat = state.selected_buttons.get("Category")
        subcat = state.selected_buttons.get("Subcategory")

        if button_type == "Subcategory" and cat:
            if cat in subcategory_options:
                self.create_subcategory(cat)

        elif button_type == "Type" and cat and subcat:
            # Bottoms: use the subcategory itself
            if cat == "Bottoms" and subcat in ("Jeans", "Sweatpants", "Trousers", "Leggings"):
                self.create_type(subcat)
            elif cat == "Coats and jackets" and subcat in ("Coats", "Jackets"):
                self.create_type(subcat)
            elif cat == "Footwear" and subcat in ("Boots", "Trainers", "Loafers"):
                self.create_type(subcat)

        elif button_type == "Fit" and cat and subcat:
            if cat == "Bottoms" and subcat in ("Jeans", "Sweatpants", "Trousers", "Leggings"):
                self.create_fit(subcat)

    def create_text_input(self, parent, label):
        text_label = tk.Label(
            parent,
            text=label,
            font=(self.FONT_FAMILY, 13, "bold"),
            bg=self.BG_COLOR,
            fg=self.TEXT_COLOR,
        )
        text_label.grid(row=self.row_index, column=0, sticky="nw", padx=10, pady=6)
        
        labels = {"Top-to-bottom", "Pit-to-pit", "Pit-to-sleeve", "Leg opening", "Inseam", "Rise", "Waist", "Leg Opening"}
        is_measurement = label in labels
        if is_measurement:
            textbox = tk.Text(
                parent,
                height=2,
                width=5,
                font=(self.FONT_FAMILY, 11),
                wrap="word",
                bd=1,
                relief="solid",
            )
            # For measurements, don't expand - use fixed width
            textbox.grid(row=self.row_index, column=1, sticky="w", padx=10, pady=6)
        elif label == "Bought For Price":
            row = tk.Frame(parent, bg=self.BG_COLOR)
            row.grid(row=self.row_index, column=1, sticky="ew", padx=10, pady=6)
            parent.grid_columnconfigure(1, weight=1)
            row.grid_columnconfigure(0, weight=1)

            textbox = tk.Text(
                row,
                height=2,
                font=(self.FONT_FAMILY, 11),
                wrap="word",
                bd=1,
                relief="solid",
            )
            textbox.grid(row=0, column=0, sticky="ew")

            discount_frame = tk.Frame(row, bg=self.BG_COLOR)
            discount_frame.grid(row=0, column=1, sticky="e", padx=(10, 0))

            self._discount_buttons = {}
            for pct in (20, 25):
                btn = tk.Button(
                    discount_frame,
                    text=f"−{pct}%",
                    font=(self.FONT_FAMILY, 10, "bold"),
                    bg=self.BUTTON_COLOR,
                    fg=self.TEXT_COLOR,
                    relief="solid",
                    bd=1,
                    padx=10,
                    pady=4,
                    cursor="hand2",
                    command=lambda p=pct: self.apply_bought_for_discount(p),
                )
                btn.pack(side="left", padx=(0, 6))
                self._discount_buttons[pct] = btn
            self._refresh_discount_button_styles()
        else:
            textbox = tk.Text(
                parent,
                height=2,
                font=(self.FONT_FAMILY, 11),
                wrap="word",
                bd=1,
                relief="solid",
            )
            # For regular inputs, expand to fill available space
            textbox.grid(row=self.row_index, column=1, sticky="ew", padx=10, pady=6)
            parent.grid_columnconfigure(1, weight=1)

        state.text_inputs_data.setdefault(label, "")
        state.textbox_dict[label] = textbox

        textbox.bind("<KeyRelease>", lambda event, name=label, tb=textbox: self.on_text_change(name, tb))
        textbox.bind("<Tab>", lambda event, tb=textbox: focus_next_widget(state.textbox_dict, event, tb))

        self.row_index += 1

    def _parse_price(self, raw: str) -> float | None:
        text = (raw or "").strip().replace("$", "").replace(",", "")
        if not text:
            return None
        try:
            return float(text)
        except ValueError:
            return None

    def _format_price(self, value: float) -> str:
        if value == int(value):
            return str(int(value))
        return f"{value:.2f}".rstrip("0").rstrip(".")

    def _refresh_discount_button_styles(self):
        for pct, btn in list(self._discount_buttons.items()):
            if not btn.winfo_exists():
                continue
            selected = self._bought_for_discount == pct
            btn.config(
                bg=self.SELECTED_BUTTON_COLOR if selected else self.BUTTON_COLOR,
                relief="solid",
                bd=1,
            )

    def apply_bought_for_discount(self, percent: int):
        textbox = state.textbox_dict.get("Bought For Price")
        if textbox is None or not textbox.winfo_exists():
            return

        current = self._parse_price(textbox.get("1.0", "end-1c"))
        if current is None:
            messagebox.showwarning(
                "Bought For Price",
                "Enter a Bought For Price first, then choose a discount.",
            )
            return

        # Toggle off restores the pre-discount amount.
        if self._bought_for_discount == percent and self._bought_for_original is not None:
            restored = self._bought_for_original
            self._bought_for_discount = None
            self._bought_for_original = None
            formatted = self._format_price(restored)
            textbox.delete("1.0", "end")
            textbox.insert("1.0", formatted)
            state.text_inputs_data["Bought For Price"] = formatted
            self._refresh_discount_button_styles()
            return

        # Apply from the original sticker price so switching 20% ↔ 25% is clean.
        if self._bought_for_original is None:
            self._bought_for_original = current
        original = self._bought_for_original
        discounted = round(original * (1 - percent / 100.0), 2)
        self._bought_for_discount = percent

        formatted = self._format_price(discounted)
        textbox.delete("1.0", "end")
        textbox.insert("1.0", formatted)
        state.text_inputs_data["Bought For Price"] = formatted
        self._refresh_discount_button_styles()

    def _create_button_group(self, parent, category):
        if category not in options:
            return

        label = tk.Label(
            parent,
            text=category,
            font=(self.FONT_FAMILY, 13, "bold"),
            bg=self.BG_COLOR,
            fg=self.TEXT_COLOR,
        )
        label.grid(row=self.row_index, column=0, sticky="nw", padx=10, pady=6)

        btn_frame = tk.Frame(parent, bg=self.BG_COLOR)
        btn_frame.grid(row=self.row_index, column=1, sticky="w", padx=10, pady=6)
        parent.grid_columnconfigure(1, weight=1)

        values = options[category]
        buttons_per_row = 4
        r = 0
        c = 0

        for value in values:
            btn = self.create_button(btn_frame, r, c, category, value)
            c += 1
            if c >= buttons_per_row:
                c = 0
                r += 1

        self.row_index += 1

    def create_subcategory(self, clothing_category):
        values = subcategory_options.get(clothing_category, [])
        if not values:
            return

        label = tk.Label(
            self.form_frame,
            text="Subcategory",
            font=(self.FONT_FAMILY, 13, "bold"),
            bg=self.BG_COLOR,
            fg=self.TEXT_COLOR,
        )
        label.grid(row=self.row_index, column=0, sticky="nw", padx=10, pady=6)

        btn_frame = tk.Frame(self.form_frame, bg=self.BG_COLOR)
        btn_frame.grid(row=self.row_index, column=1, sticky="w", padx=10, pady=6)

        buttons_per_row = 4
        r = 0
        c = 0

        for subcat in values:
            btn = self.create_button(btn_frame, r, c, "Subcategory", subcat)
            state.all_buttons[btn] = ("Subcategory", subcat)

            c += 1
            if c >= buttons_per_row:
                c = 0
                r += 1

        self.row_index += 1

    def create_type(self, clothing_type):
        values = type_options.get(clothing_type, [])
        if not values:
            return

        label = tk.Label(
            self.form_frame,
            text="Type",
            font=(self.FONT_FAMILY, 13, "bold"),
            bg=self.BG_COLOR,
            fg=self.TEXT_COLOR,
        )
        label.grid(row=self.row_index, column=0, sticky="nw", padx=10, pady=6)

        btn_frame = tk.Frame(self.form_frame, bg=self.BG_COLOR)
        btn_frame.grid(row=self.row_index, column=1, sticky="w", padx=10, pady=6)

        buttons_per_row = 5
        r = 0
        c = 0

        for t in values:
            btn = self.create_button(btn_frame, r, c, "Type", t)
            state.all_buttons[btn] = ("Type", t)

            c += 1
            if c >= buttons_per_row:
                c = 0
                r += 1

        self.row_index += 1

    def create_fit(self, clothing_type):
        values = fit_options.get(clothing_type, [])
        if not values:
            return

        label = tk.Label(
            self.form_frame,
            text="Fit",
            font=(self.FONT_FAMILY, 13, "bold"),
            bg=self.BG_COLOR,
            fg=self.TEXT_COLOR,
        )
        label.grid(row=self.row_index, column=0, sticky="nw", padx=10, pady=6)

        btn_frame = tk.Frame(self.form_frame, bg=self.BG_COLOR)
        btn_frame.grid(row=self.row_index, column=1, sticky="w", padx=10, pady=6)

        buttons_per_row = 4
        r = 0
        c = 0

        for fit in values:
            btn = self.create_button(btn_frame, r, c, "Fit", fit)
            state.all_buttons[btn] = ("Fit", fit)

            c += 1
            if c >= buttons_per_row:
                c = 0
                r += 1

        self.row_index += 1

    # ----------------------------
    # PHOTOS
    # ----------------------------
    def _build_photos_section(self):
        self.photos_frame = tk.LabelFrame(
            self.main_frame,
            text="Photos",
            font=(self.FONT_FAMILY, 12, "bold"),
            bg=self.BG_COLOR,
            fg=self.TEXT_COLOR,
            padx=15,
            pady=15,
        )
        self.photos_frame.pack(fill="x", padx=10, pady=10)

        toolbar = tk.Frame(self.photos_frame, bg=self.BG_COLOR)
        toolbar.pack(fill="x", pady=(0, 8))

        tk.Button(
            toolbar,
            text="Add photos",
            font=(self.FONT_FAMILY, 10, "bold"),
            command=self.add_photos,
            bd=2,
            relief="raised",
            bg="#ffffff",
            fg=self.TEXT_COLOR,
            activebackground="#dbeafe",
            activeforeground=self.TEXT_COLOR,
            padx=10,
            pady=4,
            cursor="hand2",
        ).pack(side="left", padx=(0, 8))

        tk.Button(
            toolbar,
            text="Clear photos",
            font=(self.FONT_FAMILY, 10, "bold"),
            command=self.clear_photos,
            bd=2,
            relief="raised",
            bg="#f8d7da",
            fg="#842029",
            activebackground="#e35d6a",
            activeforeground="#ffffff",
            padx=10,
            pady=4,
            cursor="hand2",
        ).pack(side="left", padx=(0, 8))

        self.photos_status = tk.Label(
            toolbar,
            text="",
            font=(self.FONT_FAMILY, 10),
            bg=self.BG_COLOR,
            fg=self.TEXT_COLOR,
        )
        self.photos_status.pack(side="left", padx=8)

        hint = tk.Label(
            self.photos_frame,
            text=(
                "Drag photos here or use Add photos. "
                "Vinted uploads in add/drop order (max 20). "
                "Click a photo to mark it for Depop — check order is Depop upload order (max 8)."
            ),
            font=(self.FONT_FAMILY, 9),
            bg=self.BG_COLOR,
            fg="#666666",
            wraplength=720,
            justify="left",
        )
        hint.pack(anchor="w", pady=(0, 8))

        self.photos_drop_hint = tk.Label(
            self.photos_frame,
            text="Drop images here",
            font=(self.FONT_FAMILY, 11),
            bg="#ececec",
            fg="#666666",
            pady=18,
        )
        self.photos_drop_hint.pack(fill="x", pady=(0, 8))

        self.photos_grid = tk.Frame(self.photos_frame, bg=self.BG_COLOR)
        self.photos_grid.pack(fill="x")
        self._enable_photo_drag_drop()
        self.refresh_photos_grid()

    def _enable_photo_drag_drop(self, widgets=None):
        """Accept Explorer file drops on the Photos section."""
        targets = widgets or (
            self.photos_frame,
            self.photos_drop_hint,
            self.photos_grid,
        )
        for widget in targets:
            try:
                widget.drop_target_register(DND_FILES)
                widget.dnd_bind("<<Drop>>", self._on_photos_dropped)
            except Exception as exc:
                print(f"[Photos] Drag-and-drop unavailable: {exc}")
                return

    def _parse_dropped_paths(self, data: str) -> list[str]:
        try:
            parts = self.tk.splitlist(data)
        except tk.TclError:
            parts = data.split()
        return [str(Path(part)) for part in parts if part]

    def _on_photos_dropped(self, event):
        paths = self._parse_dropped_paths(event.data or "")
        # Explorer drops the first highlighted file, then the rest from the end.
        self._ingest_photo_paths(self._chronological_photo_paths(paths))
        return event.action

    def _update_photos_status(self):
        total = len(state.listing_photos)
        depop_count = sum(
            1 for photo in state.listing_photos if photo.get("depop_order") is not None
        )
        vinted_count = min(total, VINTED_MAX_PHOTOS)
        self.photos_status.config(
            text=(
                f"Depop {depop_count}/{DEPOP_MAX_PHOTOS}  ·  "
                f"Vinted {vinted_count}/{VINTED_MAX_PHOTOS}"
            )
        )
        if hasattr(self, "photos_drop_hint"):
            if total:
                self.photos_drop_hint.pack_forget()
            else:
                self.photos_drop_hint.pack(fill="x", pady=(0, 8), before=self.photos_grid)

    def add_photos(self):
        paths = filedialog.askopenfilenames(
            title="Select listing photos",
            filetypes=[
                ("Image files", "*.jpg *.jpeg *.png *.webp *.gif *.bmp"),
                ("All files", "*.*"),
            ],
        )
        if not paths:
            return
        self._ingest_photo_paths(self._chronological_photo_paths(paths))

    @staticmethod
    def _filename_order_key(path: str):
        """IMG_8368 before IMG_8391, including mixed digit lengths."""
        name = Path(path).name.lower()
        return tuple(
            int(part) if part.isdigit() else part
            for part in re.split(r"(\d+)", name)
            if part
        )

    @classmethod
    def _chronological_photo_paths(cls, paths):
        """Keep the first highlighted photo, then the rest in filename order.

        Windows often returns that first file, then the other highlighted files
        from the end backward. Filename order matches the camera sequence.
        """
        ordered = [str(path) for path in paths if str(path).strip()]
        if len(ordered) < 2:
            return ordered
        first, *rest = ordered
        rest.sort(key=cls._filename_order_key)
        return [first, *rest]

    def _ingest_photo_paths(self, paths):
        if not paths:
            return

        existing = {photo["path"] for photo in state.listing_photos}
        added = 0
        skipped_cap = 0

        # Keep drop/selection order — that becomes Vinted thumbnail/upload order.
        for raw_path in paths:
            path = str(Path(raw_path))
            if Path(path).is_dir():
                # One-level folder expand, newest files not re-sorted — keep name order.
                nested = sorted(
                    (
                        str(child)
                        for child in Path(path).iterdir()
                        if child.is_file() and is_image_path(str(child))
                    ),
                    key=lambda p: Path(p).name.lower(),
                )
                for child_path in nested:
                    if child_path in existing:
                        continue
                    if len(state.listing_photos) >= VINTED_MAX_PHOTOS:
                        skipped_cap += 1
                        continue
                    state.listing_photos.append(
                        {"path": child_path, "depop_order": None}
                    )
                    existing.add(child_path)
                    added += 1
                continue

            if not is_image_path(path) or path in existing:
                continue
            if len(state.listing_photos) >= VINTED_MAX_PHOTOS:
                skipped_cap += 1
                continue
            state.listing_photos.append({"path": path, "depop_order": None})
            existing.add(path)
            added += 1

        self.refresh_photos_grid()
        if skipped_cap:
            messagebox.showinfo(
                "Photo limit",
                f"Added {added} photo(s). "
                f"Skipped {skipped_cap} because Vinted max is {VINTED_MAX_PHOTOS}.",
            )
        elif added == 0 and paths:
            messagebox.showinfo(
                "Photos",
                "No new image files were added from that drop/selection.",
            )

    def clear_photos(self):
        state.listing_photos.clear()
        self._photo_base_cache.clear()
        self._photo_tk_cache.clear()
        self.refresh_photos_grid()
        self.photos_status.config(text="Photos cleared")
        self.after(1200, self._update_photos_status)

    def toggle_depop_photo(self, index: int):
        if index < 0 or index >= len(state.listing_photos):
            return

        photo = state.listing_photos[index]
        if photo.get("depop_order") is not None:
            photo["depop_order"] = None
            renumber_depop_orders(state.listing_photos)
        else:
            order = next_depop_order(state.listing_photos)
            if order is None:
                messagebox.showinfo(
                    "Depop photo limit",
                    f"Depop allows at most {DEPOP_MAX_PHOTOS} photos. Uncheck one first.",
                )
                return
            photo["depop_order"] = order

        # Update badges in place — don't rebuild/redecode the whole grid.
        self._refresh_photo_badges()

    def remove_photo(self, index: int):
        if index < 0 or index >= len(state.listing_photos):
            return
        removed = state.listing_photos.pop(index)
        path = removed.get("path")
        if path:
            self._photo_base_cache.pop(path, None)
            for key in list(self._photo_tk_cache):
                if key[0] == path:
                    del self._photo_tk_cache[key]
        renumber_depop_orders(state.listing_photos)
        self.refresh_photos_grid()

    def _load_base_thumbnail(self, path: str) -> Image.Image:
        cached = self._photo_base_cache.get(path)
        if cached is not None:
            return cached

        image = Image.open(path)
        image = image.convert("RGB")
        image.thumbnail((112, 112))
        canvas = Image.new("RGB", (112, 112), "#e5e5e5")
        offset = ((112 - image.width) // 2, (112 - image.height) // 2)
        canvas.paste(image, offset)
        self._photo_base_cache[path] = canvas
        return canvas

    def _make_thumbnail(self, path: str, depop_order: int | None) -> ImageTk.PhotoImage:
        cache_key = (path, depop_order)
        cached = self._photo_tk_cache.get(cache_key)
        if cached is not None:
            return cached

        canvas = self._load_base_thumbnail(path).copy()
        if depop_order is not None:
            draw = ImageDraw.Draw(canvas)
            draw.ellipse((4, 4, 28, 28), fill="#ff2300")
            label = str(depop_order)
            bbox = draw.textbbox((0, 0), label, font=self._photo_badge_font)
            text_w = bbox[2] - bbox[0]
            text_h = bbox[3] - bbox[1]
            draw.text(
                (16 - text_w / 2, 16 - text_h / 2 - 1),
                label,
                fill="white",
                font=self._photo_badge_font,
            )
            draw.rectangle((0, 0, 111, 111), outline="#ff2300", width=3)

        photo_image = ImageTk.PhotoImage(canvas)
        self._photo_tk_cache[cache_key] = photo_image
        return photo_image

    def _refresh_photo_badges(self):
        """Fast path for Depop mark toggles: swap images without rebuilding widgets."""
        if len(self._photo_thumb_buttons) != len(state.listing_photos):
            self.refresh_photos_grid()
            return

        self._photo_images.clear()
        for index, photo in enumerate(state.listing_photos):
            button = self._photo_thumb_buttons[index]
            try:
                thumb = self._make_thumbnail(photo["path"], photo.get("depop_order"))
            except Exception as exc:
                print(f"[Photos] Could not update {photo['path']}: {exc}")
                continue
            self._photo_images.append(thumb)
            try:
                button.configure(image=thumb, text="")
            except tk.TclError:
                self.refresh_photos_grid()
                return

        self._update_photos_status()

    def refresh_photos_grid(self):
        # Recreate the grid frame so Tk releases the expanded height after
        # clearing photos (destroying children alone often leaves empty space).
        try:
            self.photos_grid.destroy()
        except tk.TclError:
            pass

        self.photos_grid = tk.Frame(self.photos_frame, bg=self.BG_COLOR)
        self.photos_grid.pack(fill="x")
        self._enable_photo_drag_drop(widgets=(self.photos_grid,))

        self._photo_images.clear()
        self._photo_thumb_buttons = []

        # Drop tk image cache entries for removed paths.
        live_paths = {photo["path"] for photo in state.listing_photos}
        for path in list(self._photo_base_cache):
            if path not in live_paths:
                del self._photo_base_cache[path]
        for key in list(self._photo_tk_cache):
            if key[0] not in live_paths:
                del self._photo_tk_cache[key]

        columns = 5
        for index, photo in enumerate(state.listing_photos):
            cell = tk.Frame(self.photos_grid, bg=self.BG_COLOR, bd=0)
            cell.grid(row=index // columns, column=index % columns, padx=6, pady=6)

            try:
                thumb = self._make_thumbnail(photo["path"], photo.get("depop_order"))
            except Exception as exc:
                print(f"[Photos] Could not load {photo['path']}: {exc}")
                thumb = None

            if thumb is not None:
                self._photo_images.append(thumb)
                btn = tk.Button(
                    cell,
                    image=thumb,
                    command=lambda i=index: self.toggle_depop_photo(i),
                    bd=0,
                    relief="flat",
                    cursor="hand2",
                )
                btn.pack()
                self._photo_thumb_buttons.append(btn)
            else:
                fallback = tk.Button(
                    cell,
                    text=Path(photo["path"]).name[:18],
                    command=lambda i=index: self.toggle_depop_photo(i),
                    width=14,
                    height=5,
                    wraplength=100,
                )
                fallback.pack()
                self._photo_thumb_buttons.append(fallback)

            name = Path(photo["path"]).name
            if len(name) > 18:
                name = name[:15] + "..."
            tk.Label(
                cell,
                text=name,
                font=(self.FONT_FAMILY, 8),
                bg=self.BG_COLOR,
                fg="#555555",
            ).pack()

            tk.Button(
                cell,
                text="Remove",
                font=(self.FONT_FAMILY, 8),
                command=lambda i=index: self.remove_photo(i),
                bd=0,
                fg="#a00",
                bg=self.BG_COLOR,
                cursor="hand2",
            ).pack()

        self._update_photos_status()
        self._sync_scroll_region()

    # ----------------------------
    # SUBMIT / RESET
    # ----------------------------
    def on_submit(self):
        if self.sheets_enabled.get():
            try:
                from src.google_sheets import write_to_sheets
                write_to_sheets(
                    state.text_inputs_data.get("Bought For Price"),
                    state.text_inputs_data.get("Title"),
                    state.text_inputs_data.get("Location"),
                    state.selected_buttons.get("Category"),
                    state.selected_buttons.get("Subcategory"),
                )
            except Exception as e:
                print(f"[Sheets] Error: {e}")
                import traceback
                traceback.print_exc()

        selected = state.selected_buttons.copy()
        text_input = state.text_inputs_data.copy()
        photos = [dict(photo) for photo in state.listing_photos]
        depop_photos = depop_photo_paths(photos)
        vinted_photos = vinted_photo_paths(photos)

        if self.depop_enabled.get():
            try:
                self.controller.create_depop_draft(
                    selected, text_input, photos=depop_photos
                )
            except Exception as e:
                print(f"[Depop] Could not queue draft: {e}")
                import traceback
                traceback.print_exc()
                messagebox.showerror(
                    "Depop Queue",
                    f"Could not queue this listing for Depop:\n\n{e}",
                )
                return

        if self.facebook_enabled.get():
            try:
                self.controller.create_facebook_draft(
                    selected, text_input, photos=depop_photos
                )
            except Exception as e:
                print(f"[Facebook] Could not queue draft: {e}")
                import traceback
                traceback.print_exc()
                messagebox.showerror(
                    "Facebook Queue",
                    f"Could not queue this listing for Facebook:\n\n{e}",
                )
                return

        if self.vinted_enabled.get():
            try:
                self.controller.create_vinted_draft(
                    selected, text_input, photos=vinted_photos
                )
            except Exception as e:
                print(f"[Vinted] Could not queue draft: {e}")
                import traceback
                traceback.print_exc()
                messagebox.showerror(
                    "Vinted Queue",
                    f"Could not queue this listing for Vinted:\n\n{e}",
                )
                return

        self.reset_form()

    def reset_form(self):
        for btn in list(state.all_buttons.keys()):
            if btn.winfo_exists():
                self._set_button_selected(btn, False)

        state.selected_buttons.clear()
        state.selected_styles.clear()
        state.selected_types.clear()
        state.selected_fit.clear()
        state.selected_occasion.clear()
        state.selected_color.clear()
        state.selected_materials.clear()

        state.text_inputs_data.clear()
        state.listing_photos.clear()
        self._photo_base_cache.clear()
        self._photo_tk_cache.clear()
        self._bought_for_original = None
        self._bought_for_discount = None
        self._discount_buttons = {}

        for textbox in list(state.textbox_dict.values()):
            if textbox.winfo_exists():
                textbox.delete("1.0", "end")

        self.update_all_buttons()
        self.build_form()
        self.refresh_photos_grid()
        self._scroll_form_to_top()
        print("Form reset complete")

    def add_measurements(self):
        cat = state.selected_buttons.get("Category")
        subcat = state.selected_buttons.get("Subcategory")
        fields = measurement_fields_for(cat, subcat)
        clear_inapplicable_measurements(state.text_inputs_data, cat, subcat)
        for field in fields:
            self.create_text_input(self.form_frame, field)
