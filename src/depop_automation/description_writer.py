from selenium.common.exceptions import ElementClickInterceptedException
from src.depop_automation.human_pause import pause_medium, pause_short
from src.listing_measurements import measurement_fields_for
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC


def _textarea_content(element) -> str:
    return (element.get_attribute("value") or element.text or "").strip()


def _fill_textarea(driver, element, text: str) -> None:
    driver.execute_script(
        """
        const el = arguments[0];
        const value = arguments[1];
        el.focus();
        const setter = Object.getOwnPropertyDescriptor(
            window.HTMLTextAreaElement.prototype, 'value'
        ).set;
        setter.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        """,
        element,
        text,
    )
    if _textarea_content(element):
        return
    element.click()
    element.send_keys(Keys.CONTROL, "a")
    element.send_keys(Keys.DELETE)
    element.send_keys(text)


def compose_listing_description(
    text_input: dict,
    selected_buttons: dict,
    *,
    include_tail: bool = True,
    include_hashtags: bool = True,
    include_measurements_header: bool = True,
    max_length: int = 1000,
) -> str:
    """Build listing description text (Depop, Facebook, CSV)."""
    g = lambda k: (text_input.get(k) or "").strip()
    title = g("Title")
    body = g("Description")
    hashtags = g("Hashtags")

    category = (selected_buttons.get("Category") or "").strip()
    subcategory = (selected_buttons.get("Subcategory") or "").strip()
    allowed = measurement_fields_for(category, subcategory)

    detail_lines = []
    for field in allowed:
        value = g(field)
        if value:
            detail_lines.append(f"{field}: {value}")
    details = "\n".join(detail_lines).strip()

    parts = []
    if title:
        parts.append(title)
    if body:
        parts.append(body)
    if details:
        if include_measurements_header:
            details = f"Measurements (may differ from tagged size):\n{details}"
        parts.append(details)

    if include_tail:
        tail = (
            "All orders shipped next day.\n"
            "Priority shipping upgrade available prior to purchase.\n"
            "Please message me with any questions!"
        )
        if include_hashtags and hashtags:
            tail = f"{tail}\n\n{hashtags}"
        parts.append(tail)

    fulldesc = "\n\n".join(p for p in parts if p).strip()
    return fulldesc[:max_length]


def write_description(driver, text_input: dict, selected_buttons: dict, timeout=15):
    """
    Fill the Description <textarea id="description"> with a composed message.
    text_input: dict with keys like Title, Description, Hashtags, measurements...
    selected_buttons: dict with Category/Subcategory etc. (used for which template to use)
    """
    fulldesc = compose_listing_description(text_input, selected_buttons)

    wait = WebDriverWait(driver, timeout)
    ta = wait.until(EC.element_to_be_clickable((By.ID, "description")))
    driver.execute_script(
        "arguments[0].scrollIntoView({block: 'center', inline: 'nearest'});",
        ta,
    )
    pause_short()
    try:
        ta.click()
    except ElementClickInterceptedException:
        # Photo thumbnails (e.g. styles_thumbnailContainer) can sit over the textarea hit target.
        driver.execute_script("arguments[0].focus();", ta)
    pause_short()
    _fill_textarea(driver, ta, fulldesc)
    pause_medium()

    if not _textarea_content(ta):
        raise RuntimeError("Description field is still empty after typing.")
