# Development Log

Every change and test is recorded here. New entries are appended at the end.

## Dataset

- HLCV "Small object detection for euro coins" v5 (Roboflow, Public Domain), 8 classes: 1c…2e.
- After cleaning, train / valid / test = 1203 / 141 / 71 images. Images with no labels at all were removed; **some images are still only partially labeled**.

## 2026-12-11 Local training (RTX 4060 Laptop 8GB)

- A 10-minute trial run first: 39 epochs with no errors; the lowest committed memory was 11.5 GB; battery barely dropped while plugged in.
- `train.py` gained `--resume` to continue a run (verified by actually interrupting and resuming) and a memory guard (stops after an epoch if free memory drops below 4 GB; never actually triggered).
- yolo26n, 100 epochs: about 49 minutes, 3.2 GB VRAM. yolo26s, 100 epochs: about 56 minutes, 4.8 GB VRAM.

| | val mAP50 / 50-95 | test mAP50 / 50-95 | test count correct | test amount correct | 50c read as 20c |
|---|---|---|---|---|---|
| n | 0.898 / 0.774 | 0.911 / 0.777 | 59/71 | 48/71 | 22/70 |
| s | 0.935 / 0.798 | 0.926 / 0.801 | 60/71 | 46/71 | 9/68 |

(Count and amount: confidence 0.25, cross-class de-duplication IoU 0.5. The same coin is often detected as two denominations, so de-duplication is required.)

## 2026-12-11 Web version

- Exported ONNX (output 1×12×8400; de-duplication happens in the browser). Browser results match Python (n 59/48, s 60/46).
- Static page in `docs/` (onnxruntime-web, WebGPU, falls back to WASM on failure); tap a box to change its denomination or delete it.
- Added Chinese/English language switching, light/dark mode, and a redesigned interface hierarchy.
- Published to GitHub Pages: https://whlan02.github.io/euro-coin-counter/

## 2026-12-11 Real-photo test and size-based correction

One phone photo taken in real life (wooden table, 29 coins; denominations read by a person looking at the image, pending confirmation by the owner).

Before the change (model only): n misidentified 9 coins and produced 1 extra box; s misidentified 8 coins and missed 2.

Changes (`docs/detector.js`):
- The color group (copper / gold / bimetallic) is still decided by the model; one "pixels per millimeter" scale is shared across the whole photo, and the denomination within the group is chosen by coin diameter.
- Clearly non-round boxes are filtered out (short side / long side < 0.75; boxes touching the photo edge are exempt).
- Parameters were chosen on valid: n: confidence 0.15, σ 1.2 mm, model weight 0.3; s: 0.2, 0.9 mm, 0.6. The roundness threshold of 0.75 was chosen with reference to this real photo, so the real-photo result is not an independent validation.

After the change (in the browser):

| | Real photo (29 coins) | valid count / amount | test count / amount |
|---|---|---|---|
| n | 29 boxes, 1 coin wrong (50c→20c) | 125 / 105 (of 141) | 58 / 47 (of 71) |
| s | 28 boxes, amount too high (a copper coin read as €1) | 119 / 100 | 57 / 49 |

Conclusion: size-based correction helps a lot on real photos and is roughly neutral on the original dataset. For now n does better than s on real photos, but that is based on only one photo.

Next step: take more real photos (different lighting and backgrounds) for testing and as additional training data.

## 2026-12-11 Online version check

- GitHub Pages build succeeded; the live page loads the model and runs with WebGPU (tested with a blank image).
- In the built-in test browser, Service Worker registration failed (`sw.js` itself returns 200), so **offline opening has not been verified**; online use is not affected.

## 2026-12-11 Two new real photos (front and back of the same set of 14 coins, total €2.10)

Neither photo was used to tune any parameter; this is an independent test. Ground truth was read by a person looking at the images (the number side and the country side gave the same result). Ran the current web version code.

| Photo | Model | Boxes | Wrong | Computed amount | Model only (no size correction) |
|---|---|---|---|---|---|
| Country-design side | n | 14/14 | 1 coin (2c→1c) | €2.09 | 5 wrong, €2.22 |
| Number side | n | 15 (1 extra) | 3 coins 20c→10c | €3.80 | 4 wrong, €4.16 |
| Number side | s | 15 (1 extra) | 0 | €4.10 | 2 wrong, €4.05 |
| Country-design side | s | 15 (1 missed, 2 extra) | 0 (among matched) | €3.90 | €2.11 (13 boxes) |

Problem found: on the number-side photo, a **white lid (595×121 px, partly cut off by the bottom photo edge) was read as €2**. The roundness filter does not apply to boxes touching the edge, and this large box also skewed the size scale. With the lid cropped out, n was 14/14 correct at €2.10. With s cropped, the number side was fully correct, but the country side still had 1 wrong coin (€2.90). Not fixed yet.

## 2026-12-11 Fourth real photo (29 mixed coins, total €9.16, read by a person)

Current web version, nothing changed. n and s gave the same result: all 29/29 boxes found, no extra boxes, 1 coin wrong (50c→20c), computed €8.86. Model only (no size correction): n misidentified 9 coins (€9.29), s misidentified 7 coins (€8.66).

Note: two 50c coins seen across the real photos (in two different photos) were both read as 20c, which is the most important problem to fix next.

2026-12-11 addendum: the owner counted the coins by hand and confirmed the fourth photo has 29 coins and €9.16, matching the per-denomination reading.

## 2026-12-11 Rotation / brightness augmentation training (yolo26n-aug)

Changes (written with Cursor, reviewed; fixed one val/test path error):
- `scripts/train.py --augment`: `degrees=180` (rotation by any angle) and `hsv_v=0.6` (larger brightness variation); hue and saturation were not increased (copper and gold must be told apart by color).
- `scripts/make_round_labels.py`: training labels were changed to ellipse polygons inside each box, so the box does not grow after rotation (box area ratio after rotation: original label 1.296, ellipse label 0.996).
- The web post-processing rules are recorded in `documentation/RULES.md`.

Training: `python scripts/train.py --augment --workers 1 --name yolo26n-aug`, completed 100 epochs in 1.02 hours, about 3.2 GB VRAM.

Comparison (old n → new n). Dataset metrics come from Ultralytics evaluation:

| | Old n | New n |
|---|---|---|
| valid mAP50 / mAP50-95 | 0.898 / 0.774 | 0.911 / 0.775 |
| test mAP50 / mAP50-95 | 0.911 / 0.777 | 0.924 / 0.792 |
| test 50c read as 20c | 22/70 | 17/66 |

Run in the browser with the same web code (the new model reuses the old n's parameters; they were not re-tuned):

| | Old n | New n |
|---|---|---|
| valid count correct / amount correct (of 141) | 125 / 105 | 122 / 105 |
| test count correct / amount correct (of 71) | 58 / 47 | 60 / 49 |
| Real photo 1 (29 coins, €10.49, not yet checked by the owner) | €10.19, 1 wrong | €10.49, all correct |
| Real photo 2 (14 coins, €2.10, with white lid) | €3.80 | €3.90 (lid still read as €2) |
| Real photo 3 (14 coins, €2.10) | €2.09, 1 wrong | €2.10, all correct |
| Real photo 4 (29 coins, €9.16, checked by the owner) | €8.86 (50c→20c) | €8.86 (50c→20c) |

Conclusion: the new model is slightly better overall, though the gap is only a few images. The lid misreading and the real photo 4 50c→20c error are not solved. **The website has not switched to the new model yet.**
When switching, note that the browser caches models by URL: either change `CACHE_NAME` in `detector.js` or change the file name, otherwise people who have visited the site will keep using the old model.

## 2026-12-11 Website switched to the augmented n model

After the owner's confirmation, replaced `docs/models/yolo26n.onnx` with `docs/models/yolo26n-aug.onnx` (the file name changed, so visitors will not keep using the old model from cache). The s model and the web rules were not changed. The metrics table and training steps in the README were updated to match.

Local browser verification (WebGPU), 4 real photos: €10.49 / €3.90 / €2.10 / €8.86, matching the comparison above.

## 2026-12-11 Filter by denomination

Requested by the owner: tap a denomination and only the boxes of that denomination are shown on the photo.

- Tap a row in the list below: only boxes of that denomination are drawn on the photo, and the other rows are dimmed. Tap again, or tap "Show all", to restore. The total amount and coin count still cover all coins.
- While filtering, tapping the photo only hits boxes that are shown; if the last coin of that denomination is changed or deleted, the full view is restored automatically.
- Restores the full view when a new photo or model is loaded.

Verification (local browser, real photo 4, desktop and phone sizes): filtering, cancelling, and automatic restore after deleting the last coin all worked. Not yet tested on a real device.

## Translate the project to English

- Translated the README, `documentation/` (LOG, RULES), and the dataset checker `tools/review.html` to English. No model, detector, or training logic was changed.
- The website keeps its Chinese/English language switcher (the `zh` strings in `docs/i18n.js` are kept).

## 2026-12-11 Page hierarchy, local only

The owner asked for a stronger visual hierarchy and to review it locally before any hosting.

- Empty page: the camera button is the only filled action; gallery is an outline; the model sits under a rule at the bottom.
- After a count: the title shrinks, the total is a large serif figure with a double rule, the photo and the denomination ledger (high value first, count and subtotal in separate columns) sit under it, and retake plus the model stay quiet.
- Checked in the local browser (light and dark, phone width). Not published.
- Follow-up, still local: the header is only the title plus one line, 「本地计算，照片不会上传」. Language and theme controls share one height and fully rounded corners, so the phone no longer draws them as two different shapes. English caption is “Run locally, nothing uploaded”. Example opens a saved result for both models (`docs/examples/example.json`: fast €10.86, accurate €12.14) and does not download or run a model. Still local only.
