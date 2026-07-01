from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

from src.depop_automation.human_pause import pause_between_steps, pause_medium

SHIPPING_CHECKBOXES = [
    ("shipping.ca.enabled", "15"),
    ("shipping.uk.enabled", "16"),
    ("shipping.eu.enabled", "17"),
    ("shipping.asia.enabled", "18"),
    ("shipping.au.enabled", "19"),
    ("shipping.other.enabled", "20"),
]


def _uncheck_checkbox(driver, name: str, field_id: str, timeout: int = 10) -> None:
    selectors = [
        f"input[name='{name}'].Checkbox-module__checkbox___OVQLf",
        f"input[data-gtm-form-interact-field-id='{field_id}']",
    ]
    for selector in selectors:
        try:
            checkbox = WebDriverWait(driver, timeout).until(
                EC.presence_of_element_located((By.CSS_SELECTOR, selector))
            )
            if checkbox.is_selected():
                driver.execute_script("arguments[0].click();", checkbox)
            print(f"[Grailed] Unchecked {name}")
            return
        except Exception:
            continue
    print(f"[Grailed] Could not uncheck {name}")


def disable_smart_pricing_and_shipping(driver, timeout: int = 10) -> None:
    pause_medium()
    try:
        smart_pricing = WebDriverWait(driver, timeout).until(
            EC.presence_of_element_located(
                (
                    By.CSS_SELECTOR,
                    "input[name='smartPricing.enabled'].Checkbox-module__checkbox___OVQLf",
                )
            )
        )
        if smart_pricing.is_selected():
            driver.execute_script("arguments[0].click();", smart_pricing)
        print("[Grailed] Smart pricing disabled")
    except Exception:
        print("[Grailed] Smart pricing checkbox not found")

    pause_between_steps()
    for name, field_id in SHIPPING_CHECKBOXES:
        _uncheck_checkbox(driver, name, field_id, timeout=timeout)
        pause_between_steps()
