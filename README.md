# 欧元硬币计数 · Euro Coin Counter

拍一张桌上硬币的照片，自动框出每一枚、标出面额并算出总金额。识别完全在浏览器里完成，照片不会上传。

Take a photo of euro coins on a table and get each coin's denomination and the total. Runs entirely in your browser.

**https://whlan02.github.io/euro-coin-counter/**

硬币摊开别重叠，从正上方拍。认错的硬币可以点一下框改掉。

## 模型

YOLO26，640×640，各训练 100 轮（快速模型用了旋转和亮度增强），在 71 张测试图上：

| | mAP50 | mAP50-95 | 个数全对 | 金额全对 | 大小 |
|---|---|---|---|---|---|
| 快速 (yolo26n) | 0.92 | 0.79 | 59/71 | 47/71 | 10 MB |
| 更准 (yolo26s) | 0.93 | 0.80 | 60/71 | 46/71 | 38 MB |

上表只是模型本身。网页另外按硬币的相对大小纠正面额（需要整张照片从正上方拍）。最常见的错误是金色硬币之间混淆（例如 50 分认成 20 分）。部分数据集图片有漏标。

完整的改动和测试记录见 [documentation/LOG.md](documentation/LOG.md)。

## 本地运行与训练

```powershell
python -m http.server 8765
```

然后打开 http://localhost:8765/docs/ 。训练流程：`scripts/download_dataset.py`（需要环境变量 `ROBOFLOW_API_KEY`）→ `scripts/prepare_dataset.py` → `scripts/make_round_labels.py` → `scripts/train.py`（快速模型：`--augment --name yolo26n-aug`）→ `scripts/export_onnx.py`。

## 来源与许可

- 数据集：[Small object detection for euro coins](https://universe.roboflow.com/hlcv2023finalproject/small-object-detection-for-euro-coins)（Public Domain）
- 训练框架：[Ultralytics YOLO](https://github.com/ultralytics/ultralytics)（AGPL-3.0）
- 本仓库（代码和模型）：AGPL-3.0
