from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

from src.depop_automation.human_pause import pause_medium


def click_save_draft(driver, timeout: int = 15) -> None:
    wait = WebDriverWait(driver, timeout)
    save_draft_button = wait.until(
        EC.element_to_be_clickable(
            (
                By.CSS_SELECTOR,
                "button.Button-module__button___gha04.Button-module__large___DWRNc.Button-module__secondary___PTcqW",
            )
        )
    )
    driver.execute_script("arguments[0].click();", save_draft_button)
    print("[Grailed] Clicked Save as Draft")
    pause_medium()
