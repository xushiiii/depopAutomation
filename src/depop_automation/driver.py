import os
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path

from selenium import webdriver
from selenium.common.exceptions import SessionNotCreatedException
from selenium.webdriver.edge.options import Options
from selenium.webdriver.edge.service import Service

from src.machine_paths import get_paths

# False: kill Edge, launch a new window with your profile (original behavior).
# True: attach to Edge you already started — see EDGE_REMOTE_DEBUG_PORT below.
ATTACH_TO_EXISTING_EDGE = True

# When ATTACH_TO_EXISTING_EDGE is True, start Edge yourself with remote debugging, e.g.:
#   "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --remote-debugging-port=9222
# (Or create a desktop shortcut with that flag in Target.) Then run the script.
# Normal “open Edge from taskbar” does not expose this port; the script cannot attach without it.
EDGE_REMOTE_DEBUG_PORT = 9222

# Reused across submits; only recreated if the session died or after quit_driver().
_driver = None


def _kill_edge_processes():
    subprocess.run(
        "taskkill /F /IM msedge.exe",
        shell=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    subprocess.run(
        "taskkill /F /IM msedgedriver.exe",
        shell=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    # Profile + Edge processes need a moment; too short → next launch can sit on loading
    time.sleep(4)


def _edge_debug_port_ready() -> bool:
    try:
        urllib.request.urlopen(
            f"http://127.0.0.1:{EDGE_REMOTE_DEBUG_PORT}/json/version",
            timeout=2,
        )
        return True
    except (urllib.error.URLError, TimeoutError, OSError):
        return False


def _edge_service(edge_driver_path: str) -> Service:
    """Use msedgedriver from machine_paths (desktop/laptop toggle in the app)."""
    path = Path(edge_driver_path)
    if not path.is_file():
        raise FileNotFoundError(
            f"msedgedriver not found at:\n  {edge_driver_path}\n"
            "Update edge_driver_path in src/machine_paths.py for your machine."
        )
    try:
        return Service(str(path), log_output=os.devnull)
    except TypeError:
        return Service(str(path), log_path=os.devnull)


def _attach_mode_help() -> str:
    return (
        f"Start Edge with remote debugging on port {EDGE_REMOTE_DEBUG_PORT}, "
        "keep it open, then submit again:\n"
        '  cd "C:\\Program Files (x86)\\Microsoft\\Edge\\Application"\n'
        f"  .\\msedge.exe --remote-debugging-port={EDGE_REMOTE_DEBUG_PORT}\n"
        "Taskbar Edge without that flag will not work while ATTACH_TO_EXISTING_EDGE is True."
    )


def _launch_mode_help() -> str:
    return (
        "Edge failed to launch for automation.\n"
        "Try one of these:\n"
        "  1. Set VINTED_ATTACH = True in src/vinted_test.py, then start Edge with:\n"
        '       cd "C:\\Program Files (x86)\\Microsoft\\Edge\\Application"\n'
        f"       .\\msedge.exe --remote-debugging-port={EDGE_REMOTE_DEBUG_PORT} "
        '--user-data-dir="C:\\EdgeDebugProfile"\n'
        "     Log into Vinted in that window, then run the test again.\n"
        "  2. Close ALL Edge windows, wait a few seconds, and retry.\n"
        "  3. Confirm msedgedriver version matches Edge (edge://version)."
    )


def _apply_stealth(driver) -> None:
    """Reduce obvious Selenium fingerprints (not foolproof on strict sites)."""
    try:
        driver.execute_cdp_cmd(
            "Page.addScriptToEvaluateOnNewDocument",
            {
                "source": (
                    "Object.defineProperty(navigator, 'webdriver', "
                    "{get: () => undefined});"
                )
            },
        )
    except Exception:
        pass


def _new_edge_driver(*, attach: bool | None = None):
    use_attach = ATTACH_TO_EXISTING_EDGE if attach is None else attach

    if use_attach and not _edge_debug_port_ready():
        raise RuntimeError(_attach_mode_help())

    edge_options = Options()
    # Depop is a heavy SPA; default "normal" waits for full load and can hit
    # "Timed out receiving message from renderer". We wait for real elements in open_create_page.
    edge_options.page_load_strategy = "none"

    paths = get_paths()

    if use_attach:
        edge_options.add_experimental_option(
            "debuggerAddress", f"127.0.0.1:{EDGE_REMOTE_DEBUG_PORT}"
        )
    else:
        edge_options.add_argument(f"user-data-dir={paths.edge_automation_user_data_dir}")
        edge_options.add_argument(f"profile-directory={paths.edge_profile_dir}")

        edge_options.add_argument("--no-sandbox")
        edge_options.add_argument("--disable-dev-shm-usage")
        edge_options.add_argument("--disable-blink-features=AutomationControlled")
        edge_options.add_experimental_option("excludeSwitches", ["enable-logging", "enable-automation"])
        edge_options.add_experimental_option("useAutomationExtension", False)

        # Reduce Chromium / DevTools noise
        edge_options.add_argument("--log-level=3")

    service = _edge_service(paths.edge_driver_path)

    try:
        driver = webdriver.Edge(service=service, options=edge_options)
    except SessionNotCreatedException as exc:
        if use_attach:
            raise RuntimeError(_attach_mode_help()) from exc
        raise

    driver.set_page_load_timeout(60)
    driver.implicitly_wait(10)
    _apply_stealth(driver)
    if not use_attach:
        driver.maximize_window()
    return driver


def get_driver(*, attach: bool | None = None):
    """Return a live Edge WebDriver, reusing the same browser session when possible.

    attach: None uses ATTACH_TO_EXISTING_EDGE; False launches Edge with your profile
    (no debug port); True attaches to Edge on EDGE_REMOTE_DEBUG_PORT.
    """
    global _driver
    use_attach = ATTACH_TO_EXISTING_EDGE if attach is None else attach

    if _driver is not None:
        try:
            _driver.window_handles  # stale / crashed session raises
            return _driver
        except Exception:
            _driver = None

    if not use_attach:
        _kill_edge_processes()

    _driver = _new_edge_driver(attach=use_attach)
    return _driver


def quit_driver():
    """Close the shared browser and clear the cache (e.g. when exiting the app)."""
    global _driver
    if _driver is not None:
        try:
            _driver.quit()
        except Exception:
            pass
        _driver = None
