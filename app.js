// My card book: page logic. Helpers live in lib.js (BC).
{
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeHref = u => /^https:\/\//i.test(String(u || "")) ? esc(u) : "#";

// ---------- icons ----------
const P = {
  cards: '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="11" r="2.2"/><path d="M6 16c.8-1.6 1.9-2.3 3-2.3s2.2.7 3 2.3M14 10h4M14 13.5h3"/>',
  qr: '<rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.2"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1.2"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1.2"/><path d="M14 14h2.5v2.5H14zM18 18h2.5v2.5H18zM14 19h1.5M19.5 14v1.8"/>',
  scan: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M7 12h10"/>',
  more: '<circle cx="12" cy="12" r="8.5"/><circle cx="8.2" cy="12" r=".6"/><circle cx="12" cy="12" r=".6"/><circle cx="15.8" cy="12" r=".6"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',
  chat: '<path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12z"/>',
  send: '<path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  in: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 10v7M8 7v.01M12 17v-4a2.5 2.5 0 0 1 5 0v4M12 10v7"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  phone: '<path d="M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/>',
  check: '<path d="M5 12.5 10 17 19 7"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  mic: '<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3"/>'
};
const svg = (k, cls) => '<svg viewBox="0 0 24 24" aria-hidden="true"' + (cls ? ' class="' + cls + '"' : "") + ">" + P[k] + "</svg>";
document.querySelectorAll(".ic-cards").forEach(e => e.innerHTML = svg("cards"));
document.querySelectorAll(".ic-qr").forEach(e => e.innerHTML = svg("qr"));
document.querySelectorAll(".ic-scan").forEach(e => e.innerHTML = svg("scan"));
document.querySelectorAll(".ic-more").forEach(e => e.innerHTML = svg("more"));
document.querySelector("#tripOpen .ic").innerHTML = svg("cards");
$("quickQr").innerHTML = '<span class="ic" style="color:var(--blue)">' + svg("qr") + "</span>";
$("micBtn").innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z"/><path d="M5 11a7 7 0 0 0 14 0h-2a5 5 0 0 1-10 0zM11 18h2v3h-2z"/></svg>';

// ---------- local prefs (this device only) ----------
const LS = {
  get(k, d) { try { const v = localStorage.getItem("cardbook." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("cardbook." + k, JSON.stringify(v)); } catch {} }
};

// ---------- state ----------
let contacts = [], myCards = [], settings = {}, loaded = false;
let DB = null, BASE = null, mode = "connecting";
let SAMPLE = null, AI_IMG = false, AI_WEB = false, ASSETS = null, DL = null, DICT = null;
// Opened outside Claude (for example from GitHub Pages): cards are read on the phone, everything is kept on the phone.
const STANDALONE = !window.claude;
const PHONE_READ = STANDALONE;
const canRead = () => !!(SAMPLE && AI_IMG) || PHONE_READ;
if (STANDALONE) document.documentElement.classList.add("standalone");
const PAGE = 80;
let shown = PAGE, by = LS.get("by", "recent");
let filter = "all", openId = null, curCard = LS.get("curCard", "");
const writes = {};

function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2600);
}

// ---------- storage ----------
let localDocs = null, LOCAL_IDB = false;
function localAll() { return localDocs ? Object.fromEntries(localDocs) : LS.get("docs", {}); }
let chunks = {}, chunkData = {};
function applyDocs(entries) {
  const c = [], m = []; let s = {};
  chunks = {}; chunkData = {};
  for (const [id, v] of entries) if (id.startsWith("b_")) chunkData[id] = v;
  for (const [id, v] of entries) {
    if (id.startsWith("c_")) c.push(Object.assign({}, v, { id }));
    else if (id.startsWith("b_")) { chunks[id] = (v.items || []).map(x => x.id); for (const x of v.items || []) if (x && x.id) c.push(Object.assign({}, x, { _chunk: id })); }
    else if (id.startsWith("card_")) m.push(Object.assign({}, v, { id }));
    else if (id === "settings") s = Object.assign({}, v);
  }
  const seen = new Map();
  for (const x of c) { const o = seen.get(x.id); if (!o || (o._chunk && !x._chunk)) seen.set(x.id, x); }
  if (m.length) LS.set("cardsCache", m); else if (entries.length) LS.set("cardsCache", []);
  contacts = [...seen.values()].map(BC.normalize); myCards = m.sort((a, b) => (a.created || 0) - (b.created || 0)); settings = s;
  loaded = true;
  if (s.lockHash && !LS.get("lockHash", "")) { LS.set("lockHash", s.lockHash); LS.set("lockSalt", s.lockSalt); if (!unlocked) showLock(); }
  if (s.sky && s.sky !== LS.get("sky", "")) { LS.set("sky", s.sky); applySky(); }
  if (s.look && s.look !== LS.get("look", "auto")) { LS.set("look", s.look); applyLook(); }
  renderAll();
}
async function useLocal(reason) {
  if (mode === "db") return;
  mode = "local";
  $("storeNote").textContent = reason || "";
  let entries = null;
  try { entries = await IDB.all("docs"); } catch {}
  if (entries) {
    LOCAL_IDB = true;
    const old = LS.get("docs", null);
    if (old && typeof old === "object" && Object.keys(old).length) {
      try { for (const [k, v] of Object.entries(old)) await IDB.put("docs", k, v); localStorage.removeItem("cardbook.docs"); entries = await IDB.all("docs"); } catch {}
    }
    localDocs = new Map(entries);
    if (!ASSETS && STANDALONE) ASSETS = LOCAL_ASSETS;
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch {}
  } else localDocs = new Map(Object.entries(LS.get("docs", {})));
  applyDocs([...localDocs.entries()]);
}
// ---------- phone copy and outbox ----------
// A copy of your book is kept on this phone, so it opens at once and works with no signal.
// Changes made with no signal wait in an outbox here and upload by themselves when the connection is back.
const IDB = {
  p: null,
  open() {
    if (this.p) return this.p;
    this.p = new Promise(res => {
      try {
        const r = indexedDB.open("cardbook", 2);
        r.onupgradeneeded = () => { const d = r.result; for (const s of ["kv", "docs", "photos"]) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); };
        r.onsuccess = () => res(r.result); r.onerror = () => res(null); r.onblocked = () => res(null);
      } catch { res(null); }
    });
    return this.p;
  },
  async get(k) { const db = await this.open(); if (!db) return undefined; return new Promise(res => { try { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); } catch { res(undefined); } }); },
  async set(k, v) { const db = await this.open(); if (!db) return false; return new Promise(res => { try { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = () => res(true); t.onerror = t.onabort = () => res(false); } catch { res(false); } }); },
  // the phone-only app keeps each document and photo here; a failed write rejects, so nothing is lost quietly
  async put(store, k, v) { const db = await this.open(); if (!db) throw { code: "no_store" }; return new Promise((res, rej) => { try { const t = db.transaction(store, "readwrite"); t.objectStore(store).put(v, k); t.oncomplete = () => res(true); t.onerror = t.onabort = () => rej({ code: /quota/i.test(String(t.error && t.error.name)) ? "quota_exceeded" : "write_failed" }); } catch (e) { rej({ code: "write_failed" }); } }); },
  async del(store, k) { const db = await this.open(); if (!db) return; return new Promise(res => { try { const t = db.transaction(store, "readwrite"); t.objectStore(store).delete(k); t.oncomplete = t.onerror = t.onabort = () => res(); } catch { res(); } }); },
  async all(store) { const db = await this.open(); if (!db) return null; return new Promise(res => { try { const s = db.transaction(store).objectStore(store); const ks = s.getAllKeys(), vs = s.getAll(); let n = 0; const done = () => { if (++n === 2) res(ks.result.map((k, i) => [k, vs.result[i]])); }; ks.onsuccess = vs.onsuccess = done; ks.onerror = vs.onerror = () => res(null); } catch { res(null); } }); },
  async getFrom(store, k) { const db = await this.open(); if (!db) return undefined; return new Promise(res => { try { const q = db.transaction(store).objectStore(store).get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); } catch { res(undefined); } }); }
};
// photos in the phone-only app: kept on the phone, shown through the app's offline helper (sw.js)
const BLOB = STANDALONE ? "_blob/" : "/_blob/";
const LOCAL_ASSETS = {
  async upload(blob) { const id = "p_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); await IDB.put("photos", id, blob); return { id, url: BLOB + id }; },
  async delete(id) { await IDB.del("photos", id); return { deleted: true }; }
};
let outbox = [], outboxReady = null, flushing = false, offline = false, lastSnap = new Map(), skippedOlder = 0;
function loadOutbox() {
  if (!outboxReady) outboxReady = IDB.get("outbox").then(v => { if (Array.isArray(v)) outbox = v; else { const l = LS.get("outbox", []); if (Array.isArray(l)) outbox = l; } });
  return outboxReady;
}
async function keepOutbox() {
  const ok = await IDB.set("outbox", outbox);
  if (!ok) LS.set("outbox", outbox.filter(x => JSON.stringify(x).length < 200000));
  showSync();
}
function queue(op, id, body) {
  outbox = outbox.filter(x => x.id !== id); // the newest change to a document is the one that counts
  outbox.push({ op, id, body: body ? JSON.parse(JSON.stringify(body)) : null, at: Date.now() });
  return keepOutbox();
}
function showSync() {
  const n = outbox.filter(x => !/^b_/.test(x.id)).length || outbox.length, el = $("syncNote"); if (!el) return;
  el.hidden = !n && !offline && !skippedOlder;
  el.textContent = n ? (n === 1 ? "1 change is" : n + " changes are") + " saved on this phone and will upload when the connection is back."
    : skippedOlder ? skippedOlder + (skippedOlder === 1 ? " change was" : " changes were") + " newer on another device, so that version was kept."
    : offline ? "No connection. You're seeing the copy on this phone." : "";
}
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej({ code: "timeout" }), ms))]);
async function sendOne(x) {
  const ref = DB.collection(BASE).doc(x.id);
  if (x.op === "del") return withTimeout(ref.delete(), 15000);
  return withTimeout(ref.set(x.body), 15000);
}
async function flush() {
  if (flushing || mode !== "db") return;
  await loadOutbox();
  if (!outbox.length) { offline = false; showSync(); return; }
  flushing = true;
  try {
    for (const x of outbox.slice()) {
      const remote = lastSnap.get(x.id);
      // another device saved this item after the change waiting here: keep theirs
      if (x.op === "set" && remote && (remote.updated || 0) > ((x.body && x.body.updated) || x.at)) { skippedOlder++; outbox = outbox.filter(y => y !== x); continue; }
      try { await sendOne(x); outbox = outbox.filter(y => y !== x); offline = false; }
      catch (e) { if (e && e.code === "quota_exceeded") { outbox = outbox.filter(y => y !== x); toast("Storage is full, so a change couldn't be saved."); continue; } offline = true; break; }
    }
  } finally { flushing = false; await keepOutbox(); }
}
addEventListener("online", () => { offline = false; flush(); });
addEventListener("offline", () => { offline = true; showSync(); });
setInterval(() => { if (outbox.length) flush(); }, 30000);

let cacheTimer = 0;
function keepPhoneCopy(entries, uid) {
  clearTimeout(cacheTimer);
  cacheTimer = setTimeout(() => { IDB.set("copy", { uid, at: Date.now(), entries }); }, 2500);
}
function overlayOutbox(entries) {
  if (!outbox.length) return entries;
  const m = new Map(entries);
  for (const x of outbox) { if (x.op === "del") m.delete(x.id); else m.set(x.id, x.body); }
  // a contact moved out of a pack shows once
  return [...m.entries()];
}

async function putDoc(id, body) {
  if (mode === "local") {
    const copy = JSON.parse(JSON.stringify(body));
    if (LOCAL_IDB) { await IDB.put("docs", id, copy); localDocs.set(id, copy); return; }
    const all = localAll(); all[id] = copy;
    try { localStorage.setItem("cardbook.docs", JSON.stringify(all)); } catch (e) { throw { code: "quota_exceeded" }; }
    localDocs.set(id, copy);
    return;
  }
  await loadOutbox();
  const x = { op: "set", id, body: JSON.parse(JSON.stringify(body)) };
  if (mode !== "db") { await queue("set", id, body); return; }
  const prev = writes[id] || Promise.resolve();
  const p = prev.catch(() => {}).then(() => sendOne(x));
  writes[id] = p;
  try { await p; outbox = outbox.filter(y => y.id !== id); if (offline) { offline = false; showSync(); } }
  catch (e) { if (e && e.code === "quota_exceeded") throw e; offline = true; await queue("set", id, body); }
}
async function delDoc(id) {
  if (mode === "local") {
    if (LOCAL_IDB) { await IDB.del("docs", id); localDocs.delete(id); return; }
    const all = localAll(); delete all[id]; try { localStorage.setItem("cardbook.docs", JSON.stringify(all)); } catch {} localDocs && localDocs.delete(id); return;
  }
  await loadOutbox();
  if (mode !== "db") { await queue("del", id); return; }
  try { await sendOne({ op: "del", id }); outbox = outbox.filter(y => y.id !== id); }
  catch (e) { offline = true; await queue("del", id); }
}
async function dropFromChunk(chunkId, contactId) {
  const v = chunkData[chunkId]; if (!v) return;
  const items = (v.items || []).filter(x => x.id !== contactId);
  chunkData[chunkId] = { items };
  if (items.length) await putDoc(chunkId, { items }); else await delDoc(chunkId);
}
function upsertLocal(doc) { // show a change at once, before the store echoes it back
  if (mode === "local") return;
  const id = doc.id;
  if (id.startsWith("c_")) { const i = contacts.findIndex(x => x.id === id); if (i >= 0) contacts[i] = doc; else contacts.push(doc); }
  else if (id.startsWith("card_")) { const i = myCards.findIndex(x => x.id === id); if (i >= 0) myCards[i] = doc; else myCards.push(doc); }
  else if (id === "settings") settings = Object.assign({}, doc);
  renderAll();
}
function dropLocal(id) { if (mode === "local") return; contacts = contacts.filter(x => x.id !== id); myCards = myCards.filter(x => x.id !== id); renderAll(); }
async function save(doc) {
  const fromChunk = doc._chunk;
  doc = Object.assign({}, doc, { updated: Date.now() }); delete doc._chunk;
  const id = doc.id; const body = Object.assign({}, doc); delete body.id;
  if (mode !== "local") upsertLocal(doc); // shows at once; uploads now, or later if there's no signal
  try {
    await putDoc(id, body);
    if (fromChunk) await dropFromChunk(fromChunk, id);
  } catch (e) {
    toast(e && e.code === "quota_exceeded" ? "Storage is full. Delete some cards first, or make a backup and remove old ones." : "Couldn't save. Check your connection.");
    if (mode !== "local") applyDocs(overlayOutbox([...lastSnap.entries()]));
    throw e;
  }
  if (mode === "local") applyDocs(Object.entries(localAll()));
  else if (outbox.some(x => x.id === id)) toast("Saved on this phone. It will upload when the connection is back.");
}
async function remove(id) {
  const c = contacts.find(x => x.id === id);
  if (c && c._chunk) await dropFromChunk(c._chunk, id); else await delDoc(id);
  if (mode === "local") applyDocs(Object.entries(localAll())); else dropLocal(id);
}

let fromServer = false, copyShown = false;
// the phone-only app installs its offline helper (works offline, shows photos kept on the phone)
function registerHelper() {
  if (!STANDALONE || !("serviceWorker" in navigator) || !/^https?:$/.test(location.protocol)) return;
  navigator.serviceWorker.register("sw.js").then(r => { if (!navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener("controllerchange", () => renderAll(), { once: true }); }).catch(() => {});
}
function connect() {
  if (!window.claude || !claude.use) { useLocal(STANDALONE ? "" : "Saved on this device only."); registerHelper(); renderScanNote(); return; }
  const timer = setTimeout(() => { if (!fromServer) $("storeNote").textContent = copyShown ? "Can't reach your Claude storage yet, so this is the copy on your phone. Changes you make will upload later." : "Your cards can't be reached yet. They'll appear when the connection comes back."; }, 10000);
  loadOutbox();
  Promise.all([claude.use("db"), claude.use("user")]).then(async ([db, u]) => {
    if (!db) { clearTimeout(timer); useLocal("Saved in this browser only, because your Claude storage isn't available here."); return; }
    const uid = u && await u.id().catch(() => null);
    if (!uid) { clearTimeout(timer); useLocal("Saved in this browser only. Sign in to Claude to keep cards in your account."); return; }
    DB = db; BASE = "data/users/" + uid; mode = "db";
    // show the copy on this phone at once, while the account loads
    IDB.get("copy").then(async copy => {
      await loadOutbox();
      if (fromServer || !copy || copy.uid !== uid || !Array.isArray(copy.entries)) return;
      copyShown = true; lastSnap = new Map(copy.entries);
      applyDocs(overlayOutbox(copy.entries));
    });
    db.collection(BASE).onSnapshot(async snap => {
      const entries = snap.docs.map(d => [d.id, d.data()]);
      await loadOutbox();
      if (!snap.metadata.fromCache) {
        fromServer = true; clearTimeout(timer); $("storeNote").textContent = "";
        lastSnap = new Map(entries); keepPhoneCopy(entries, uid);
        if (outbox.length) setTimeout(flush, 300);
      } else if (copyShown && !entries.length) return; // an empty cache answer says nothing about what's stored
      applyDocs(overlayOutbox(entries));
    }, err => { clearTimeout(timer); offline = true; showSync(); $("storeNote").textContent = copyShown ? "Your cards couldn't load just now, so this is the copy on your phone." : "Your cards couldn't load just now. Reopen the app to try again."; });
  }).catch(() => { clearTimeout(timer); useLocal("Saved in this browser only."); });

  claude.use("sample").then(async s => {
    SAMPLE = s;
    if (s) { const l = await s.limits().catch(() => null); AI_IMG = !!(l && l.images); AI_WEB = !!(l && l.webSearch); }
    renderScanNote();
  });
  claude.use("assets").then(a => { ASSETS = a; });
  claude.use("downloads").then(d => { DL = d; });
  claude.use("dictation").then(d => { DICT = d; setupMic(); });
}

// ---------- appearance: auto, light, dark ----------
const LOOKS = [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]];
function applyLook() {
  const v = LS.get("look", "auto");
  if (v === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = v;
  const m = document.querySelector('meta[name="theme-color"]');
  const dark = v === "dark" || (v === "auto" && !!window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);
  if (m) m.setAttribute("content", dark ? "#05070d" : "#eef3fb");
  const el = $("lookSeg"); if (el) el.innerHTML = LOOKS.map(([k, n]) => '<button type="button" data-look="' + k + '" aria-pressed="' + (k === v) + '">' + n + "</button>").join("");
}
$("lookSeg").addEventListener("click", e => {
  const b = e.target.closest("[data-look]"); if (!b) return;
  LS.set("look", b.dataset.look); applyLook();
  if (mode === "db" || mode === "local") save(Object.assign({}, settings, { id: "settings", look: b.dataset.look })).catch(() => {});
});
try { if (window.matchMedia) matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyLook); } catch {}
applyLook();

// ---------- background themes ----------
const SKIES = [["aurora", "Aurora", "#2f7bff,#9b5cff"], ["sunset", "Sunset", "#ff7a3d,#ff3d8b"], ["ocean", "Ocean", "#0091ff,#00c2c7"], ["forest", "Forest", "#18b56b,#2a7bff"], ["midnight", "Night", "#4a3aff,#c23cff"]];
function applySky() {
  const s = LS.get("sky", "aurora");
  document.body.dataset.sky = s;
  $("skyPick").innerHTML = SKIES.map(([k, n, g]) => '<button type="button" data-sky="' + k + '" aria-pressed="' + (k === s) + '" style="background:linear-gradient(135deg,' + g + ')">' + n + "</button>").join("");
}
$("skyPick").addEventListener("click", e => {
  const b = e.target.closest("[data-sky]"); if (!b) return;
  LS.set("sky", b.dataset.sky); applySky();
  if (mode === "db" || mode === "local") save(Object.assign({}, settings, { id: "settings", sky: b.dataset.sky })).catch(() => {});
});

// ---------- routing ----------
const VIEWS = ["cards", "scan", "mycard", "more"];
let qrOpened = false;
function openMyQr() {
  const m = current(); if (!m) { location.hash = "#mycard"; return; }
  showQr(BC.toVCard(meAsContact(m), { forQr: true }), m.name + (m.company ? " · " + m.company : ""));
}
function route() {
  if (location.hash === "#myqr") { if (current()) { qrOpened = true; openMyQr(); } }
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : location.hash === "#myqr" ? "mycard" : "cards";
  VIEWS.forEach(k => { $("v-" + k).hidden = k !== v; });
  document.querySelectorAll(".tabbar a").forEach(a => a.toggleAttribute("aria-current", a.dataset.v === v) || (a.dataset.v === v && a.setAttribute("aria-current", "page")));
  document.querySelectorAll(".tabbar a").forEach(a => { if (a.dataset.v === v) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  window.scrollTo(0, 0);
}
addEventListener("hashchange", route);

// ---------- contact list ----------
const initials = s => (String(s || "?").trim().split(/\s+/).map(w => w[0]).slice(0, 2).join("") || "?").toUpperCase();
const dateMemo = new Map();
const fmtDate = iso => { if (!iso) return ""; let v = dateMemo.get(iso); if (v != null) return v; const [y, m, d] = iso.split("-").map(Number); v = new Date(y, m - 1, d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: y === new Date().getFullYear() ? undefined : "numeric" }); if (dateMemo.size < 5000) dateMemo.set(iso, v); return v; };
const daysSince = iso => { if (!iso) return 0; const [y, m, d] = iso.split("-").map(Number); return Math.floor((Date.now() - new Date(y, m - 1, d)) / 864e5); };
const nudgeDays = () => settings.nudgeDays || LS.get("nudgeDays", 60);
const due = c => c.followUp && c.followUp <= BC.today();
const RHYTHM = { 1: 182, 2: 122, 3: 91, 4: 61, 5: 30 };
const RHYTHM_TXT = { 1: "every 6 months", 2: "every 4 months", 3: "every 3 months", 4: "every 2 months", 5: "every month" };
const every = c => RHYTHM[c.stars] || nudgeDays();
const stale = c => { const d = c.lastTouch || c.metAt; if (!d) return !!c.stars; return daysSince(d) >= every(c); };
const starTxt = n => "★".repeat(n || 0);

function avatar(c) {
  return '<div class="av">' + (c.front ? '<img src="' + BLOB + esc(c.front) + '" alt="" loading="lazy">' : esc(initials(c.name || c.company))) + "</div>";
}
function rowHtml(c, extra) {
  const sub = [c.title, c.company].filter(Boolean).join(" · ") || (c.emails || [])[0] || "";
  let badge = "";
  const up = c.dates && c.dates.length ? BC.upcomingDates(c, 14)[0] : null;
  if (up) badge = '<span class="badge" style="background:color-mix(in srgb,#ff375f 18%,transparent)">' + esc(up.label) + (up.days === 0 ? " today" : up.days === 1 ? " tomorrow" : " in " + up.days + "d") + "</span>";
  else if (c.review) badge = '<span class="badge blue">Check</span>';
  else if (due(c)) badge = '<span class="badge">Follow up</span>';
  else if (extra === "stale") badge = '<span class="badge">' + ((c.lastTouch || c.metAt) ? daysSince(c.lastTouch || c.metAt) + " days" : "Due") + "</span>";
  return '<button class="row" data-open="' + esc(c.id) + '">' + avatar(c) + '<div class="rowtxt"><strong>' + esc(c.name || c.company || "No name") + (c.stars ? ' <span class="stars">' + starTxt(c.stars) + "</span>" : "") + "</strong><span>" + esc(sub) + "</span><span>" +
    esc([c.event, fmtDate(c.metAt)].filter(Boolean).join(" · ")) + "</span></div>" + badge + "</button>";
}
const keyCache = new Map();
function searchKey(c) {
  const k = c.id + ":" + (c.updated || 0);
  let v = keyCache.get(c.id);
  if (v && v.k === k) return v;
  const text = [c.name, c.nameNative, c.title, c.titleNative, c.company, c.companyNative, c.event, c.place, c.city, c.country, BC.countryOf(c), c.products, c.address,
    c.notes, c.introducedBy, c.lang, (c.tags || []).join(" "), (c.emails || []).join(" "), c.website].join(" ").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  const nums = (c.phones || []).map(p => String(p.number).replace(/\D/g, "")).join(" ");
  v = { k, text, nums, extra: [c.original, c.translation].join(" ").toLowerCase() };
  keyCache.set(c.id, v);
  return v;
}
function matcher(q) {
  q = q.trim().toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  if (!q) return () => true;
  const words = q.split(/\s+/).filter(Boolean);
  const digits = q.replace(/[\s()+-]/g, "");
  const isPhone = /^\d{3,}$/.test(digits);
  const tail = digits.replace(/^0+/, "").replace(/^91(?=\d{10}$)/, "");
  return c => {
    const k = searchKey(c);
    if (isPhone && (k.nums.includes(digits) || (tail.length >= 3 && k.nums.includes(tail)))) return true;
    return words.every(w => k.text.includes(w) || k.extra.includes(w));
  };
}
// Counts and sorted lists change only when the data, the day or the hello rhythm does, so typing a search reuses them.
let dataVer = 0, sumCache = null;
function summary() {
  const key = dataVer + "|" + nudgeDays() + "|" + BC.today();
  if (sumCache && sumCache.key === key) return sumCache;
  const all = contacts.slice().sort((a, b) => (b.created || 0) - (a.created || 0));
  const dueS = new Set(), staleS = new Set(), soonM = new Map(); let nRev = 0, nStar = 0;
  for (const c of all) {
    if (due(c)) dueS.add(c); if (stale(c)) staleS.add(c); if (c.review) nRev++; if (c.stars) nStar++;
    if (c.birthday || (c.dates && c.dates.length)) { const u = BC.upcomingDates(c, 14); if (u.length) soonM.set(c, u[0].days); }
  }
  return (sumCache = { key, all, dueS, staleS, soonM, nRev, nStar });
}
function renderList() {
  const q = $("q").value.trim();
  const S = summary(), all = S.all;
  const due2 = c => S.dueS.has(c), stale2 = c => S.staleS.has(c), soon = c => S.soonM.has(c);
  const nDue = S.dueS.size, nStale = S.staleS.size, nRev = S.nRev, nSoon = S.soonM.size;
  const F = [["all", "All", all.length], ["stale", "Say hello", nStale], ["starred", "Starred", S.nStar], ["due", "Follow ups", nDue]];
  if (nSoon) F.splice(1, 0, ["soon", "Coming up", nSoon]);
  if (nRev) F.push(["review", "To check", nRev]);

  $("filters").innerHTML = F.map(([k, n, c]) => '<button class="chip" role="tab" data-f="' + k + '" aria-selected="' + (filter === k) + '">' + n + (c ? "<b>" + c + "</b>" : "") + "</button>").join("");
  $("cardsSub").textContent = !loaded ? "Loading your cards…" : all.length ? all.length + (all.length === 1 ? " person" : " people") + " in your book" : "Your book is empty";

  let nud = "";
  if (nDue && filter !== "due") nud += '<button class="nudge glass" data-f="due"><span class="dot">' + nDue + '</span><span><strong>' + (nDue === 1 ? "1 follow-up is" : nDue + " follow-ups are") + ' due</strong><br><span class="muted small">Tap to see who to get back to</span></span></button>';
  if (nStale && filter !== "stale") nud += '<button class="nudge glass blue" data-f="stale"><span class="dot">' + nStale + '</span><span><strong>' + (nStale === 1 ? "1 person is" : nStale + " people are") + ' due a hello</strong><br><span class="muted small">Starred people first. Tap to email or call them.</span></span></button>';
  if (nSoon && filter !== "soon") nud = '<button class="nudge glass" data-f="soon"><span class="dot" style="background:#ff375f">' + nSoon + '</span><span><strong>Birthdays and key dates in the next 2 weeks</strong><br><span class="muted small">Tap to see who, and send a note</span></span></button>' + nud;
  const fives = all.filter(c => c.stars === 5);
  if (fives.length && AI_WEB && !q) nud += '<button class="nudge glass blue" id="newsOpen"><span class="dot">5★</span><span><strong>What\'s new with my 5-star people</strong><br><span class="muted small">Check the web for job changes and news. Nothing changes until you say.</span></span></button>';
  const lb = settings.lastBackup || LS.get("lastBackup", "");
  if (loaded && all.length >= 20 && (!lb || Date.now() - new Date(lb) > 30 * 864e5)) nud += '<a class="nudge glass" href="#more" id="backupNudge"><span class="dot" style="background:#30d158">✓</span><span><strong>' + (lb ? "It's been a month since your last backup" : "Save a backup of your " + all.length.toLocaleString() + " contacts") + '</strong><br><span class="muted small">One file you can keep in iCloud Drive or Google Drive.</span></span></a>';
  $("nudges").innerHTML = q ? "" : nud;

  const m = matcher(q);
  let list = all.filter(m);
  if (filter === "due") list = list.filter(due2).sort((a, b) => a.followUp.localeCompare(b.followUp));
  if (filter === "stale") list = list.filter(stale2).sort((a, b) => (b.stars || 0) - (a.stars || 0) || (daysSince(b.lastTouch || b.metAt) - every(b)) - (daysSince(a.lastTouch || a.metAt) - every(a)));
  if (filter === "starred") list = list.filter(c => c.stars).sort((a, b) => b.stars - a.stars || (a.name || "").localeCompare(b.name || ""));
  if (filter === "review") list = list.filter(c => c.review);
  if (filter === "soon") list = list.filter(soon).sort((a, b) => S.soonM.get(a) - S.soonM.get(b));
  let html = "";
  const BY = { recent: null, az: c => { const n = (c.name || c.company || "#").trim(); const ch = n[0] ? n[0].toUpperCase() : "#"; return /[A-Z]/.test(ch) ? ch : "#"; },
    company: c => c.company || "No company", city: c => c.city || "No city", country: c => BC.countryOf(c) || "No country",
    product: c => c.products || "No products noted", event: c => c.event || "No event", stars: c => c.stars ? starTxt(c.stars) + " " + RHYTHM_TXT[c.stars] : "No stars" };
  $("browse").innerHTML = [["recent", "Recent"], ["az", "A to Z"], ["company", "Company"], ["city", "City"], ["country", "Country"], ["product", "Product"], ["event", "Event"], ["stars", "Stars"]]
    .map(([k, n]) => '<button class="chip" data-by="' + k + '" aria-selected="' + (by === k) + '">' + n + "</button>").join("");
  $("letters").innerHTML = "";
  if (BY[by]) {
    const groups = {};
    list.forEach(c => { const g = BY[by](c); (groups[g] = groups[g] || []).push(c); });
    if (by === "az") Object.values(groups).forEach(g => g.sort((a, b) => (a.name || a.company || "").localeCompare(b.name || b.company || "")));
    const none = k => /^No /.test(k);
    const keys = Object.keys(groups);
    if (by === "az") $("letters").innerHTML = keys.sort().map(k => '<button data-jump="' + esc(k) + '">' + esc(k) + "</button>").join("");
    html = keys.sort((a, b) => none(a) ? 1 : none(b) ? -1 : by === "az" ? a.localeCompare(b) : by === "stars" ? b.localeCompare(a) : groups[b].length - groups[a].length || a.localeCompare(b))
      .map(k => '<div class="grouphead" id="g-' + esc(k) + '">' + esc(k) + " · " + groups[k].length + "</div>" + groups[k].slice(0, 50).map(c => rowHtml(c)).join("") + (groups[k].length > 50 ? '<p class="note">Showing 50 of ' + groups[k].length + ". Search to narrow it down.</p>" : "")).join("");
  } else {
    html = list.slice(0, shown).map(c => rowHtml(c, filter)).join("");
    if (list.length > shown) html += '<button class="btn glass" id="showMore">Show more (' + (list.length - shown).toLocaleString() + ' more)</button>';
  }
  if (!html) {
    html = loaded && !all.length
      ? '<div class="empty glass"><div class="art"></div><h2>Scan your first card</h2><p class="muted">Tap the blue button below. Point at the card, take the photo, and it reads itself' + (STANDALONE ? "." : ", in any language.") + '</p><label class="btn primary" for="camFront">Scan a card</label></div>'
      : loaded ? '<p class="note">Nobody matches that.</p>' : "";
  }
  $("list").innerHTML = html;
  $("list").dataset.q = q;
  const more = document.getElementById("showMore");
  if (more && "IntersectionObserver" in window) {
    if (!renderList.io) renderList.io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting) && document.getElementById("showMore")) { shown += 200; renderList(); } }, { rootMargin: "600px 0px" });
    renderList.io.disconnect(); renderList.io.observe(more);
  }
}
let qTimer = 0;
$("q").addEventListener("input", () => { shown = PAGE; clearTimeout(qTimer); qTimer = setTimeout(renderList, contacts.length > 2000 ? 90 : 0); });
$("browse").addEventListener("click", e => { const b = e.target.closest("[data-by]"); if (b) { by = b.dataset.by; LS.set("by", by); shown = PAGE; renderList(); } });
$("letters").addEventListener("click", e => { const b = e.target.closest("[data-jump]"); if (b) { const g = document.getElementById("g-" + b.dataset.jump); if (g) g.scrollIntoView({ behavior: "smooth", block: "start" }); } });
$("list").addEventListener("click", e => { if (e.target.id === "showMore") { shown += 300; renderList(); } });
$("filters").addEventListener("click", e => { const b = e.target.closest("[data-f]"); if (b) { filter = b.dataset.f; shown = PAGE; renderList(); } });
$("nudges").addEventListener("click", e => { const b = e.target.closest("[data-f]"); if (b) { filter = b.dataset.f; renderList(); } });
document.addEventListener("click", e => { const b = e.target.closest("[data-open]"); if (b) openDetail(b.dataset.open); });

// ---------- sheets ----------
function openSheet(id) { $(id).hidden = false; document.body.style.overflow = "hidden"; }
function closeSheet(id) { $(id).hidden = true; if (![...document.querySelectorAll(".sheet")].some(s => !s.hidden)) document.body.style.overflow = ""; if (id === "sh-detail") openId = null; if (id === "sh-edit") { draft = null; stopMic(); } }
document.querySelectorAll(".sheet").forEach(s => {
  s.addEventListener("click", e => { if (e.target === s || e.target.closest("[data-close]")) closeSheet(s.id); });
});
addEventListener("keydown", e => { if (e.key === "Escape") { const open = [...document.querySelectorAll(".sheet")].filter(s => !s.hidden).pop(); if (open) closeSheet(open.id); } });
function ask(title, text, yes) {
  return new Promise(res => {
    $("askTitle").textContent = title; $("askText").textContent = text; $("askYes").textContent = yes || "OK";
    openSheet("sh-ask");
    $("askYes").onclick = () => { closeSheet("sh-ask"); res(true); };
    $("askNo").onclick = () => { closeSheet("sh-ask"); res(false); };
  });
}
function showText(title, hint, text) {
  $("textTitle").textContent = title; $("textHint").textContent = hint; $("textOut").value = text; openSheet("sh-text");
}
$("textCopy").addEventListener("click", () => copy($("textOut").value));

function copy(text) {
  const done = () => toast("Copied");
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => fallback());
  else fallback();
  function fallback() {
    const t = document.createElement("textarea"); t.value = text; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    try { document.execCommand("copy"); done(); } catch { showText("Copy this", "Press and hold to copy.", text); }
    t.remove();
  }
}

// The phone-only app saves files itself: the iPhone share sheet (Save to Files, AirDrop, Contacts), or a normal download.
const MIME = { json: "application/json", csv: "text/csv", vcf: "text/vcard", zip: "application/zip", ics: "text/calendar", png: "image/png", jpg: "image/jpeg", txt: "text/plain" };
async function saveFile(filename, data) {
  const ext = (filename.split(".").pop() || "").toLowerCase();
  const blob = data instanceof Blob ? data : new Blob([data], { type: MIME[ext] || "application/octet-stream" });
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (e) { if (e && e.name === "AbortError") return false; }
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  return true;
}
async function download(filename, data, fallbackTitle) {
  if (!DL && STANDALONE) return saveFile(filename, data);
  if (!DL) { if (typeof data === "string") showText(fallbackTitle || filename, "Saving files isn't available here, so copy this instead.", data); else toast("Saving files isn't available in this view"); return false; }
  try { await DL.save({ filename, data }); return true; }
  catch (e) {
    if (e && e.code === "declined") return false;
    if (typeof data === "string") showText(fallbackTitle || filename, "The file couldn't be saved here, so copy this instead.", data);
    else toast("The file couldn't be saved here");
    return false;
  }
}
function vcfZip(list, name) {
  if (STANDALONE) return download(name.replace(/\.zip$/, ".vcf"), list.map(c => BC.toVCard(c)).join(""));
  const files = list.length === 1
    ? [{ name: BC.safeFile(list[0].name || list[0].company) + ".vcf", text: BC.toVCard(list[0]) }]
    : [{ name: "All contacts.vcf", text: list.map(c => BC.toVCard(c)).join("") }];
  return download(name, BC.zip(files));
}

// ---------- detail ----------
function sameCompany(c) {
  const norm = s => String(s || "").toLowerCase().replace(/\b(pvt|private|ltd|limited|inc|llp|llc|co|corp|corporation|plc|gmbh|the)\b\.?/g, "").replace(/[^a-z0-9\u0900-\uffff]+/g, " ").trim();
  const n = norm(c.company);
  const doms = new Set((c.emails || []).map(BC.domainOf).filter(d => d && BC.companySite({ emails: ["x@" + d] })));
  return contacts.filter(o => o.id !== c.id && ((n && norm(o.company) === n) || (o.emails || []).some(e => doms.has(BC.domainOf(e)))));
}
function introducer(c) {
  if (c.introducedById) { const o = contacts.find(x => x.id === c.introducedById); if (o) return o; }
  const n = String(c.introducedBy || "").trim().toLowerCase();
  return n ? contacts.find(o => o.id !== c.id && (o.name || "").trim().toLowerCase() === n) || null : null;
}
function introduced(c) {
  const n = String(c.name || "").trim().toLowerCase();
  return contacts.filter(o => o.id !== c.id && (o.introducedById === c.id || (n && String(o.introducedBy || "").trim().toLowerCase() === n)));
}
function fr(k, v, copyable, href) {
  if (!v) return "";
  const shown = esc(v).replace(/([@.\/_-])(?=[^\s])/g, "$1<wbr>");
  const val = href ? '<a class="v" href="' + safeHref(href) + '" target="_blank" rel="noopener">' + shown + "</a>" : '<span class="v">' + shown + "</span>";
  return '<div class="fr"><div><span class="k">' + esc(k) + "</span>" + val + "</div>" + (copyable ? '<button class="cp" data-copy="' + esc(v) + '">Copy</button>' : "") + "</div>";
}
function waNumber(c) {
  const p = (c.phones || []).find(x => x.label === "whatsapp") || (c.phones || []).find(x => x.label === "mobile") || (c.phones || [])[0];
  if (!p) return "";
  let d = String(p.number).replace(/\D/g, "");
  if (d.length === 10) d = "91" + d;
  if (d.length === 11 && d[0] === "0") d = "91" + d.slice(1);
  return d;
}
function openDetail(id) {
  openId = id; renderDetail(); openSheet("sh-detail");
  $("sh-detail").querySelector(".sheetbody").scrollTop = 0;
}
function renderDetail() {
  const c = contacts.find(x => x.id === openId);
  if (!c) { if (openId) closeSheet("sh-detail"); return; }
  const imgs = [c.front, c.back].filter(Boolean).map(a => '<img src="' + BLOB + esc(a) + '" alt="Card photo">').join("");
  const native = [c.nameNative, c.titleNative, c.companyNative].filter(Boolean).join(" · ");
  const wa = waNumber(c), em = (c.emails || [])[0];
  const li = BC.lookups(c).find(l => /LinkedIn/.test(l.label));
  let h = imgs ? '<div class="imgs">' + imgs + "</div>" : "";
  h += '<div class="dhead">' + avatar(c) + '<div><div class="dname">' + esc((c.prefix && c.name ? c.prefix + " " : "") + (c.name || c.company || "No name")) + '</div><div class="dsub">' + esc([c.title, c.company].filter(Boolean).join(" · ")) + "</div>" +
    (native ? '<div class="native-line" lang="' + esc(langCode(c.lang)) + '">' + esc(native) + "</div>" : "") + "</div></div>";
  h += '<div class="starrow" role="group" aria-label="Priority">' + [1, 2, 3, 4, 5].map(n => '<button data-star="' + n + '" aria-label="' + n + ' stars" aria-pressed="' + ((c.stars || 0) >= n) + '">★</button>').join("") +
    '<span class="muted small">' + (c.stars ? "Say hello " + RHYTHM_TXT[c.stars] + (stale(c) ? ". Due now." : ". Next by " + fmtDate(BC.addDays(c.lastTouch || c.metAt || BC.today(), every(c)))) : "Tap a star to set how often to say hello") + "</span></div>";
  if (stale(c)) h += '<button class="nudge glass" data-act="hello"><span class="dot">!</span><span><strong>Time to say hello</strong><br><span class="muted small">Open a ready hello email, or call ' + esc(BC.firstName(c.name) || "them") + ". Then tap Met, Called or Messaged.</span></span></button>";
  if (c.review) h += '<div class="nudge glass blue" style="cursor:default"><span class="dot">!</span><span><strong>Read from a stack scan</strong><br><span class="muted small">Check the details, then tap Edit and Save.</span></span></div>';
  h += '<div class="acts">' +
    '<button class="act" data-act="send">' + svg("send") + "Send my card</button>" +
    (li ? '<a class="act" href="' + safeHref(li.url) + '" target="_blank" rel="noopener">' + svg("in") + "LinkedIn</a>" : '<button class="act" data-act="edit">' + svg("edit") + "Edit</button>") +
    (SAMPLE ? '<button class="act" data-act="brief">' + svg("spark") + "Brief me</button>" : '<a class="act" href="https://www.google.com/search?q=' + encodeURIComponent([c.name, c.company].filter(Boolean).join(" ")) + '" target="_blank" rel="noopener">' + svg("spark") + "Look up</a>") +
    (wa ? '<a class="act" href="https://wa.me/' + esc(wa) + '" target="_blank" rel="noopener" data-touch="1">' + svg("chat") + "WhatsApp</a>" : em ? '<a class="act" href="mailto:' + esc(em) + '" data-touch="1">' + svg("mail") + "Email</a>" : '<button class="act" data-act="qr">' + svg("qr") + "Share</button>") +
    "</div>";
  h += '<div class="group"><h4>Contact</h4>' +
    (c.phones || []).map(p => fr(labelName(p.label), p.number, true)).join("") +
    (c.emails || []).map(e => fr("Email", e, true)).join("") +
    fr("Website", c.website, true, BC.normUrl(c.website)) + fr("LinkedIn", c.linkedin, true, BC.normUrl(c.linkedin)) + fr("Address", c.address, true) + fr("City", c.city) + fr("Country", c.country || BC.countryOf(c)) + fr("Products or services", c.products) +
    (c.addressNative ? fr("Address as printed", c.addressNative, true) : "") + "</div>";
  const intro = introducer(c);
  h += '<div class="group"><h4>How you met</h4>' + fr("Date", fmtDate(c.metAt)) + fr("Where", c.place) + fr("Event", c.event) +
    (c.introducedBy ? '<div class="fr"><div><span class="k">Introduced by</span>' + (intro ? '<a class="v" href="#" data-open="' + esc(intro.id) + '">' + esc(c.introducedBy) + "</a>" : '<span class="v">' + esc(c.introducedBy) + "</span>") + "</div></div>" : "") +
    fr("Tags", (c.tags || []).join(", ")) +
    '<div class="fr"><div><span class="k">Last in touch</span><span class="v">' + esc(fmtDate(c.lastTouch || c.metAt) || "Not yet") + '</span></div><span class="touchbtns"><button class="cp" data-touchkind="met">Met</button><button class="cp" data-touchkind="called">Called</button><button class="cp" data-touchkind="messaged">Messaged</button></span></div>' +
    ((c.touches || []).length ? '<div class="fr"><div><span class="k">Recent contact</span><span class="v">' + esc(c.touches.slice(-4).reverse().map(t => t.kind + " " + fmtDate(t.d)).join(", ")) + "</span></div></div>" : "") + '' +
    '<div class="fr"><div><span class="k">Follow up</span><span class="v">' + esc(c.followUp ? fmtDate(c.followUp) + (due(c) ? ", due now" : "") : "No date set") + '</span></div>' +
    (c.followUp ? '<button class="cp" data-act="ics">Add to Calendar</button><button class="cp" data-act="fudone">Done</button>' : '<button class="cp" data-act="fu7">In a week</button>') + "</div></div>";
  if ((c.dates || []).length) h += '<div class="group"><h4>Key dates</h4>' + c.dates.map(k => { const n = BC.nextOccurrence(k.date), d = BC.daysUntil(n); return '<div class="fr"><div><span class="k">' + esc(k.label) + '</span><span class="v">' + esc(fmtDate(k.date.replace(/^--/, "2000-")).replace(/,? 2000/, "")) + (n ? ", next in " + d + (d === 1 ? " day" : " days") : "") + "</span></div></div>"; }).join("") +
    '<div class="fr"><div><span class="v muted small">Add these to your Calendar, repeating every year</span></div><button class="cp" data-act="datesIcs">Add to Calendar</button></div></div>';
  h += '<div class="group"><h4>Notes</h4><div class="fr"><div><span class="v">' + esc(c.notes || "No notes yet. Tap Edit to add some, or speak them.") + "</span></div>" +
    '<button class="cp" data-act="talk">Notes from a talk</button>' + (c.notes && SAMPLE ? '<button class="cp" data-act="summ">' + (c.summary ? "Redo summary" : "Summarise") + "</button>" : "") + "</div>" +
    (c.summary ? '<div class="fr"><div><span class="k">Summary · AI, check it</span><span class="v">' + esc(c.summary) + "</span></div></div>" : "") +
    ((c.actions || []).length ? '<div class="fr"><div><span class="k">Action items</span><span class="v">' + esc(c.actions.map(a => "• " + a).join("\n")) + "</span></div></div>" : "") + "</div>";
  if (c.original || c.translation) h += '<details class="group" style="padding-bottom:6px"><summary style="padding:12px 14px">Card as printed' + (c.lang ? " (" + esc(c.lang) + ")" : "") + " and translation</summary>" +
    fr("As printed", c.original, true) + fr("In English", c.translation, true) + "</details>";
  if (c.brief) h += '<div class="group"><h4>Saved meeting brief · ' + esc(fmtDate(c.briefAt)) + '</h4><div class="fr"><div><span class="v">' + esc(c.brief.slice(0, 280)) + (c.brief.length > 280 ? "…" : "") + '</span></div><button class="cp" data-act="brief">Open</button></div></div>';
  const links = BC.lookups(c);
  if (links.length) h += '<div class="group"><h4>Look them up</h4>' + links.map(l => '<a class="lk" href="' + safeHref(l.url) + '" target="_blank" rel="noopener">' + esc(l.label) + "</a>").join("") + "</div>";
  const sc = sameCompany(c), intr = introduced(c);
  if (sc.length) h += '<div class="group plist"><h4>Also at ' + esc(c.company || "this company") + "</h4>" + sc.map(o => '<button data-open="' + esc(o.id) + '">' + esc(o.name || o.company) + ' <span class="muted small">' + esc(o.title || "") + "</span></button>").join("") + "</div>";
  if (intr.length) h += '<div class="group plist"><h4>People they introduced you to</h4>' + intr.map(o => '<button data-open="' + esc(o.id) + '">' + esc(o.name || o.company) + ' <span class="muted small">' + esc(o.company || "") + "</span></button>").join("") + "</div>";
  h += '<div class="stack-btns">' +
    '<button class="btn primary" data-act="vcf">Save to iPhone Contacts</button>' +
    '<div class="row2" style="margin:0"><button class="btn glass" data-act="edit">Edit</button><button class="btn glass" data-act="qr">Show as QR</button></div>' +
    '<button class="btn glass" data-act="back">' + (c.back ? "Retake the back side" : "Add the back side") + "</button>" +
    '<button class="btn glass danger" data-act="del">Delete contact</button></div>' +
    (STANDALONE ? '<p class="note">Save to iPhone Contacts opens the share sheet: tap Contacts, then Create New Contact.</p>' : '<p class="note">Save to iPhone Contacts gives you a small .zip. Open it in the Files app, tap the contact file inside, then tap Create New Contact.</p>');
  $("detail").innerHTML = h;
}
const LABELS = { mobile: "Mobile", work: "Office", home: "Home", fax: "Fax", whatsapp: "WhatsApp", other: "Phone" };
const labelName = l => LABELS[l] || "Phone";
function langCode(l) {
  const m = { hindi: "hi", marathi: "mr", telugu: "te", tamil: "ta", kannada: "kn", malayalam: "ml", gujarati: "gu", bengali: "bn", punjabi: "pa", urdu: "ur", odia: "or", chinese: "zh", japanese: "ja", korean: "ko", arabic: "ar", russian: "ru", german: "de", french: "fr", spanish: "es", thai: "th" };
  const k = String(l || "").toLowerCase().split(/[ ,&/]+/).find(w => m[w]);
  return k ? m[k] : "";
}
$("detail").addEventListener("click", async e => {
  const cp = e.target.closest("[data-copy]"); if (cp) { copy(cp.dataset.copy); return; }
  const tk = e.target.closest("[data-touchkind]");
  if (tk) { const c0 = contacts.find(x => x.id === openId); if (!c0) return; const touches = (c0.touches || []).concat([{ d: BC.today(), kind: tk.dataset.touchkind }]).slice(-20); save(Object.assign({}, c0, { lastTouch: BC.today(), touches })).then(() => toast("Noted. The clock for " + (BC.firstName(c0.name) || "them") + " starts again today")).catch(() => {}); return; }
  const st = e.target.closest("[data-star]");
  if (st) { const c0 = contacts.find(x => x.id === openId); if (!c0) return; const n = +st.dataset.star; save(Object.assign({}, c0, { stars: c0.stars === n ? n - 1 : n })).catch(() => {}); return; }
  const t = e.target.closest("[data-touch]");
  const c = contacts.find(x => x.id === openId); if (!c) return;
  if (t) { save(Object.assign({}, c, { lastTouch: BC.today() })).catch(() => {}); return; }
  const a = e.target.closest("[data-act]"); if (!a) return;
  const act = a.dataset.act;
  if (act === "edit") openEditor(c);
  else if (act === "send") openSend(c);
  else if (act === "hello") openSend(c, "hello");
  else if (act === "back") $("camBack").click();
  else if (act === "datesIcs") download(BC.safeFile("Dates " + (c.name || "")) + ".ics", BC.datesIcs(c));
  else if (act === "talk") openTalk(c);
  else if (act === "summ") {
    a.disabled = true; a.textContent = "Working…";
    try {
      const j = await SAMPLE.json("Here are my notes from a business conversation with " + (c.name || "a contact") + (c.company ? " of " + c.company : "") + ". Notes may be a rough voice transcript.\n\nNotes:\n" + String(c.notes).slice(0, 12000) +
        '\n\nReply with only JSON: {"summary":"three short lines, separated by \\n","actions":["short action item, with who does it and by when if said"]}. Use only what the notes say.', { modelTier: "default", cache: false });
      const cur = contacts.find(x => x.id === c.id) || c;
      await save(Object.assign({}, cur, { summary: String(j.summary || "").trim(), actions: (Array.isArray(j.actions) ? j.actions : []).map(String).filter(Boolean).slice(0, 10) }));
    } catch (e2) { toast(aiErr(e2).replace("The card couldn't be read", "The summary couldn't be made").replace(", or type it in", "")); a.disabled = false; a.textContent = "Summarise"; }
  }
  else if (act === "brief") openBrief(c);
  else if (act === "qr") showQr(BC.toVCard(c, { forQr: true }), "Scan to save " + (c.name || "this contact"));
  else if (act === "vcf") vcfZip([c], BC.safeFile(c.name || c.company) + ".zip");
  else if (act === "ics") download(BC.safeFile("Follow up " + (c.name || "")) + ".ics", BC.toIcs(c));
  else if (act === "touched") { await save(Object.assign({}, c, { lastTouch: BC.today() })); toast("Marked as in touch today"); }
  else if (act === "fu7") { await save(Object.assign({}, c, { followUp: BC.addDays(BC.today(), 7) })); toast("Follow-up set for a week from today"); }
  else if (act === "fudone") { await save(Object.assign({}, c, { followUp: "", lastTouch: BC.today() })); toast("Follow-up done"); }
  else if (act === "del") {
    if (!(await ask("Delete " + (c.name || "this contact") + "?", "This removes the contact and its card photos from your book. It can't be undone.", "Delete"))) return;
    try {
      await remove(c.id);
      if (ASSETS) for (const a2 of [c.front, c.back].filter(Boolean)) ASSETS.delete(a2).catch(() => {});
      closeSheet("sh-detail"); toast("Deleted");
    } catch { toast("Couldn't delete. Try again."); }
  }
});

// ---------- QR ----------
let qrLib = window.qrcode || null;
addEventListener("qrready", () => { qrLib = window.qrcode || null; renderMyCard(); });
function qrHtml(text, size) {
  qrLib = qrLib || window.qrcode;
  if (!qrLib) return '<p class="muted">The QR maker didn\'t load. Check your connection and reopen.</p>';
  try { return BC.qrSvg(qrLib, text, size); } catch { return '<p class="muted">This card has too much text for one QR code. Shorten the address or the line about you.</p>'; }
}
function showQr(text, caption) {
  $("qrBig").innerHTML = qrHtml(text, 520); $("qrCaption").textContent = caption; openSheet("sh-qr");
}

// ---------- scanning ----------
let draft = null; // {c, frontBlob, backBlob, isNew, front: photo, back: photo}
const QUALITY = { small: { max: 800, q: 0.72, name: "Small", size: "about 60 KB a side" }, standard: { max: 1400, q: 0.82, name: "Standard", size: "about 180 KB a side" }, high: { max: 2200, q: 0.9, name: "High", size: "about 500 KB a side" } };
const quality = () => QUALITY[LS.get("quality", "standard")] || QUALITY.standard;
async function loadPixels(file, max) {
  max = max || 2400;
  let src;
  try { src = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { try { src = await createImageBitmap(file); } catch {
 src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); }); } }
  const k = Math.min(1, max / Math.max(src.width, src.height));
  const cv = document.createElement("canvas"); cv.width = Math.round(src.width * k); cv.height = Math.round(src.height * k);
  const g = cv.getContext("2d"); g.drawImage(src, 0, 0, cv.width, cv.height);
  let img = null;
  try { img = g.getImageData(0, 0, cv.width, cv.height); } catch {}
  return { canvas: cv, img };
}
function blobOf(cv, q) { return new Promise(res => cv.toBlob(res, "image/jpeg", q)); }
// Straighten one side to a canvas of at most `max` px on its long side.
function cropCanvas(photo, max) {
  const cv = document.createElement("canvas");
  let out = null;
  if (photo.quad && photo.src.img && window.SCAN) {
    const sz = SCAN.outSize(photo.quad, max);
    out = SCAN.warp(photo.src.img, photo.quad, sz.w, sz.h);
  } else {
    const s = photo.src.canvas, k = Math.min(1, max / Math.max(s.width, s.height));
    cv.width = Math.round(s.width * k); cv.height = Math.round(s.height * k);
    cv.getContext("2d").drawImage(s, 0, 0, cv.width, cv.height);
    if (window.SCAN && (photo.rot || LS.get("autoFix", true))) { try { const id = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height); out = { data: id.data, width: cv.width, height: cv.height }; } catch {} }
  }
  if (out) {
    if (LS.get("autoFix", true)) { try { photo.fixed = SCAN.enhance(out).changed; } catch {} }
    if (photo.rot) out = SCAN.rotate(out, photo.rot);
    cv.width = out.width; cv.height = out.height;
    const id = cv.getContext("2d").createImageData(out.width, out.height); id.data.set(out.data); cv.getContext("2d").putImageData(id, 0, 0);
  }
  return cv;
}
// After a read, turn the kept photo the right way up if the reader says it was sideways or upside down.
async function uprightPhoto(photo, deg) {
  deg = [90, 180, 270].includes(+deg) ? +deg : 0;
  if (!photo || !deg) return false;
  photo.rot = ((photo.rot || 0) + deg) % 360;
  await renderPhoto(photo);
  return true;
}
async function renderPhoto(photo) {
  const Q = quality();
  photo.keep = await blobOf(cropCanvas(photo, Q.max), Q.q);
  photo.ai = Q.max >= 1400 && Q.max <= 1600 ? photo.keep : await blobOf(cropCanvas(photo, 1600), 0.85);
  if (photo.ai) PHOTO_OF.set(photo.ai, photo);
  return photo;
}
// Read a photo and find the card's edges. all = every card found.
const PHOTO_OF = new WeakMap(), READ_DONE = new WeakMap();
async function prepPhoto(file) {
  const src = await loadPixels(file);
  let all = [];
  let one = null;
  try { if (window.SCAN && src.img) one = SCAN.findCard(src.img); } catch {}
  try { if (window.SCAN && src.img && !one) all = SCAN.detect(src.img); } catch {}
  const q = one ? SCAN.inset(one.quad, 0.008) : all[0] ? SCAN.inset(all[0].quad, 0.02) : null;
  const photo = { src, quad: q, found: !!q, all: one ? [{ quad: one.quad }] : all };
  await renderPhoto(photo);
  return photo;
}
async function toJpeg(file, max) { // kept for callers that only need a resized photo
  const s = await loadPixels(file, max || 1600);
  return blobOf(s.canvas, 0.82);
}

const READ_PROMPT = `You are reading photos of one business card or event badge (front, and back if a second photo is given). The card can be in any language or script: English, Hindi, Marathi, Telugu, Tamil, Kannada, Malayalam, Gujarati, Bengali, Punjabi, Urdu, Odia, Chinese, Japanese, Korean, Arabic, Russian, Thai, European languages and others, or a mix.
Read every piece of printed text carefully. Do not invent anything that is not printed.
Reply with only one JSON object, exactly these keys:
{"is_card":true,"rotation":0,"rotation_back":0,"languages":["English"],"prefix":"","name":"","name_original":"","title":"","title_original":"","company":"","company_original":"","phones":[{"label":"mobile","number":""}],"emails":[""],"website":"","linkedin":"","address":"","address_original":"","city":"","country":"","products":"","original_text":"","translation":"","confidence":"high"}
Rules:
- name, title, company, address are in English. Write a person's name in English letters (transliterate, do not translate it). Leave honorifics such as Mr, Mrs, Ms, Shri, Smt, Kumari, Selvi, Thiru, Herr or Frau out of name. Put an academic or medical prefix that is printed, such as Dr, Prof, CA, Adv or Dr.-Ing., in prefix, not in name. Translate the job title and address into English. Keep a company's brand name as it is known in English.
- The *_original fields hold the same item exactly as printed, only when it is printed in a non-Latin script or a language other than English; otherwise "".
- phones: label is one of mobile, work, home, fax, whatsapp, other. Write numbers with the country code when the card or address makes the country clear, for example +91 98765 43210 for India.
- original_text: all text on the card as printed, line by line, front then back.
- translation: an English translation of all the text, line by line. If the card is entirely in English, "".
- languages: the languages you found, in English, for example ["Hindi","English"].
- city and country: from the address or phone code, in English. products: what the company makes, sells or does, if printed (for example "API manufacturer, intermediates"), in English.
- linkedin: only a LinkedIn link or handle printed on the card.
- If the photo is not a business card or is unreadable, set "is_card": false and leave the rest empty.
- confidence: high, medium or low for how sure you are of the main details.
- rotation: how many degrees the first photo must be turned clockwise so its text reads normally: 0, 90, 180 or 270. rotation_back: the same for the second photo.
- Glare, stains, creases, faded or dim print: read what is still legible and never guess a digit or letter you cannot see; if part of a phone number or email is unreadable, leave that item out and set confidence to low.
- Vertical cards and vertical Japanese or Chinese text: read top to bottom, columns right to left.`;

function fromAi(j, base) {
  const c = Object.assign(BC.blank(), base || {});
  const s = v => (typeof v === "string" ? v.trim() : "");
  c.prefix = s(j.prefix).replace(/\s+$/, ""); c.name = s(j.name).replace(/^(dr|prof)\.?\s+/i, m => { if (!c.prefix) c.prefix = m.trim(); return ""; }); c.nameNative = s(j.name_original); c.title = s(j.title); c.titleNative = s(j.title_original);
  c.company = s(j.company); c.companyNative = s(j.company_original); c.website = s(j.website); c.linkedin = s(j.linkedin);
  c.address = s(j.address); c.addressNative = s(j.address_original);
  c.city = s(j.city); c.country = s(j.country); c.products = s(j.products);
  c.phones = (Array.isArray(j.phones) ? j.phones : []).filter(p => p && s(p.number)).map(p => ({ label: LABELS[p.label] ? p.label : "other", number: s(p.number) }));
  c.emails = (Array.isArray(j.emails) ? j.emails : []).map(s).filter(Boolean);
  c.lang = (Array.isArray(j.languages) ? j.languages.map(s).filter(Boolean) : []).join(", ");
  c.original = s(j.original_text); c.translation = s(j.translation);
  c.confidence = s(j.confidence);
  if (j.blurry) c.blurry = true; else delete c.blurry;
  if (j.langTip) c.langTip = j.langTip; else delete c.langTip;
  return c;
}
function ev() { return LS.get("event", { on: false, name: "", place: "" }); }
function baseNew() {
  const c = BC.blank(); const e = ev();
  if (e.on) { c.event = e.name || ""; c.place = e.place || ""; }
  c.lastTouch = c.metAt;
  return c;
}
async function aiRead(blobs, signal) {
  if (!(SAMPLE && AI_IMG)) return phoneRead(blobs);
  const j = await SAMPLE.json(READ_PROMPT, { images: blobs, modelTier: "default", signal });
  return j;
}
// ---------- reading a card on the phone (free, nothing leaves the phone) ----------
const OCR_LANGS = [["eng", "English"], ["hin", "Hindi"], ["mar", "Marathi"], ["guj", "Gujarati"], ["ben", "Bengali"], ["pan", "Punjabi"], ["tel", "Telugu"], ["tam", "Tamil"], ["kan", "Kannada"], ["mal", "Malayalam"], ["urd", "Urdu"], ["chi_sim", "Chinese"], ["jpn", "Japanese"], ["kor", "Korean"], ["ara", "Arabic"], ["deu", "German"], ["fra", "French"], ["spa", "Spanish"], ["rus", "Russian"]];
const ocrLangs = () => { const v = LS.get("ocrLangs", ["eng"]); return v.includes("eng") ? v : ["eng"].concat(v); };
function renderOcrLangs() {
  const el = $("ocrLangs"); if (!el) return;
  el.hidden = !PHONE_READ; if (!PHONE_READ) return;
  const on = ocrLangs();
  el.innerHTML = '<span class="muted small" style="flex:none;align-self:center">Card languages</span>' + OCR_LANGS.map(([k, n]) => '<button type="button" class="chip" data-lang="' + k + '" aria-pressed="' + on.includes(k) + '"' + (k === "eng" ? " disabled" : "") + ">" + n + "</button>").join("");
}
document.addEventListener("click", e => {
  const b = e.target.closest("#ocrLangs [data-lang]"); if (!b || b.dataset.lang === "eng") return;
  let v = ocrLangs(); v = v.includes(b.dataset.lang) ? v.filter(x => x !== b.dataset.lang) : v.concat(b.dataset.lang);
  if (v.length > 4) { toast("Pick up to 3 languages besides English, so reading stays quick"); return; }
  LS.set("ocrLangs", v); renderOcrLangs();
});
const OCR_BASE = "https://cdn.jsdelivr.net/npm/";
let ocrLib = null, ocrWorker = null, ocrKey = "";
function loadOcr() {
  if (ocrLib) return ocrLib;
  ocrLib = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = OCR_BASE + "tesseract.js@5.1.1/dist/tesseract.min.js";
    s.onload = () => res(window.Tesseract); s.onerror = () => { ocrLib = null; rej({ code: "ocr_load" }); };
    document.head.appendChild(s);
  });
  return ocrLib;
}
// Each language's file sits in its own folder on the CDN, so a worker is made for one language at a time and the lines are put together.
async function getWorker(lang) {
  if (!ocrWorker) ocrWorker = {};
  if (ocrWorker[lang]) return ocrWorker[lang];
  const T = await loadOcr();
  ocrWorker[lang] = T.createWorker(lang, 1, { workerPath: OCR_BASE + "tesseract.js@5.1.1/dist/worker.min.js", corePath: OCR_BASE + "tesseract.js-core@5.1.1", langPath: OCR_BASE + "@tesseract.js-data/" + lang + "/4.0.0_best_int" });
  return ocrWorker[lang];
}
// The straightened card at full detail, turned as the photo is shown.
async function pixelsFor(blob) {
  const ph = PHOTO_OF.get(blob);
  let img = null;
  if (ph && ph.src && ph.src.img) {
    img = ph.src.img;
    if (ph.quad) { const sz = SCAN.outSize(ph.quad, 2400); img = SCAN.warp(ph.src.img, ph.quad, sz.w, sz.h); }
  } else { const s = await loadPixels(blob, 2400); img = s.img; }
  if (img && ph && ph.rot) img = SCAN.rotate(img, ph.rot);
  return img;
}
async function ocrRecognize(img, o) {
  const w = await getWorker(o.lang);
  await w.setParameters({ tessedit_pageseg_mode: String(o.psm || 11) });
  const cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height;
  cv.getContext("2d").putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  const r = await w.recognize(cv, {}, { blocks: true, text: true });
  return r.data;
}
async function phoneRead(blobs) {
  if (!ocrWorker) status('<div class="qitem"><div class="spin"></div><span>Getting the card reader ready. The first time takes a little while; after that it works offline.</span></div>');
  let jsQR = null; try { jsQR = await loadJsQR(); } catch {}
  const qr = jsQR ? (img => jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" })) : null;
  const reads = [];
  try {
    for (const b of blobs.filter(Boolean)) {
      const ph = PHOTO_OF.get(b), key = ocrLangs().join(","), hit = ph && READ_DONE.get(ph);
      if (hit && hit.key === key && ((ph.rot || 0) === hit.rot || (ph.rot || 0) === (hit.rot + hit.res.deg) % 360)) { reads.push(Object.assign({}, hit.res, { deg: (ph.rot || 0) === hit.rot ? hit.res.deg : 0 })); continue; }
      const img = await pixelsFor(b); if (!img) continue;
      const res = await READER.read(img, ocrRecognize, { langs: ocrLangs(), qr }); delete res.upright;
      if (ph) READ_DONE.set(ph, { key, rot: ph.rot || 0, res });
      reads.push(res);
    }
  } catch (e) { throw { code: e && e.code === "ocr_load" ? "ocr_load" : "ocr_failed" }; }
  if (!reads.length) throw { code: "ocr_failed" };
  const lines = reads[0].lines.concat(reads[1] ? reads[1].lines.map(l => Object.assign({}, l, { back: true })) : []);
  let f = BC.parseCardText(lines, {});
  for (const r of reads) if (r.qrText) f = READER.combine(f, r.qrText);
  const letters = lines.filter(l => /\p{L}{2}/u.test(l.text)).length;
  const sharp = reads[0].sharp;
  const blurry = sharp < 16 || (sharp < 25 && !f.phones.length && !f.emails.length);
  const good = (f.name ? 1 : 0) + (f.phones.length ? 1 : 0) + (f.emails.length ? 1 : 0) + (f.company ? 1 : 0);
  const on = ocrLangs(), all = lines.map(l => l.text).join(" ") + " " + (f.emails || []).join(" ");
  let langTip = "";
  if (!on.includes("chi_sim") && /\b(china|zhejiang|jiangsu|shandong|guangdong|hangzhou|shanghai|beijing|shenzhen|guangzhou|suzhou|ningbo|tianjin|chengdu|wuhan)\b|@(163|126|188|qq|sina|sohu)\.com|\.cn\b|\+86/i.test(all)) langTip = "This card looks Chinese. To read the Chinese name and labels too, turn on Chinese under Card languages and scan it again.";
  else if (!on.includes("jpn") && /\b(japan|tokyo|osaka|kyoto|nagoya|yokohama)\b|\.jp\b|\+81/i.test(all)) langTip = "This card looks Japanese. To read the Japanese text too, turn on Japanese under Card languages and scan it again.";
  else if (!on.includes("rus") && !(f.name && f.title) && /\b(russia|moscow|moskva)\b|\.ru\b|\.рф|\+7[\s(]/i.test(all)) langTip = "This card looks Russian. To read the Russian text too, turn on Russian under Card languages and scan it again.";
  else if (!on.includes("kor") && /\b(korea|seoul|busan)\b|\.kr\b|\+82/i.test(all)) langTip = "This card looks Korean. To read the Korean text too, turn on Korean under Card languages and scan it again.";
  return Object.assign({ is_card: letters >= 2 || !!reads[0].qrText, rotation: reads[0].deg, rotation_back: reads[1] ? reads[1].deg : 0,
    name_original: f.nameNative && f.nameNative !== f.name ? f.nameNative : (f.nameNative || ""), company_original: f.companyNative || "", title_original: f.titleNative || "", address_original: f.addressNative || "",
    original_text: f.original, translation: "", blurry, langTip, fromQr: f.fromQr || "",
    languages: ocrLangs().map(k => (OCR_LANGS.find(x => x[0] === k) || [k, k])[1]), confidence: !blurry && good >= 3 ? "medium" : "low" }, f);
}
function bannerFor(c) {
  if (!c) return "";
  if (c.blurry) return '<p class="muted small"><strong>This photo is blurry,</strong> so some details may be missing or wrong. For a better read, take it again a little closer, hold the phone still, and tap the card on the screen to focus first.</p>';
  if (c.langTip) return '<p class="muted small">' + esc(c.langTip) + "</p>";
  if (c.confidence === "low") return '<p class="muted small">Some of this was hard to read. Please check it.</p>';
  return "";
}
function aiErr(e) {
  const code = e && e.code;
  if (code === "not_granted") return "You didn't allow AI reading, so type the details instead.";
  if (code === "rate_limited") return "AI reading is busy or you've reached your Claude limit. Try again in a little while.";
  if (code === "image_rejected") return "That photo couldn't be read. Try another, a little closer.";
  if (code === "invalid_json") return "The card wasn't read cleanly. Try again, or type it in.";
  if (code === "session_expired") return "Please sign in to Claude again.";
  if (code === "ocr_load") return "The card reader couldn't be downloaded. Connect to the internet once, then try again, or type it in.";
  if (code === "ocr_failed") return "The card couldn't be read on the phone. Try a sharper photo, or type it in.";
  return "The card couldn't be read just now. Try again, or type it in.";
}
function status(html) { const s = $("scanStatus"); s.hidden = !html; s.innerHTML = html || ""; }

async function scanSingle(file) {
  location.hash = "#scan";
  let photo;
  status('<div class="qitem"><div class="spin"></div><span>Finding the card\'s edges…</span></div>');
  try { photo = await prepPhoto(file); } catch { status("That photo couldn't be opened. Try taking it again."); return; }
  const blob = photo.ai;
  draft = { c: baseNew(), frontBlob: photo.keep, backBlob: null, isNew: true, front: photo };
  if (!canRead()) { status(""); openEditor(null, true); return; }
  status('<div class="qitem"><img src="' + URL.createObjectURL(blob) + '" alt=""><div class="spin"></div><span>' + (SAMPLE && AI_IMG ? "Reading the card, in any language…" : "Reading the card on your phone…") + '</span></div>');
  try {
    const j = await aiRead([blob]);
    if (j && j.is_card === false) { status("That doesn't look like a business card. Try again, or type it in."); draft.c.review = false; openEditor(null, true); return; }
    draft.c = fromAi(j, draft.c);
    if (!(SAMPLE && AI_IMG)) draft.c.review = true;
    if (await uprightPhoto(photo, j.rotation)) { draft.frontBlob = photo.keep; }
    status(""); openEditor(null, true);
  } catch (e) { status(esc(aiErr(e))); openEditor(null, true); }
}
async function rereadWithBack(file) {
  if (!draft) return;
  try { draft.back = await prepPhoto(file); draft.backBlob = draft.back.keep; } catch { toast("That photo couldn't be opened"); return; }
  draft.c.back = ""; renderEditImgs(); $("addBack").textContent = "Retake back side";
  if (!canRead()) return;
  $("editBanner").innerHTML = '<div class="qitem"><div class="spin"></div><span>Reading both sides…</span></div>';
  try {
    const cur = collectForm();
    const j = await aiRead([draft.front ? draft.front.ai : draft.frontBlob, draft.back.ai].filter(Boolean));
    const r = fromAi(j, cur);
    if (draft.front && await uprightPhoto(draft.front, j.rotation)) draft.frontBlob = draft.front.keep;
    if (await uprightPhoto(draft.back, j.rotation_back)) { draft.backBlob = draft.back.keep; renderEditImgs(); }
    // keep what the person typed; fill gaps from the new read
    const merged = Object.assign({}, r);
    ["name", "title", "company", "website", "linkedin", "address", "city", "country", "products", "notes", "place", "event", "introducedBy"].forEach(k => { if (cur[k]) merged[k] = cur[k]; });
    merged.phones = dedupe([...(cur.phones || []), ...(r.phones || [])], p => BC.last10(p.number));
    merged.emails = dedupe([...(cur.emails || []), ...(r.emails || [])], e => e.toLowerCase());
    merged.tags = cur.tags; merged.metAt = cur.metAt; merged.followUp = cur.followUp;
    draft.c = merged; fillForm(merged); $("editBanner").innerHTML = bannerFor(r);
  } catch (e) { $("editBanner").innerHTML = '<p class="muted small">' + esc(aiErr(e)) + "</p>"; }
}
const dedupe = (arr, key) => { const s = new Set(); return arr.filter(x => { const k = key(x); if (!k || s.has(k)) return false; s.add(k); return true; }); };

async function scanStack(files) {
  if (!canRead()) { toast("Stack scanning needs card reading, which isn't available here"); return; }
  location.hash = "#scan";
  const items = [...files].map((f, i) => ({ f, i, st: "Waiting", name: "" }));
  const draw = () => {
    $("queue").innerHTML = items.map(it => '<div class="qitem glass">' + (it.url ? '<img src="' + it.url + '" alt="">' : "") + (it.st === "Reading" ? '<div class="spin"></div>' : "") +
      "<span><strong>" + esc(it.name || "Card " + (it.i + 1)) + '</strong><br><span class="muted small">' + esc(it.st) + "</span></span></div>").join("");
  };
  draw();
  let ok = 0;
  for (const it of items) {
    try {
      const ph = await prepPhoto(it.f); const blob = ph.keep; it.url = URL.createObjectURL(blob); it.st = "Reading"; draw();
      const j = await aiRead([ph.ai]);
      if (j && j.is_card === false) { it.st = "Not a card, skipped"; draw(); continue; }
      const c = fromAi(j, baseNew()); c.review = true;
      if (ASSETS) { try { c.front = (await ASSETS.upload(blob, { type: "image/jpeg" })).id; } catch {} }
      await save(c); ok++;
      it.name = c.name || c.company; it.st = "Saved. Check it later in To check."; draw();
    } catch (e) {
      it.st = aiErr(e); draw();
      if (e && (e.code === "not_granted" || e.code === "rate_limited")) break;
    }
  }
  toast(ok + (ok === 1 ? " card saved" : " cards saved"));
  if (ok) { filter = "review"; renderList(); }
}

const scanAny = f => LS.get("whose", "other") === "mine" ? scanMine(f) : scanSingle(f);
$("camFront").addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; if (f) scanAny(f); });
$("pickOne").addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; if (f) scanAny(f); });
$("camMine").addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; if (f) scanMine(f); });
$("pickMany").addEventListener("change", e => { const fs = [...e.target.files]; e.target.value = ""; if (fs.length === 1) scanSingle(fs[0]); else if (fs.length) scanStack(fs); });
// several cards in one photo
const GROUP_PROMPT = READ_PROMPT.replace("You are reading photos of one business card or event badge (front, and back if a second photo is given).", "This photo shows SEVERAL business cards laid out together. Read each card separately; never mix details between cards.")
  .replace("Reply with only one JSON object, exactly these keys:", 'Reply with only JSON: {"cards":[ one object per card, each with exactly these keys: ]}. The keys for each card:');
$("pickGroup").addEventListener("change", async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  if (!canRead()) { toast("Reading several cards needs card reading, which isn't available here"); return; }
  location.hash = "#scan";
  status('<div class="qitem"><div class="spin"></div><span>Finding each card…</span></div>');
  let src, all = [];
  try { src = await loadPixels(f, 3000); if (window.SCAN && src.img) { all = SCAN.findCards(src.img, 12).map(x => ({ quad: x.quad, fine: true })); if (all.length < 2) all = SCAN.detect(src.img, { minFrac: 0.02 }); } } catch { status("That photo couldn't be opened."); return; }
  if (all.length >= 2) {
    const items = all.slice(0, 12).map((q, i) => ({ i, st: "Waiting", name: "", photo: { src, quad: SCAN.inset(q.quad, q.fine ? 0.008 : 0.02), found: true } }));
    const draw = () => { $("queue").innerHTML = items.map(it => '<div class="qitem glass">' + (it.url ? '<img src="' + it.url + '" alt="">' : "") + (it.st === "Reading" ? '<div class="spin"></div>' : "") + "<span><strong>" + esc(it.name || "Card " + (it.i + 1)) + '</strong><br><span class="muted small">' + esc(it.st) + "</span></span></div>").join(""); };
    status(all.length + " cards found. Reading each one on its own…"); draw();
    let n = 0;
    for (const it of items) {
      try {
        await renderPhoto(it.photo); it.url = URL.createObjectURL(it.photo.keep); it.st = "Reading"; draw();
        const j = await aiRead([it.photo.ai]);
        if (j && j.is_card === false) { it.st = "Not a card, skipped"; draw(); continue; }
        const c = fromAi(j, baseNew()); c.review = true;
        if (ASSETS) { try { c.front = (await ASSETS.upload(it.photo.keep, { type: "image/jpeg" })).id; } catch {} }
        await save(c); n++; it.name = c.name || c.company; it.st = "Saved as its own contact. Check it in To check."; draw();
      } catch (e3) { it.st = aiErr(e3); draw(); if (e3 && (e3.code === "not_granted" || e3.code === "rate_limited")) break; }
    }
    status(n + (n === 1 ? " card" : " cards") + " saved as separate contacts, each with its own photo.");
    if (n) { filter = "review"; renderList(); }
    return;
  }
  if (!(SAMPLE && AI_IMG)) { status("The cards seem to touch, so they couldn't be told apart. Lay them out with a gap between them and try again, or scan them one at a time."); return; }
  // cards touching or overlapping: let Claude find them in the whole photo
  const blob = await blobOf(src.canvas, 0.85);
  status('<div class="qitem"><img src="' + URL.createObjectURL(blob) + '" alt=""><div class="spin"></div><span>The cards touch, so reading them from the whole photo…</span></div>');
  try {
    const j = await SAMPLE.json(GROUP_PROMPT, { images: [blob], modelTier: "default" });
    const list = (j && Array.isArray(j.cards) ? j.cards : []).filter(x => x && x.is_card !== false && (x.name || x.company || (x.emails || []).length));
    if (!list.length) { status("No cards found in that photo. Try a closer photo with the cards flat and apart."); return; }
    let photoId = "";
    if (ASSETS) { try { photoId = (await ASSETS.upload(blob, { type: "image/jpeg" })).id; } catch {} }
    let n = 0;
    for (const x of list) { const c = fromAi(x, baseNew()); c.review = true; c.front = photoId; try { await save(c); n++; } catch { break; } }
    status(n + (n === 1 ? " card" : " cards") + " found and saved. Check each one in To check.");
    filter = "review"; renderList();
  } catch (e2) { status(esc(aiErr(e2))); }
});

// QR codes and badges
function loadJsQR() {
  if (window.jsQR) return Promise.resolve(window.jsQR);
  return new Promise((res, rej) => {
    const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js";
    s.onload = () => res(window.jsQR); s.onerror = rej; document.head.appendChild(s);
  });
}
async function decodeQr(file) {
  const jsQR = await loadJsQR();
  let src;
  try { src = await createImageBitmap(file); } catch { src = await new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = URL.createObjectURL(file); }); }
  for (const max of [1400, 900, 2000]) {
    const k = Math.min(1, max / Math.max(src.width, src.height));
    const cv = document.createElement("canvas"); cv.width = Math.round(src.width * k); cv.height = Math.round(src.height * k);
    const g = cv.getContext("2d"); g.drawImage(src, 0, 0, cv.width, cv.height);
    const img = g.getImageData(0, 0, cv.width, cv.height);
    const r = jsQR(img.data, cv.width, cv.height, { inversionAttempts: "attemptBoth" });
    if (r && r.data) return r.data;
  }
  return "";
}
$("pickQr").addEventListener("change", async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  location.hash = "#scan";
  status('<div class="qitem"><div class="spin"></div><span>Looking for a QR code…</span></div>');
  let text = "";
  try { text = await decodeQr(f); } catch {}
  const c = text && BC.fromQrText(text);
  if (c) {
    const b = baseNew(); ["event", "place", "metAt", "lastTouch"].forEach(k => { if (b[k] && !c[k]) c[k] = b[k]; });
    if (!c.metAt) c.metAt = BC.today();
    draft = { c, frontBlob: null, backBlob: null, isNew: true }; status(""); openEditor(null, true); return;
  }
  if (text && /^https:\/\//i.test(text)) { status('That QR code is a web link, not a contact: <span class="v">' + esc(text.slice(0, 120)) + "</span>. Open it yourself if you trust it."); return; }
  status("No contact QR code found, so reading the badge text instead…");
  scanSingle(f);
});

$("camBack").addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; if (!$("sh-edit").hidden && draft) rereadWithBack(f); else if (openId) backForContact(f); });
async function backForContact(file) {
  const c0 = contacts.find(x => x.id === openId); if (!c0) return;
  toast("Finding the edges…");
  let ph; try { ph = await prepPhoto(file); } catch { toast("That photo couldn't be opened"); return; }
  let backId = "";
  if (ASSETS) { try { backId = (await ASSETS.upload(ph.keep, { type: "image/jpeg" })).id; } catch {} }
  if (!backId) { toast("The back photo couldn't be stored here"); return; }
  let c = Object.assign({}, contacts.find(x => x.id === c0.id) || c0, { back: backId });
  if (canRead()) {
    try {
      const j = await aiRead([ph.ai]);
      if (j && j.is_card !== false) {
        const r = fromAi(j, {});
        ["name", "title", "company", "website", "linkedin", "address", "city", "country", "products", "nameNative", "companyNative", "lang"].forEach(k => { if (!c[k] && r[k]) c[k] = r[k]; });
        c.phones = dedupe([...(c.phones || []), ...r.phones], p => BC.last10(p.number));
        c.emails = dedupe([...(c.emails || []), ...r.emails], x => x.toLowerCase());
        if (r.original) c.original = [c.original, "Back:\n" + r.original].filter(Boolean).join("\n");
        if (r.translation) c.translation = [c.translation, "Back:\n" + r.translation].filter(Boolean).join("\n");
      }
    } catch (e) { toast(aiErr(e)); }
  }
  const old = c0.back;
  await save(c);
  if (old && old !== backId && ASSETS) ASSETS.delete(old).catch(() => {});
  toast("Back side added. Anything new on it was added too.");
}
$("addBack").addEventListener("click", () => $("camBack").click());
$("typeIn").addEventListener("click", () => { draft = { c: baseNew(), frontBlob: null, backBlob: null, isNew: true }; openEditor(null, true); });

function renderScanNote() {
  if (STANDALONE) $("scanSub").textContent = "Read on your phone, then check and save.";
  $("groupBtn").setAttribute("aria-disabled", String(!canRead()));
  renderOcrLangs();
  $("askOpen").hidden = !SAMPLE;
  $("askOpen").querySelector(".ic").innerHTML = svg("spark");
  $("aiNote").textContent = SAMPLE && AI_IMG
    ? "Cards are read by Claude on your account. The first time, Claude asks if this app may use it."
    : PHONE_READ ? "Cards are read on your phone, free and private: nothing leaves it. Check each card before you save; fancy or handwritten fonts may need a fix. The first scan downloads the reader once."
    : SAMPLE === null || !AI_IMG ? "AI reading isn't available in this view, so you can type cards in by hand. Open the app signed in to Claude to scan." : "";
  $("stackBtn").setAttribute("aria-disabled", String(!canRead()));
}

// whose card, and saved quality
function renderScanPrefs() {
  const who = LS.get("whose", "other"), q = LS.get("quality", "standard");
  $("whoseSeg").innerHTML = [["other", "Their card"], ["mine", "My own card"]].map(([k, n]) => '<button type="button" data-w="' + k + '" aria-pressed="' + (k === who) + '">' + n + "</button>").join("");
  $("qualSeg").innerHTML = Object.entries(QUALITY).map(([k, v]) => '<button type="button" data-q="' + k + '" aria-pressed="' + (k === q) + '">' + v.name + "</button>").join("");
  $("qualNote").textContent = QUALITY[q].name + ": " + QUALITY[q].size + ". The card is still read at full detail; this only sets the photo you keep.";
  $("bigLabel").textContent = who === "mine" ? "Take a photo of your own card" : "Take a photo of the card";
}
$("whoseSeg").addEventListener("click", e => { const b = e.target.closest("[data-w]"); if (b) { LS.set("whose", b.dataset.w); renderScanPrefs(); } });
$("qualSeg").addEventListener("click", e => { const b = e.target.closest("[data-q]"); if (b) { LS.set("quality", b.dataset.q); renderScanPrefs(); } });

// event mode
function renderEvent() {
  const e = ev(); $("evOn").checked = !!e.on; $("evName").value = e.name || ""; $("evPlace").value = e.place || ""; $("evFields").hidden = !e.on;
}
["evOn", "evName", "evPlace"].forEach(id => $(id).addEventListener("input", () => {
  LS.set("event", { on: $("evOn").checked, name: $("evName").value.trim(), place: $("evPlace").value.trim() }); $("evFields").hidden = !$("evOn").checked;
}));

// ---------- editor ----------
function phoneRow(p) {
  p = p || { label: "mobile", number: "" };
  return '<div class="multi"><select aria-label="Phone type">' + Object.keys(LABELS).map(k => '<option value="' + k + '"' + (k === p.label ? " selected" : "") + ">" + LABELS[k] + "</option>").join("") +
    '</select><input type="tel" aria-label="Phone number" value="' + esc(p.number) + '"><button type="button" class="x" aria-label="Remove">×</button></div>';
}
function emailRow(e) { return '<div class="multi e"><input type="email" aria-label="Email" value="' + esc(e || "") + '"><button type="button" class="x" aria-label="Remove">×</button></div>'; }
$("e_phones").addEventListener("click", e => { if (e.target.classList.contains("x")) e.target.parentElement.remove(); });
$("e_emails").addEventListener("click", e => { if (e.target.classList.contains("x")) e.target.parentElement.remove(); });
$("addPhone").addEventListener("click", () => $("e_phones").insertAdjacentHTML("beforeend", phoneRow()));
$("addEmail").addEventListener("click", () => $("e_emails").insertAdjacentHTML("beforeend", emailRow()));
$("fuQuick").innerHTML = [["Tomorrow", 1], ["In 3 days", 3], ["In a week", 7], ["In a month", 30], ["None", 0]].map(([n, d]) => '<button type="button" data-d="' + d + '">' + n + "</button>").join("");
$("fuQuick").addEventListener("click", e => { const b = e.target.closest("[data-d]"); if (b) $("e_followUp").value = +b.dataset.d ? BC.addDays(BC.today(), +b.dataset.d) : ""; });

const F = ["prefix", "name", "nameNative", "title", "company", "companyNative", "website", "linkedin", "address", "city", "country", "products", "metAt", "followUp", "place", "event", "introducedBy", "notes", "lang", "original", "translation"];
function fillForm(c) {
  F.forEach(k => { $("e_" + k).value = c[k] || ""; });
  $("e_tags").value = (c.tags || []).join(", ");
  $("e_stars").value = String(c.stars || 0);
  const bdd = (c.dates || []).find(k => /birthday/i.test(k.label || "")), other = (c.dates || []).find(k => k !== bdd);
  $("e_bday").value = bdd ? (bdd.date.startsWith("--") ? "2000" + bdd.date.slice(1) : bdd.date) : ""; $("e_bdayNoYear").checked = !!(bdd && bdd.date.startsWith("--"));
  $("e_kdLabel").value = other ? other.label : ""; $("e_kdDate").value = other ? other.date.replace(/^--/, "2000-") : "";
  $("e_phones").innerHTML = (c.phones && c.phones.length ? c.phones : [{ label: "mobile", number: "" }]).map(phoneRow).join("");
  $("e_emails").innerHTML = (c.emails && c.emails.length ? c.emails : [""]).map(emailRow).join("");
  const hasNative = !!(c.nameNative || c.companyNative || c.original);
  document.querySelectorAll("#editForm .native").forEach(l => l.hidden = !hasNative);
  $("e_origWrap").hidden = !(c.original || c.translation || c.lang);
}
function collectForm() {
  const c = Object.assign({}, draft ? draft.c : BC.blank());
  F.forEach(k => { c[k] = $("e_" + k).value.trim(); });
  c.stars = +$("e_stars").value || 0;
  const bd = $("e_bday").value, kd = $("e_kdDate").value, kl = $("e_kdLabel").value.trim();
  c.dates = [bd && { label: "Birthday", date: $("e_bdayNoYear").checked ? "--" + bd.slice(5) : bd }, kd && { label: kl || "Key date", date: kd }].filter(Boolean);
  c.tags = $("e_tags").value.split(",").map(s => s.trim()).filter(Boolean);
  c.phones = [...$("e_phones").querySelectorAll(".multi")].map(r => ({ label: r.querySelector("select").value, number: r.querySelector("input").value.trim() })).filter(p => p.number);
  c.emails = [...$("e_emails").querySelectorAll("input")].map(i => i.value.trim()).filter(Boolean);
  const intro = c.introducedBy && contacts.find(o => o.id !== c.id && (o.name || "").trim().toLowerCase() === c.introducedBy.toLowerCase());
  c.introducedById = intro ? intro.id : "";
  return c;
}
function renderEditImgs() {
  const u = [];
  if (draft.frontBlob) u.push(["front", URL.createObjectURL(draft.frontBlob)]); else if (draft.c.front) u.push(["", BLOB + draft.c.front]);
  if (draft.backBlob) u.push(["back", URL.createObjectURL(draft.backBlob)]); else if (draft.c.back) u.push(["", BLOB + draft.c.back]);
  $("editImgs").innerHTML = u.map(([side, s]) => '<figure class="side"><img src="' + esc(s) + '" alt="Card photo, ' + (side || "saved") + ' side">' +
    (side && draft[side] ? '<figcaption>' + (draft[side].found ? "Edges found" : "Edges not found") + ' · <button type="button" class="linkbtn" data-adj="' + side + '">Adjust edges</button></figcaption>' : "") + "</figure>").join("");
}
$("editImgs").addEventListener("click", e => { const b = e.target.closest("[data-adj]"); if (b) openCrop(draft[b.dataset.adj], async () => { draft[b.dataset.adj + "Blob"] = draft[b.dataset.adj].keep; renderEditImgs(); $("readAgain").hidden = !(SAMPLE && AI_IMG); }); });

// ---------- drag the corners ----------
let cropState = null;
function openCrop(photo, done) {
  const s = photo.src.canvas;
  const quad = photo.quad ? photo.quad.map(p => p.slice()) : [[s.width * .08, s.height * .08], [s.width * .92, s.height * .08], [s.width * .92, s.height * .92], [s.width * .08, s.height * .92]];
  cropState = { photo, done, quad, orig: photo.quad, drag: -1 };
  openSheet("sh-crop"); drawCrop();
}
function cropScale() { const cv = $("cropCv"), s = cropState.photo.src.canvas; const W = Math.min(cv.parentElement.clientWidth || 340, 720); const k = W / s.width; cv.width = Math.round(s.width * k); cv.height = Math.round(s.height * k); return k; }
function drawCrop() {
  if (!cropState) return;
  const cv = $("cropCv"), g = cv.getContext("2d"), k = cropScale(); cropState.k = k;
  g.drawImage(cropState.photo.src.canvas, 0, 0, cv.width, cv.height);
  const q = cropState.quad.map(p => [p[0] * k, p[1] * k]);
  g.fillStyle = "rgba(0,0,0,.45)"; g.beginPath(); g.rect(0, 0, cv.width, cv.height); g.moveTo(q[0][0], q[0][1]); for (let i = 3; i >= 0; i--) g.lineTo(q[i][0], q[i][1]); g.closePath(); g.fill("evenodd");
  g.strokeStyle = "#0a84ff"; g.lineWidth = 3; g.beginPath(); q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.stroke();
  for (const p of q) { g.beginPath(); g.arc(p[0], p[1], 13, 0, 7); g.fillStyle = "#fff"; g.fill(); g.lineWidth = 3; g.stroke(); }
}
function cropPt(e) { const r = $("cropCv").getBoundingClientRect(); return [(e.clientX - r.left) / cropState.k, (e.clientY - r.top) / cropState.k]; }
$("cropCv").addEventListener("pointerdown", e => {
  if (!cropState) return; const p = cropPt(e); let best = -1, bd = 40 / cropState.k;
  cropState.quad.forEach((q, i) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; best = i; } });
  cropState.drag = best; if (best >= 0) { $("cropCv").setPointerCapture(e.pointerId); e.preventDefault(); }
});
$("cropCv").addEventListener("pointermove", e => {
  if (!cropState || cropState.drag < 0) return; const s = cropState.photo.src.canvas, p = cropPt(e);
  cropState.quad[cropState.drag] = [Math.max(0, Math.min(s.width, p[0])), Math.max(0, Math.min(s.height, p[1]))]; drawCrop();
});
$("cropCv").addEventListener("pointerup", () => { if (cropState) cropState.drag = -1; });
$("cropWhole").addEventListener("click", () => { const s = cropState.photo.src.canvas; cropState.quad = [[0, 0], [s.width, 0], [s.width, s.height], [0, s.height]]; drawCrop(); });
$("cropReset").addEventListener("click", () => { if (cropState.orig) { cropState.quad = cropState.orig.map(p => p.slice()); drawCrop(); } });
$("cropApply").addEventListener("click", async () => {
  const st = cropState; if (!st) return;
  st.photo.quad = window.SCAN ? SCAN.order(st.quad) : st.quad; st.photo.found = true;
  $("cropApply").disabled = true;
  try { await renderPhoto(st.photo); closeSheet("sh-crop"); cropState = null; await st.done(); } finally { $("cropApply").disabled = false; }
});
addEventListener("resize", () => { if (cropState && !$("sh-crop").hidden) drawCrop(); });
$("readAgain").addEventListener("click", async () => {
  if (!draft || !SAMPLE) return;
  $("readAgain").hidden = true;
  $("editBanner").innerHTML = '<div class="qitem"><div class="spin"></div><span>Reading again…</span></div>';
  try {
    const cur = collectForm();
    const j = await aiRead([draft.front && draft.front.ai, draft.back && draft.back.ai].filter(Boolean));
    const r = fromAi(j, cur);
    ["notes", "place", "event", "introducedBy", "tags", "metAt", "followUp", "stars"].forEach(k => { r[k] = cur[k]; });
    draft.c = r; fillForm(r); $("editBanner").innerHTML = bannerFor(r);
  } catch (e) { $("editBanner").innerHTML = '<p class="muted small">' + esc(aiErr(e)) + "</p>"; }
});
function openEditor(c, fromScan) {
  if (c) draft = { c: Object.assign({}, c), frontBlob: null, backBlob: null, isNew: false };
  $("editTitle").textContent = draft.isNew ? (draft.c.name ? "Check the details" : "New contact") : "Edit contact";
  $("editBanner").innerHTML = bannerFor(draft.c);
  $("addBack").hidden = false; $("addBack").textContent = draft.backBlob || draft.c.back ? "Retake back side" : "Add back side";
  $("readAgain").hidden = true;
  fillForm(draft.c); renderEditImgs();
  $("eventList").innerHTML = [...new Set(contacts.map(x => x.event).filter(Boolean))].map(x => '<option value="' + esc(x) + '">').join("");
  $("peopleList").innerHTML = contacts.filter(x => x.name).map(x => '<option value="' + esc(x.name) + '">').join("");
  openSheet("sh-edit"); $("sh-edit").querySelector(".sheetbody").scrollTop = 0;
}
$("editForm").addEventListener("submit", async e => {
  e.preventDefault();
  const c = collectForm();
  if (!c.name && !c.company && !c.phones.length && !c.emails.length) { toast("Add at least a name, company, phone or email"); return; }
  const dup = draft.isNew && BC.findDuplicate(contacts, c);
  if (dup) {
    const merge = await ask("You already have " + (dup.name || dup.company), "Add these details to that contact instead of making a new one?", "Add to it");
    if (merge) {
      const m = Object.assign({}, dup);
      ["title", "company", "website", "linkedin", "address", "city", "country", "products", "nameNative", "companyNative", "lang", "original", "translation", "event", "place", "introducedBy", "followUp"].forEach(k => { if (c[k] && !m[k]) m[k] = c[k]; else if (c[k] && ["title", "company", "followUp", "event"].includes(k)) m[k] = c[k]; });
      m.phones = dedupe([...(dup.phones || []), ...c.phones], p => BC.last10(p.number));
      m.emails = dedupe([...(dup.emails || []), ...c.emails], x => x.toLowerCase());
      m.tags = [...new Set([...(dup.tags || []), ...c.tags])];
      m.notes = [dup.notes, c.notes].filter(Boolean).join("\n\n");
      m.lastTouch = BC.today();
      draft.c = m; draft.isNew = false; Object.assign(c, m);
    }
  }
  $("saveBtn").disabled = true;
  try {
    if (ASSETS) {
      if (draft.frontBlob && !c.front) { try { c.front = (await ASSETS.upload(draft.frontBlob, { type: "image/jpeg" })).id; } catch {} }
      if (draft.backBlob && !c.back) { try { c.back = (await ASSETS.upload(draft.backBlob, { type: "image/jpeg" })).id; } catch {} }
    }
    c.review = false; delete c.confidence; delete c.blurry; delete c.langTip;
    const isNew = draft.isNew;
    await save(c);
    closeSheet("sh-edit"); status(""); $("queue").innerHTML = "";
    toast(isNew ? "Saved to your book" : "Saved");
    if (isNew && ev().on) { location.hash = "#scan"; return; }
    location.hash = "#cards"; openDetail(c.id);
  } catch {} finally { $("saveBtn").disabled = false; }
});

// ---------- voice notes ----------
let listening = false, rec = null;
function setupMic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const can = false; // an in-app mic is shown only when it surely works; the iPhone keyboard mic always does
  $("micBtn").hidden = true;
  $("micHint").textContent = "Tip: tap the microphone on your iPhone keyboard to speak your notes.";
  if (DICT) {
    DICT.onFinal(({ text }) => { const t = $("e_notes"); t.value = (t.value ? t.value : text.replace(/^\s+/, "")) + (t.value ? text : ""); });
    DICT.onState(({ state }) => { listening = state !== "idle"; $("micBtn").classList.toggle("on", listening); });
  }
}
function stopMic() { if (DICT && DICT.active()) DICT.stop().catch(() => {}); if (rec) { try { rec.stop(); } catch {} rec = null; } $("micBtn").classList.remove("on"); }
$("micBtn").addEventListener("click", () => {
  if (DICT) {
    if (DICT.active()) { DICT.stop().catch(() => {}); return; }
    DICT.start().catch(e => { if (e && e.code === "not_granted") { $("micHint").textContent = "Voice notes are off. Tap the microphone on your keyboard instead."; } else if (e && e.code !== "stopped" && e.code !== "dismissed") $("micHint").textContent = "Voice notes aren't available right now. Tap the microphone on your keyboard instead."; });
    return;
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return;
  if (rec) { stopMic(); return; }
  rec = new SR(); rec.continuous = true; rec.interimResults = false; rec.lang = navigator.language || "en-IN";
  rec.onresult = ev2 => { for (let i = ev2.resultIndex; i < ev2.results.length; i++) if (ev2.results[i].isFinal) { const t = $("e_notes"); t.value = (t.value ? t.value + " " : "") + ev2.results[i][0].transcript.trim(); } };
  rec.onerror = ev2 => { if (ev2.error === "not-allowed" || ev2.error === "audio-capture") $("micHint").textContent = "Voice notes aren't allowed here. Tap the microphone on your iPhone keyboard instead."; stopMic(); };
  rec.onend = () => { rec = null; $("micBtn").classList.remove("on"); };
  try { rec.start(); $("micBtn").classList.add("on"); } catch { stopMic(); }
});

// ---------- record a talk: live transcript into notes ----------
let talk = null;
function talkCan() { return !!DICT || !!(window.SpeechRecognition || window.webkitSpeechRecognition); }
function openTalk(c) {
  talk = { id: c.id, on: false, rec: null, offs: [] };
  $("talkText").value = ""; $("talkMsg").textContent = "Tap in the box, then the microphone on your iPhone keyboard, and speak. Ask the other person first.";
  $("talkGo").hidden = true; $("talkSave").textContent = SAMPLE ? "Add to notes and summarise" : "Add to notes";
  $("talkGo").hidden = !talkCan(); $("talkGo").textContent = "Start recording";
  $("talkWho").textContent = c.name || c.company || "this contact";
  openSheet("sh-talk");
}
function talkStop() {
  if (!talk) return; talk.on = false; $("talkGo").textContent = "Start recording"; $("talkGo").classList.remove("danger");
  if (DICT && DICT.active()) DICT.stop().catch(() => {});
  if (talk.rec) { try { talk.rec.stop(); } catch {} talk.rec = null; }
}
$("talkGo").addEventListener("click", () => {
  if (!talk) return;
  if (talk.on) { talkStop(); return; }
  talk.on = true; $("talkGo").textContent = "Stop"; $("talkMsg").textContent = "Listening…";
  const add = t => { const box = $("talkText"); box.value = (box.value ? box.value.replace(/\s+$/, "") + " " : "") + String(t).trim(); box.scrollTop = box.scrollHeight; };
  if (DICT) {
    if (!talk.offs.length) talk.offs.push(DICT.onFinal(({ text }) => { if (talk && talk.on) add(text); }), DICT.onState(({ state, reason }) => { if (talk && state === "idle" && talk.on) { talk.on = false; $("talkGo").textContent = "Start recording"; $("talkMsg").textContent = reason === "hidden" ? "Stopped when you left the app. Tap Start to go on." : "Stopped."; } }));
    DICT.start().catch(e => { talk.on = false; $("talkGo").textContent = "Start recording"; $("talkMsg").textContent = e && e.code === "not_granted" ? "The microphone isn't allowed for this app." : "Recording couldn't start here."; });
    return;
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const startRec = () => {
    const r = new SR(); r.continuous = true; r.interimResults = false; r.lang = navigator.language || "en-IN";
    r.onresult = ev => { for (let i = ev.resultIndex; i < ev.results.length; i++) if (ev.results[i].isFinal) add(ev.results[i][0].transcript); };
    r.onerror = ev => { if (ev.error === "not-allowed" || ev.error === "audio-capture") { talk.on = false; $("talkMsg").textContent = "The microphone isn't allowed here. Use the microphone on your keyboard instead."; $("talkGo").textContent = "Start recording"; } };
    r.onend = () => { if (talk && talk.on) { try { startRec(); } catch {} } }; // Safari ends after a pause: keep going
    talk.rec = r; r.start();
  };
  try { startRec(); } catch { talk.on = false; $("talkMsg").textContent = "Recording couldn't start here."; }
});
$("talkSave").addEventListener("click", async () => {
  if (!talk) return; talkStop();
  const t = $("talkText").value.trim(); if (!t) { closeSheet("sh-talk"); return; }
  const c = contacts.find(x => x.id === talk.id); if (!c) return;
  const notes = [c.notes, "Talk on " + fmtDate(BC.today()) + ":\n" + t].filter(Boolean).join("\n\n");
  await save(Object.assign({}, c, { notes }));
  closeSheet("sh-talk"); toast("Added to notes");
  const b = $("detail").querySelector('[data-act="summ"]'); if (b && SAMPLE) b.click();
});
document.querySelectorAll("#sh-talk [data-close]").forEach(b => b.addEventListener("click", talkStop));

// ---------- what's new with my 5-star people ----------
let newsRun = null;
document.addEventListener("click", e => { if (e.target.closest("#newsOpen")) openNews(); });
function openNews() { openSheet("sh-news"); if (!newsRun) $("newsBody").innerHTML = '<p class="muted small">This looks up public news for up to 10 of your 5-star people, oldest checked first. You decide what to change.</p>'; }
$("newsGo").addEventListener("click", async () => {
  if (!SAMPLE || !AI_WEB) { $("newsBody").innerHTML = '<p class="muted">Web checks need Claude with web search, which isn\'t available here.</p>'; return; }
  const list = contacts.filter(c => c.stars === 5).sort((a, b) => (a.newsAt || "").localeCompare(b.newsAt || "")).slice(0, 10);
  newsRun = { results: [] }; $("newsGo").disabled = true;
  const draw = () => { $("newsBody").innerHTML = newsRun.results.map((r, i) => '<div class="group"><h4>' + esc(r.c.name || r.c.company) + "</h4>" +
      (r.st ? '<div class="fr"><div class="spin"></div><span class="v">' + esc(r.st) + "</span></div>" : '<div class="fr"><div><span class="v">' + esc(r.summary || "Nothing new found.") + "</span>" +
      (r.changed ? '<span class="k">They may now be: ' + esc([r.title, r.company].filter(Boolean).join(", ")) + "</span>" : "") +
      (r.sources || []).filter(s => /^https:\/\//i.test(s.url)).slice(0, 3).map(s => '<a class="k" href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title || s.url) + "</a>").join("") + "</div>" +
      (r.changed && !r.applied ? '<button class="cp" data-newsapply="' + i + '">Update</button>' : r.applied ? '<span class="k">Updated</span>' : "") + "</div>") + "</div>").join(""); };
  for (const c of list) {
    const r = { c, st: "Checking…" }; newsRun.results.push(r); draw();
    try {
      const j = await SAMPLE.json("Find recent public news about this business person, from the last 12 months: " + [c.name, c.title, c.company, c.city || BC.countryOf(c)].filter(Boolean).join(", ") +
        '. Check for a new job or company, a promotion, and company news. If you can\'t be sure it is the same person, say so and set changed false. Reply with only JSON: {"summary":"one or two sentences","changed":false,"current_title":"","current_company":"","sources":[{"url":"","title":""}]}', { modelTier: "default", webSearch: true, cache: false });
      Object.assign(r, { st: "", summary: String(j.summary || ""), changed: !!j.changed && !!(j.current_title || j.current_company), title: String(j.current_title || ""), company: String(j.current_company || ""), sources: Array.isArray(j.sources) ? j.sources : [] });
      save(Object.assign({}, contacts.find(x => x.id === c.id) || c, { newsAt: BC.today(), newsSummary: r.summary })).catch(() => {});
    } catch (e2) { r.st = ""; r.summary = aiErr(e2).replace("The card couldn't be read", "This check didn't work").replace(", or type it in", ""); if (e2 && (e2.code === "rate_limited" || e2.code === "not_granted")) { draw(); break; } }
    draw();
  }
  $("newsGo").disabled = false;
});
$("newsBody").addEventListener("click", async e => {
  const b = e.target.closest("[data-newsapply]"); if (!b || !newsRun) return;
  const r = newsRun.results[+b.dataset.newsapply]; const c = contacts.find(x => x.id === r.c.id) || r.c;
  const note = "Was " + [c.title, c.company].filter(Boolean).join(", ") + " (updated " + fmtDate(BC.today()) + ")";
  await save(Object.assign({}, c, { title: r.title || c.title, company: r.company || c.company, notes: [c.notes, note].filter(Boolean).join("\n") }));
  r.applied = true; b.replaceWith(Object.assign(document.createElement("span"), { className: "k", textContent: "Updated" }));
});

// ---------- live scan: waits for a steady card, then takes the photo ----------
let live = null;
async function openLive() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast("The live camera isn't available here. Use Take a photo instead."); return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }); }
  catch (e) { toast(e && e.name === "NotFoundError" ? "No camera found." : "The live camera isn't available here. Use Take a photo instead."); return; }
  const v = $("liveVideo"); v.srcObject = stream; v.setAttribute("playsinline", ""); v.muted = true; await v.play().catch(() => {});
  live = { stream, prev: null, prevQuad: null, steady: 0, timer: 0 };
  $("liveMsg").textContent = "Hold the card inside the frame…"; openSheet("sh-live");
  const cv = document.createElement("canvas"), g = cv.getContext("2d");
  const tick = () => {
    if (!live) return;
    const W = v.videoWidth, Hh = v.videoHeight;
    if (W && Hh) {
      const k = 320 / Math.max(W, Hh); cv.width = Math.round(W * k); cv.height = Math.round(Hh * k);
      g.drawImage(v, 0, 0, cv.width, cv.height);
      let img = null; try { img = g.getImageData(0, 0, cv.width, cv.height); } catch {}
      if (img) {
        const diff = SCAN.frameDiff(live.prev, img.data); live.prev = img.data.slice();
        const q = (SCAN.detect(img, { work: 320 })[0] || {}).quad || null;
        drawLiveQuad(q, cv.width, cv.height);
        if (q && diff < 6 && SCAN.sameQuad(q, live.prevQuad, cv.width, cv.height)) live.steady++; else live.steady = 0;
        live.prevQuad = q;
        $("liveMsg").textContent = !q ? "Hold the card inside the frame…" : live.steady < 3 ? "Card found. Hold still…" : "Taking the photo…";
        if (live.steady >= 4) { captureLive(); return; }
      }
    }
    live.timer = setTimeout(tick, 220);
  };
  tick();
}
function drawLiveQuad(q, w, h) {
  const o = $("liveOverlay"), v = $("liveVideo"); o.width = v.clientWidth; o.height = v.clientHeight;
  const g = o.getContext("2d"); g.clearRect(0, 0, o.width, o.height); if (!q) return;
  const k = Math.min(o.width / w, o.height / h), ox = (o.width - w * k) / 2, oy = (o.height - h * k) / 2;
  g.strokeStyle = "#30d158"; g.lineWidth = 4; g.beginPath();
  q.forEach((p, i) => i ? g.lineTo(ox + p[0] * k, oy + p[1] * k) : g.moveTo(ox + p[0] * k, oy + p[1] * k)); g.closePath(); g.stroke();
}
function stopLive() { if (!live) return; clearTimeout(live.timer); live.stream.getTracks().forEach(t => t.stop()); $("liveVideo").srcObject = null; live = null; }
async function captureLive() {
  const v = $("liveVideo"); const cv = document.createElement("canvas"); cv.width = v.videoWidth; cv.height = v.videoHeight;
  cv.getContext("2d").drawImage(v, 0, 0); stopLive(); closeSheet("sh-live");
  const blob = await blobOf(cv, 0.92); if (blob) scanAny(blob);
}
$("liveShoot").addEventListener("click", () => { if (live) captureLive(); });
document.querySelectorAll("#sh-live [data-close]").forEach(b => b.addEventListener("click", stopLive));
$("liveOpen").addEventListener("click", openLive);

// ---------- trip planner: people in a city ----------
function renderTrip() {
  const q = $("tripCity").value.trim().toLowerCase();
  const cities = {}; contacts.forEach(c => { const k = (c.city || "").trim(); if (k) cities[k] = (cities[k] || 0) + 1; });
  $("tripList").innerHTML = Object.keys(cities).sort().map(k => '<option value="' + esc(k) + '">').join("");
  if (!q) { $("tripOut").innerHTML = '<p class="muted small">' + Object.keys(cities).length + " cities in your book. Your top cities: " + esc(Object.entries(cities).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => k + " " + n).join(", ")) + "</p>"; return; }
  const here = contacts.filter(c => (c.city || "").toLowerCase().includes(q) || (!c.city && (c.address || "").toLowerCase().includes(q)))
    .sort((a, b) => (b.stars || 0) - (a.stars || 0) || daysSince(b.lastTouch || b.metAt) - daysSince(a.lastTouch || a.metAt));
  $("tripOut").innerHTML = '<p class="small">' + here.length + (here.length === 1 ? " person" : " people") + " there, starred and longest-unseen first.</p>" + here.slice(0, 100).map(c => rowHtml(c, "stale")).join("");
}
$("tripCity").addEventListener("input", renderTrip);
$("tripOpen").addEventListener("click", () => { openSheet("sh-trip"); renderTrip(); });
$("tripOut").addEventListener("click", () => closeSheet("sh-trip"));

// ---------- email signature and video-call background ----------
function qrCanvas(text, px) {
  qrLib = qrLib || window.qrcode; if (!qrLib) return null;
  const qr = qrLib(0, "M"); qr.addData(BC.utf8Binary(text), "Byte"); qr.make();
  const n = qr.getModuleCount(), m = 2, cell = Math.max(1, Math.floor(px / (n + m * 2)));
  const cv = document.createElement("canvas"); cv.width = cv.height = cell * (n + m * 2);
  const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = "#0b1220";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect((c + m) * cell, (r + m) * cell, cell, cell);
  return cv;
}
function renderSig() {
  const me = meAsContact(formMe()); if (!me.name) { $("sigPrev").innerHTML = '<p class="muted small">Add your name above first.</p>'; return; }
  let qr = "";
  if ($("sigQr").checked) { try { const cv = qrCanvas(BC.toVCard(me, { forQr: true }), 144); if (cv) qr = cv.toDataURL("image/png"); } catch {} }
  const s = BC.signature(me, qr);
  $("sigPrev").innerHTML = s.html; $("sigPrev").dataset.text = s.text; $("sigPrev").dataset.html = s.html;
}
$("sigQr").addEventListener("change", renderSig);
$("sigWrap").addEventListener("toggle", () => { if ($("sigWrap").open) renderSig(); });
$("sigCopy").addEventListener("click", () => {
  const html = $("sigPrev").dataset.html || "", text = $("sigPrev").dataset.text || "";
  if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
    navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) })])
      .then(() => toast("Signature copied. Paste it into your mail app's signature setting."), () => { selectSig(); });
  } else selectSig();
});
function selectSig() { const r = document.createRange(); r.selectNodeContents($("sigPrev")); const s = getSelection(); s.removeAllRanges(); s.addRange(r); try { document.execCommand("copy"); toast("Signature copied"); } catch { toast("Press and hold the signature to copy it"); } }
$("sigText").addEventListener("click", () => copy($("sigPrev").dataset.text || ""));

function drawBackground() {
  const o = formMe(), me = meAsContact(o), col = COLORS[o.color] || COLORS[0];
  const cv = document.createElement("canvas"); cv.width = 1920; cv.height = 1080; const g = cv.getContext("2d");
  const gr = g.createLinearGradient(0, 0, 1920, 1080); gr.addColorStop(0, col[0]); gr.addColorStop(1, col[1]); g.fillStyle = gr; g.fillRect(0, 0, 1920, 1080);
  g.fillStyle = "rgba(255,255,255,.08)"; [[1650, 150, 420], [200, 980, 360], [1100, 1120, 300]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); });
  const font = (w, s) => w + " " + s + "px -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
  // name and title at top left, clear of where a person usually sits
  g.fillStyle = "#fff"; g.font = font(800, 72); g.fillText(o.name || "", 96, 160);
  g.fillStyle = "rgba(255,255,255,.85)"; g.font = font(500, 38); g.fillText([o.title, o.company].filter(Boolean).join(" · "), 96, 222);
  g.font = font(500, 30); g.fillText([o.email, o.website].filter(Boolean).join("   ·   "), 96, 280);
  const qr = qrCanvas(BC.toVCard(me, { forQr: true }), 260);
  if (qr) { g.fillStyle = "#fff"; g.beginPath(); g.roundRect ? g.roundRect(1600, 64, 256, 300, 24) : g.rect(1600, 64, 256, 300); g.fill(); g.drawImage(qr, 1612, 76, 232, 232); g.fillStyle = "#1b2430"; g.font = font(600, 22); g.textAlign = "center"; g.fillText("Scan to save me", 1728, 340); g.textAlign = "left"; }
  return cv;
}
$("bgMake").addEventListener("click", async () => {
  if (!formMe().name) { toast("Add your name first"); return; }
  const cv = drawBackground(); $("bgPrev").innerHTML = ""; const im = new Image(); im.alt = "Video-call background"; im.src = cv.toDataURL("image/jpeg", 0.8); $("bgPrev").appendChild(im);
  const blob = await blobOf(cv, 0.92);
  const png = await new Promise(r => cv.toBlob(r, "image/png"));
  download(BC.safeFile(formMe().name) + " video background.png", png || blob);
});
$("qrLinkCopy").addEventListener("click", () => copy($("qrLink").textContent));

// ---------- my cards ----------
const COLORS = [["#0a84ff", "#5e5ce6"], ["#1c1c1e", "#48484a"], ["#0a8f6a", "#30c6a0"], ["#ff7a3d", "#ff2d6f"], ["#5e3bd6", "#bf5af2"], ["#0b3d91", "#1e88e5"]];
function cardById(id) { return myCards.find(c => c.id === id) || null; }
function current() { if (!loaded && !myCards.length) { const c = LS.get("cardsCache", []); if (c.length) return c.find(x => x.id === curCard) || c[0]; } return cardById(curCard) || myCards[0] || null; }
function meAsContact(m) {
  m = m || {};
  return { id: "me", name: m.name, title: m.title, company: m.company, website: m.website, linkedin: m.linkedin, address: m.address, tagline: m.tagline,
    phones: [m.mobile && { label: "mobile", number: m.mobile }, m.work && { label: "work", number: m.work }].filter(Boolean), emails: m.email ? [m.email] : [] };
}
let myColor = 0, newCardMode = false, myImage = null; // myImage: {blob} waiting to be saved
async function scanMine(file) {
  location.hash = "#mycard";
  toast("Finding the edges of your card…");
  let ph; try { ph = await prepPhoto(file); } catch { toast("That photo couldn't be opened"); return; }
  newCardMode = true; myImage = { blob: ph.keep, photo: ph };
  ["label", "name", "title", "company", "mobile", "work", "email", "website", "linkedin", "address", "tagline"].forEach(k => { $("m_" + k).value = ""; });
  $("m_label").value = "Scanned card"; $("myEditWrap").open = true; renderMyCard();
  if (!canRead()) { toast("Type your details in, your card photo is kept"); return; }
  $("myScanMsg").textContent = "Reading your card…";
  try {
    const j = await aiRead([ph.ai]);
    const r = fromAi(j, {});
    const mob = (r.phones || []).find(p => p.label === "mobile" || p.label === "whatsapp") || r.phones[0];
    const work = (r.phones || []).find(p => p !== mob);
    const vals = { name: r.name, title: r.title, company: r.company, mobile: mob ? mob.number : "", work: work ? work.number : "", email: r.emails[0] || "", website: r.website, linkedin: r.linkedin, address: [r.address, r.city].filter(Boolean).join(", ") };
    Object.entries(vals).forEach(([k, v]) => { if (v) $("m_" + k).value = v; });
    drawPreview(); $("myScanMsg").textContent = "Check your details, then tap Save card. Your printed card photo is kept with it.";
  } catch (e) { $("myScanMsg").textContent = aiErr(e); }
}
function renderMyCard() {
  const m = newCardMode ? null : current();
  $("myCards").innerHTML = myCards.map(c => '<button class="chip" data-card="' + esc(c.id) + '" aria-selected="' + (!newCardMode && m && m.id === c.id) + '">' + esc(c.label || c.name || "My card") + "</button>").join("") +
    '<button class="chip" data-card="new" aria-selected="' + (newCardMode || !myCards.length) + '">+ New card</button>';
  const v = m || {};
  if (!$("myForm").contains(document.activeElement)) {
    ["label", "name", "title", "company", "mobile", "work", "email", "website", "linkedin", "address", "tagline"].forEach(k => { $("m_" + k).value = v[k] || ""; });
    myColor = v.color || 0;
  }
  $("myDelete").hidden = !m;
  $("m_swatches").innerHTML = COLORS.map((c, i) => '<button type="button" class="sw" data-c="' + i + '" aria-label="Colour ' + (i + 1) + '" aria-pressed="' + (i === myColor) + '" style="background:linear-gradient(135deg,' + c[0] + "," + c[1] + ')"></button>').join("");
  drawPreview();
  const imgSrc = myImage && newCardMode ? URL.createObjectURL(myImage.blob) : (m && m.image ? BLOB + m.image : "");
  $("myPrinted").innerHTML = imgSrc ? '<p class="muted small">Your printed card</p><img src="' + esc(imgSrc) + '" alt="Photo of your printed card">' : "";
  if (!myCards.length && !$("myForm").contains(document.activeElement)) $("myEditWrap").open = true;
}
function formMe() {
  const o = {};
  ["label", "name", "title", "company", "mobile", "work", "email", "website", "linkedin", "address", "tagline"].forEach(k => { o[k] = $("m_" + k).value.trim(); });
  o.color = myColor; return o;
}
function drawPreview() {
  const o = formMe(), col = COLORS[o.color] || COLORS[0];
  const bc = $("bizcard"); bc.style.setProperty("--c1", col[0]); bc.style.setProperty("--c2", col[1]);
  bc.innerHTML = '<div><div class="nm">' + esc(o.name || "Your name") + '</div><div class="tt">' + esc([o.title, o.company].filter(Boolean).join(" · ") || "Title · Company") + '</div></div><div class="ct">' +
    [o.mobile, o.email, o.website].filter(Boolean).map(x => "<span>" + esc(x) + "</span>").join("") + "</div>";
  const has = o.name || o.mobile || o.email;
  $("qrBox").innerHTML = has ? qrHtml(BC.toVCard(meAsContact(o), { forQr: true }), 260) + '<p class="muted small">Point any phone camera here. It offers to add you to Contacts.</p>' : '<p class="muted">Fill in your details below and your QR code appears here.</p>';
  ["qrFull", "myDownload", "myCopy"].forEach(id => $(id).disabled = !has);
  if (!$("sigWrap").hidden || $("sigWrap").open) renderSig();
}
$("myForm").addEventListener("input", drawPreview);
$("m_swatches").addEventListener("click", e => { const b = e.target.closest("[data-c]"); if (!b) return; myColor = +b.dataset.c; $("m_swatches").querySelectorAll(".sw").forEach(s => s.setAttribute("aria-pressed", String(s === b))); drawPreview(); });
$("myCards").addEventListener("click", e => {
  const b = e.target.closest("[data-card]"); if (!b) return;
  document.activeElement && document.activeElement.blur && document.activeElement.blur();
  myImage = null; $("myScanMsg").textContent = "";
  if (b.dataset.card === "new") { newCardMode = true; myColor = 0; ["label", "name", "title", "company", "mobile", "work", "email", "website", "linkedin", "address", "tagline"].forEach(k => { const prev = current(); $("m_" + k).value = k === "label" ? "" : (prev && ["name", "mobile", "email"].includes(k) ? prev[k] || "" : ""); }); $("myEditWrap").open = true; renderMyCard(); }
  else { newCardMode = false; curCard = b.dataset.card; LS.set("curCard", curCard); renderMyCard(); }
});
$("myForm").addEventListener("submit", async e => {
  e.preventDefault();
  const o = formMe();
  if (!o.name) { toast("Add your name first"); return; }
  const m = newCardMode ? null : current();
  const doc = Object.assign({}, m || { id: "card_" + Date.now().toString(36), created: Date.now() }, o);
  if (!doc.label) doc.label = myCards.length && !m ? "Card " + (myCards.length + 1) : "Work";
  if (myImage && newCardMode && ASSETS) { try { doc.image = (await ASSETS.upload(myImage.blob, { type: "image/jpeg" })).id; } catch {} }
  try { await save(doc); newCardMode = false; myImage = null; $("myScanMsg").textContent = ""; curCard = doc.id; LS.set("curCard", curCard); document.activeElement.blur(); renderMyCard(); toast("Card saved"); } catch {}
});
$("myDelete").addEventListener("click", async () => {
  const m = current(); if (!m) return;
  if (!(await ask("Delete the " + (m.label || "card") + " card?", "Your saved contacts stay as they are.", "Delete"))) return;
  try { await remove(m.id); curCard = ""; LS.set("curCard", ""); renderMyCard(); } catch { toast("Couldn't delete. Try again."); }
});
$("qrFull").addEventListener("click", () => { const o = formMe(); showQr(BC.toVCard(meAsContact(o), { forQr: true }), o.name + (o.company ? " · " + o.company : "")); });
$("quickQr").addEventListener("click", () => { const m = current(); if (!m) { location.hash = "#mycard"; toast("Make your card first"); return; } showQr(BC.toVCard(meAsContact(m), { forQr: true }), m.name + (m.company ? " · " + m.company : "")); });
$("myDownload").addEventListener("click", () => { const o = formMe(); vcfZip([meAsContact(o)], BC.safeFile(o.name) + " card.zip"); });
$("myCopy").addEventListener("click", () => copy(BC.cardText(meAsContact(formMe()))));

// ---------- send my card ----------
let sendFor = null;
let sendKind = "card";
function openSend(c, kind) {
  sendKind = kind || "card";
  $("sendTitle").textContent = sendKind === "hello" ? "Say hello to " + (BC.firstName(c.name) || c.name || "them") : "Send my card";
  if (!myCards.length && sendKind !== "hello") { closeSheet("sh-detail"); location.hash = "#mycard"; toast("Make your card first, then send it"); return; }
  sendFor = c;
  $("s_cardWrap").hidden = !myCards.length;
  $("s_card").innerHTML = myCards.map(m => '<option value="' + esc(m.id) + '"' + (m.id === (current() || {}).id ? " selected" : "") + ">" + esc(m.label || m.name) + "</option>").join("");
  $("s_email").value = (c.emails || [])[0] || "";
  $("s_phone").value = waNumber(c) ? "+" + waNumber(c) : "";
  fillSend(); $("s_aiMsg").textContent = "";
  $("s_ai").hidden = !SAMPLE;
  openSheet("sh-send");
}
function fillSend() {
  const me = meAsContact(cardById($("s_card").value) || current());
  const m = sendKind === "hello" ? BC.helloMessage(me, sendFor) : BC.sendMessage(me, sendFor);
  $("s_subject").value = m.subject; $("s_body").value = m.body; updateSendLinks();
}
function updateSendLinks() {
  const to = $("s_email").value.trim(), subj = $("s_subject").value, body = $("s_body").value;
  const ph = $("s_phone").value.replace(/\D/g, "");
  $("s_mail").href = "mailto:" + encodeURIComponent(to).replace(/%40/g, "@") + "?subject=" + encodeURIComponent(subj) + "&body=" + encodeURIComponent(body);
  $("s_mail").setAttribute("aria-disabled", String(!to));
  $("s_wa").href = "https://wa.me/" + ph + "?text=" + encodeURIComponent(body);
  $("s_wa").setAttribute("aria-disabled", String(ph.length < 8));
}
$("s_card").addEventListener("change", fillSend);
["s_email", "s_phone", "s_subject", "s_body"].forEach(id => $(id).addEventListener("input", updateSendLinks));
$("s_copy").addEventListener("click", () => copy($("s_subject").value + "\n\n" + $("s_body").value));
["s_mail", "s_wa"].forEach(id => $(id).addEventListener("click", () => { if (sendFor) save(Object.assign({}, contacts.find(x => x.id === sendFor.id) || sendFor, { lastTouch: BC.today(), cardSent: BC.today() })).catch(() => {}); }));
$("s_ai").addEventListener("click", async () => {
  if (!SAMPLE || !sendFor) return;
  const me = meAsContact(cardById($("s_card").value) || current()), c = sendFor;
  const style = settings.style || LS.get("style", "");
  $("s_ai").disabled = true; $("s_aiMsg").textContent = "Writing…";
  const prompt = (sendKind === "hello" ? "Write a short, warm keep-in-touch email from me to a business contact I haven't spoken to for a while. Suggest a short call.\n" : "Write a short, warm follow-up email from me to a person I just met, to share my contact details.\n") +
    "Me:\n" + BC.cardText(me) + "\n\nThem:\n" + [c.name, c.title, c.company].filter(Boolean).join(", ") +
    "\nWhere and when we met: " + [c.event, c.place, c.metAt].filter(Boolean).join(", ") +
    "\nWho introduced us: " + (c.introducedBy || "nobody") + "\nMy notes from the meeting: " + (c.notes || "none") +
    (style ? "\n\nHow I write (copy the tone, length, greeting and sign-off habits, nothing else):\n" + style.slice(0, 3000) : "") +
    "\n\nRules: first person, as me. Open with \"Hi <their first name>,\" on its own line. Refer to one concrete thing from my notes if there is one. 3 to 6 sentences, no dashes, no buzzwords, at most one exclamation mark. Then my contact details as a short block. End with my first name on its own line.\n" +
    'Reply with only JSON: {"subject":"","body":""}';
  try {
    const j = await SAMPLE.json(prompt, { modelTier: "default", cache: false });
    if (j && j.body) { $("s_body").value = String(j.body); if (j.subject) $("s_subject").value = String(j.subject); updateSendLinks(); $("s_aiMsg").textContent = "Drafted. Read it over before you send."; }
    else $("s_aiMsg").textContent = "That didn't work. Try again.";
  } catch (e) { $("s_aiMsg").textContent = aiErr(e).replace("The card couldn't be read", "The draft couldn't be written").replace(", or type it in", ""); }
  finally { $("s_ai").disabled = false; }
});

// ---------- ask my network ----------
function compact(c) {
  return { id: c.id, name: c.name, title: c.title, company: c.company, city: c.city, country: c.country || BC.countryOf(c), products: c.products, tags: (c.tags || []).join(", "), event: c.event, stars: c.stars || 0, met: c.metAt, notes: String(c.notes || "").slice(0, 160) };
}
function localFind(q, limit) {
  const stop = /^(who|do|i|know|in|at|the|a|an|of|from|with|my|me|any|people|person|is|are|which|someone|anyone|works?|working|for|and|or|to|on)$/i;
  const words = q.toLowerCase().replace(/[^\p{L}\p{N}\s+]/gu, " ").split(/\s+/).filter(w => w && !stop.test(w));
  const scored = [];
  for (const c of contacts) {
    const k = searchKey(c); let s = 0;
    for (const w of words) if (k.text.includes(w)) s += 1;
    if (s) scored.push([s + (c.stars || 0) * 0.05, c]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit || 40).map(x => x[1]);
}
$("askOpen").addEventListener("click", () => { $("asknOut").innerHTML = ""; $("asknList").innerHTML = ""; openSheet("sh-askn"); setTimeout(() => $("asknQ").focus(), 50); });
$("asknForm").addEventListener("submit", async e => {
  e.preventDefault();
  const q = $("asknQ").value.trim(); if (!q || !SAMPLE) return;
  $("asknOut").innerHTML = '<div class="qitem"><div class="spin"></div><span>Searching your ' + contacts.length.toLocaleString() + " contacts…</span></div>"; $("asknList").innerHTML = "";
  const lim = await SAMPLE.limits().catch(() => null);
  const prompt = "I'm asking about my own contact book. Question: " + q +
    "\nUse the search_contacts tool, more than once with different words if useful (synonyms, related industries, the country name and its cities). Then answer in two or three short sentences, naming the best matches." +
    '\nReply with only JSON: {"answer":"","ids":["contact ids, best first, at most 15"]}';
  try {
    let j;
    if (lim && lim.tools) {
      j = await SAMPLE.json(prompt, { modelTier: "default", tools: [{ name: "search_contacts", description: "Searches my contacts by words that must appear in name, title, company, city, country, products, tags, event or notes. Returns up to 40 compact contacts with their id.", inputSchema: { type: "object", properties: { words: { type: "string", description: "A few search words" } }, required: ["words"] }, execute: inp => localFind(String(inp.words || ""), 40).map(compact) }] });
    } else {
      const pool = localFind(q, 60).map(compact);
      j = await SAMPLE.json("I'm asking about my own contact book. Question: " + q + "\nHere are the contacts a keyword search found:\n" + JSON.stringify(pool) + '\nAnswer in two or three short sentences. Reply with only JSON: {"answer":"","ids":["best matching ids, at most 15"]}', { modelTier: "default", cache: false });
    }
    const ids = (j && Array.isArray(j.ids) ? j.ids : []).map(String);
    const found = ids.map(id => contacts.find(c => c.id === id)).filter(Boolean);
    $("asknOut").innerHTML = "<p>" + esc(j && j.answer ? j.answer : "I couldn't find anyone for that.") + "</p>";
    $("asknList").innerHTML = found.map(c => rowHtml(c)).join("");
  } catch (e2) {
    const hits = localFind(q, 20);
    $("asknOut").innerHTML = '<p class="muted">' + esc(aiErr(e2).replace("The card couldn't be read", "Claude couldn't answer").replace(", or type it in", "")) + (hits.length ? " Here are keyword matches instead." : "") + "</p>";
    $("asknList").innerHTML = hits.map(c => rowHtml(c)).join("");
  }
});
$("asknList").addEventListener("click", () => closeSheet("sh-askn"));

// ---------- smart tags ----------
let tagSugg = null;
async function saveMany(list) { // writes changed contacts, keeping packs as packs
  const byChunk = {}, own = [];
  for (const c of list) (c._chunk ? (byChunk[c._chunk] = byChunk[c._chunk] || []) : own).push(c);
  for (const [cid, items] of Object.entries(byChunk)) {
    const v = chunkData[cid]; if (!v) continue;
    const upd = new Map(items.map(c => { const x = Object.assign({}, c); delete x._chunk; return [x.id, x]; }));
    const next = (v.items || []).map(x => upd.get(x.id) || x);
    await putDoc(cid, { items: next }); chunkData[cid] = { items: next };
  }
  for (const c of own) await save(c);
  if (mode === "local") applyDocs(Object.entries(localAll()));
}
$("tagGo").addEventListener("click", async () => {
  if (!SAMPLE) { $("tagOut").innerHTML = '<p class="muted small">Smart tags need Claude, which isn\'t available here.</p>'; return; }
  const todo = contacts.filter(c => !(c.tags || []).length).slice(0, 300);
  if (!todo.length) { $("tagOut").innerHTML = '<p class="muted small">Every contact already has tags.</p>'; return; }
  $("tagGo").disabled = true; tagSugg = {};
  try {
    for (let i = 0; i < todo.length; i += 100) {
      $("tagOut").innerHTML = '<p class="muted small">Looking at ' + Math.min(i + 100, todo.length) + " of " + todo.length + "…</p>";
      const lines = todo.slice(i, i + 100).map(c => [c.id, c.company, c.title, c.products, c.city, c.country || BC.countryOf(c), c.event].map(x => String(x || "").replace(/[|\n]/g, " ")).join("|")).join("\n");
      const j = await SAMPLE.json("Suggest up to 3 short tags for each business contact: one for industry (like Pharma API, Textiles, Banking), the country, and the event if given. Lines are id|company|title|products|city|country|event.\n" + lines + '\nReply with only JSON: {"<id>":["tag","tag"]}', { modelTier: "quick", cache: false });
      for (const [id, tags] of Object.entries(j || {})) if (Array.isArray(tags)) tagSugg[id] = tags.map(t => String(t).trim()).filter(Boolean).slice(0, 3);
    }
    const n = Object.keys(tagSugg).length;
    const sample2 = Object.entries(tagSugg).slice(0, 6).map(([id, t]) => { const c = contacts.find(x => x.id === id); return c ? "<li>" + esc((c.name || c.company) + ": " + t.join(", ")) + "</li>" : ""; }).join("");
    $("tagOut").innerHTML = "<p class=\"small\">Suggestions for " + n + " contacts, for example:</p><ul class=\"small\">" + sample2 + '</ul><div class="row2"><button class="btn primary" id="tagApply">Add tags to ' + n + '</button><button class="btn glass" id="tagDrop">Discard</button></div>';
  } catch (e2) { $("tagOut").innerHTML = '<p class="muted small">' + esc(aiErr(e2).replace("The card couldn't be read", "Tags couldn't be suggested").replace(", or type it in", "")) + "</p>"; }
  finally { $("tagGo").disabled = false; }
});
$("tagOut").addEventListener("click", async e => {
  if (e.target.id === "tagDrop") { tagSugg = null; $("tagOut").innerHTML = ""; }
  if (e.target.id === "tagApply" && tagSugg) {
    e.target.disabled = true;
    const list = Object.entries(tagSugg).map(([id, t]) => { const c = contacts.find(x => x.id === id); return c && Object.assign({}, c, { tags: [...new Set((c.tags || []).concat(t))] }); }).filter(Boolean);
    try { await saveMany(list); $("tagOut").innerHTML = '<p class="small">Tags added to ' + list.length + " contacts.</p>"; tagSugg = null; }
    catch { $("tagOut").innerHTML = '<p class="muted small">Some tags couldn\'t be saved. Try again.</p>'; }
  }
});

// ---------- meeting brief ----------
let briefFor = null, briefCtl = null;
function renderBrief(text, sources, c) {
  const out = [];
  let ul = null;
  for (const raw of String(text || "").split("\n")) {
    const line = raw.trim();
    if (!line) { ul = null; continue; }
    if (/^#{1,4}\s/.test(line)) { ul = null; out.push("<h4>" + esc(line.replace(/^#+\s*/, "").replace(/\*\*/g, "")) + "</h4>"); }
    else if (/^[-*•]\s/.test(line)) { if (!ul) { ul = []; out.push(ul); } ul.push("<li>" + esc(line.replace(/^[-*•]\s*/, "").replace(/\*\*/g, "")) + "</li>"); }
    else { ul = null; out.push("<p>" + esc(line.replace(/\*\*/g, "")) + "</p>"); }
  }
  let h = out.map(x => Array.isArray(x) ? "<ul>" + x.join("") + "</ul>" : x).join("");
  const mine = [c.metAt && "You met on " + fmtDate(c.metAt) + (c.place ? " at " + c.place : "") + (c.event ? " (" + c.event + ")" : ""), c.introducedBy && "Introduced by " + c.introducedBy, c.notes && "Your notes: " + c.notes].filter(Boolean);
  if (mine.length) h += "<h4>From your own notes</h4><ul>" + mine.map(x => "<li>" + esc(x) + "</li>").join("") + "</ul>";
  const src = (sources || []).filter(s => s && /^https:\/\//i.test(s.url));
  if (src.length) h += '<h4>Sources</h4><div class="src">' + src.slice(0, 8).map(s => '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title || s.url) + "</a>").join("") + "</div>";
  $("briefBody").innerHTML = '<p class="muted small">AI summary from public sources. Check key facts before you rely on them.</p>' + h;
}
function openBrief(c) {
  briefFor = c; $("briefTitle").textContent = "Brief on " + (c.name || c.company || "this contact");
  openSheet("sh-brief");
  if (c.brief) renderBrief(c.brief, c.briefSources, c); else makeBrief();
}
async function makeBrief() {
  const c = briefFor; if (!c) return;
  if (!SAMPLE) { $("briefBody").innerHTML = '<p class="muted">Briefs need Claude, which isn\'t available in this view.</p>'; return; }
  if (briefCtl) briefCtl.abort();
  briefCtl = new AbortController();
  $("briefBody").innerHTML = '<div class="qitem"><div class="spin"></div><span>' + (AI_WEB ? "Looking them up on the web…" : "Thinking…") + "</span></div>";
  const site = BC.companySite(c);
  const prompt = "Prepare me for a business meeting with this person. Use only public information." +
    "\nPerson: " + [c.name, c.title].filter(Boolean).join(", ") + "\nCompany: " + [c.company, site].filter(Boolean).join(", ") + (c.address ? "\nCity or address on their card: " + c.address : "") +
    "\n\nWrite these sections, each starting with '## ' and using short '- ' bullets:" +
    "\n## Who they are (role, background, what they are known for; if you can't find this exact person, say so plainly and don't guess)" +
    "\n## Company snapshot (what it does, size, revenue, founded, headquarters, key numbers, with the year of each figure)" +
    "\n## Recent news (last 12 months, with month and year)" +
    "\n## What they likely care about" +
    "\n## Smart questions to ask (5)" +
    "\n## How to approach and talk with them" +
    "\n## Watch-outs" +
    "\nKeep it under 380 words. Plain text, no tables." + (AI_WEB ? "" : " You can't search the web, so say which facts may be out of date.");
  try {
    const r = await SAMPLE(prompt, Object.assign({ modelTier: "default", cache: false, signal: briefCtl.signal, onText: ({ text }) => renderBrief(text, [], c) }, AI_WEB ? { webSearch: true } : {}));
    renderBrief(r.text, r.sources, c);
    const cur = contacts.find(x => x.id === c.id) || c;
    const srcs = (r.sources || []).filter(s => s && /^https:\/\//i.test(s.url)).slice(0, 8).map(s => ({ url: s.url, title: String(s.title || "") }));
    save(Object.assign({}, cur, { brief: r.text, briefAt: BC.today(), briefSources: srcs })).catch(() => {});
    briefFor = Object.assign({}, cur, { brief: r.text });
  } catch (e) {
    if (e && e.code === "cancelled") return;
    $("briefBody").innerHTML = '<p class="muted">' + esc(aiErr(e).replace("The card couldn't be read", "The brief couldn't be made").replace(", or type it in", "")) + "</p>";
  }
}
$("briefRedo").addEventListener("click", makeBrief);
$("briefCopy").addEventListener("click", () => copy($("briefBody").innerText));

// ---------- more: nudges, style, lock, backup ----------
function renderMore() {
  const d = nudgeDays();
  $("nudgeDays").innerHTML = [30, 60, 90, 180].map(n => '<button type="button" data-n="' + n + '" aria-pressed="' + (n === d) + '">' + (n < 180 ? n + " days" : "6 months") + "</button>").join("");
  if (document.activeElement !== $("styleSample")) $("styleSample").value = settings.style || LS.get("style", "");
  const on = !!LS.get("lockHash", "");
  $("lockState").textContent = on ? "A passcode is on. The app locks when you open it and after 2 minutes away." : "No passcode set.";
  $("lockSet").textContent = on ? "Change passcode" : "Set a passcode";
  $("lockOff").hidden = !on; $("lockNow").hidden = !on;
  const lb = settings.lastBackup || LS.get("lastBackup", "");
  $("lastBackup").textContent = lb ? "Last full backup: " + whenText(lb) + "." : contacts.length ? "No full backup yet. Save one now and then, and keep it in iCloud Drive or Google Drive." : "";
  if (STANDALONE) $("homeStep1").textContent = "Open this page in Safari on your iPhone.";
  if (STANDALONE) $("expVcf").textContent = "Save all to iPhone Contacts (.vcf)";
  $("countLine").textContent = contacts.length + (contacts.length === 1 ? " contact" : " contacts") + " and " + myCards.length + (myCards.length === 1 ? " card of your own." : " cards of your own.");
  $("whereKept").textContent = mode === "db"
    ? "In your own Claude account, in a private space only you can open. They follow you to any device where you open this app signed in. A copy is also kept on this phone, so the app opens fast and works with no signal; changes made offline upload by themselves later. Card photos are stored with the app; only you and people you make editors of it could list them, and you haven't shared it."
    : mode === "local" && STANDALONE ? "On this phone only, inside this app. Nothing is sent anywhere. Keep the app on your Home Screen so iPhone doesn't clear it, and save a full backup now and then to iCloud Drive or Google Drive."
    : mode === "local" ? "In this browser on this device only. If you clear Safari data they go, so make a backup now and then." : "Connecting…";
}
$("nudgeDays").addEventListener("click", e => { const b = e.target.closest("[data-n]"); if (!b) return; LS.set("nudgeDays", +b.dataset.n); save(Object.assign({}, settings, { id: "settings", nudgeDays: +b.dataset.n })).catch(() => {}); settings.nudgeDays = +b.dataset.n; renderMore(); renderList(); });
$("styleSave").addEventListener("click", () => { const v = $("styleSample").value.trim(); LS.set("style", v); save(Object.assign({}, settings, { id: "settings", style: v })).then(() => toast("Style saved")).catch(() => {}); });

$("expVcf").addEventListener("click", () => { if (!contacts.length) { toast("No contacts yet"); return; } vcfZip(contacts, "My card book contacts.zip"); });
$("expCsv").addEventListener("click", () => { if (!contacts.length) { toast("No contacts yet"); return; } download("My card book for Google Contacts.csv", BC.toGoogleCsv(contacts)); });
function markBackedUp() {
  const at = new Date().toISOString(); LS.set("lastBackup", at);
  settings.lastBackup = at; save(Object.assign({}, settings, { id: "settings", lastBackup: at })).catch(() => {});
  renderMore();
}
$("expJson").addEventListener("click", async () => {
  if (!contacts.length && !myCards.length) { toast("Nothing to back up yet"); return; }
  const ok = await download("My card book backup " + BC.today() + ".json", JSON.stringify(BC.makeBackup(contacts, myCards, settings)));
  if (ok) { markBackedUp(); toast("Backup saved: " + contacts.length.toLocaleString() + " contacts"); }
});
const photoIds = () => { const s = new Set(); contacts.forEach(c => { if (c.front) s.add(c.front); if (c.back) s.add(c.back); }); myCards.forEach(m => { if (m.image) s.add(m.image); }); return [...s]; };
$("expZip").addEventListener("click", async () => {
  if (!contacts.length && !myCards.length) { toast("Nothing to back up yet"); return; }
  const ids = photoIds();
  if (ids.length > 600 && !(await ask("Back up " + ids.length.toLocaleString() + " card photos?", "That's about " + Math.round(ids.length * 0.18) + " MB and can take a few minutes. Keep the app open while it works.", "Back up"))) return;
  const files = [], bad = [];
  for (let i = 0; i < ids.length; i++) {
    if (i % 10 === 0) impProgress(i, ids.length, "Collecting photos " + i.toLocaleString() + " of " + ids.length.toLocaleString() + "…");
    try { const r = /^p_/.test(ids[i]) ? { ok: true, arrayBuffer: async () => { const b = await IDB.getFrom("photos", ids[i]); if (!b) throw 0; return b.arrayBuffer(); } } : await fetch(BLOB + encodeURIComponent(ids[i])); if (!r.ok) throw 0; files.push({ name: "photos/" + ids[i] + ".jpg", bytes: new Uint8Array(await r.arrayBuffer()) }); }
    catch { bad.push(ids[i]); }
  }
  const j = BC.makeBackup(contacts, myCards, settings, { photos: files.length });
  files.unshift({ name: "backup.json", text: JSON.stringify(j) });
  impProgress(1, 1, "Packing…");
  const ok = await download("My card book backup with photos " + BC.today() + ".zip", BC.zip(files));
  $("impMsg").textContent = ok ? "Backup saved: " + contacts.length.toLocaleString() + " contacts and " + (files.length - 1).toLocaleString() + " photos." + (bad.length ? " " + bad.length + " photos couldn't be read and were left out." : "") : "";
  if (ok) markBackedUp();
});
function loadXlsx() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise((res, rej) => {
    const s1 = document.createElement("script");
    s1.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
    s1.onload = () => res(window.XLSX);
    s1.onerror = () => { const s2 = document.createElement("script"); s2.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"; s2.onload = () => res(window.XLSX); s2.onerror = rej; document.head.appendChild(s2); };
    document.head.appendChild(s1);
  });
}
function impProgress(done, total, label) {
  $("impMsg").innerHTML = '<span>' + esc(label) + '</span><span class="bar"><i style="width:' + (total ? Math.round(done / total * 100) : 0) + '%"></i></span>';
}
let importing = false;
function readAs(f, how) {
  if (how === "text" && f.text) return f.text();
  if (how === "buf" && f.arrayBuffer) return f.arrayBuffer();
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); how === "text" ? r.readAsText(f) : r.readAsArrayBuffer(f); });
}
async function readImport(f) {
  const name = f.name || "";
  if (/\.zip$/i.test(name)) {
    const parts = await BC.unzip(new Uint8Array(await readAs(f, "buf")));
    const bj = parts.find(p => /(^|\/)backup\.json$/i.test(p.name));
    const vcf = parts.filter(p => /\.vcf$/i.test(p.name));
    if (bj) {
      const j = JSON.parse(new TextDecoder().decode(bj.bytes));
      const photos = new Map(); parts.forEach(p => { const m = p.name.match(/^photos\/(.+)\.jpg$/); if (m && p.ok) photos.set(m[1], p.bytes); });
      return { list: (j.contacts || []).map(c => BC.normalize(Object.assign(BC.blank(), c))), cards: j.myCards || [], backup: j, photos, damaged: parts.filter(p => !p.ok).length };
    }
    if (vcf.length) return { list: vcf.flatMap(p => BC.parseVCards(new TextDecoder().decode(p.bytes))), cards: [] };
    throw { code: "empty_zip" };
  }
  if (/\.(xlsx|xls)$/i.test(name)) {
    const X = await loadXlsx();
    const wb = X.read(await readAs(f, "buf"), { type: "array", cellDates: false });
    let all = [];
    for (const sn of wb.SheetNames) {
      const rows = X.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: "" });
      const hi = rows.findIndex(r => r.filter(x => String(x).trim()).length >= 2);
      if (hi < 0) continue;
      all = all.concat(BC.contactsFromRows(rows[hi], rows.slice(hi + 1)));
    }
    return { list: all, cards: [] };
  }
  const text = await readAs(f, "text");
  if (/\.json$/i.test(name) || /^\s*\{/.test(text)) { const j = JSON.parse(text); return { list: (j.contacts || []).map(c => BC.normalize(Object.assign(BC.blank(), c))), cards: j.myCards || [], backup: j.app === "cardbook" ? j : null }; }
  if (/BEGIN:VCARD/i.test(text)) return { list: BC.parseVCards(text), cards: [] };
  return { list: BC.contactsFromCsv(text), cards: [] };
}
async function bulkImport(list, cards) {
  const idx = BC.dupIndex(contacts);
  const knownIds = new Set(contacts.map(c => c.id));
  const fresh = []; let merged = 0, skipped = 0;
  const freshIdx = BC.dupIndex([]);
  for (const c0 of list) {
    const c = Object.assign({}, c0); delete c._chunk;
    if (!/^c_[a-z0-9]+$/i.test(c.id || "")) c.id = BC.uid();
    while (knownIds.has(c.id) && !idx.find(c)) c.id = BC.uid();
    if (knownIds.has(c.id) || idx.find(c)) { skipped++; continue; }
    const same = freshIdx.find(c);
    if (same) { BC.mergeInto(same, c); merged++; continue; }
    fresh.push(c); freshIdx.add(c); knownIds.add(c.id);
  }
  if (mode === "db" && navigator.onLine === false) return { added: 0, merged, skipped, failed: "There's no connection. Import when you're back online.", total: list.length };
  const { done, failed } = await savePacks(fresh);
  for (const m of cards) if (m && /^card_/.test(m.id || "") && !cardById(m.id)) { try { await putDoc(m.id, Object.assign({}, m, { id: undefined })); } catch {} }
  if (mode === "local") applyDocs(Object.entries(localAll()));
  return { added: done, merged, skipped, failed, total: list.length };
}
// Restore a backup from this app: adds what's missing, updates what's newer in the backup, deletes nothing.
function restorePlan(list) {
  const here = new Map(contacts.map(c => [c.id, c]));
  const plan = { add: [], update: [], same: 0, older: 0 };
  const idx = BC.dupIndex(contacts);
  for (const c of list) {
    const h = here.get(c.id);
    if (!h) { if (idx.find(c)) plan.same++; else plan.add.push(c); continue; }
    if ((c.updated || 0) > (h.updated || 0)) plan.update.push(Object.assign({}, c, { _was: h }));
    else if ((c.updated || 0) < (h.updated || 0)) plan.older++; else plan.same++;
  }
  return plan;
}
async function photoBack(id, photos) {
  if (!id || !photos || !photos.has(id) || !ASSETS) return id;
  if (/^p_/.test(id) && await IDB.getFrom("photos", id)) return id;
  if (!/^p_/.test(id)) { try { const r = await fetch(BLOB + encodeURIComponent(id), { method: "HEAD" }); if (r.ok) return id; } catch {} }
  try { return (await ASSETS.upload(new Blob([photos.get(id)], { type: "image/jpeg" }), { type: "image/jpeg" })).id; } catch { return id; }
}
async function restoreBackup(r, plan) {
  const items = plan.add.concat(plan.update);
  // photos for items that need them
  if (r.photos && r.photos.size) {
    let k = 0;
    for (const c of items) {
      if (!c.front && !c.back) continue;
      if (++k % 5 === 0) impProgress(k, items.length, "Putting photos back…");
      c.front = await photoBack(c.front, r.photos); c.back = await photoBack(c.back, r.photos);
    }
  }
  // take updated items out of where they're kept now, one save per pack
  const byChunk = new Map();
  for (const c of plan.update) { const w = c._was; if (w._chunk) { if (!byChunk.has(w._chunk)) byChunk.set(w._chunk, new Set()); byChunk.get(w._chunk).add(c.id); } else await delDoc(c.id); }
  for (const [ch, ids] of byChunk) { const v = chunkData[ch]; if (!v) continue; const rest = (v.items || []).filter(x => !ids.has(x.id)); chunkData[ch] = { items: rest }; if (rest.length) await putDoc(ch, { items: rest }); else await delDoc(ch); }
  const clean = items.map(c => { const o = Object.assign({}, c); delete o._was; delete o._chunk; return o; });
  const res = await savePacks(clean);
  for (const m of r.cards || []) if (m && /^card_/.test(m.id || "")) {
    const h = cardById(m.id);
    if (!h || (m.updated || m.created || 0) > (h.updated || h.created || 0)) { const b = Object.assign({}, m); delete b.id; if (r.photos && b.image) b.image = await photoBack(b.image, r.photos); try { await putDoc(m.id, b); } catch {} }
  }
  const s = (r.backup && r.backup.settings) || {};
  if (Object.keys(s).length) { const ns = Object.assign({}, settings, s, { id: "settings" }); try { await save(ns); } catch {} }
  if (mode === "local") applyDocs(Object.entries(localAll()));
  return res;
}
async function savePacks(list) {
  const packs = []; let cur = [], size = 0;
  for (const c of list) {
    const n = JSON.stringify(c).length;
    if (cur.length && (size + n > 150000 || cur.length >= 400)) { packs.push(cur); cur = []; size = 0; }
    cur.push(c); size += n;
  }
  if (cur.length) packs.push(cur);
  let done = 0, failed = false;
  const stamp = Date.now().toString(36);
  for (let i = 0; i < packs.length; i++) {
    impProgress(done, list.length, "Saving " + done.toLocaleString() + " of " + list.length.toLocaleString() + "…");
    try { await putDoc("b_" + stamp + "_" + String(i).padStart(4, "0"), { items: packs[i] }); done += packs[i].length; }
    catch (e) { failed = e && e.code === "quota_exceeded" ? "Storage is full, so the rest weren't saved." : "The connection dropped. Restore the same file again to add the rest; nothing will be doubled."; break; }
  }
  return { done, failed };
}
// After a restore, check that every contact from the file is in the book.
function confirmAll(ids, tries) {
  return new Promise(res => {
    let n = 0;
    const look = () => { const have = new Set(contacts.map(c => c.id)); const missing = ids.filter(id => !have.has(id)).length; if (!missing || ++n >= tries) res(missing); else setTimeout(look, 700); };
    look();
  });
}
const whenText = iso => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "an unknown date"; };
$("impFile").addEventListener("change", async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f || importing) return;
  importing = true;
  impProgress(0, 1, "Reading " + f.name + "…");
  try {
    let r;
    try { r = await readImport(f); }
    catch (err) {
      $("impMsg").textContent = err && err.code === "deflate_unsupported" ? "This phone can't open that compressed file. Open the .zip in the Files app and pick the backup.json inside instead."
        : err instanceof SyntaxError ? "That backup file is cut short or damaged, so nothing was restored. Try the file again, or an older backup."
        : "That file couldn't be read. Use a .vcf, .csv, .xlsx, .zip or a backup from this app.";
      return;
    }
    if (r.backup) {
      const chk = BC.checkBackup(r.backup);
      if (!chk.ok) { $("impMsg").textContent = chk.reason === "not_backup" ? "That file isn't a backup from this app." : "That backup doesn't match its own record (it may be cut short or edited), so nothing was restored. Try an older backup."; return; }
      const plan = restorePlan(r.list);
      const cardsToDo = (r.cards || []).filter(m => m && /^card_/.test(m.id || "") && (!cardById(m.id) || (m.updated || m.created || 0) > (cardById(m.id).updated || cardById(m.id).created || 0)));
      const lines = [];
      lines.push("Made " + whenText(chk.at) + ", with " + chk.n.toLocaleString() + (chk.n === 1 ? " contact" : " contacts") + (chk.m ? " and " + chk.m + " of your own cards" : "") + ".");
      lines.push(plan.add.length.toLocaleString() + " will be added and " + plan.update.length.toLocaleString() + " updated where the backup is newer.");
      if (plan.older) lines.push(plan.older.toLocaleString() + " are newer here and stay as they are.");
      lines.push("Nothing in your book is deleted.");
      if (r.damaged) lines.push(r.damaged + " photos in the file are damaged and will be skipped.");
      if (cardsToDo.length) lines.splice(2, 0, cardsToDo.length + (cardsToDo.length === 1 ? " of your own cards" : " of your own cards") + " will be put back.");
      if (!plan.add.length && !plan.update.length && !cardsToDo.length) { $("impMsg").textContent = "Everything in that backup is already in your book."; return; }
      $("impMsg").textContent = "";
      if (!(await ask("Restore this backup?", lines.join(" "), "Restore"))) return;
      const res = await restoreBackup(r, plan);
      impProgress(1, 1, "Checking…");
      const missing = await confirmAll(r.list.map(c => c.id), mode === "db" ? 12 : 1);
      $("impMsg").textContent = "Restored: " + plan.add.length.toLocaleString() + " added, " + plan.update.length.toLocaleString() + " updated. " +
        (res.failed ? res.failed : missing ? missing.toLocaleString() + " from the file aren't showing yet; they may still be uploading." : "Checked: every contact in the backup is in your book.");
      return;
    }
    if (!r.list.length && !r.cards.length) { $("impMsg").textContent = "No contacts found in that file."; return; }
    const res = await bulkImport(r.list, r.cards);
    $("impMsg").textContent = "Added " + res.added.toLocaleString() + (res.added === 1 ? " contact" : " contacts") +
      (res.merged ? ", merged " + res.merged.toLocaleString() + " repeats in the file" : "") +
      (res.skipped ? ", skipped " + res.skipped.toLocaleString() + " already in your book" : "") + "." +
      (res.failed ? " " + res.failed : "");
  } finally { importing = false; }
});

// lock
let unlocked = false, entry = "", lockStage = "check", newPin = "";
async function hash(pin, salt) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + ":" + pin));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}
function drawDots() { $("lockDots").querySelectorAll("b").forEach((d, i) => d.classList.toggle("f", i < entry.length)); }
$("lockPad").innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => '<button type="button" data-k="' + n + '">' + n + "</button>").join("") +
  '<button type="button" class="t" data-k="x">Cancel</button><button type="button" data-k="0">0</button><button type="button" class="t" data-k="del">Delete</button>';
function showLock(stage) {
  lockStage = stage || "check"; entry = ""; drawDots();
  $("lockTitle").textContent = lockStage === "check" ? "Enter your passcode" : lockStage === "new" ? "Choose a 6-digit passcode" : "Enter it again";
  $("lockMsg").textContent = lockStage === "check" ? "Your cards are locked." : "You'll need it each time you open the app on this device.";
  $("lockPad").querySelector('[data-k="x"]').style.visibility = lockStage === "check" ? "hidden" : "visible";
  $("lock").hidden = false;
}
async function keyIn(k) {
  if (k === "x") { $("lock").hidden = true; return; }
  if (k === "del") { entry = entry.slice(0, -1); drawDots(); return; }
  if (entry.length >= 6) return;
  entry += k; drawDots();
  if (entry.length < 6) return;
  const pin = entry;
  if (lockStage === "check") {
    const h = await hash(pin, LS.get("lockSalt", ""));
    if (h === LS.get("lockHash", "")) { unlocked = true; $("lock").hidden = true; entry = ""; drawDots(); }
    else { $("lockDots").classList.add("shake"); setTimeout(() => { $("lockDots").classList.remove("shake"); entry = ""; drawDots(); }, 420); $("lockMsg").textContent = "That's not it. Try again."; }
  } else if (lockStage === "new") { newPin = pin; showLock("confirm"); }
  else {
    if (pin !== newPin) { newPin = ""; showLock("new"); $("lockMsg").textContent = "Those didn't match. Choose again."; return; }
    const salt = [...crypto.getRandomValues(new Uint8Array(12))].map(x => x.toString(16).padStart(2, "0")).join("");
    const h = await hash(pin, salt);
    LS.set("lockHash", h); LS.set("lockSalt", salt); newPin = ""; unlocked = true; $("lock").hidden = true;
    save(Object.assign({}, settings, { id: "settings", lockHash: h, lockSalt: salt })).catch(() => {});
    toast("Passcode on"); renderMore();
  }
}
$("lockPad").addEventListener("click", e => { const b = e.target.closest("[data-k]"); if (b) keyIn(b.dataset.k); });
addEventListener("keydown", e => { if ($("lock").hidden) return; if (/^\d$/.test(e.key)) keyIn(e.key); else if (e.key === "Backspace") keyIn("del"); });
$("lockSet").addEventListener("click", () => showLock("new"));
$("lockNow").addEventListener("click", () => { unlocked = false; showLock("check"); });
$("lockOff").addEventListener("click", async () => {
  if (!(await ask("Turn off the passcode?", "Anyone holding your unlocked phone could then open your cards.", "Turn off"))) return;
  LS.set("lockHash", ""); LS.set("lockSalt", "");
  const s = Object.assign({}, settings, { id: "settings" }); delete s.lockHash; delete s.lockSalt;
  save(s).catch(() => {}); toast("Passcode off"); renderMore();
});
let hiddenAt = 0;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (LS.get("lockHash", "") && hiddenAt && Date.now() - hiddenAt > 120000) { unlocked = false; showLock("check"); }
});

// ---------- render all ----------
function renderAll() {
  dataVer++;
  if (location.hash === "#myqr" && !qrOpened && current()) { qrOpened = true; openMyQr(); }
  renderList(); renderMore();
  if (!$("v-mycard").hidden || !document.activeElement || !$("myForm").contains(document.activeElement)) renderMyCard();
  if (openId && !$("sh-detail").hidden) renderDetail();
}

// ---------- keep work across a reload of a new version ----------
function hotState() {
  return { editor: !$("sh-edit").hidden && draft ? { c: collectForm(), isNew: draft.isNew } : null, my: formMe(), newCardMode };
}
function start(d) {
  d = d || {};
  applySky(); renderEvent(); renderScanPrefs(); route(); renderAll();
  if (LS.get("lockHash", "")) showLock("check"); else unlocked = true;
  if (d.my && d.newCardMode) { newCardMode = true; }
  if (d.my) { ["label", "name", "title", "company", "mobile", "work", "email", "website", "linkedin", "address", "tagline"].forEach(k => { if (d.my[k] != null) $("m_" + k).value = d.my[k]; }); myColor = d.my.color || 0; drawPreview(); }
  if (d.editor && d.editor.c) { draft = { c: d.editor.c, frontBlob: null, backBlob: null, isNew: d.editor.isNew }; openEditor(null); }
  connect();
}
const hot = window.claude && window.claude.hot;
if (hot) { hot.snapshot(hotState); hot.ready ? hot.ready(start) : start(hot.data || {}); } else start({});

addEventListener("claude:export", e => {
  try { e.detail.setRows("#list", contacts.map(c => ({ Name: c.name, Title: c.title, Company: c.company, Phones: (c.phones || []).map(p => p.number).join(", "), Emails: (c.emails || []).join(", "), Met: c.metAt, Event: c.event, Place: c.place, Notes: c.notes }))); } catch {}
});
}
