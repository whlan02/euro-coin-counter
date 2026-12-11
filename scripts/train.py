"""Train a YOLO model on the cleaned euro coin set.

    python scripts/train.py                              # yolo26n, 100 epochs
    python scripts/train.py --model yolo26s.pt --name s640
    python scripts/train.py --resume runs/train/yolo26n   # continue an interrupted run
    python scripts/train.py --minutes 10 --name powertest   # time-boxed, cannot be resumed
    python scripts/train.py --augment --name n640aug      # 180° rotate; needs hlcv-clean-round

A run can be stopped at any time (Ctrl+C) and continued with --resume from the last
finished epoch. A run that ended normally (all epochs, or --minutes) cannot be resumed.
"""

import argparse
import ctypes
from pathlib import Path

import torch.utils.data
from ultralytics import YOLO

ROOT = Path(__file__).resolve().parent.parent
MIN_FREE_COMMIT_GB = 4


class _MemoryStatus(ctypes.Structure):
    _fields_ = [("length", ctypes.c_ulong), ("load", ctypes.c_ulong)] + [
        (n, ctypes.c_ulonglong)
        for n in ("total_phys", "avail_phys", "total_commit", "avail_commit",
                  "total_virtual", "avail_virtual", "avail_extended")
    ]


def stop_if_memory_low(trainer) -> None:
    """Stop between epochs before Windows runs out of commit memory and kills apps."""
    m = _MemoryStatus(length=ctypes.sizeof(_MemoryStatus))
    ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
    free = m.avail_commit / 1024**3
    if free < MIN_FREE_COMMIT_GB and trainer.epoch + 1 < trainer.epochs:
        raise SystemExit(
            f"Stopped: only {free:.1f} GB commit memory left. Continue with: "
            f"python scripts/train.py --resume {trainer.save_dir}"
        )

# On this Windows + torch 2.14 + CUDA 13 setup, the pin-memory thread crashes with
# "CUDA error: resource already mapped" during validation. Ultralytics has no switch
# for it, so force pin_memory off for every DataLoader (small speed cost).
_dl_init = torch.utils.data.DataLoader.__init__


def _dl_init_no_pin(self, *args, **kwargs):
    kwargs["pin_memory"] = False
    _dl_init(self, *args, **kwargs)


torch.utils.data.DataLoader.__init__ = _dl_init_no_pin


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--model", default="yolo26n.pt")
    p.add_argument("--data", default=None)
    p.add_argument("--epochs", type=int, default=100)
    p.add_argument("--imgsz", type=int, default=640)
    p.add_argument("--batch", type=int, default=16)
    p.add_argument("--workers", type=int, default=2)
    p.add_argument("--minutes", type=float, default=None, help="stop after this many minutes")
    p.add_argument("--project", default=str(ROOT / "runs" / "train"))
    p.add_argument("--name", default=None)
    p.add_argument("--resume", help="run folder of an interrupted run; other options are ignored")
    p.add_argument("--augment", action="store_true", help="180° rotation and stronger brightness; uses round labels")
    a = p.parse_args()

    if a.resume:
        run = Path(a.resume)
        last = (run if run.is_absolute() else ROOT / run) / "weights" / "last.pt"
        if not last.exists():
            p.error(f"no checkpoint at {last}")
        model = YOLO(str(last))
        model.add_callback("on_fit_epoch_end", stop_if_memory_low)
        model.train(resume=True)
        return

    model_path = Path(a.model)
    if not model_path.is_absolute() and (ROOT / model_path).exists():
        model_path = ROOT / model_path

    if a.data is None:
        if a.augment:
            a.data = str(ROOT / "data" / "hlcv-clean-round" / "data.yaml")
        else:
            a.data = str(ROOT / "data" / "hlcv-clean" / "data.yaml")
    if a.augment and not Path(a.data).exists():
        raise SystemExit(
            f"missing {a.data}; run python scripts/make_round_labels.py first"
        )

    model = YOLO(str(model_path))
    model.add_callback("on_fit_epoch_end", stop_if_memory_low)
    train_kw = dict(
        data=a.data,
        epochs=a.epochs,
        imgsz=a.imgsz,
        batch=a.batch,
        workers=a.workers,
        time=a.minutes / 60 if a.minutes else None,
        project=a.project,
        name=a.name or Path(a.model).stem,
        exist_ok=False,
    )
    if a.augment:
        train_kw["degrees"] = 180
        train_kw["hsv_v"] = 0.6
    model.train(**train_kw)


if __name__ == "__main__":
    main()
