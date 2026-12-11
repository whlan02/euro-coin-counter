# Euro Coin Counter

Take a photo of euro coins on a table and get each coin's denomination and the total. Each coin is outlined and labeled. Recognition runs entirely in your browser, and photos are never uploaded.

**https://whlan02.github.io/euro-coin-counter/**

Spread the coins out without overlapping, and shoot from directly above. If a coin is misidentified, tap its box to change it.

## Model

YOLO26, 640×640, trained for 100 epochs each (the fast model also used rotation and brightness augmentation). Results on 71 test images:

| | mAP50 | mAP50-95 | Count correct | Amount correct | Size |
|---|---|---|---|---|---|
| Fast (yolo26n) | 0.92 | 0.79 | 59/71 | 47/71 | 10 MB |
| Accurate (yolo26s) | 0.93 | 0.80 | 60/71 | 46/71 | 38 MB |

The table above covers the models alone. The web page also corrects denominations based on each coin's relative size, which requires the whole photo to be taken from directly above. The most common error is confusing gold-colored coins (for example, reading a 50c coin as 20c). Some images in the dataset have missing labels.

The full log of changes and tests is in [documentation/LOG.md](documentation/LOG.md).

## Run locally and train

```powershell
python -m http.server 8765
```

Then open http://localhost:8765/docs/ .

Training pipeline: `scripts/download_dataset.py` (requires the `ROBOFLOW_API_KEY` environment variable) → `scripts/prepare_dataset.py` → `scripts/make_round_labels.py` → `scripts/train.py` (fast model: `--augment --name yolo26n-aug`) → `scripts/export_onnx.py`.

## Sources and license

- Dataset: [Small object detection for euro coins](https://universe.roboflow.com/hlcv2023finalproject/small-object-detection-for-euro-coins) (Public Domain)
- Training framework: [Ultralytics YOLO](https://github.com/ultralytics/ultralytics) (AGPL-3.0)
- This repository (code and models): AGPL-3.0
