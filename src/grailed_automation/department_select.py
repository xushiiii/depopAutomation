from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

from src.depop_automation.human_pause import pause_between_steps


def select_department(driver, gender: str, timeout: int = 15) -> None:
    wait = WebDriverWait(driver, timeout)
    department_input = wait.until(
        EC.element_to_be_clickable(
            (
                By.CSS_SELECTOR,
                "div[role='textbox'].SellFormInput.CustomDropDown-module__input___Z6Qbq",
            )
        )
    )
    department_input.click()
    pause_between_steps()

    label = "Menswear" if gender == "Male" else "Womenswear"
    option = wait.until(
        EC.element_to_be_clickable(
            (
                By.XPATH,
                f"//span[@role='menuitem' and @data-cy='department-option' and contains(text(), '{label}')]",
            )
        )
    )
    option.click()
    print(f"[Grailed] Department: {label}")
    pause_between_steps()
