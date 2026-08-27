"""
Minimal Edge + Selenium test: open browser and go to a URL.

Run:
    python -m src.edge_open_test
"""
import subprocess
import time

from selenium import webdriver
from selenium.webdriver.edge.options import Options
from selenium.webdriver.edge.service import Service

from src.machine_paths import get_paths

URL = "https://www.vinted.com/items/new"


def main() -> None:
    paths = get_paths()

    subprocess.run(
        "taskkill /F /IM msedge.exe /IM msedgedriver.exe",
        shell=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    time.sleep(2)

    options = Options()
    options.add_argument(f"user-data-dir={paths.edge_automation_user_data_dir}")
    options.add_argument(f"profile-directory={paths.edge_profile_dir}")

    print(f"Driver: {paths.edge_driver_path}")
    driver = webdriver.Edge(
        service=Service(paths.edge_driver_path),
        options=options,
    )
    driver.maximize_window()

    print(f"Going to {URL}")
    driver.get(URL)
    time.sleep(2)

    print(f"Current URL: {driver.current_url}")
    print(f"Title: {driver.title!r}")
    input("Press Enter to close...")


if __name__ == "__main__":
    main()
