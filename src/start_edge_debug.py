"""
Start Edge with your automation profile + debug port (no Selenium).

Use this to log into Vinted normally, then run automation in attach mode.

Steps:
  1. python -m src.sync_edge_profile     (once, Edge closed — copies passwords)
  2. python -m src.start_edge_debug      (opens Edge — log into Vinted manually)
  3. python -m src.vinted_test           (attaches to that window)

Keep the Edge window open between steps 2 and 3.
"""
import subprocess
import sys

from src.depop_automation.driver import EDGE_REMOTE_DEBUG_PORT
from src.machine_paths import get_paths

EDGE_EXE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"


def main() -> None:
    paths = get_paths()
    user_data = paths.edge_automation_user_data_dir

    subprocess.Popen(
        [
            EDGE_EXE,
            f"--remote-debugging-port={EDGE_REMOTE_DEBUG_PORT}",
            f"--user-data-dir={user_data}",
        ]
    )

    print(f"Started Edge (profile: {user_data})")
    print(f"Debug port: {EDGE_REMOTE_DEBUG_PORT}")
    print()
    print("1. Log into Vinted in that window (browse normally)")
    print("2. Go to https://www.vinted.com/items/new")
    print("3. Run: python -m src.vinted_test")


if __name__ == "__main__":
    main()
