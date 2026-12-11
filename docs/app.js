(function () {
  "use strict";

  var CLASSES = EuroCoin.CLASSES;
  var COLORS = EuroCoin.COLORS;
  var formatEuro = EuroCoin.formatEuro;
  var t = EuroCoinI18n.t;
  var coinCountLabel = EuroCoinI18n.coinCountLabel;
  var detector = new EuroCoin.Detector();

  var statusState = null;
  var lastErrorKey = "";
  var lastErrorParams = null;

  var el = {
    camera: document.getElementById("input-camera"),
    gallery: document.getElementById("input-gallery"),
    status: document.getElementById("status"),
    statusText: document.getElementById("status-text"),
    progress: document.getElementById("progress"),
    progressBar: document.getElementById("progress-bar"),
    error: document.getElementById("error"),
    dropzone: document.getElementById("dropzone"),
    previewWrap: document.getElementById("preview-wrap"),
    canvas: document.getElementById("canvas"),
    summary: document.getElementById("summary"),
    amount: document.getElementById("amount"),
    coinCount: document.getElementById("coin-count"),
    breakdown: document.getElementById("breakdown"),
    runtime: document.getElementById("runtime"),
    picker: document.getElementById("picker"),
    pickerClasses: document.getElementById("picker-classes"),
    pickerDelete: document.getElementById("picker-delete"),
    pickerCancel: document.getElementById("picker-cancel"),
    pickerBackdrop: document.getElementById("picker-backdrop"),
    correctHint: document.getElementById("correct-hint"),
    example: document.getElementById("example-btn")
  };

  var runToken = 0;
  var currentBitmap = null;
  var boxes = [];
  var lastBackend = "";
  var lastInferMs = 0;
  var selectedIndex = -1;
  // Class id shown alone on the photo, or -1 for all coins.
  var shownClass = -1;
  var queue = Promise.resolve();
  var exampleMode = false;
  var exampleSaved = null;
  var MAX_SIDE = 2048;

  // Phone photos can exceed the canvas size limit of mobile browsers, so shrink them.
  async function loadPhoto(file) {
    var full = await createImageBitmap(file, { imageOrientation: "from-image" });
    var scale = MAX_SIDE / Math.max(full.width, full.height);
    if (scale >= 1) return full;
    var small = await createImageBitmap(full, {
      resizeWidth: Math.round(full.width * scale),
      resizeHeight: Math.round(full.height * scale),
      resizeQuality: "high"
    });
    full.close();
    return small;
  }

  function selectedModelId() {
    var checked = document.querySelector('input[name="model"]:checked');
    return checked ? checked.value : "n";
  }

  function setError(key, params) {
    if (!key) {
      lastErrorKey = "";
      lastErrorParams = null;
      el.error.hidden = true;
      el.error.textContent = "";
      return;
    }
    lastErrorKey = key;
    lastErrorParams = params || null;
    el.error.hidden = false;
    el.error.textContent = t(key, params);
  }

  function setStatus(key, ratio) {
    if (!key) {
      statusState = null;
      el.status.hidden = true;
      el.statusText.textContent = "";
      el.progress.hidden = true;
      return;
    }
    statusState = { key: key, ratio: ratio };
    el.status.hidden = false;
    el.statusText.textContent = t(key);
    if (typeof ratio === "number") {
      el.progress.hidden = false;
      el.progressBar.style.width = Math.round(Math.max(0, Math.min(1, ratio)) * 100) + "%";
    } else {
      el.progress.hidden = true;
    }
  }

  function hidePicker() {
    selectedIndex = -1;
    el.picker.hidden = true;
    el.pickerBackdrop.hidden = true;
  }

  function showPicker(index, clientX, clientY) {
    selectedIndex = index;
    el.picker.hidden = false;
    el.pickerBackdrop.hidden = false;
    if (window.matchMedia("(max-width: 560px)").matches) {
      el.picker.style.left = "";
      el.picker.style.top = "";
      return;
    }
    var pad = 12;
    var w = el.picker.offsetWidth || 280;
    var h = el.picker.offsetHeight || 280;
    var x = Math.min(window.innerWidth - w - pad, Math.max(pad, clientX - w / 2));
    var y = Math.min(window.innerHeight - h - pad, Math.max(pad, clientY + 12));
    el.picker.style.left = x + "px";
    el.picker.style.top = y + "px";
  }

  function setResultsVisible(on) {
    el.summary.hidden = !on;
    el.correctHint.hidden = !on;
    el.breakdown.hidden = !on;
    el.runtime.hidden = !on;
  }

  function isShown(b) {
    return shownClass < 0 || b.classId === shownClass;
  }

  function showOnly(classId) {
    shownClass = classId;
    hidePicker();
    draw();
    renderSummary();
    // On phones the list sits below the photo.
    if (classId >= 0) el.previewWrap.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function draw() {
    if (!currentBitmap) return;
    var canvas = el.canvas;
    canvas.width = currentBitmap.width;
    canvas.height = currentBitmap.height;
    var ctx = canvas.getContext("2d");
    ctx.drawImage(currentBitmap, 0, 0);
    var cssW = canvas.clientWidth || Math.min(360, canvas.width);
    var px = canvas.width / cssW;
    var stroke = Math.max(1.5, 2 * px);
    var fontPx = Math.max(11, 12) * px;
    ctx.lineJoin = "round";
    ctx.textBaseline = "top";
    ctx.font = "700 " + fontPx + "px system-ui, sans-serif";
    var i, b, color, label, tw, padX, padY, lx, ly, bw, bh;
    for (i = 0; i < boxes.length; i++) {
      b = boxes[i];
      if (!isShown(b)) continue;
      color = COLORS[b.classId] || "#888";
      bw = b.x2 - b.x1;
      bh = b.y2 - b.y1;
      ctx.strokeStyle = color;
      ctx.lineWidth = stroke;
      ctx.strokeRect(b.x1, b.y1, bw, bh);
      label = CLASSES[b.classId] ? CLASSES[b.classId].label : "?";
      tw = ctx.measureText(label).width;
      padX = 4 * px;
      padY = 2 * px;
      lx = b.x1;
      ly = b.y1 - (fontPx + padY * 2);
      if (ly < 0) ly = b.y1;
      ctx.fillStyle = color;
      ctx.fillRect(lx, ly, tw + padX * 2, fontPx + padY * 2);
      ctx.fillStyle = "#111";
      ctx.fillText(label, lx + padX, ly + padY);
    }
  }

  function renderSummary() {
    var counts = new Array(CLASSES.length);
    var i, id, cents, totalCents, n;
    for (i = 0; i < CLASSES.length; i++) counts[i] = 0;
    totalCents = 0;
    for (i = 0; i < boxes.length; i++) {
      id = boxes[i].classId;
      counts[id] = (counts[id] || 0) + 1;
      totalCents += CLASSES[id] ? CLASSES[id].cents : 0;
    }
    // The last coin of the filtered denomination may have been changed or deleted.
    if (shownClass >= 0 && !counts[shownClass]) {
      shownClass = -1;
      draw();
    }
    el.amount.textContent = formatEuro(totalCents);
    n = boxes.length;
    el.coinCount.textContent = coinCountLabel(n);
    while (el.breakdown.firstChild) el.breakdown.removeChild(el.breakdown.firstChild);
    for (i = CLASSES.length - 1; i >= 0; i--) {
      if (!counts[i]) continue;
      cents = counts[i] * CLASSES[i].cents;
      var li = document.createElement("li");
      var left = document.createElement("span");
      left.className = "row-left";
      var swatch = document.createElement("span");
      swatch.className = "swatch";
      swatch.style.background = COLORS[i];
      var name = document.createElement("span");
      name.className = "row-name";
      name.textContent = CLASSES[i].label;
      left.appendChild(swatch);
      left.appendChild(name);
      var mult = document.createElement("span");
      mult.className = "row-mult";
      mult.textContent = "× " + counts[i];
      var right = document.createElement("span");
      right.className = "row-amount";
      right.textContent = formatEuro(cents);
      var row = document.createElement("button");
      row.type = "button";
      row.className = "row-btn";
      row.setAttribute("aria-pressed", String(shownClass === i));
      if (shownClass >= 0 && shownClass !== i) row.className += " dimmed";
      row.addEventListener("click", showOnly.bind(null, shownClass === i ? -1 : i));
      row.appendChild(left);
      row.appendChild(mult);
      row.appendChild(right);
      li.appendChild(row);
      el.breakdown.appendChild(li);
    }
    if (shownClass >= 0) {
      var allItem = document.createElement("li");
      var all = document.createElement("button");
      all.type = "button";
      all.className = "row-btn show-all";
      all.textContent = t("showAll");
      all.addEventListener("click", showOnly.bind(null, -1));
      allItem.appendChild(all);
      el.breakdown.appendChild(allItem);
    }
    el.runtime.textContent = exampleMode
      ? ""
      : (lastBackend || "") +
        (lastInferMs ? " · " + Math.round(lastInferMs) + " ms" : "");
    setResultsVisible(true);
    if (exampleMode) el.runtime.hidden = true;
  }

  function canvasPoint(ev) {
    var rect = el.canvas.getBoundingClientRect();
    var x = ((ev.clientX - rect.left) * el.canvas.width) / rect.width;
    var y = ((ev.clientY - rect.top) * el.canvas.height) / rect.height;
    return { x: x, y: y };
  }

  function smallestBoxAt(x, y) {
    var best = -1;
    var bestArea = Infinity;
    var i, b, area;
    for (i = 0; i < boxes.length; i++) {
      b = boxes[i];
      if (!isShown(b)) continue;
      if (x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2) {
        area = (b.x2 - b.x1) * (b.y2 - b.y1);
        if (area < bestArea) {
          bestArea = area;
          best = i;
        }
      }
    }
    return best;
  }

  // One model load / inference at a time: ONNX sessions cannot be shared by overlapping runs.
  function runDetection() {
    var token = ++runToken;
    queue = queue.then(function () {
      return detectCurrent(token);
    });
    return queue;
  }

  async function detectCurrent(token) {
    if (token !== runToken || !currentBitmap) return;
    hidePicker();
    setError("");
    el.previewWrap.hidden = false;
    try {
      setStatus("statusLoadingModel", 0);
      await detector.ensureModel(selectedModelId(), function (ratio, phase) {
        if (token !== runToken) return;
        if (phase === "init") setStatus("statusInitializingModel");
        else setStatus("statusDownloadingModel", ratio);
      });
      if (token !== runToken) return;
      setStatus("statusDetecting");
      var result = await detector.detect(currentBitmap);
      if (token !== runToken) return;
      boxes = result.boxes;
      shownClass = -1;
      lastBackend = result.backend;
      lastInferMs = result.inferMs;
      setStatus("");
      draw();
      renderSummary();
    } catch (err) {
      if (token !== runToken) return;
      setStatus("");
      if (err && err.code) setError(err.code, err.params);
      else setError("errorDetectFailed");
    }
  }

  function boxesFromSaved(modelId) {
    var list = (exampleSaved && exampleSaved[modelId]) || [];
    var i, src, out = [];
    for (i = 0; i < list.length; i++) {
      src = list[i];
      out.push({
        x1: src.x1,
        y1: src.y1,
        x2: src.x2,
        y2: src.y2,
        classId: src.classId
      });
    }
    return out;
  }

  function applyExample() {
    boxes = boxesFromSaved(selectedModelId());
    shownClass = -1;
    lastBackend = "";
    lastInferMs = 0;
    hidePicker();
    draw();
    renderSummary();
  }

  async function useFile(file) {
    if (!file || !file.type || file.type.indexOf("image/") !== 0) {
      setError("errorPickImage");
      return;
    }
    var token = ++runToken;
    exampleMode = false;
    setError("");
    setStatus("statusReadingPhoto");
    hidePicker();
    try {
      var bitmap = await loadPhoto(file);
      if (token !== runToken) {
        bitmap.close();
        return;
      }
      if (currentBitmap) currentBitmap.close();
      currentBitmap = bitmap;
      boxes = [];
      shownClass = -1;
      document.body.classList.add("has-photo");
      el.previewWrap.hidden = false;
      draw();
      setResultsVisible(false);
      await runDetection();
    } catch (err) {
      if (token !== runToken) return;
      setStatus("");
      setError("errorReadPhoto");
    }
  }

  function bindFileInput(input) {
    input.addEventListener("click", function () {
      input.value = "";
    });
    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      if (file) useFile(file);
    });
  }

  bindFileInput(el.camera);
  bindFileInput(el.gallery);

  el.example.addEventListener("click", function () {
    var token = ++runToken;
    setError("");
    setStatus("statusReadingPhoto");
    hidePicker();
    Promise.all([
      fetch("examples/example.jpg").then(function (res) {
        if (!res.ok) throw new Error("example");
        return res.blob();
      }),
      fetch("examples/example.json").then(function (res) {
        if (!res.ok) throw new Error("example");
        return res.json();
      })
    ])
      .then(function (pair) {
        if (token !== runToken) return null;
        exampleSaved = pair[1];
        var file = new File([pair[0]], "example.jpg", { type: pair[0].type || "image/jpeg" });
        return loadPhoto(file);
      })
      .then(function (bitmap) {
        if (!bitmap || token !== runToken) {
          if (bitmap) bitmap.close();
          return;
        }
        if (currentBitmap) currentBitmap.close();
        currentBitmap = bitmap;
        exampleMode = true;
        document.body.classList.add("has-photo");
        el.previewWrap.hidden = false;
        setStatus("");
        applyExample();
      })
      .catch(function () {
        if (token !== runToken) return;
        setStatus("");
        setError("errorExample");
      });
  });

  document.querySelectorAll('input[name="model"]').forEach(function (radio) {
    radio.addEventListener("change", function () {
      if (exampleMode) applyExample();
      else if (currentBitmap) runDetection();
    });
  });

  el.dropzone.addEventListener("dragenter", function (ev) {
    ev.preventDefault();
    el.dropzone.classList.add("drag");
  });
  el.dropzone.addEventListener("dragover", function (ev) {
    ev.preventDefault();
    el.dropzone.classList.add("drag");
  });
  el.dropzone.addEventListener("dragleave", function () {
    el.dropzone.classList.remove("drag");
  });
  el.dropzone.addEventListener("drop", function (ev) {
    ev.preventDefault();
    el.dropzone.classList.remove("drag");
    var file = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
    if (file) useFile(file);
  });

  el.canvas.addEventListener("click", function (ev) {
    if (!boxes.length) return;
    var p = canvasPoint(ev);
    var hit = smallestBoxAt(p.x, p.y);
    if (hit < 0) {
      hidePicker();
      return;
    }
    showPicker(hit, ev.clientX, ev.clientY);
  });

  CLASSES.forEach(function (cls) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = cls.label;
    btn.addEventListener("click", function () {
      if (selectedIndex < 0 || !boxes[selectedIndex]) return;
      boxes[selectedIndex].classId = cls.id;
      hidePicker();
      draw();
      renderSummary();
    });
    el.pickerClasses.appendChild(btn);
  });

  el.pickerDelete.addEventListener("click", function () {
    if (selectedIndex < 0) return;
    boxes.splice(selectedIndex, 1);
    hidePicker();
    draw();
    renderSummary();
  });
  el.pickerCancel.addEventListener("click", hidePicker);
  el.pickerBackdrop.addEventListener("click", hidePicker);

  window.addEventListener("resize", function () {
    if (currentBitmap) draw();
  });

  window.addEventListener("languagechange", function () {
    if (statusState) setStatus(statusState.key, statusState.ratio);
    if (lastErrorKey) setError(lastErrorKey, lastErrorParams);
    if (!el.summary.hidden) renderSummary();
  });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
})();
