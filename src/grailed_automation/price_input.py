from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

from src.depop_automation.csv_upload import _format_price
from src.depop_automation.human_pause import pause_between_steps, pause_medium


def fill_price(driver, listing_price, timeout: int = 15) -> None:
    price = _format_price(listing_price)
    if not price:
        print("[Grailed] Listing Price empty — skipping")
        return

    wait = WebDriverWait(driver, timeout)
    price_input = wait.until(EC.element_to_be_clickable((By.NAME, "price")))
    pause_medium()
    price_input.clear()
    price_input.send_keys(price)
    print(f"[Grailed] Price: {price!r}")
    pause_between_steps()
