import threading
import traceback

from src.depop_automation.driver import get_driver
from src.depop_automation.human_pause import pause_between_sections, pause_medium
from src.grailed_automation.brand_select import select_brand
from src.grailed_automation.category_select import select_category
from src.grailed_automation.condition_select import select_condition
from src.grailed_automation.country_input import fill_country_of_origin
from src.grailed_automation.description_writer import write_description
from src.grailed_automation.measurements import fill_measurements
from src.grailed_automation.open_grailed import open_create_page
from src.grailed_automation.price_input import fill_price
from src.grailed_automation.save_draft import click_save_draft
from src.grailed_automation.shipping_options import disable_smart_pricing_and_shipping
from src.grailed_automation.size_select import select_size
from src.grailed_automation.title_input import fill_title
from src.grailed_automation.department_select import select_department

_draft_lock = threading.Lock()


def create_grailed_draft(selected_buttons: dict, text_input: dict) -> None:
    gender = (selected_buttons.get("Gender") or "").strip()
    category = (selected_buttons.get("Category") or "").strip()
    subcategory = (selected_buttons.get("Subcategory") or "").strip()
    condition = (selected_buttons.get("Condition") or "").strip()

    title = (text_input.get("Title") or "").strip()
    brand = (text_input.get("Brand") or "").strip()
    size = (text_input.get("Size") or "").strip()
    listing_price = text_input.get("Listing Price", "")
    country = text_input.get("Country of Origin", "")

    with _draft_lock:
        try:
            driver = get_driver(attach=False)
            open_create_page(driver)
            pause_medium()

            select_department(driver, gender)
            pause_between_sections()

            select_category(driver, category, subcategory)
            pause_between_sections()

            select_brand(driver, brand)
            pause_between_sections()

            select_size(driver, size)
            pause_between_sections()

            fill_title(driver, title)
            pause_between_sections()

            select_condition(driver, condition)
            pause_between_sections()

            write_description(driver, text_input, selected_buttons)
            pause_between_sections()

            fill_measurements(driver, text_input)
            pause_between_sections()

            fill_country_of_origin(driver, country)
            pause_between_sections()

            fill_price(driver, listing_price)
            pause_between_sections()

            disable_smart_pricing_and_shipping(driver)
            pause_between_sections()

            click_save_draft(driver)
            print("[Grailed] Draft flow complete.")
        except Exception as exc:
            print(f"[Grailed] Failed: {exc}")
            traceback.print_exc()
            raise
