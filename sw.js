// Bump the version when publishing a new reader. Segregate Pages projects on a shared origin.
const prefix = "athkar-web:" + self.registration.scope;
const cacheName = prefix + ":2";
const url = (path) => new URL(path, self.registration.scope).href;
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const files = await fetch(url("offline.json"), { cache: "reload" }).then(
        (r) => r.json(),
      );
      const cache = await caches.open(cacheName);
      await cache.addAll(
        files.shell.map((path) => new Request(url(path), { cache: "reload" })),
      );
      await self.skipWaiting();
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix + ":") && key !== cacheName)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});
async function local(request) {
  const cache = await caches.open(cacheName);
  const key = request.mode === "navigate" ? url("index.html") : request.url;
  let response = await cache.match(key);
  if (!response) {
    // Media elements request byte ranges. Cache whole local recordings so that
    // seeking and subsequent offline playback can use the same stored bytes.
    response = await fetch(key);
    if (!response.ok) return response;
    if (response.status === 200)
      await cache.put(key, response.clone()).catch(() => {});
  }
  const range = request.headers.get("Range");
  if (!range) return response;
  const parts = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!parts) return response;
  const blob = await response.blob();
  const start = parts[1]
    ? Number(parts[1])
    : Math.max(0, blob.size - Number(parts[2]));
  const end =
    parts[1] && parts[2]
      ? Math.min(Number(parts[2]), blob.size - 1)
      : blob.size - 1;
  if (start > end || start >= blob.size)
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": "bytes */" + blob.size },
    });
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: {
      "Accept-Ranges": "bytes",
      "Content-Range": "bytes " + start + "-" + end + "/" + blob.size,
      "Content-Type": blob.type,
      "Content-Length": String(end - start + 1),
    },
  });
}
self.addEventListener("fetch", (event) => {
  if (
    event.request.method === "GET" &&
    event.request.url.startsWith(self.registration.scope)
  )
    event.respondWith(local(event.request));
});
