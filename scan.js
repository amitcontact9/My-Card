// Card edge finding and straightening, on plain RGBA pixels, so it runs on the phone with no library.
// img = {data: Uint8ClampedArray RGBA, width, height}
var SCAN = (function () {
  "use strict";

  // Shrink to about `max` px on the long side, as grey and colour arrays.
  function small(img, max) {
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
    const rgb = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      // box sample
      const x0 = Math.floor(x / k), x1 = Math.min(img.width, Math.floor((x + 1) / k) || x0 + 1);
      const y0 = Math.floor(y / k), y1 = Math.min(img.height, Math.floor((y + 1) / k) || y0 + 1);
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y0; yy < Math.max(y1, y0 + 1); yy += Math.max(1, ((y1 - y0) >> 2))) for (let xx = x0; xx < Math.max(x1, x0 + 1); xx += Math.max(1, ((x1 - x0) >> 2))) {
        const i = (yy * img.width + xx) * 4; r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2]; n++;
      }
      const o = (y * w + x) * 3; rgb[o] = r / n; rgb[o + 1] = g / n; rgb[o + 2] = b / n;
    }
    return { rgb, w, h, k };
  }

  function median(a) { const s = Array.from(a).sort((x, y) => x - y); return s[s.length >> 1] || 0; }

  // Otsu threshold on values 0..255
  function otsu(vals) {
    const hist = new Float64Array(256); for (const v of vals) hist[Math.max(0, Math.min(255, v | 0))]++;
    const total = vals.length; let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sumB = 0, wB = 0, best = 0, th = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue; const wF = total - wB; if (!wF) break;
      sumB += t * hist[t]; const mB = sumB / wB, mF = (sum - sumB) / wF; const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; th = t; }
    }
    return th;
  }

  function hull(pts) { // monotone chain, pts [[x,y]]
    pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    up.pop(); lo.pop(); return lo.concat(up);
  }
  const area = q => { let s = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; };

  // Largest-area quadrilateral using hull points (hull is small after shrinking).
  function bestQuad(h) {
    const n = h.length;
    if (n < 4) return null;
    let idx = [0, Math.floor(n / 4), Math.floor(n / 2), Math.floor(3 * n / 4)];
    let best = area(idx.map(i => h[i]));
    for (let round = 0; round < 6; round++) {
      let changed = false;
      for (let j = 0; j < 4; j++) {
        const prev = idx[(j + 3) % 4], next = idx[(j + 1) % 4];
        for (let i = (prev + 1) % n; i !== next; i = (i + 1) % n) {
          const t = idx.slice(); t[j] = i; const a = area(t.map(k => h[k]));
          if (a > best + 1e-6) { best = a; idx = t; changed = true; }
        }
      }
      if (!changed) break;
    }
    return idx.map(i => h[i]);
  }

  // Order corners: top-left, top-right, bottom-right, bottom-left (in image space).
  function order(q) {
    const c = q.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4], [0, 0]);
    const byAng = q.slice().sort((a, b) => Math.atan2(a[1] - c[1], a[0] - c[0]) - Math.atan2(b[1] - c[1], b[0] - c[0]));
    // start from the point with the smallest x+y
    let s = 0; for (let i = 1; i < 4; i++) if (byAng[i][0] + byAng[i][1] < byAng[s][0] + byAng[s][1]) s = i;
    return [0, 1, 2, 3].map(i => byAng[(s + i) % 4]);
  }

  // Find card shapes. Returns [{quad:[[x,y]x4] in full-image pixels, score}], biggest first.
  function detect(img, opts) {
    opts = opts || {};
    const S = small(img, opts.work || 320);
    const { rgb, w, h } = S;
    const N = w * h;
    // background colour = median of a border band
    const br = [], bg = [], bb = [];
    const band = Math.max(2, Math.round(Math.min(w, h) * 0.04));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < band || y < band || x >= w - band || y >= h - band) { const o = (y * w + x) * 3; br.push(rgb[o]); bg.push(rgb[o + 1]); bb.push(rgb[o + 2]); }
    const B = [median(br), median(bg), median(bb)];
    // colour distance and local edge strength
    const dist = new Float32Array(N), grey = new Float32Array(N);
    let maxd = 1;
    for (let i = 0; i < N; i++) {
      const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
      grey[i] = 0.3 * r + 0.59 * g + 0.11 * b;
      const d = Math.sqrt((r - B[0]) ** 2 + (g - B[1]) ** 2 + (b - B[2]) ** 2);
      dist[i] = d; if (d > maxd) maxd = d;
    }
    const scaled = new Uint8Array(N); for (let i = 0; i < N; i++) scaled[i] = Math.min(255, dist[i] / maxd * 255);
    // edge strength (Sobel on grey)
    const grad = new Uint8Array(N);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = grey[i - w + 1] + 2 * grey[i + 1] + grey[i + w + 1] - grey[i - w - 1] - 2 * grey[i - 1] - grey[i + w - 1];
      const gy = grey[i + w - 1] + 2 * grey[i + w] + grey[i + w + 1] - grey[i - w - 1] - 2 * grey[i - w] - grey[i - w + 1];
      grad[i] = Math.min(255, Math.hypot(gx, gy) / 4);
    }
    // Background = reachable from the photo's border through pixels that look like the border and aren't an edge.
    const thD = Math.max(14, otsu(scaled) * 0.6);
    const gs = Array.from(grad).sort((x, y) => x - y);
    const thG = Math.max(12, gs[Math.floor(N * 0.9)] * 0.8);
    const pass = new Uint8Array(N); for (let i = 0; i < N; i++) pass[i] = scaled[i] < thD && grad[i] < thG ? 1 : 0;
    const reach = new Uint8Array(N); const q = new Int32Array(N); let qh = 0, qt = 0;
    for (let x = 0; x < w; x++) for (const y of [0, h - 1]) { const i = y * w + x; if (pass[i] && !reach[i]) { reach[i] = 1; q[qt++] = i; } }
    for (let y = 0; y < h; y++) for (const x of [0, w - 1]) { const i = y * w + x; if (pass[i] && !reach[i]) { reach[i] = 1; q[qt++] = i; } }
    while (qh < qt) {
      const p = q[qh++], x = p % w;
      if (x > 0 && pass[p - 1] && !reach[p - 1]) { reach[p - 1] = 1; q[qt++] = p - 1; }
      if (x < w - 1 && pass[p + 1] && !reach[p + 1]) { reach[p + 1] = 1; q[qt++] = p + 1; }
      if (p >= w && pass[p - w] && !reach[p - w]) { reach[p - w] = 1; q[qt++] = p - w; }
      if (p < N - w && pass[p + w] && !reach[p + w]) { reach[p + w] = 1; q[qt++] = p + w; }
    }
    let mask = new Uint8Array(N); for (let i = 0; i < N; i++) mask[i] = reach[i] ? 0 : 1;
    // trim thin bits (open), then fill small gaps (close)
    const morph = (m, grow) => { const o = new Uint8Array(N); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = grow ? 0 : 1; for (let dy = -1; dy <= 1 && (grow ? !v : v); dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, xx = x + dx; const p = yy >= 0 && xx >= 0 && yy < h && xx < w ? m[yy * w + xx] : 0; if (grow && p) { v = 1; break; } if (!grow && !p) { v = 0; break; } } o[y * w + x] = v; } return o; };
    mask = morph(morph(mask, false), true);
    // connected parts
    const lab = new Int32Array(N); let L = 0; const parts = [];
    const stack = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      if (!mask[i] || lab[i]) continue;
      L++; let sp = 0; stack[sp++] = i; lab[i] = L; const pts = []; let cnt = 0, touch = 0;
      while (sp) {
        const p = stack[--sp]; cnt++; const x = p % w, y = (p / w) | 0;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touch++;
        // keep only outline points for the hull
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !mask[p - 1] || !mask[p + 1] || !mask[p - w] || !mask[p + w]) pts.push([x, y]);
        if (x > 0 && mask[p - 1] && !lab[p - 1]) { lab[p - 1] = L; stack[sp++] = p - 1; }
        if (x < w - 1 && mask[p + 1] && !lab[p + 1]) { lab[p + 1] = L; stack[sp++] = p + 1; }
        if (y > 0 && mask[p - w] && !lab[p - w]) { lab[p - w] = L; stack[sp++] = p - w; }
        if (y < h - 1 && mask[p + w] && !lab[p + w]) { lab[p + w] = L; stack[sp++] = p + w; }
      }
      parts.push({ cnt, pts, touch });
    }
    const out = [];
    for (const pt of parts) {
      if (pt.cnt < N * (opts.minFrac || 0.03)) continue;
      const hl = hull(pt.pts); const q = bestQuad(hl); if (!q) continue;
      const qa = area(q), ha = area(hl);
      const fill = pt.cnt / Math.max(1, qa);          // a card fills its quad
      const ord = order(q);
      const side = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      const wq = (side(ord[0], ord[1]) + side(ord[3], ord[2])) / 2, hq = (side(ord[0], ord[3]) + side(ord[1], ord[2])) / 2;
      const ratio = Math.max(wq, hq) / Math.max(1, Math.min(wq, hq));
      const ok = fill > 0.8 && qa / ha > 0.9 && ratio > 1.15 && ratio < 2.6 && pt.touch < (w + h) * 0.25;
      if (!ok) continue;
      out.push({ quad: ord.map(p => [p[0] / S.k, p[1] / S.k]), frac: qa / N, ratio, fill });
    }
    return out.sort((a, b) => b.frac - a.frac);
  }

  // Homography from the unit-square-ish target rect to the source quad, then bilinear sampling.
  function solve(A, b) { // gaussian elimination, 8x8
    const n = b.length; A = A.map((r, i) => r.concat([b[i]]));
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]];
      for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; }
    }
    return A.map((r, i) => r[n] / r[i]);
  }
  function homography(dst, src) { // maps dst -> src
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = dst[i], [u, v] = src[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    return solve(A, b);
  }
  // Output size for a quad: keep its shape, long side = max px, landscape unless the card is portrait.
  function outSize(quad, max) {
    const side = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const wq = (side(quad[0], quad[1]) + side(quad[3], quad[2])) / 2, hq = (side(quad[0], quad[3]) + side(quad[1], quad[2])) / 2;
    const k = max / Math.max(wq, hq);
    return { w: Math.max(1, Math.round(wq * Math.min(k, 1.5))), h: Math.max(1, Math.round(hq * Math.min(k, 1.5))) };
  }
  function warp(img, quad, W, H) {
    const m = homography([[0, 0], [W, 0], [W, H], [0, H]], quad);
    const out = new Uint8ClampedArray(W * H * 4);
    const sw = img.width, sh = img.height, s = img.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const X = x + 0.5, Y = y + 0.5, d = m[6] * X + m[7] * Y + 1;
      let u = (m[0] * X + m[1] * Y + m[2]) / d - 0.5, v = (m[3] * X + m[4] * Y + m[5]) / d - 0.5;
      u = Math.max(0, Math.min(sw - 1.001, u)); v = Math.max(0, Math.min(sh - 1.001, v));
      const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0;
      const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4, o = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) out[o + c] = (s[i00 + c] * (1 - fx) + s[i10 + c] * fx) * (1 - fy) + (s[i01 + c] * (1 - fx) + s[i11 + c] * fx) * fy;
      out[o + 3] = 255;
    }
    return { data: out, width: W, height: H };
  }
  // Shrink the quad by a few pixels' worth so no background shows at the edges.
  function inset(quad, frac) {
    const c = quad.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4], [0, 0]);
    return quad.map(p => [p[0] + (c[0] - p[0]) * frac, p[1] + (c[1] - p[1]) * frac]);
  }
  // How much two small grey frames differ, 0..255 average. Used to wait for a steady hand.
  function frameDiff(a, b) {
    if (!a || !b || a.length !== b.length) return 255;
    let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    return s / (a.length / 4) / 3;
  }
  // Quads close enough to count as the same card position (corners within 4% of the frame)
  function sameQuad(p, q, w, h) {
    if (!p || !q) return false; const lim = Math.max(w, h) * 0.04;
    return p.every((pt, i) => Math.hypot(pt[0] - q[i][0], pt[1] - q[i][1]) < lim);
  }
  // Lift dim, low-contrast or tinted photos: stretch each channel between its dark and bright ends,
  // and brighten mid tones when the whole card is dark. Changes the pixels in place; returns what it did.
  function enhance(img, opt) {
    opt = opt || {};
    const d = img.data, n = img.width * img.height;
    const step = Math.max(1, Math.floor(n / 60000));
    const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)], lum = new Uint32Array(256);
    let cnt = 0;
    for (let i = 0; i < n; i += step) {
      const o = i * 4, r = d[o], g = d[o + 1], b = d[o + 2];
      hist[0][r]++; hist[1][g]++; hist[2][b]++; lum[(r * 77 + g * 150 + b * 29) >> 8]++; cnt++;
    }
    const pct = (h, p) => { let s = 0; const t = cnt * p; for (let v = 0; v < 256; v++) { s += h[v]; if (s >= t) return v; } return 255; };
    const lo = hist.map(h => pct(h, 0.003)), hi = hist.map(h => pct(h, 0.995));
    const llo = pct(lum, 0.003), lhi = pct(lum, 0.995), lmed = pct(lum, 0.5);
    const range = lhi - llo;
    // a clean, bright, well spread photo needs nothing
    if (range > 170 && Math.max(...hi) - Math.min(...hi) < 40) return { changed: false };
    const maxGain = opt.maxGain || 4;
    const luts = [0, 1, 2].map(c => {
      const a = lo[c], b = Math.max(hi[c], a + 255 / maxGain);
      const lut = new Uint8ClampedArray(256);
      for (let v = 0; v < 256; v++) lut[v] = Math.round(Math.min(1, Math.max(0, (v - a) / (b - a))) * 255);
      return lut;
    });
    // gamma lift for dark cards: bring the middle tone up toward 0.55
    const m = Math.min(0.95, Math.max(0.02, (lmed - llo) / Math.max(1, range)));
    const gamma = lhi < 170 && m < 0.5 ? Math.max(0.45, Math.log(0.55) / Math.log(m)) : 1;
    if (gamma !== 1) for (const lut of luts) for (let v = 0; v < 256; v++) lut[v] = Math.round(Math.pow(lut[v] / 255, gamma) * 255);
    for (let i = 0; i < n; i++) { const o = i * 4; d[o] = luts[0][d[o]]; d[o + 1] = luts[1][d[o + 1]]; d[o + 2] = luts[2][d[o + 2]]; }
    return { changed: true, gamma: +gamma.toFixed(2), range };
  }
  // Turn pixels clockwise by 90, 180 or 270 degrees.
  function rotate(img, deg) {
    deg = ((deg % 360) + 360) % 360;
    if (!deg) return img;
    const W = img.width, H = img.height, s = img.data;
    const w2 = deg === 180 ? W : H, h2 = deg === 180 ? H : W;
    const out = new Uint8ClampedArray(w2 * h2 * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let nx, ny;
      if (deg === 90) { nx = H - 1 - y; ny = x; } else if (deg === 180) { nx = W - 1 - x; ny = H - 1 - y; } else { nx = y; ny = W - 1 - x; }
      const a = (y * W + x) * 4, b = (ny * w2 + nx) * 4;
      out[b] = s[a]; out[b + 1] = s[a + 1]; out[b + 2] = s[a + 2]; out[b + 3] = s[a + 3];
    }
    return { data: out, width: w2, height: h2 };
  }
  return { frameDiff, sameQuad, detect, warp, outSize, inset, order, homography, enhance, rotate };
})();
if (typeof module !== "undefined") module.exports = SCAN;
