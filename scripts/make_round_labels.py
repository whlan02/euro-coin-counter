"""Turn axis-aligned train boxes into inscribed ellipses for rotation-safe training.

Ultralytics expands rotated xywh boxes; polygon labels stay tight.

Usage:
    python scripts/make_round_labels.py
"""

import argparse
import math
import os
import shutil
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
N_POINTS = 36


def ellipse_points(cx: float, cy: float, w: float, h: float) -> list[float]:
    rx, ry = w / 2, h / 2
    pts = []
    for i in range(N_POINTS):
        t = 2 * math.pi * i / N_POINTS
        x = min(1.0, max(0.0, cx + rx * math.cos(t)))
        y = min(1.0, max(0.0, cy + ry * math.sin(t)))
        pts.extend((x, y))
    return pts


def link_or_copy(src: Path, dst: Path) -> None:
    try:
        os.link(src, dst)
    except OSError:
        shutil.copy2(src, dst)


def resolve_split(cfg: dict, key: str, src: Path) -> str:
    rel = cfg[key]
    p = Path(rel)
    if p.is_absolute():
        return str(p).replace("\\", "/")
    base = Path(cfg.get("path", src))
    return str((base / rel).resolve()).replace("\\", "/")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", default=str(ROOT / "data" / "hlcv-clean"))
    parser.add_argument("--dst", default=str(ROOT / "data" / "hlcv-clean-round"))
    args = parser.parse_args()
    src, dst = Path(args.src), Path(args.dst)

    cfg = yaml.safe_load((src / "data.yaml").read_text(encoding="utf-8"))

    if dst.exists():
        shutil.rmtree(dst)

    images_out = dst / "train" / "images"
    labels_out = dst / "train" / "labels"
    images_out.mkdir(parents=True)
    labels_out.mkdir(parents=True)

    src_images = src / "train" / "images"
    for label in sorted((src / "train" / "labels").glob("*.txt")):
        lines = [l.split() for l in label.read_text(encoding="utf-8").splitlines() if l.strip()]
        images = list(src_images.glob(label.stem + ".*"))
        if not images:
            continue
        out_lines = []
        for parts in lines:
            if len(parts) < 5:
                continue
            cls, cx, cy, w, h = parts[0], *map(float, parts[1:5])
            pts = ellipse_points(cx, cy, w, h)
            out_lines.append(" ".join([cls, *("{:.6f}".format(v) for v in pts)]))
        (labels_out / label.name).write_text("\n".join(out_lines) + ("\n" if out_lines else ""), encoding="utf-8")
        link_or_copy(images[0], images_out / images[0].name)

    # resolve against the source path before "path" is replaced
    cfg["val"] = resolve_split(cfg, "val", src)
    cfg["test"] = resolve_split(cfg, "test", src)
    cfg["path"] = str(dst).replace("\\", "/")
    cfg["train"] = "train/images"
    (dst / "data.yaml").write_text(yaml.safe_dump(cfg, sort_keys=False), encoding="utf-8")
    print(f"Wrote {dst / 'data.yaml'}")


if __name__ == "__main__":
    main()
