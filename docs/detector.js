(function (global) {
  "use strict";

  var INPUT_SIZE = 640;
  var NUM_PREDS = 8400;
  var NUM_CLASSES = 8;
  var IOU_THRES = 0.5;
  var PAD_RGB = 114;
  // Coin diameters in millimetres, same order as CLASSES, and the three colours:
  // copper, gold, two-metal. Colour comes from the model, size picks the coin within it.
  var DIAMETER_MM = [16.25, 18.75, 21.25, 19.75, 22.25, 24.25, 23.25, 25.75];
  var COLOR_GROUPS = [[0, 1, 2], [3, 4, 5], [6, 7]];
  var MIN_ROUNDNESS = 0.75;
  // Tuned per model on the validation split (see documentation/LOG.md).
  var TUNING = {
    n: { score: 0.15, sigmaMm: 1.2, prior: 0.3 },
    s: { score: 0.2, sigmaMm: 0.9, prior: 0.6 }
  };
  var CACHE_NAME = "euro-coin-counter-models-v1";
  var ORT_WASM_PATHS = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";

  var CLASSES = [
    { id: 0, key: "1c", label: "1¢", cents: 1 },
    { id: 1, key: "2c", label: "2¢", cents: 2 },
    { id: 2, key: "5c", label: "5¢", cents: 5 },
    { id: 3, key: "10c", label: "10¢", cents: 10 },
    { id: 4, key: "20c", label: "20¢", cents: 20 },
    { id: 5, key: "50c", label: "50¢", cents: 50 },
    { id: 6, key: "1e", label: "€1", cents: 100 },
    { id: 7, key: "2e", label: "€2", cents: 200 }
  ];

  var COLORS = [
    "#c97a4a",
    "#e0915a",
    "#f2b27a",
    "#e6c84f",
    "#c5e04f",
    "#8fd06a",
    "#6ac7e0",
    "#b48cf0"
  ];

  var MODEL_FILES = {
    n: "models/yolo26n-aug.onnx",
    s: "models/yolo26s.onnx"
  };

  function formatEuro(cents) {
    var n = cents | 0;
    var sign = n < 0 ? "-" : "";
    n = Math.abs(n);
    var euros = Math.floor(n / 100);
    var rem = n % 100;
    return sign + "€" + euros + "." + (rem < 10 ? "0" : "") + rem;
  }

  function iou(a, b) {
    var x1 = Math.max(a.x1, b.x1);
    var y1 = Math.max(a.y1, b.y1);
    var x2 = Math.min(a.x2, b.x2);
    var y2 = Math.min(a.y2, b.y2);
    var inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
    var areaA = Math.max(0, a.x2 - a.x1) * Math.max(0, a.y2 - a.y1);
    var areaB = Math.max(0, b.x2 - b.x1) * Math.max(0, b.y2 - b.y1);
    var union = areaA + areaB - inter;
    if (union <= 0) return 0;
    return inter / union;
  }

  function nms(dets, iouThres) {
    dets.sort(function (a, b) {
      return b.score - a.score;
    });
    var keep = [];
    var suppressed = new Array(dets.length);
    var i, j;
    for (i = 0; i < dets.length; i++) suppressed[i] = false;
    for (i = 0; i < dets.length; i++) {
      if (suppressed[i]) continue;
      keep.push(dets[i]);
      for (j = i + 1; j < dets.length; j++) {
        if (suppressed[j]) continue;
        if (iou(dets[i], dets[j]) >= iouThres) suppressed[j] = true;
      }
    }
    return keep;
  }

  function colorGroup(scores) {
    var best = 0;
    for (var c = 1; c < NUM_CLASSES; c++) {
      if (scores[c] > scores[best]) best = c;
    }
    return COLOR_GROUPS[best < 3 ? 0 : best < 6 ? 1 : 2];
  }

  // All coins in one photo share a pixels-per-millimetre scale. Try the scales that make
  // one coin exactly one denomination, keep the one that explains all coins best.
  function classifyBySize(dets, tuning) {
    var diameters = dets.map(function (d) {
      return (d.x2 - d.x1 + (d.y2 - d.y1)) / 2;
    });
    var groups = dets.map(function (d) {
      return colorGroup(d.scores);
    });
    var bestTotal = -Infinity;
    var bestClasses = [];
    diameters.forEach(function (diameter, i) {
      groups[i].forEach(function (anchor) {
        var scale = diameter / DIAMETER_MM[anchor];
        var total = 0;
        var classes = dets.map(function (det, j) {
          var value = -Infinity;
          var pick = groups[j][0];
          groups[j].forEach(function (c) {
            var off = diameters[j] / scale - DIAMETER_MM[c];
            var v = tuning.prior * Math.log(det.scores[c] + 0.02) -
              (off * off) / (2 * tuning.sigmaMm * tuning.sigmaMm);
            if (v > value) {
              value = v;
              pick = c;
            }
          });
          total += Math.max(value, -6) * det.score;
          return pick;
        });
        if (total > bestTotal) {
          bestTotal = total;
          bestClasses = classes;
        }
      });
    });
    dets.forEach(function (det, j) {
      det.classId = bestClasses[j];
    });
  }

  // A fully visible coin is round; boxes cut by the photo edge are exempt.
  function isCoinShaped(d, w, h) {
    if (d.x1 < 3 || d.y1 < 3 || d.x2 > w - 3 || d.y2 > h - 3) return true;
    var bw = d.x2 - d.x1;
    var bh = d.y2 - d.y1;
    return Math.min(bw, bh) / Math.max(bw, bh) >= MIN_ROUNDNESS;
  }

  function concatChunks(chunks, total) {
    var out = new Uint8Array(total);
    var offset = 0;
    for (var i = 0; i < chunks.length; i++) {
      out.set(chunks[i], offset);
      offset += chunks[i].byteLength;
    }
    return out;
  }

  async function fetchWithProgress(url, onProgress) {
    var res = await fetch(url);
    if (!res.ok) {
      var dlErr = new Error("errorModelDownload");
      dlErr.code = "errorModelDownload";
      dlErr.params = { status: res.status };
      throw dlErr;
    }
    var total = Number(res.headers.get("content-length")) || 0;
    if (!res.body || !res.body.getReader) {
      var buf = new Uint8Array(await res.arrayBuffer());
      if (onProgress) onProgress(1);
      return buf;
    }
    var reader = res.body.getReader();
    var chunks = [];
    var received = 0;
    while (true) {
      var step = await reader.read();
      if (step.done) break;
      chunks.push(step.value);
      received += step.value.byteLength;
      if (onProgress) {
        onProgress(total > 0 ? Math.min(1, received / total) : 0);
      }
    }
    if (onProgress) onProgress(1);
    return concatChunks(chunks, received);
  }

  async function loadModelBytes(url, onProgress) {
    var abs = new URL(url, location.href).href;
    if (typeof caches !== "undefined") {
      try {
        var cache = await caches.open(CACHE_NAME);
        var cached = await cache.match(abs);
        if (cached) {
          if (onProgress) onProgress(1);
          return new Uint8Array(await cached.arrayBuffer());
        }
        var bytes = await fetchWithProgress(url, onProgress);
        try {
          await cache.put(
            abs,
            new Response(bytes, {
              headers: { "Content-Type": "application/octet-stream" }
            })
          );
        } catch (e) {
          /* ignore quota / cache put failures */
        }
        return bytes;
      } catch (e) {
        return fetchWithProgress(url, onProgress);
      }
    }
    return fetchWithProgress(url, onProgress);
  }

  function letterboxToTensor(bitmap) {
    var canvas = letterboxToTensor._canvas;
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.width = INPUT_SIZE;
      canvas.height = INPUT_SIZE;
      letterboxToTensor._canvas = canvas;
    }
    var ctx = canvas.getContext("2d", { willReadFrequently: true });
    var w = bitmap.width;
    var h = bitmap.height;
    var scale = Math.min(INPUT_SIZE / w, INPUT_SIZE / h);
    var nw = w * scale;
    var nh = h * scale;
    var padX = (INPUT_SIZE - nw) / 2;
    var padY = (INPUT_SIZE - nh) / 2;
    ctx.fillStyle = "rgb(" + PAD_RGB + "," + PAD_RGB + "," + PAD_RGB + ")";
    ctx.fillRect(0, 0, INPUT_SIZE, INPUT_SIZE);
    ctx.drawImage(bitmap, 0, 0, w, h, padX, padY, nw, nh);
    var pixels = ctx.getImageData(0, 0, INPUT_SIZE, INPUT_SIZE).data;
    var plane = INPUT_SIZE * INPUT_SIZE;
    var data = new Float32Array(3 * plane);
    for (var i = 0; i < plane; i++) {
      data[i] = pixels[i * 4] / 255;
      data[plane + i] = pixels[i * 4 + 1] / 255;
      data[2 * plane + i] = pixels[i * 4 + 2] / 255;
    }
    return { data: data, scale: scale, padX: padX, padY: padY, w: w, h: h };
  }

  function postprocess(output, meta, tuning) {
    var dets = [];
    var i, c, best, scores, cx, cy, bw, bh, x1, y1, x2, y2, gx1, gy1, gx2, gy2;
    for (i = 0; i < NUM_PREDS; i++) {
      best = 0;
      for (c = 0; c < NUM_CLASSES; c++) {
        best = Math.max(best, output[(4 + c) * NUM_PREDS + i]);
      }
      if (best < tuning.score) continue;
      scores = [];
      for (c = 0; c < NUM_CLASSES; c++) scores.push(output[(4 + c) * NUM_PREDS + i]);
      cx = output[0 * NUM_PREDS + i];
      cy = output[1 * NUM_PREDS + i];
      bw = output[2 * NUM_PREDS + i];
      bh = output[3 * NUM_PREDS + i];
      x1 = cx - bw / 2;
      y1 = cy - bh / 2;
      x2 = cx + bw / 2;
      y2 = cy + bh / 2;
      dets.push({
        x1: x1,
        y1: y1,
        x2: x2,
        y2: y2,
        scores: scores,
        score: best
      });
    }
    dets = nms(dets, IOU_THRES);
    var mapped = [];
    for (i = 0; i < dets.length; i++) {
      gx1 = (dets[i].x1 - meta.padX) / meta.scale;
      gy1 = (dets[i].y1 - meta.padY) / meta.scale;
      gx2 = (dets[i].x2 - meta.padX) / meta.scale;
      gy2 = (dets[i].y2 - meta.padY) / meta.scale;
      gx1 = Math.min(meta.w, Math.max(0, gx1));
      gy1 = Math.min(meta.h, Math.max(0, gy1));
      gx2 = Math.min(meta.w, Math.max(0, gx2));
      gy2 = Math.min(meta.h, Math.max(0, gy2));
      if (gx2 <= gx1 || gy2 <= gy1) continue;
      mapped.push({
        x1: gx1,
        y1: gy1,
        x2: gx2,
        y2: gy2,
        scores: dets[i].scores,
        score: dets[i].score
      });
    }
    mapped = mapped.filter(function (d) {
      return isCoinShaped(d, meta.w, meta.h);
    });
    classifyBySize(mapped, tuning);
    return mapped;
  }

  function Detector() {
    this.buffers = { n: null, s: null };
    this.session = null;
    this.modelId = null;
    this.backend = "";
    this._ortReady = false;
  }

  Detector.prototype._setupOrt = function () {
    if (this._ortReady) return;
    if (typeof ort === "undefined") {
      var ortErr = new Error("errorOrtNotLoaded");
      ortErr.code = "errorOrtNotLoaded";
      throw ortErr;
    }
    ort.env.wasm.wasmPaths = ORT_WASM_PATHS;
    ort.env.wasm.numThreads = 1;
    this._ortReady = true;
  };

  Detector.prototype._dummyRun = async function (session) {
    var dummy = new ort.Tensor(
      "float32",
      new Float32Array(3 * INPUT_SIZE * INPUT_SIZE),
      [1, 3, INPUT_SIZE, INPUT_SIZE]
    );
    await session.run({ images: dummy });
  };

  Detector.prototype._createSession = async function (bytes) {
    var session;
    try {
      session = await ort.InferenceSession.create(bytes, {
        executionProviders: ["webgpu"]
      });
      await this._dummyRun(session);
      this.backend = "WebGPU";
      return session;
    } catch (e) {
      if (session) {
        try {
          await session.release();
        } catch (ignore) {}
      }
    }
    session = await ort.InferenceSession.create(bytes, {
      executionProviders: ["wasm"]
    });
    await this._dummyRun(session);
    this.backend = "WASM";
    return session;
  };

  Detector.prototype.ensureModel = async function (modelId, onProgress) {
    this._setupOrt();
    if (this.modelId === modelId && this.session) return;
    if (!MODEL_FILES[modelId]) {
      var unkErr = new Error("errorUnknownModel");
      unkErr.code = "errorUnknownModel";
      throw unkErr;
    }
    if (!this.buffers[modelId]) {
      this.buffers[modelId] = await loadModelBytes(MODEL_FILES[modelId], onProgress);
    } else if (onProgress) {
      onProgress(1);
    }
    if (typeof onProgress === "function") onProgress(1, "init");
    if (this.session) {
      try {
        await this.session.release();
      } catch (e) {}
      this.session = null;
    }
    this.session = await this._createSession(this.buffers[modelId]);
    this.modelId = modelId;
  };

  Detector.prototype.detect = async function (bitmap) {
    if (!this.session) {
      var nlErr = new Error("errorModelNotLoaded");
      nlErr.code = "errorModelNotLoaded";
      throw nlErr;
    }
    var meta = letterboxToTensor(bitmap);
    var tensor = new ort.Tensor("float32", meta.data, [1, 3, INPUT_SIZE, INPUT_SIZE]);
    var t0 = performance.now();
    var results = await this.session.run({ images: tensor });
    var inferMs = performance.now() - t0;
    var out = results.output0;
    if (!out) {
      var outErr = new Error("errorModelOutput");
      outErr.code = "errorModelOutput";
      throw outErr;
    }
    var boxes = postprocess(out.data, meta, TUNING[this.modelId]);
    return {
      boxes: boxes,
      inferMs: inferMs,
      backend: this.backend
    };
  };

  global.EuroCoin = {
    CLASSES: CLASSES,
    COLORS: COLORS,
    MODEL_FILES: MODEL_FILES,
    Detector: Detector,
    formatEuro: formatEuro
  };
})(window);
