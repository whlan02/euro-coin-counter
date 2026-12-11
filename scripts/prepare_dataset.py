"""Build a clean training set from a raw Roboflow export.

- Drops images whose label file is empty: in the HLCV set these are photos
  full of coins that were never annotated, so keeping them would teach the
  model that coins are background.
- Skips the unlabeled `export/` folder.
- Renames classes to short names and records each class's value in cents.

Usage:
    python scripts/prepare_dataset.py                 # data/raw/hlcv -> data/hlcv-clean
"""

import argparse
import shutil
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent

# Raw HLCV class name -> (short name, value in cents)
RENAME = {
    "EUR-1-cent": ("1c", 1),
    "EUR-2-cent": ("2c", 2),
    "EUR-5-cent": ("5c", 5),
    "EUR-10-cent": ("10c", 10),
    "EUR-20-cent": ("20c", 20),
    "EUR-50-cent": ("50c", 50),
    "EUR-1-euro": ("1e", 100),
    "EUR-2-euro": ("2e", 200),
}
# Final class order, smallest value first.
CLASSES = ["1c", "2c", "5c", "10c", "20c", "50c", "1e", "2e"]
VALUES = {short: cents for short, cents in RENAME.values()}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", default=str(ROOT / "data" / "raw" / "hlcv"))
    parser.add_argument("--dst", default=str(ROOT / "data" / "hlcv-clean"))
    args = parser.parse_args()
    src, dst = Path(args.src), Path(args.dst)

    raw_names = yaml.safe_load((src / "data.yaml").read_text())["names"]
    remap = {i: CLASSES.index(RENAME[n][0]) for i, n in enumerate(raw_names)}

    if dst.exists():
        shutil.rmtree(dst)

    for split in ("train", "valid", "test"):
        kept = dropped = 0
        (dst / split / "images").mkdir(parents=True)
        (dst / split / "labels").mkdir(parents=True)
        for label in sorted((src / split / "labels").glob("*.txt")):
            lines = [l.split() for l in label.read_text().splitlines() if l.strip()]
            if not lines:
                dropped += 1
                continue
            images = list((src / split / "images").glob(label.stem + ".*"))
            if not images:
                dropped += 1
                continue
            shutil.copy2(images[0], dst / split / "images" / images[0].name)
            out = [" ".join([str(remap[int(l[0])]), *l[1:]]) for l in lines]
            (dst / split / "labels" / label.name).write_text("\n".join(out) + "\n")
            kept += 1
        print(f"{split}: kept {kept}, dropped {dropped}")

    (dst / "data.yaml").write_text(
        yaml.safe_dump(
            {
                "path": str(dst).replace("\\", "/"),
                "train": "train/images",
                "val": "valid/images",
                "test": "test/images",
                "names": dict(enumerate(CLASSES)),
                "values_cents": VALUES,
            },
            sort_keys=False,
        )
    )
    print(f"Wrote {dst / 'data.yaml'}")


if __name__ == "__main__":
    main()
