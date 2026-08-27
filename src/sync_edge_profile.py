"""
Copy your real Edge Default profile into EdgeAutomationProfile for Selenium.

Edge blocks automation on the real User Data folder, so we use a copy that
keeps your logins/passwords on this machine.

Close ALL Edge windows first, then run:
    python -m src.sync_edge_profile
"""
import shutil
import subprocess
import sys
from pathlib import Path

from src.machine_paths import get_paths


def sync_edge_profile() -> None:
    paths = get_paths()
    source_root = Path(paths.edge_user_data_dir)
    dest_root = Path(paths.edge_automation_user_data_dir)
    source_profile = source_root / paths.edge_profile_dir
    dest_profile = dest_root / paths.edge_profile_dir
    local_state = source_root / "Local State"

    if not source_profile.is_dir():
        raise FileNotFoundError(f"Source profile not found: {source_profile}")
    if not local_state.is_file():
        raise FileNotFoundError(f"Local State not found: {local_state}")

    subprocess.run(
        "taskkill /F /IM msedge.exe /IM msedgedriver.exe",
        shell=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    dest_root.mkdir(parents=True, exist_ok=True)
    if dest_profile.exists():
        shutil.rmtree(dest_profile)
    shutil.copytree(source_profile, dest_profile)
    shutil.copy2(local_state, dest_root / "Local State")

    print(f"Copied {source_profile}")
    print(f"     -> {dest_profile}")
    print("Selenium will use EdgeAutomationProfile (same logins on this PC).")


if __name__ == "__main__":
    try:
        sync_edge_profile()
    except Exception as exc:
        print(f"Failed: {exc}", file=sys.stderr)
        sys.exit(1)
