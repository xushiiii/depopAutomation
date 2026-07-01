from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

from src.depop_automation.human_pause import pause_between_steps, pause_medium


def fill_title(driver, title: str, timeout: int = 15) -> None:
    title = (title or "").strip()
    if not title:
        raise ValueError("Title is required for Grailed listing")

    wait = WebDriverWait(driver, timeout)
    title_input = wait.until(EC.element_to_be_clickable((By.NAME, "title")))
    pause_medium()
    title_input.clear()
    title_input.send_keys(title)
    print(f"[Grailed] Title: {title!r}")
    pause_between_steps()
