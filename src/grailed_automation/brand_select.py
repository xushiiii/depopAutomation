from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

from src.depop_automation.human_pause import pause_between_steps, pause_medium


def select_brand(driver, brand: str, timeout: int = 15) -> None:
    if not brand:
        print("[Grailed] Brand empty — skipping")
        return

    wait = WebDriverWait(driver, timeout)
    designer_input = wait.until(
        EC.element_to_be_clickable((By.ID, "designer-autocomplete"))
    )
    designer_input.clear()
    designer_input.send_keys(brand)
    print(f"[Grailed] Brand typed: {brand!r}")
    pause_medium()

    try:
        actions = ActionChains(driver)
        actions.move_to_element(designer_input)
        actions.move_by_offset(0, 50)
        actions.click()
        actions.perform()
        pause_between_steps()
    except Exception as exc:
        print(f"[Grailed] Brand dropdown click failed ({exc}); pressing Enter")
        designer_input.send_keys(Keys.RETURN)
        pause_between_steps()
