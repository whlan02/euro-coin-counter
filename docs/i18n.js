(function (global) {
  "use strict";

  var STORAGE_KEY = "euro-coin-lang";

  var dict = {
    en: {
      pageTitle: "Euro Coin Counter",
      totalLabel: "Total",
      privacy: "Run locally, nothing uploaded",
      btnCamera: "Take photo",
      btnGallery: "Choose from gallery",
      btnExample: "Example",
      errorExample: "Could not load the example photo",
      modelAria: "Model",
      modelFast: "Fast",
      modelAccurate: "Accurate",
      tips: "Spread coins flat without overlap; shoot from directly above",
      dropHint: "Or drag a photo here",
      pickerTitle: "Change denomination",
      pickerDelete: "Delete",
      pickerCancel: "Cancel",
      langSelect: "Language",
      themeToDark: "Switch to dark mode",
      themeToLight: "Switch to light mode",
      tapToCorrect: "Tap a box to correct it. Tap a denomination below to show only those coins.",
      showAll: "Show all",
      modelFastSize: "about 10 MB",
      modelAccurateSize: "about 38 MB",
      statusLoadingModel: "Loading model…",
      statusInitializingModel: "Initializing model…",
      statusDownloadingModel: "Downloading model…",
      statusDetecting: "Detecting…",
      statusReadingPhoto: "Reading photo…",
      errorPickImage: "Please choose an image file",
      errorReadPhoto: "Could not read the photo (check orientation and format)",
      errorDetectFailed: "Detection failed",
      errorModelDownload: "Could not download model (HTTP {status})",
      errorOrtNotLoaded: "ONNX Runtime failed to load",
      errorUnknownModel: "Unknown model",
      errorModelNotLoaded: "Model is not loaded yet",
      errorModelOutput: "Model output is missing output0"
    },
    zh: {
      pageTitle: "欧元硬币计数",
      totalLabel: "合计",
      privacy: "本地计算，照片不会上传",
      btnCamera: "拍照",
      btnGallery: "从相册选择",
      btnExample: "看示例",
      errorExample: "示例照片加载失败",
      modelAria: "模型",
      modelFast: "快速",
      modelAccurate: "更准",
      tips: "硬币摊开别重叠，从正上方拍",
      dropHint: "也可把照片拖到这里",
      pickerTitle: "更改面额",
      pickerDelete: "删除",
      pickerCancel: "取消",
      langSelect: "语言",
      themeToDark: "切换到深色模式",
      themeToLight: "切换到浅色模式",
      tapToCorrect: "点框可改面额；点下面某个面额，图上只显示这一种",
      showAll: "显示全部",
      modelFastSize: "约 10 MB",
      modelAccurateSize: "约 38 MB",
      statusLoadingModel: "正在加载模型…",
      statusInitializingModel: "正在初始化模型…",
      statusDownloadingModel: "正在下载模型…",
      statusDetecting: "正在识别…",
      statusReadingPhoto: "正在读取照片…",
      errorPickImage: "请选择图片文件",
      errorReadPhoto: "无法读取照片（请检查方向与格式）",
      errorDetectFailed: "识别失败",
      errorModelDownload: "无法下载模型（HTTP {status}）",
      errorOrtNotLoaded: "ONNX Runtime 未能加载",
      errorUnknownModel: "未知模型",
      errorModelNotLoaded: "模型尚未加载",
      errorModelOutput: "模型输出缺少 output0"
    }
  };

  var currentLang = "en";

  function detectLang() {
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      if (saved && dict[saved]) return saved;
    } catch (e) {
      /* private mode / blocked storage */
    }
    var list = navigator.languages;
    if (!list || !list.length) {
      var one = navigator.language || "en";
      list = [one];
    }
    var i;
    for (i = 0; i < list.length; i++) {
      if (/^zh/i.test(list[i])) return "zh";
    }
    return "en";
  }

  function htmlLang(code) {
    return code === "zh" ? "zh-CN" : "en";
  }

  function t(key, params) {
    var table = dict[currentLang] || dict.en;
    var str = table[key];
    if (str === undefined) str = dict.en[key];
    if (str === undefined) str = key;
    if (params) {
      Object.keys(params).forEach(function (k) {
        str = str.replace(new RegExp("\\{" + k + "\\}", "g"), String(params[k]));
      });
    }
    return str;
  }

  function coinCountLabel(n) {
    var count = n | 0;
    if (currentLang === "zh") return count + " 枚";
    return count === 1 ? "1 coin" : count + " coins";
  }

  function applyI18n() {
    var nodes = document.querySelectorAll("[data-i18n]");
    var i;
    for (i = 0; i < nodes.length; i++) {
      nodes[i].textContent = t(nodes[i].getAttribute("data-i18n"));
    }
    nodes = document.querySelectorAll("[data-i18n-aria-label]");
    for (i = 0; i < nodes.length; i++) {
      nodes[i].setAttribute("aria-label", t(nodes[i].getAttribute("data-i18n-aria-label")));
    }
    nodes = document.querySelectorAll("[data-i18n-title]");
    for (i = 0; i < nodes.length; i++) {
      nodes[i].setAttribute("title", t(nodes[i].getAttribute("data-i18n-title")));
    }
    document.title = t("pageTitle");
    document.documentElement.lang = htmlLang(currentLang);
  }

  function setLang(lang) {
    if (!dict[lang] || lang === currentLang) return;
    currentLang = lang;
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch (e) {
      /* ignore */
    }
    var sel = document.getElementById("lang-select");
    if (sel) sel.value = lang;
    applyI18n();
    global.dispatchEvent(new CustomEvent("languagechange", { detail: { lang: lang } }));
  }

  function init() {
    currentLang = detectLang();
    var sel = document.getElementById("lang-select");
    if (sel) {
      sel.value = currentLang;
      sel.addEventListener("change", function () {
        setLang(sel.value);
      });
    }
    applyI18n();
  }

  global.EuroCoinI18n = {
    t: t,
    coinCountLabel: coinCountLabel,
    getLang: function () {
      return currentLang;
    },
    setLang: setLang,
    applyI18n: applyI18n,
    init: init
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(window);