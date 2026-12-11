"""Download a euro-coin dataset from Roboflow Universe in YOLO format.

Needs a free Roboflow account. Put the API key in the ROBOFLOW_API_KEY
environment variable (never in this file):

    setx ROBOFLOW_API_KEY "<your key>"   # then open a new terminal

Usage:
    python scripts/download_dataset.py            # default: hlcv (1789 images, 8 euro classes)
    python scripts/download_dataset.py --name ownsoft
"""

import argparse
import os
import sys
from pathlib import Path

from roboflow import Roboflow

# name -> (workspace, project, version)
DATASETS = {
    # Public Domain, 1789 images, classes EUR-1-cent ... EUR-2-euro (+2 stray classes "1", "2")
    "hlcv": ("hlcv2023finalproject", "small-object-detection-for-euro-coins", 5),
    # CC BY 4.0, ~1139 images
    "ownsoft": ("ownsoft-technologies", "euro-coin-detection", 7),
}

ROOT = Path(__file__).resolve().parent.parent


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--name", choices=DATASETS, default="hlcv")
    parser.add_argument("--format", default="yolov11")
    args = parser.parse_args()

    key = os.environ.get("ROBOFLOW_API_KEY")
    if not key and sys.platform == "win32":
        # `setx` only reaches newly started processes; read the user-level value directly.
        import winreg

        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as reg:
                key = winreg.QueryValueEx(reg, "ROBOFLOW_API_KEY")[0]
        except FileNotFoundError:
            key = None
    if not key:
        sys.exit("ROBOFLOW_API_KEY is not set. See the docstring at the top of this file.")

    workspace, project, version = DATASETS[args.name]
    out = ROOT / "data" / "raw" / args.name
    rf = Roboflow(api_key=key)
    rf.workspace(workspace).project(project).version(version).download(args.format, location=str(out))
    print(f"Saved to {out}")


if __name__ == "__main__":
    main()
