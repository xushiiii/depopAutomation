"""
Vinted create-listing test automation.

  1. python -m src.sync_edge_profile      # once
  2. python -m src.start_edge_debug       # log into Vinted, open items/new
  3. python -m src.vinted_test            # attaches to that Edge window

Uses real mouse + keyboard (pyautogui) so keys hit the focused field.
"""
import time

import pyautogui
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

from src.depop_automation.driver import get_driver

VINTED_CREATE_URL = "https://www.vinted.com/items/new"
TEST_TITLE = "test title"
VINTED_ATTACH = True

pyautogui.FAILSAFE = True
pyautogui.PAUSE = 0.05


def _switch_to_vinted_tab(driver) -> None:
    for handle in driver.window_handles:
        driver.switch_to.window(handle)
        if "items/new" in driver.current_url:
            print(f"[Vinted] Using tab: {driver.current_url}")
            return
    raise RuntimeError(
        "Open https://www.vinted.com/items/new in Edge first, then run again."
    )


def _screen_center(driver, element) -> tuple[int, int]:
    """Element center in screen coordinates (for a real mouse click)."""
    rect = driver.execute_script(
        """
        const r = arguments[0].getBoundingClientRect();
        const chromeTop = window.outerHeight - window.innerHeight;
        return {
            x: window.screenX + r.left + r.width / 2,
            y: window.screenY + chromeTop + r.top + r.height / 2,
        };
        """,
        element,
    )
    return int(rect["x"]), int(rect["y"])


def fill_title(driver, title: str = TEST_TITLE, timeout: int = 20) -> None:
    wait = WebDriverWait(driver, timeout)
    title_input = wait.until(EC.presence_of_element_located((By.ID, "title")))

    driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", title_input)
    time.sleep(0.5)

    x, y = _screen_center(driver, title_input)
    print(f"[Vinted] Clicking title field at ({x}, {y})")
    pyautogui.click(x, y)
    time.sleep(0.4)

    print(f"[Vinted] Typing: {title!r}")
    pyautogui.write(title, interval=0.1)
    time.sleep(0.3)

    value = (title_input.get_property("value") or "").strip()
    print(f"[Vinted] Title field value: {value!r}")


def open_vinted_create_item(*, fill_title_field: bool = True, attach: bool | None = None) -> None:
    use_attach = VINTED_ATTACH if attach is None else attach
    try:
        driver = get_driver(attach=use_attach)
        if use_attach:
            _switch_to_vinted_tab(driver)
        elif "items/new" not in driver.current_url:
            driver.get(VINTED_CREATE_URL)
            time.sleep(2)

        print(f"[Vinted] URL: {driver.current_url}")
        print("[Vinted] Keep hands off mouse/keyboard for a few seconds...")

        if fill_title_field:
            fill_title(driver)
    except Exception as exc:
        print(f"[Vinted] Failed: {exc}")
        raise


if __name__ == "__main__":
    open_vinted_create_item()
    input("Press Enter to exit...")
