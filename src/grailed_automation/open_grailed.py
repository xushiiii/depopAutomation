import time

from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.common.by import By

GRAILED_SELL_URL = "https://www.grailed.com/sell/new"


def open_create_page(driver, timeout: int = 20) -> None:
    driver.get(GRAILED_SELL_URL)
    print(f"[Grailed] Opened {GRAILED_SELL_URL}")
    wait = WebDriverWait(driver, timeout)
    wait.until(
        EC.presence_of_element_located(
            (
                By.CSS_SELECTOR,
                "div[role='textbox'].SellFormInput.CustomDropDown-module__input___Z6Qbq",
            )
        )
    )
    time.sleep(1)
