const CACHE_NAME = "dayflow-cache-v58";
const SCOPE_URL = new URL(self.registration.scope);

const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/style.css",
  "./js/app.js",
  "./js/router.js",
  "./js/store.js",
  "./js/utils.js",
  "./js/version.js",
  "./js/goals.js",
  "./js/notebooks.js",
  "./js/richtext.js",
  "./js/components/notePage.js",
  "./js/unfinished.js",
  "./js/session.js",
  "./js/textfield.js",
  "./js/nav.js",
  "./js/haptics.js",
  "./js/components/unfinishedSheet.js",
  "./js/components/noteCards.js",
  "./js/components/noteSheet.js",
  "./js/timeblocks.js",
  "./js/modal.js",
  "./js/forms.js",
  "./js/components/sheet.js",
  "./js/components/dayNav.js",
  "./js/components/swipe.js",
  "./js/components/toast.js",
  "./js/components/actionMenu.js",
  "./js/components/overview.js",
  "./js/components/popover.js",
  "./js/components/blockSheet.js",
  "./js/components/goalSheet.js",
  "./js/components/colorPicker.js",
  "./js/screens/today.js",
  "./js/screens/calendar.js",
  "./js/screens/diary.js",
  "./js/screens/goals.js",
  "./js/screens/more.js",
  "./js/screens/timeBlocks.js",
  "./js/screens/palette.js",
  "./js/screens/backup.js",
  "./js/drive.js",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./img/bg.jpg",
  "./icons/shortcut-task.png",
  "./icons/shortcut-task-round.png",
  "./icons/shortcut-event.png",
  "./icons/shortcut-event-round.png",
  "./icons/shortcut-deadline.png",
  "./icons/shortcut-deadline-round.png",
  "./icons/shortcut-note.png",
  "./icons/shortcut-note-round.png",
].map((p) => new URL(p, SCOPE_URL).toString());

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Cache-first for the app page and its files; a new version installs in the background and is used from the next open.
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  // Never touch other sites (Google sign-in script, Drive downloads): they must always go straight to the network.
  if (new URL(req.url).origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    // The saved page is shown at once (no waiting on the network). New versions arrive through the service worker update itself.
    event.respondWith(
      caches.match(req, { ignoreSearch: true })
        .then((res) => res || caches.match(new URL("./index.html", SCOPE_URL).toString()))
        .then((res) => res || fetch(req))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          return res;
        })
        .catch(() => cached);
    })
  );
});
