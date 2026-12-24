// Reading a card on the phone: QR code first, then the card turned upright, then the text read as separate
// pieces (so a logo or QR code beside a line doesn't get glued onto it), then the pieces sorted into fields.
// Pure logic: the text reader and QR reader are passed in, so the same code runs in the app and in tests.
var READER = (function () {
  "use strict";
  const ROT = (typeof SCAN !== "undefined" && SCAN) || (typeof require === "function" ? require("./scan.js") : null);
  const BCx = () => (typeof BC !== "undefined" && BC) || (typeof require === "function" ? require("./lib.js") : null);

  function resize(img, long) {
    const k = long / Math.max(img.width, img.height);
    if (Math.abs(k - 1) < 0.02) return img;
    const W = Math.max(1, Math.round(img.width * k)), H = Math.max(1, Math.round(img.height * k));
    const out = new Uint8ClampedArray(W * H * 4), s = img.data, w = img.width, h = img.height;
    for (let y = 0; y < H; y++) {
      const fy = Math.min(h - 1.001, (y + 0.5) / k - 0.5), y0 = Math.max(0, Math.floor(fy)), dy = Math.max(0, fy - y0);
      for (let x = 0; x < W; x++) {
        const fx = Math.min(w - 1.001, (x + 0.5) / k - 0.5), x0 = Math.max(0, Math.floor(fx)), dx = Math.max(0, fx - x0);
        const i00 = (y0 * w + x0) * 4, i01 = i00 + 4, i10 = i00 + w * 4, i11 = i10 + 4, o = (y * W + x) * 4;
        for (let c = 0; c < 3; c++) out[o + c] = (s[i00 + c] * (1 - dx) + s[i01 + c] * dx) * (1 - dy) + (s[i10 + c] * (1 - dx) + s[i11 + c] * dx) * dy;
        out[o + 3] = 255;
      }
    }
    return { data: out, width: W, height: H };
  }
  // Clockwise turn of a point, matching SCAN.rotate.
  function turnPt(p, deg, w, h) {
    if (deg === 90) return [h - 1 - p[1], p[0]];
    if (deg === 180) return [w - 1 - p[0], h - 1 - p[1]];
    if (deg === 270) return [p[1], w - 1 - p[0]];
    return [p[0], p[1]];
  }
  // The QR code's own corners say which way is up (QR codes are printed upright).
  function qrTurn(loc) {
    if (!loc) return null;
    const a = loc.topLeftCorner, b = loc.topRightCorner;
    const ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI; // 0 when upright
    const d = ((Math.round(-ang / 90) * 90) % 360 + 360) % 360;   // clockwise turn that makes it upright
    return Math.abs(((ang + 360) % 90 + 90) % 90 - 45) > 25 ? d : null; // only when clearly square-on
  }
  // Even out light and shadow: divide by the local paper colour, so a shaded half of the card reads like the rest.
  function clean(img) {
    const w = img.width, h = img.height, n = w * h, g = new Float32Array(n), s = img.data;
    for (let i = 0; i < n; i++) g[i] = 0.3 * s[i * 4] + 0.59 * s[i * 4 + 1] + 0.11 * s[i * 4 + 2];
    // dark card with light print: turn it over first
    const smp = []; for (let i = 0; i < n; i += 97) smp.push(g[i]); smp.sort((a, b) => a - b);
    const med = smp[smp.length >> 1], p3 = smp[Math.floor(smp.length * 0.03)], p97 = smp[Math.floor(smp.length * 0.97)];
    const inv = med < 140 && (p97 - med) > (med - p3) * 1.3; if (inv) for (let i = 0; i < n; i++) g[i] = 255 - g[i];
    const c = Math.max(8, Math.round(Math.max(w, h) / 120)), W = Math.ceil(w / c), H = Math.ceil(h / c);
    const cell = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { // brightest of each cell = paper
      const v = []; for (let yy = y * c; yy < Math.min(h, (y + 1) * c); yy += 2) for (let xx = x * c; xx < Math.min(w, (x + 1) * c); xx += 2) v.push(g[yy * w + xx]);
      v.sort((a, b) => a - b); cell[y * W + x] = v[Math.floor(v.length * 0.9)] || 255;
    }
    const grow = (a, r, f) => { const o = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let m = f === "max" ? 0 : 0, k = 0; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const v = a[yy * W + xx]; if (f === "max") m = Math.max(m, v); else { m += v; k++; } } o[y * W + x] = f === "max" ? m : m / k; } return o; };
    const bg = grow(grow(cell, 2, "max"), 2, "mean");
    const out = new Uint8ClampedArray(n * 4);
    const vals = new Float32Array(n);
    for (let y = 0; y < h; y++) {
      const fy = Math.min(H - 1.001, y / c - 0.5 < 0 ? 0 : y / c - 0.5), y0 = Math.floor(fy), dy = fy - y0, y1 = Math.min(H - 1, y0 + 1);
      for (let x = 0; x < w; x++) {
        const fx = Math.min(W - 1.001, x / c - 0.5 < 0 ? 0 : x / c - 0.5), x0 = Math.floor(fx), dx = fx - x0, x1 = Math.min(W - 1, x0 + 1);
        const b = (bg[y0 * W + x0] * (1 - dx) + bg[y0 * W + x1] * dx) * (1 - dy) + (bg[y1 * W + x0] * (1 - dx) + bg[y1 * W + x1] * dx) * dy;
        vals[y * w + x] = Math.min(1.2, g[y * w + x] / Math.max(30, b));
      }
    }
    // stretch so the darkest print is black and the paper white
    const sm = []; for (let i = 0; i < n; i += 53) sm.push(vals[i]); sm.sort((a, b) => a - b);
    const lo = sm[Math.floor(sm.length * 0.01)], hi = Math.min(1, sm[Math.floor(sm.length * 0.6)]);
    for (let i = 0; i < n; i++) { const v = Math.max(0, Math.min(255, (vals[i] - lo) / Math.max(0.05, hi - lo) * 255)); out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v; out[i * 4 + 3] = 255; }
    return { data: out, width: w, height: h, inverted: inv };
  }
  function fillBox(img, box, pad) {
    const [x0, y0, x1, y1] = [Math.max(0, Math.floor(box[0] - pad)), Math.max(0, Math.floor(box[1] - pad)), Math.min(img.width, Math.ceil(box[2] + pad)), Math.min(img.height, Math.ceil(box[3] + pad))];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * img.width + x) * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = 255; }
  }
  function words(data) {
    const out = [];
    const lines = [];
    for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) lines.push(l);
    if (!lines.length && data.lines) lines.push(...data.lines);
    lines.forEach((l, li) => (l.words || []).forEach(w => out.push({ text: String(w.text || ""), conf: +w.confidence || 0, x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1, li })));
    return out;
  }
  const LABEL = /^(tel|ph|phone|mob|mobile|cell|fax|off|office|direct|m|t|f|p|o|d|w|e|e-?mail|web|qq|手机|电话|传真|固话|地址|邮箱|網址|网址)[.:：]?$/i;
  // Turn the reader's words into visual pieces of text: one line, cut where there's a wide gap.
  function pieces(data, opt) {
    opt = opt || {};
    const W = words(data).filter(w => w.text.trim());
    const keep = w => {
      const t = w.text, an = (t.match(/[\p{L}\p{N}]/gu) || []).length;
      if (/^[&+\/–-]$/.test(t)) return w.conf >= 20;
      if (!an) return false;
      if (/[a-z]{3,}\.(com|in|net|org|co|io|biz|info|de|cn|ca|sg|ae|uk)\b/i.test(t)) return true;
      if (/@|www\./i.test(t)) return w.conf >= 20;
      if (/^[+(]?\d[\d()\-.]*$/.test(t) && /\d{3,}/.test(t)) return true; // the reader often gives clear digits a low score
      if (/^\+\d{1,3}$/.test(t)) return true;
      if (/\d{3,}/.test(t)) return w.conf >= 35;
      if (/[\u3040-\u30ff\u3400-\u9fff\u0900-\u0dff\u0600-\u06ff\uac00-\ud7af]/u.test(t)) return w.conf >= 40;
      if (an <= 2) return w.conf >= 70 || (LABEL.test(t) && w.conf >= 40);
      if (an >= 4 && /^\p{L}+[.,]?$/u.test(t)) return w.conf >= 30;
      return w.conf >= 45;
    };
    const byLine = new Map();
    for (const w of W) { if (!keep(w)) continue; if (!byLine.has(w.li)) byLine.set(w.li, []); byLine.get(w.li).push(w); }
    const out = [];
    for (const ws of byLine.values()) {
      ws.sort((a, b) => a.x0 - b.x0);
      const hs = ws.map(w => w.y1 - w.y0).sort((a, b) => a - b), h = hs[hs.length >> 1] || 10;
      let cur = [ws[0]];
      const flush = () => { if (cur.length) out.push(cur); cur = []; };
      for (let i = 1; i < ws.length; i++) {
        const gap = ws[i].x0 - ws[i - 1].x1, prev = cur[cur.length - 1];
        const label = cur.length === 1 && LABEL.test(prev.text) && /[\d(+]/.test(ws[i].text);
        const cjkPair = /[\u3040-\u30ff\u3400-\u9fff]$/.test(prev.text) && /^[\u3040-\u30ff\u3400-\u9fff]/.test(ws[i].text);
        if (gap > h * (cjkPair ? 2.6 : 1.6) && !label) {
          // "… (Block 2) Tel      (65) 6000 1234": the label belongs with the number
          const carry = cur.length > 1 && LABEL.test(prev.text) && /^[\d(+]/.test(ws[i].text) ? cur.pop() : null;
          flush(); if (carry) cur.push(carry);
        }
        cur.push(ws[i]);
      }
      flush();
    }
    const segs = out.map(ws => {
      const hs = ws.map(w => w.y1 - w.y0).sort((a, b) => a - b);
      const cjk = ws.every(w => /^[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]+$/u.test(w.text));
      const text = ws.map(w => w.text).join(cjk ? "" : " ").replace(/\s+/g, " ").trim();
      const conf = ws.reduce((s, w) => s + w.conf * w.text.length, 0) / Math.max(1, ws.reduce((s, w) => s + w.text.length, 0));
      return { text, h: hs[hs.length >> 1] || 0, conf, x: Math.min(...ws.map(w => w.x0)), y: Math.min(...ws.map(w => w.y0)), x1: Math.max(...ws.map(w => w.x1)), y1: Math.max(...ws.map(w => w.y1)) };
    }).map(s => { // an icon in front of an address, phone, email or web line, read as "Q", "0", "@" or "82"
      const m = s.text.match(/^(\S{1,2})\s+(?=[\d(+]|\S+@|www|[a-z0-9-]+\.(com|in|net|org)\b)/i);
      if (m && !LABEL.test(m[1]) && !/^\+\d$/.test(m[1]) && !(/^\d{1,2}$/.test(m[1]) && /^\d/.test(s.text.slice(m[0].length)) && !/@/.test(s.text))) s.text = s.text.slice(m[0].length);
      else if (m && /^[0OoQ@©®e]$/.test(m[1])) s.text = s.text.slice(m[0].length);
      return s;
    }).filter(s => (s.text.match(/[\p{L}\p{N}]/gu) || []).length >= 2 && (s.conf >= 50 || /@|\d{5,}|[a-z]{3,}\.(com|in|net|org|co|io)\b/i.test(s.text) || /[\u3400-\u9fff\u0900-\u0dff]/u.test(s.text)));
    // "… (Block 2) Tel" with its number in the next column: move the label to the number
    for (const sg of segs) {
      const m = sg.text.match(/^(.*\S)\s+(tel|ph|phone|mobile|mob|cell|fax|off|office|direct|m|t|f)[.:]?$/i); if (!m) continue;
      const nb = segs.find(x => x !== sg && /^[\d(+]/.test(x.text) && x.x > sg.x1 - 4 && x.x - sg.x1 < (sg.y1 - sg.y) * 8 && Math.min(x.y1, sg.y1) - Math.max(x.y, sg.y) > 0.4 * (sg.y1 - sg.y));
      if (nb) { sg.text = m[1]; nb.text = m[2] + " " + nb.text; }
    }
    // a label alone ("Fax") next to its number on the same row
    for (const lab of segs.filter(x => LABEL.test(x.text))) {
      const nb = segs.filter(x => x !== lab && /^[\d(+]/.test(x.text) && x.x > lab.x && x.x - lab.x1 < (lab.y1 - lab.y) * 8 && Math.min(x.y1, lab.y1) - Math.max(x.y, lab.y) > 0.4 * (lab.y1 - lab.y)).sort((a, b) => a.x - b.x)[0];
      if (nb) { nb.text = lab.text + " " + nb.text; nb.x = lab.x; lab.drop = true; }
    }
    // "山田  太郎": a name with wide spacing, read as two pieces on one row
    const isCJK = t => /^[\u3040-\u30ff\u3400-\u9fff\s]+$/.test(t);
    for (const a of segs) {
      if (a.drop || !isCJK(a.text)) continue;
      for (const b of segs) {
        if (b === a || b.drop || !isCJK(b.text) || b.x < a.x1) continue;
        const hh = Math.max(a.y1 - a.y, b.y1 - b.y);
        if (a.text.replace(/\s/g, "").length <= 3 && b.text.replace(/\s/g, "").length <= 3 && b.x - a.x1 < hh * 3 && Math.min(a.y1, b.y1) - Math.max(a.y, b.y) > 0.7 * hh && Math.abs((a.y1 - a.y) - (b.y1 - b.y)) < hh * 0.12) { a.text += " " + b.text; a.x1 = b.x1; b.drop = true; }
      }
    }
    for (let i = segs.length - 1; i >= 0; i--) if (segs[i].drop) segs.splice(i, 1);
    segs.sort((a, b) => (a.y + a.y1) / 2 - (b.y + b.y1) / 2 || a.x - b.x);
    return segs;
  }
  // How much real text a reading found: well-read words, plus an email or phone number.
  function score(data) {
    let s = 0;
    for (const w of words(data)) { const t = w.text.replace(/[^\p{L}\p{N}@.]/gu, ""); if (w.conf >= 70 && /[\p{L}\p{N}]{3,}/u.test(t)) s += Math.min(12, t.length) * (w.conf / 100); }
    const all = String(data.text || "");
    if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/.test(all)) s += 30;
    if (/\+?\d[\d\s().-]{8,}\d/.test(all)) s += 15;
    return s;
  }

  // How sharp the photo is: strength of fine detail at a fixed size (low = blurry).
  function sharpness(img) {
    const sm = resize(img, 1000), w = sm.width, h = sm.height, d = sm.data, g = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) g[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2];
    const v = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; const l = Math.abs(4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]); if (l > 2) v.push(l); }
    if (!v.length) return 0;
    v.sort((a, b) => a - b);
    return v[Math.floor(v.length * 0.99)]; // the sharpest 1% of detail: crisp print gives big steps
  }
  // img: the straightened card (RGBA), recognize(img, {lang, psm}) -> reader data, qr(img) -> {data, location} | null
  async function read(img, recognize, opt) {
    opt = opt || {};
    const langs = (opt.langs || ["eng"]).filter((l, i, a) => a.indexOf(l) === i);
    const step = opt.onStep || (() => {});
    const res = { deg: 0, how: "", qrText: "", tries: [], sharp: sharpness(img) };
    // 1. QR code: its data, where it sits, and which way is up
    let q = null;
    try { q = opt.qr ? opt.qr(resize(img, Math.min(1600, Math.max(img.width, img.height)))) : null; } catch { q = null; }
    let qbox = null;
    if (q && q.data) {
      res.qrText = String(q.data);
      const k = Math.max(img.width, img.height) / Math.min(1600, Math.max(img.width, img.height));
      const L = q.location, pts = [L.topLeftCorner, L.topRightCorner, L.bottomRightCorner, L.bottomLeftCorner].map(p => [p.x * k, p.y * k]);
      qbox = pts;
      const t = qrTurn(L); if (t !== null) { res.deg = t; res.how = "qr"; }
    }
    // 2. which way up: read small copies turned each way and keep the one with the most real text
    if (!res.how) {
      step("turn");
      const sm = clean(resize(img, 1100));
      const portrait = img.height > img.width * 1.1;
      const order = portrait ? [90, 270, 0, 180] : [0, 180, 90, 270];
      const got = {};
      for (const d of order) {
        const r = await recognize(ROT.rotate(sm, d), { lang: "eng", psm: 11 });
        got[d] = score(r); res.tries.push([d, Math.round(got[d])]);
        const ds = Object.keys(got).map(Number).sort((a, b) => got[b] - got[a]);
        // stop once the two turns of one axis have been compared and one clearly wins
        if (Object.keys(got).length >= 2 && got[ds[0]] >= 45 && got[ds[0]] >= 2.5 * (got[(ds[0] + 180) % 360] || 0) && got[(ds[0] + 180) % 360] !== undefined) break;
      }
      res.deg = Object.keys(got).map(Number).sort((a, b) => got[b] - got[a])[0] || 0;
      res.how = "text";
    }
    // 3. the full read, upright, at a size the reader likes, with the QR code painted out
    step("read");
    let up = ROT.rotate(img, res.deg);
    const long = Math.max(up.width, up.height);
    up = resize(up, Math.max(1800, Math.min(2400, long)));
    up = clean(up);
    if (qbox) {
      const k = Math.max(up.width, up.height) / Math.max(img.width, img.height);
      const P = qbox.map(p => turnPt(p, res.deg, img.width, img.height)).map(p => [p[0] * k, p[1] * k]);
      const xs = P.map(p => p[0]), ys = P.map(p => p[1]);
      const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      fillBox(up, box, (box[2] - box[0]) * 0.08);
    }
    res.upright = up;
    const main = await recognize(up, { lang: "eng", psm: 11 });
    let segs = pieces(main);
    res.conf = main.confidence || 0;
    for (const l of langs.filter(l => l !== "eng")) {
      try {
        const r = await recognize(up, { lang: l, psm: 11 });
        // keep only pieces mostly in the other script: that reader's copy of an English line is junk
        const share = t => { const L = (t.match(/\p{L}/gu) || []); return L.length ? L.filter(c => !/[\u0000-\u024f]/.test(c)).length / L.length : 0; };
        const nonLatin = pieces(r).filter(s => share(s.text) >= 0.6);
        // a non-Latin piece replaces English junk read in the same place
        const over = (s, n) => Math.max(0, Math.min(s.x1, n.x1) - Math.max(s.x, n.x)) * Math.max(0, Math.min(s.y1, n.y1) - Math.max(s.y, n.y)) / Math.max(1, (s.x1 - s.x) * (s.y1 - s.y));
        for (const n of nonLatin) segs = segs.filter(s => !(over(s, n) > 0.5 && !/@|www\.|\.(com|ru|jp|cn|in|net|org)\b|^[\d\s()+.:\/-]{7,}$/i.test(s.text) && s.conf < n.conf + 8));
        segs.push(...nonLatin);
      } catch {}
    }
    segs.sort((a, b) => (a.y + a.y1) / 2 - (b.y + b.y1) / 2 || a.x - b.x);
    res.lines = segs;
    return res;
  }
  // Fields from a QR code's text: a vCard or MeCard fills the contact; a link is the website.
  function fromQr(text) {
    const t = String(text || "").trim(); if (!t) return null;
    const B = BCx();
    if (/^BEGIN:VCARD/i.test(t) && B) { const c = B.parseVCards(t)[0]; return c ? { kind: "vcard", c } : null; }
    if (/^MECARD:/i.test(t)) {
      const c = {}; const get = k => { const m = t.match(new RegExp("[:;]" + k + ":((?:\\\\;|[^;])*)", "ig")); return (m || []).map(x => x.replace(/^[:;][A-Z]+:/i, "").replace(/\\;/g, ";")); };
      const n = get("N")[0]; if (n) c.name = n.includes(",") ? n.split(",").reverse().join(" ").trim() : n;
      c.phones = get("TEL").map(number => ({ label: "mobile", number })); c.emails = get("EMAIL"); c.website = (get("URL")[0] || "").replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
      c.company = get("ORG")[0] || ""; c.address = get("ADR")[0] || ""; c.title = get("TITLE")[0] || "";
      return { kind: "mecard", c };
    }
    if (/^(https?:\/\/|www\.)/i.test(t) && !/\s/.test(t)) {
      const li = t.match(/linkedin\.com\/in\/[A-Za-z0-9_-]+/i);
      if (li) return { kind: "link", c: { linkedin: "https://www." + li[0] } };
      return { kind: "link", c: { website: t.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "").toLowerCase() } };
    }
    return null;
  }
  // Put the QR code's details first, then fill gaps from the printed text.
  function combine(f, qrText) {
    const q = fromQr(qrText); if (!q) return f;
    const c = q.c, o = Object.assign({}, f);
    for (const k of ["name", "title", "company", "address", "website", "linkedin", "prefix"]) if (c[k]) o[k] = (q.kind === "link" ? (o[k] || c[k]) : c[k]);
    if (c.phones && c.phones.length) { const seen = new Set((o.phones || []).map(p => p.number.replace(/\D/g, "").slice(-9))); o.phones = c.phones.concat((o.phones || []).filter(p => !c.phones.some(x => x.number.replace(/\D/g, "").slice(-9) === p.number.replace(/\D/g, "").slice(-9)))); }
    if (c.emails && c.emails.length) o.emails = [...new Set(c.emails.map(e => e.toLowerCase()).concat(o.emails || []))];
    o.fromQr = q.kind;
    return o;
  }
  return { read, pieces, score, fromQr, combine, resize, qrTurn, clean, sharpness };
})();
if (typeof module !== "undefined") module.exports = READER;
