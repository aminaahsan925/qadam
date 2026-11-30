// Qadam service worker: receives posts shared from Instagram/LinkedIn/WhatsApp via
// the phone's share sheet and hands them to /check. Everything else goes to the network.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "POST" || url.pathname !== "/share-target") return;
  event.respondWith(
    (async () => {
      const form = await event.request.formData();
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
    })(),
  );
});
