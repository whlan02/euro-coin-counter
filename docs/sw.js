var STATIC_CACHE = "euro-coin-counter-app-v1";

self.addEventListener("install", function (event) {
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys
          .filter(function (k) {
            return k.indexOf("euro-coin-counter-app-") === 0 && k !== STATIC_CACHE;
          })
          .map(function (k) {
            return caches.delete(k);
          })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function isAppShell(request, url) {
  if (request.mode === "navigate") return true;
  var path = url.pathname;
  return /\.(html|js|css)$/.test(path) || /\/docs\/?$/.test(path) || /\/euro-coin-counter\/?$/.test(path);
}

async function networkFirst(request) {
  try {
    var res = await fetch(request);
    if (res && res.ok) {
      var cache = await caches.open(STATIC_CACHE);
      cache.put(request, res.clone());
    }
    return res;
  } catch (err) {
    var cached = await caches.match(request);
    if (cached) return cached;
    throw err;
  }
}

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  var url = new URL(request.url);
  if (url.origin !== location.origin) return;
  if (!isAppShell(request, url)) return;
  event.respondWith(networkFirst(request));
});
