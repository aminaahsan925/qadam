// Qadam service worker.
// 1. Share target: receives posts shared from Instagram/LinkedIn/WhatsApp via the phone's
//    share sheet and hands them to /check.
// 2. Offline reading: the feed, profile and opportunity pages a student has opened are kept,
//    so they still open on a weak or dropped connection. Pages are personal, so the cache is
//    cleared on sign-out (see src/lib/offline.ts). APIs are never cached.
const PAGES = "qadam-pages-v1";
const ASSETS = "qadam-assets-v1";
const OFFLINE_PATHS = /^\/(feed|profile|reminders|opportunity\/[\w-]+|rehearse\/[\w-]+)\/?$/;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith("qadam-") && k !== PAGES && k !== ASSETS && k !== "qadam-share") await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);

async function shareTarget(request) {
  const form = await request.formData();
  const text = ["title", "text", "url"].map((k) => form.get(k)).filter((v) => typeof v === "string" && v).join("\n");
  const file = form.get("media");
  const cache = await caches.open("qadam-share");
  await cache.put("/shared/text", new Response(text));
  if (file && typeof file !== "string" && file.size) {
    await cache.put("/shared/file", new Response(file, { headers: { "content-type": file.type || "image/jpeg" } }));
  } else {
    await cache.delete("/shared/file");
  }
  return Response.redirect("/check?shared=1", 303);
}

/** Network first; the saved copy only when the network fails. */
async function page(request, url) {
  const cache = await caches.open(PAGES);
  try {
    const res = await fetch(request);
    if (res.ok && !res.redirected && OFFLINE_PATHS.test(url.pathname)) await cache.put(url.pathname, res.clone());
    return res;
  } catch {
    const saved = await cache.match(url.pathname);
    if (saved) return saved;
    return new Response(
      '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline · Qadam</title>' +
        '<body style="font-family:system-ui;padding:32px;max-width:520px;margin:auto"><h1>You\'re offline</h1>' +
        "<p>This page wasn't saved yet. Pages you've opened before (your feed, profile and opportunities) work offline. Reconnect to load this one.</p>" +
        '<p><a href="/feed">Open your saved feed</a></p></body>',
      { status: 503, headers: { "content-type": "text/html; charset=utf-8" } },
    );
  }
}

/** Build assets have content hashes in their names, so a cached copy is always right. */
async function asset(request) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) await cache.put(request, res.clone());
  return res;
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (event.request.method === "POST" && url.pathname === "/share-target") return event.respondWith(shareTarget(event.request));
  if (event.request.method !== "GET") return;
  if (url.pathname.startsWith("/_next/static/")) return event.respondWith(asset(event.request));
  if (event.request.mode === "navigate") return event.respondWith(page(event.request, url));
});
