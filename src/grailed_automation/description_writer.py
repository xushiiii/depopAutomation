from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

from src.depop_automation.description_writer import compose_listing_description
from src.depop_automation.human_pause import pause_between_steps, pause_medium


def write_description(driver, text_input: dict, selected_buttons: dict, timeout: int = 15) -> None:
    description = compose_listing_description(
        text_input,
        selected_buttons,
        include_tail=False,
        include_hashtags=False,
        include_measurements_header=False,
    )
    wait = WebDriverWait(driver, timeout)
    description_container = wait.until(
        EC.presence_of_element_located((By.CSS_SELECTOR, "div.description-container"))
    )
    description_textarea = description_container.find_element(By.TAG_NAME, "textarea")
    driver.execute_script(
        "arguments[0].scrollIntoView({block: 'center'});", description_textarea
    )
    driver.execute_script("arguments[0].click();", description_textarea)
    pause_between_steps()
    driver.execute_script("arguments[0].value = arguments[1];", description_textarea, description)
    print("[Grailed] Description filled")
    pause_medium()
