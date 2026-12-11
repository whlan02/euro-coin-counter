"""Export the trained models to the ONNX files the web page loads.

    python scripts/export_onnx.py

Output has shape [1, 300, 6]: x1, y1, x2, y2 (pixels of the 640 input), confidence, class.
"""

import shutil
from pathlib import Path

from ultralytics import YOLO

ROOT = Path(__file__).resolve().parent.parent


def main() -> None:
    out = ROOT / "docs" / "models"
    out.mkdir(parents=True, exist_ok=True)
    for name in ("yolo26n", "yolo26s"):
        weights = ROOT / "runs" / "train" / name / "weights" / "best.pt"
        exported = YOLO(str(weights)).export(format="onnx", imgsz=640, simplify=True, device="cpu")
        shutil.move(exported, out / f"{name}.onnx")


if __name__ == "__main__":
    main()
