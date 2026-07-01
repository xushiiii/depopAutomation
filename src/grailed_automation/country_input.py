from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

from src.depop_automation.human_pause import pause_between_steps, pause_medium

DEFAULT_COUNTRY = "United States"


def fill_country_of_origin(driver, country: str, timeout: int = 15) -> None:
    country = (country or DEFAULT_COUNTRY).strip() or DEFAULT_COUNTRY
    wait = WebDriverWait(driver, timeout)
    country_input = wait.until(
        EC.element_to_be_clickable((By.NAME, "countryOfOrigin"))
    )
    pause_medium()
    country_input.clear()
    country_input.send_keys(country)
    print(f"[Grailed] Country of origin: {country!r}")
    pause_between_steps()
