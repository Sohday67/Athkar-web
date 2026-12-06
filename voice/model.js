// Immutable v2 Full asset published by yazinsai/tilawa, models-v2 release.
export const release =
  "https://github.com/yazinsai/tilawa/releases/download/models-v2/tilawa-v2-full-c16-l128-int8-1.onnx";
const api =
  "https://api.github.com/repos/yazinsai/tilawa/releases/assets/813715962?download=1";
const publisher =
  "https://tilawa.dev/v2/models/tilawa-v2-full-c16-l128-int8/1/model.onnx";
const digest =
  "755f72bd74d7a1867823ad1a5849c04439454a0fbf571713a49168a01c157f8a";
const size = 67805289;

async function verified(response) {
  if (
    !response?.ok ||
    (response.headers.get("Content-Length") &&
      +response.headers.get("Content-Length") !== size)
  ) {
    throw new Error("Wrong model response");
  }
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== size) throw new Error("Incomplete model");
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  if (
    Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("") !== digest
  )
    throw new Error("Wrong model checksum");
  return bytes;
}

export async function fullModel() {
  const cache = await self.caches
    ?.open("tilawa-full-" + digest)
    .catch(() => null);
  const stored = await cache?.match(release);
  if (stored) {
    try {
      return await verified(stored);
    } catch {
      await cache.delete(release);
    }
  }
  // Some browsers block cross-origin GitHub release redirects. Tilawa serves
  // the identical immutable weights for its own browser SDK.
  for (const url of [api, publisher]) {
    try {
      const bytes = await verified(
        await fetch(url, {
          headers: { Accept: "application/octet-stream" },
          credentials: "omit",
        }),
      );
      await cache?.put(release, new Response(bytes)).catch(() => {});
      return bytes;
    } catch (error) {
      if (url === publisher) throw error;
    }
  }
}
