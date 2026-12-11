"""Export the trained models to the ONNX files the web page loads.

    python scripts/export_onnx.py

Output has shape [1, 12, 8400]: cx, cy, w, h and 8 class scores; the page does NMS itself.
"""

import shutil
from pathlib import Path

from ultralytics import YOLO

ROOT = Path(__file__).resolve().parent.parent


def main() -> None:
    out = ROOT / "docs" / "models"
    out.mkdir(parents=True, exist_ok=True)
    for name in ("yolo26n-aug", "yolo26s"):
        weights = ROOT / "runs" / "train" / name / "weights" / "best.pt"
        exported = YOLO(str(weights)).export(format="onnx", imgsz=640, simplify=True, device="cpu")
        shutil.move(exported, out / f"{name}.onnx")


if __name__ == "__main__":
    main()
