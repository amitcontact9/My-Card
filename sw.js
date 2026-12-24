// My card book: offline helper. Keeps the app working with no signal, and shows card photos kept on the phone.
const SHELL = "cardbook-shell-v1", LIBS = "cardbook-libs-v1";
const FILES = ["./", "index.html", "styles.css", "lib.js", "scan.js", "reader.js", "app.js", "manifest.webmanifest", "icon-180.png", "icon-512.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => ![SHELL, LIBS].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
function photo(id) {
  return new Promise(res => {
    const r = indexedDB.open("cardbook", 2);
    r.onupgradeneeded = () => { const d = r.result; for (const s of ["kv", "docs", "photos"]) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); };
    r.onerror = () => res(null);
    r.onsuccess = () => { try { const q = r.result.transaction("photos").objectStore("photos").get(id); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); } catch { res(null); } };
  });
}
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" && e.request.method !== "HEAD") return;
  const m = u.pathname.match(/\/_blob\/(p_[a-z0-9]+)$/);
  if (m) { e.respondWith(photo(m[1]).then(b => b ? new Response(b, { headers: { "Content-Type": b.type || "image/jpeg", "Cache-Control": "no-store" } }) : new Response("", { status: 404 }))); return; }
  // the app's own files: show the saved copy at once, and fetch a fresh one for next time
  if (u.origin === location.origin) {
    e.respondWith(caches.open(SHELL).then(async c => {
      const hit = await c.match(e.request, { ignoreSearch: true });
      const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  // QR, Excel and card-reader files from the CDNs: keep them, so they work offline after the first use
  if (/(^|\.)(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net)$/.test(u.hostname)) {
    e.respondWith(caches.open(LIBS).then(async c => { const hit = await c.match(e.request); if (hit) return hit; const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r; }));
  }
});
