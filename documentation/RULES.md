# How the web page post-processes model output

The browser receives the ONNX output and post-processes it in `docs/detector.js`. Each prediction is a box (center + width/height) and 8 class scores (1c, 2c, 5c, 10c, 20c, 50c, 1e, 2e). There are 8400 predictions in total; the **score** of each is the maximum of its 8 class scores.

## Thresholds and model parameters

Predictions below the threshold are dropped. The parameters were tuned on valid separately for each model:

| Model | Score threshold | σ (mm) | Model prior |
|------|----------|-----------|----------------|
| n    | 0.15     | 1.2       | 0.3            |
| s    | 0.20     | 0.9       | 0.6            |

## De-duplication (NMS)

**Class-agnostic.** Boxes are sorted by score from high to low, and any box with IoU ≥ 0.5 against a higher-scoring box is suppressed. The remaining boxes are then mapped from letterbox coordinates back to the original image and clipped to the frame.

## Roundness

A coin fully inside the frame should be nearly square. Only boxes with short side / long side ≥ 0.75 are kept. Boxes touching the photo edge (any side less than 3 pixels from the border) are **exempt** from this check, because cropped coins are not round to begin with.

## Color group, diameter, scale

The color group is determined by **the highest-scoring class**, and is not changed afterward:

- Copper: 1c, 2c, 5c
- Gold: 10c, 20c, 50c
- Bimetallic: 1€, 2€

A box's pixel diameter = (width + height) / 2. All coins in the same photo share one "pixels per millimeter" scale. For each coin and each denomination in its group, try assuming that coin is that denomination: this gives a scale, which is then used to score the whole image. The denomination set with the highest total score is kept.

For a given coin and a denomination \(c\) in its group:

\[
v = \mathrm{prior}\cdot\ln(\mathrm{score}_c + 0.02) - \frac{(d_{\mathrm{mm}} - D_c)^2}{2\sigma^2}
\]

\(d_{\mathrm{mm}}\) is the box diameter divided by the current scale. For each coin, take the largest \(v\) within its group, then sum \(\max(v,-6)\) multiplied by the box score across all coins.

## Diameter table (mm)

| 1c | 2c | 5c | 10c | 20c | 50c | 1€ | 2€ |
|----|----|----|-----|-----|-----|----|----|
| 16.25 | 18.75 | 21.25 | 19.75 | 22.25 | 24.25 | 23.25 | 25.75 |

## Known issues

A large box cut by the photo edge (a white lid) was once read as 2€, which skewed the scale for the whole image. 50c is often read as 20c, and 2c as 1c, because the model score outweighs the size term.
