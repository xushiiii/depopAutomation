from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

from src.depop_automation.human_pause import pause_between_steps, pause_medium

TOPS_SUBCATEGORY_MAP = {
    "T-shirts": "Short Sleeve T-Shirts",
    "Shirts": "Long Sleeve T-Shirts",
    "Hoodies": "Sweatshirts & Hoodies",
    "Sweatshirts": "Sweatshirts & Hoodies",
    "Jumpers": "Sweaters & Knitwear",
    "Cardigans": "Sweaters & Knitwear",
    "Polo Shirts": "Polos",
    "Other": "Jerseys",
}

BOTTOMS_SUBCATEGORY_MAP = {
    "Jeans": "Denim",
    "Shorts": "Shorts",
    "Sweatpants": "Sweatpants & Joggers",
    "Trousers": "Casual Pants",
    "Leggings": "Casual Pants",
}

CATEGORY_LABEL_MAP = {
    "Tops": "Tops",
    "Bottoms": "Bottoms",
    "Coats and jackets": "Outerwear",
    "Footwear": "Footwear",
}

SUBCATEGORY_MAPS = {
    "Tops": TOPS_SUBCATEGORY_MAP,
    "Bottoms": BOTTOMS_SUBCATEGORY_MAP,
}


def _click_category_option(driver, wait, label: str) -> None:
    option = wait.until(
        EC.element_to_be_clickable(
            (
                By.XPATH,
                f"//span[@role='menuitem' and @data-cy='category-option']//div[contains(text(), '{label}')]",
            )
        )
    )
    option.click()
    print(f"[Grailed] Category: {label}")
    pause_between_steps()


def _click_subcategory_option(driver, wait, label: str) -> None:
    option = wait.until(
        EC.element_to_be_clickable(
            (
                By.XPATH,
                f"//span[@role='menuitem' and @data-cy='subcategory-option' and contains(text(), '{label}')]",
            )
        )
    )
    option.click()
    print(f"[Grailed] Subcategory: {label}")
    pause_between_steps()


def select_category(driver, category: str, subcategory: str, timeout: int = 15) -> None:
    grailed_category = CATEGORY_LABEL_MAP.get(category)
    if not grailed_category:
        raise ValueError(f"Unsupported category for Grailed: {category!r}")

    wait = WebDriverWait(driver, timeout)
    pause_medium()
    _click_category_option(driver, wait, grailed_category)

    sub_map = SUBCATEGORY_MAPS.get(category)
    if not sub_map:
        return

    grailed_subcategory = sub_map.get(subcategory)
    if not grailed_subcategory:
        raise ValueError(
            f"Unsupported subcategory for Grailed ({category}): {subcategory!r}"
        )
    _click_subcategory_option(driver, wait, grailed_subcategory)
