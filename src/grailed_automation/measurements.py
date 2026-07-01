from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

from src.depop_automation.human_pause import pause_between_steps, pause_medium


def _find_measurement_input(driver, measurement_name: str, timeout: int = 10):
    measurement_xpath = (
        f"//p[contains(@class, 'MeasurementInput-module__displayName___wXItr') "
        f"and text()='{measurement_name}']"
        f"/ancestor::div[contains(@class, 'MeasurementInput-module__measurement___iAr4s')]"
        f"//input"
    )
    return WebDriverWait(driver, timeout).until(
        EC.presence_of_element_located((By.XPATH, measurement_xpath))
    )


def fill_measurements(driver, text_input: dict) -> None:
    fields = [
        ("Chest", text_input.get("Pit-to-pit", "")),
        ("Length", text_input.get("Top-to-bottom", "")),
        ("Shoulders", text_input.get("Shoulders", "")),
        ("Sleeve Length", text_input.get("Pit-to-sleeve", "")),
    ]

    pause_medium()
    for label, value in fields:
        value = (value or "").strip()
        if not value:
            continue
        try:
            field = _find_measurement_input(driver, label)
            field.send_keys(value)
            print(f"[Grailed] {label}: {value!r}")
            pause_between_steps()
        except Exception as exc:
            print(f"[Grailed] Could not fill {label}: {exc}")
