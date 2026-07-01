"""
Facebook Marketplace create-listing test automation.

Run standalone:
    python -m src.facebook_marketplace_test
"""
import time
from pathlib import Path

from selenium.common.exceptions import TimeoutException
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

from src.depop_automation.csv_upload import _format_price
from src.depop_automation.description_writer import compose_listing_description
from src.depop_automation.driver import get_driver

FB_CREATE_URL = "https://www.facebook.com/marketplace/create/item"
DEFAULT_IMAGE_FOLDER = r"C:\Users\Taylor Xu\Pictures\Screenshots"

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".heic", ".heif"}

FB_CATEGORY_PARENT = "Clothing & shoes"
FB_CATEGORY_CHILD = "Men's clothing & shoes"

FB_CONDITION_MAP = {
    "Brand new": "New",
    "Like new": "Used - Like New",
    "Used - Excellent": "Used - Like New",
    "Used - Good": "Used - Good",
    "Used - Fair": "Used - Fair",
}

# Standalone test defaults (python -m src.facebook_marketplace_test).
TEST_TITLE = "Nike T-Shirt - Test Listing"
TEST_PRICE = "50"
TEST_DESCRIPTION = "Test description. All orders shipped next day."
TEST_SKU = "BIN-A12-001"
TEST_COLOR = "Red"
TEST_MATERIAL = "Cotton"
TEST_CONDITION = "Used - Like New"


def _first_selected(selected_buttons: dict, key: str) -> str:
    value = selected_buttons.get(key)
    if isinstance(value, list):
        return (value[0] if value else "").strip()
    return (value or "").strip()


def _facebook_price(text_input: dict) -> str:
    formatted = _format_price(text_input.get("Listing Price"))
    if formatted.endswith(".00"):
        return formatted[:-3]
    return formatted


def build_facebook_listing_fields(
    selected_buttons: dict, text_input: dict
) -> dict[str, str]:
    condition_key = _first_selected(selected_buttons, "Condition")
    condition = FB_CONDITION_MAP.get(condition_key)
    if not condition:
        raise ValueError(f"Unsupported condition for Facebook: {condition_key!r}")

    description = compose_listing_description(
        text_input,
        selected_buttons,
        include_tail=False,
        include_hashtags=False,
        include_measurements_header=False,
    )
    color = _first_selected(selected_buttons, "Color")
    material = _first_selected(selected_buttons, "Material")

    return {
        "title": (text_input.get("Title") or "").strip(),
        "price": _facebook_price(text_input),
        "description": description,
        "sku": (text_input.get("Location") or "").strip(),
        "condition": condition,
        "color": color,
        "material": material,
        "category_parent": FB_CATEGORY_PARENT,
        "category_child": FB_CATEGORY_CHILD,
    }


def first_image_in_folder(folder: str) -> str:
    directory = Path(folder)
    if not directory.is_dir():
        raise FileNotFoundError(f"Image folder not found: {folder}")

    images = sorted(
        p
        for p in directory.iterdir()
        if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
    )
    if not images:
        raise FileNotFoundError(f"No images found in {folder}")

    return str(images[0].resolve())


def upload_first_image(driver, folder: str = DEFAULT_IMAGE_FOLDER, timeout: int = 30) -> str:
    image_path = first_image_in_folder(folder)
    wait = WebDriverWait(driver, timeout)

    file_input = wait.until(
        EC.presence_of_element_located(
            (By.CSS_SELECTOR, 'input[type="file"][accept*="image"]')
        )
    )
    file_input.send_keys(image_path)
    print(f"[Facebook] Uploaded image: {image_path}")
    time.sleep(2)
    return image_path


def _input_after_label(driver, wait, label: str, value: str, timeout: int = 15) -> None:
    el = wait.until(
        EC.element_to_be_clickable(
            (By.XPATH, f"//span[normalize-space()='{label}']/following::input[@type='text'][1]")
        )
    )
    el.clear()
    el.send_keys(value)
    print(f"[Facebook] {label}: {value!r}")


def _textarea_after_label(driver, wait, label: str, value: str, timeout: int = 15) -> None:
    el = wait.until(
        EC.presence_of_element_located(
            (By.XPATH, f"//span[normalize-space()='{label}']/following::textarea[1]")
        )
    )
    el.clear()
    el.send_keys(value)
    print(f"[Facebook] {label}: {value!r}")


def _click_text(driver, wait, text: str, timeout: int = 15) -> None:
    el = wait.until(
        EC.element_to_be_clickable((By.XPATH, f"//*[normalize-space()='{text}']"))
    )
    driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", el)
    el.click()
    print(f"[Facebook] Clicked: {text!r}")
    time.sleep(0.5)


def _dismiss_open_menus(driver) -> None:
    """Close any open FB dropdown so the next combobox is not stuck."""
    try:
        driver.find_element(By.TAG_NAME, "body").send_keys(Keys.ESCAPE)
        time.sleep(0.4)
    except Exception:
        pass


def _open_combobox(driver, wait, label: str) -> None:
    """Open a Facebook combobox (Category, Condition, etc.) before picking an option."""
    _dismiss_open_menus(driver)
    combo = wait.until(
        EC.element_to_be_clickable(
            (
                By.XPATH,
                f"//span[normalize-space()='{label}']/ancestor::label[@role='combobox'][1]",
            )
        )
    )
    driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", combo)
    try:
        combo.click()
    except Exception:
        driver.execute_script("arguments[0].click();", combo)
    print(f"[Facebook] Opened {label} dropdown")
    time.sleep(0.7)


def _scroll_menu_option_into_view(driver, element) -> None:
    """Scroll FB's overflow menu so off-screen options (e.g. Men's clothing) become visible."""
    driver.execute_script(
        """
        const el = arguments[0];
        el.scrollIntoView({block: 'center', inline: 'nearest'});
        let node = el.parentElement;
        for (let i = 0; i < 15 && node; i++) {
            if (node.scrollHeight > node.clientHeight + 4) {
                const elTop = el.offsetTop;
                const target = elTop - node.clientHeight * 0.35;
                node.scrollTop = Math.max(0, target);
            }
            node = node.parentElement;
        }
        """,
        element,
    )


def _click_menu_option(driver, wait, text: str, timeout: int = 15) -> None:
    """Click a dropdown option; scrolls first if it is below the visible area."""
    option_wait = WebDriverWait(driver, timeout)
    xpaths = [
        f'//*[@role="option"][normalize-space()="{text}"]',
        f'//*[@role="menuitem"][normalize-space()="{text}"]',
        f'//*[@role="button"][normalize-space()="{text}"]',
        f'//*[normalize-space()="{text}"]',
    ]
    last_exc = None
    for xpath in xpaths:
        try:
            el = option_wait.until(EC.presence_of_element_located((By.XPATH, xpath)))
            _scroll_menu_option_into_view(driver, el)
            time.sleep(0.35)
            driver.execute_script("arguments[0].click();", el)
            print(f"[Facebook] Clicked: {text!r}")
            time.sleep(0.5)
            return
        except TimeoutException as exc:
            last_exc = exc
    raise TimeoutException(f"Could not find menu option {text!r}") from last_exc


def _click_suggested_category_button(driver, wait, text: str, timeout: int = 12) -> bool:
    """
    After Title is filled, Facebook often shows suggested categories as role=button chips.
    Returns True if one was clicked.
    """
    xpaths = [
        f'//div[@role="button"][.//span[normalize-space()="{text}"]]',
        f'//span[normalize-space()="{text}"]/ancestor::div[@role="button"][1]',
    ]
    for xpath in xpaths:
        try:
            el = WebDriverWait(driver, timeout).until(
                EC.presence_of_element_located((By.XPATH, xpath))
            )
            _scroll_menu_option_into_view(driver, el)
            time.sleep(0.25)
            driver.execute_script("arguments[0].click();", el)
            print(f"[Facebook] Clicked suggested category: {text!r}")
            time.sleep(0.5)
            return True
        except TimeoutException:
            continue
    return False


def _select_category(driver, wait, *, category_child: str, category_parent: str) -> None:
    # Prefer title-based suggestion chip (no dropdown scroll).
    if _click_suggested_category_button(driver, wait, category_child, timeout=8):
        return

    print("[Facebook] No category suggestion — opening Category dropdown")
    _open_combobox(driver, wait, "Category")
    _click_menu_option(driver, wait, category_parent)
    time.sleep(0.6)
    _click_menu_option(driver, wait, category_child, timeout=20)


def _select_condition(driver, wait, condition: str) -> None:
    _dismiss_open_menus(driver)
    _open_combobox(driver, wait, "Condition")
    _click_menu_option(driver, wait, condition, timeout=15)
    _dismiss_open_menus(driver)


def _input_in_label(driver, wait, label: str, value: str, timeout: int = 15) -> None:
    """Text input nested under a <label> (e.g. Material)."""
    el = wait.until(
        EC.element_to_be_clickable(
            (
                By.XPATH,
                f"//span[normalize-space()='{label}']/ancestor::label[1]//input[@type='text']",
            )
        )
    )
    driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", el)
    el.clear()
    el.send_keys(value)
    print(f"[Facebook] {label}: {value!r}")


def _open_more_details(driver, wait, timeout: int = 15) -> None:
    """Expand the More details section and wait for extra fields."""
    xpaths = [
        "//div[@role='button'][.//span[normalize-space()='More details']]",
        "//span[normalize-space()='More details']/ancestor::div[@role='button'][1]",
        "//span[normalize-space()='More details']/ancestor::*[@role='button'][1]",
    ]
    last_exc = None
    for xpath in xpaths:
        try:
            btn = WebDriverWait(driver, timeout).until(
                EC.presence_of_element_located((By.XPATH, xpath))
            )
            _scroll_menu_option_into_view(driver, btn)
            time.sleep(0.2)
            driver.execute_script("arguments[0].click();", btn)
            WebDriverWait(driver, 10).until(
                EC.presence_of_element_located(
                    (By.XPATH, "//span[normalize-space()='SKU']")
                )
            )
            print("[Facebook] Expanded More details")
            time.sleep(0.6)
            return
        except TimeoutException as exc:
            last_exc = exc
    raise TimeoutException("Could not open More details section") from last_exc


def _fill_more_details(driver, wait, *, sku: str, color: str, material: str) -> None:
    _open_more_details(driver, wait)

    sku_input = wait.until(
        EC.element_to_be_clickable(
            (By.XPATH, "//span[normalize-space()='SKU']/ancestor::label[1]//input")
        )
    )
    driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", sku_input)
    sku_input.clear()
    sku_input.send_keys(sku)
    print(f"[Facebook] SKU: {sku!r}")
    time.sleep(0.3)

    if color:
        _dismiss_open_menus(driver)
        _open_combobox(driver, wait, "Color")
        _click_menu_option(driver, wait, color, timeout=12)
        _dismiss_open_menus(driver)
        time.sleep(0.3)

    if material:
        _input_in_label(driver, wait, "Material", material)


def _toggle_hide_from_friends(driver, wait, enable: bool = True, timeout: int = 15) -> None:
    """Toggle the 'Hide from friends' switch (role=switch)."""
    switch = wait.until(
        EC.presence_of_element_located(
            (By.CSS_SELECTOR, 'input[role="switch"][aria-label="Hide from friends"]')
        )
    )
    driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", switch)
    is_on = switch.get_attribute("aria-checked") == "true"
    if is_on != enable:
        try:
            switch.click()
        except Exception:
            driver.execute_script("arguments[0].click();", switch)
        time.sleep(0.3)
    state = "on" if enable else "off"
    print(f"[Facebook] Hide from friends: {state}")
    time.sleep(0.3)


def _click_save_draft(driver, wait, timeout: int = 15) -> None:
    xpaths = [
        '//div[@aria-label="Save draft"][@role="button"]',
        '//span[normalize-space()="Save draft"]/ancestor::div[@role="button"][1]',
    ]
    last_exc = None
    for xpath in xpaths:
        try:
            btn = WebDriverWait(driver, timeout).until(
                EC.presence_of_element_located((By.XPATH, xpath))
            )
            _scroll_menu_option_into_view(driver, btn)
            time.sleep(0.2)
            driver.execute_script("arguments[0].click();", btn)
            print("[Facebook] Clicked Save draft")
            time.sleep(1.0)
            return
        except TimeoutException as exc:
            last_exc = exc
    raise TimeoutException("Could not find Save draft button") from last_exc


def fill_listing_form(driver, listing: dict[str, str], timeout: int = 20) -> None:
    """Fill Marketplace create form from listing field dict."""
    wait = WebDriverWait(driver, timeout)

    _input_after_label(driver, wait, "Title", listing["title"])
    time.sleep(1.2)

    _select_category(
        driver,
        wait,
        category_child=listing["category_child"],
        category_parent=listing["category_parent"],
    )
    time.sleep(0.6)

    _input_after_label(driver, wait, "Price", listing["price"])
    time.sleep(0.4)

    _select_condition(driver, wait, listing["condition"])
    time.sleep(0.3)

    _textarea_after_label(driver, wait, "Description", listing["description"])
    time.sleep(0.3)

    _fill_more_details(
        driver,
        wait,
        sku=listing["sku"],
        color=listing["color"],
        material=listing["material"],
    )
    time.sleep(0.3)

    _toggle_hide_from_friends(driver, wait, enable=True)
    _click_save_draft(driver, wait)

    print("[Facebook] Form fill complete.")


def create_facebook_marketplace_draft(
    selected_buttons: dict, text_input: dict
) -> None:
    """Open Facebook create listing and fill from the listing form."""
    listing = build_facebook_listing_fields(selected_buttons, text_input)
    print(f"[Facebook] Creating draft: {listing['title']!r}")
    open_facebook_create_item(listing=listing)


def open_facebook_create_item(
    *,
    listing: dict[str, str] | None = None,
    upload_image: bool = True,
    fill_form: bool = True,
) -> None:
    if fill_form and listing is None:
        listing = {
            "title": TEST_TITLE,
            "price": TEST_PRICE,
            "description": TEST_DESCRIPTION,
            "sku": TEST_SKU,
            "condition": TEST_CONDITION,
            "color": TEST_COLOR,
            "material": TEST_MATERIAL,
            "category_parent": FB_CATEGORY_PARENT,
            "category_child": FB_CATEGORY_CHILD,
        }

    try:
        driver = get_driver(attach=False)
        driver.get(FB_CREATE_URL)
        print(f"[Facebook] Opened {FB_CREATE_URL}")
        time.sleep(2)

        if upload_image:
            upload_first_image(driver)

        if fill_form and listing is not None:
            fill_listing_form(driver, listing)
    except Exception as exc:
        print(f"[Facebook] Failed: {exc}")
        raise


if __name__ == "__main__":
    open_facebook_create_item()
    input("Press Enter to exit (Edge stays open)...")
