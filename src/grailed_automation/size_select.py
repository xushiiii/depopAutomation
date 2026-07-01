from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

from src.depop_automation.human_pause import pause_between_steps, pause_medium

SIZE_XPATH_MAP = {
    "XXS": "//option[@value='xxs' and contains(text(), 'US XXS / EU 40')]",
    "XS": "//option[@value='xs' and contains(text(), 'US XS / EU 42 / 0')]",
    "S": "//option[@value='s' and contains(text(), 'US S / EU 44-46 / 1')]",
    "M": "//option[@value='m' and contains(text(), 'US M / EU 48-50 / 2')]",
    "L": "//option[@value='l' and contains(text(), 'US L / EU 52-54 / 3')]",
    "XL": "//option[@value='xl' and contains(text(), 'US XL / EU 56 / 4')]",
    "XXL": "//option[@value='xxl' and contains(text(), 'US XXL / EU 58 / 5')]",
}


def select_size(driver, size: str, timeout: int = 15) -> None:
    size = (size or "").strip().upper()
    xpath = SIZE_XPATH_MAP.get(size)
    if not xpath:
        print(f"[Grailed] Unsupported size {size!r} — skipping")
        return

    wait = WebDriverWait(driver, timeout)
    pause_medium()
    option = wait.until(EC.element_to_be_clickable((By.XPATH, xpath)))
    option.click()
    print(f"[Grailed] Size: {size}")
