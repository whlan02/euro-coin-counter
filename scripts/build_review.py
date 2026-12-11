"""Build a manifest for the dataset review page (tools/review.html).

For every image in a prepared dataset it records the boxes and a sharpness
score (variance of the Laplacian: low = blurry).

Usage:
    python scripts/build_review.py                     # data/hlcv-clean
    python -m http.server 8765                         # from the project root
    open http://localhost:8765/tools/review.html
"""

import argparse
import json
from pathlib import Path

import cv2
import yaml

ROOT = Path(__file__).resolve().parent.parent


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", default=str(ROOT / "data" / "hlcv-clean"))
    args = parser.parse_args()
    ds = Path(args.dataset)
    cfg = yaml.safe_load((ds / "data.yaml").read_text())
    names = [cfg["names"][i] for i in sorted(cfg["names"])]

    items = []
    for split in ("train", "valid", "test"):
        for img in sorted((ds / split / "images").iterdir()):
            label = ds / split / "labels" / (img.stem + ".txt")
            boxes = []
            if label.exists():
                for line in label.read_text().splitlines():
                    if line.strip():
                        c, x, y, w, h = line.split()[:5]
                        boxes.append([int(c), float(x), float(y), float(w), float(h)])
            gray = cv2.imread(str(img), cv2.IMREAD_GRAYSCALE)
            sharp = float(cv2.Laplacian(gray, cv2.CV_64F).var()) if gray is not None else 0.0
            h, w = gray.shape if gray is not None else (0, 0)
            items.append(
                {
                    "id": f"{split}/{img.name}",
                    "src": "/" + img.relative_to(ROOT).as_posix(),
                    "split": split,
                    "w": w,
                    "h": h,
                    "sharp": round(sharp, 1),
                    "boxes": boxes,
                }
            )

    out = ROOT / "data" / "review" / "manifest.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"dataset": ds.name, "names": names, "items": items}))
    print(f"{len(items)} images -> {out}")


if __name__ == "__main__":
    main()
