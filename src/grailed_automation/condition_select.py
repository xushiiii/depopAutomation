from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

from src.depop_automation.human_pause import pause_between_steps, pause_medium

GRAILED_CONDITION_MAP = {
    "Brand new": "New/Never Worn",
    "Like new": "Gently Used",
    "Used - Excellent": "Used",
    "Used - Good": "Used",
    "Used - Fair": "Very Worn",
}


def select_condition(driver, condition: str, timeout: int = 15) -> None:
    grailed_condition = GRAILED_CONDITION_MAP.get((condition or "").strip())
    if not grailed_condition:
        raise ValueError(f"Unsupported condition for Grailed: {condition!r}")

    wait = WebDriverWait(driver, timeout)
    condition_select = wait.until(
        EC.element_to_be_clickable((By.NAME, "condition"))
    )
    pause_medium()
    condition_select.send_keys(grailed_condition)
    print(f"[Grailed] Condition: {grailed_condition}")
    pause_between_steps()
