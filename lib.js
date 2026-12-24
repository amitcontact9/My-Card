// Pure helpers for the card app: vCard, CSV, zip, calendar file, parsing.
// No page state here, so these can be tested on their own.
var BC = (function () {
  "use strict";

  const GENERIC = ["gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "yahoo.in", "outlook.com",
    "hotmail.com", "live.com", "msn.com", "icloud.com", "me.com", "mac.com", "rediffmail.com", "aol.com",
    "protonmail.com", "proton.me", "zoho.com", "gmx.com", "mail.com", "yandex.com", "qq.com", "163.com",
    "126.com", "naver.com", "hanmail.net", "rocketmail.com", "ymail.com"];

  function uid() {
    return "c_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function today() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function addDays(iso, n) {
    const [y, m, d] = (iso || today()).split("-").map(Number);
    const t = new Date(y, m - 1, d + n);
    return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0");
  }

  function splitName(full) {
    const parts = String(full || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length < 2) return { given: parts[0] || "", family: "" };
    return { given: parts.slice(0, -1).join(" "), family: parts[parts.length - 1] };
  }

  function digits(s) { return String(s || "").replace(/[^\d+]/g, ""); }
  function last10(s) { const d = String(s || "").replace(/\D/g, ""); return d.slice(-10); }

  function domainOf(email) {
    const m = String(email || "").toLowerCase().match(/@([a-z0-9.-]+\.[a-z]{2,})$/);
    return m ? m[1] : "";
  }

  function normUrl(u) {
    u = String(u || "").trim();
    if (!u) return "";
    if (/^https?:\/\//i.test(u)) return u.replace(/^http:/i, "https:");
    if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(u)) return "https://" + u;
    return "";
  }

  // Website: the card's own, else the company domain from a work email.
  function companySite(c) {
    const w = normUrl(c.website);
    if (w) return w;
    for (const e of c.emails || []) {
      const d = domainOf(e);
      if (d && !GENERIC.includes(d)) return "https://" + d;
    }
    return "";
  }

  function lookups(c) {
    const q = encodeURIComponent;
    const who = [c.name, c.company].filter(Boolean).join(" ");
    const out = [];
    const site = companySite(c);
    if (site) out.push({ label: "Company website", url: site });
    if (normUrl(c.linkedin) && /linkedin\.com/i.test(c.linkedin)) out.push({ label: "Their LinkedIn profile", url: normUrl(c.linkedin) });
    if (c.name) out.push({ label: "Find " + c.name + " on LinkedIn", url: "https://www.linkedin.com/search/results/people/?keywords=" + q(who) });
    if (c.company) out.push({ label: "Find " + c.company + " on LinkedIn", url: "https://www.linkedin.com/search/results/companies/?keywords=" + q(c.company) });
    if (who) out.push({ label: "Search the web", url: "https://www.google.com/search?q=" + q(who) });
    return out;
  }

  // ---------- vCard ----------
  function vesc(s) {
    return String(s || "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
  }
  const TELTYPE = { mobile: "CELL", work: "WORK", home: "HOME", fax: "FAX", whatsapp: "CELL", other: "VOICE" };

  function metNote(c) {
    const bits = [];
    if (c.metAt) bits.push("Met " + c.metAt + (c.place ? " at " + c.place : ""));
    else if (c.place) bits.push("Met at " + c.place);
    if (c.event) bits.push("Event: " + c.event);
    if (c.products) bits.push("Products: " + c.products);
    if (c.stars) bits.push("Priority: " + c.stars + " of 5 stars");
    if (c.introducedBy) bits.push("Introduced by " + c.introducedBy);
    if (c.followUp) bits.push("Follow up " + c.followUp);
    (c.dates || []).forEach(k => { if (k.date) bits.push((k.label || "Key date") + ": " + k.date.replace(/^--/, "")); });
    if ((c.tags || []).length) bits.push("Tags: " + c.tags.join(", "));
    if (c.lang && c.lang !== "English") bits.push("Card language: " + c.lang);
    if (c.original) bits.push("Card as printed:\n" + c.original);
    if (c.notes) bits.push(c.notes);
    return bits.join("\n");
  }

  // forQr: keep it short so the code stays easy to scan.
  function toVCard(c, opts) {
    opts = opts || {};
    const L = ["BEGIN:VCARD", "VERSION:3.0"];
    const n = splitName(c.name);
    L.push("N:" + vesc(n.family) + ";" + vesc(n.given) + ";;" + vesc(c.prefix || "") + ";");
    L.push("FN:" + vesc((c.prefix && c.name ? c.prefix + " " : "") + (c.name || c.company || "Contact")));
    if (c.company) L.push("ORG:" + vesc(c.company));
    if (c.title) L.push("TITLE:" + vesc(c.title));
    for (const p of c.phones || []) {
      if (!p || !p.number) continue;
      L.push("TEL;TYPE=" + (TELTYPE[p.label] || "VOICE") + ":" + digits(p.number));
    }
    for (const e of c.emails || []) if (e) L.push("EMAIL;TYPE=INTERNET:" + vesc(e));
    const site = normUrl(c.website);
    if (site) L.push("URL:" + site);
    const li = normUrl(c.linkedin);
    if (li) {
      if (opts.forQr) L.push("URL:" + li);
      else L.push("X-SOCIALPROFILE;TYPE=linkedin:" + li);
    }
    if (c.address || c.city || c.country) L.push("ADR;TYPE=WORK:;;" + vesc(c.address) + ";" + vesc(c.city) + ";;;" + vesc(c.country));
    const bd = (c.dates || []).find(k => /birthday/i.test(k.label || "") && /^\d{4}-\d{2}-\d{2}$/.test(k.date || ""));
    if (bd && !opts.forQr) L.push("BDAY:" + bd.date);
    const note = opts.forQr ? (c.tagline || "") : metNote(c);
    if (note) L.push("NOTE:" + vesc(note));
    L.push("END:VCARD");
    return L.join("\r\n") + "\r\n";
  }

  function unescV(s) {
    return String(s || "").replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");
  }

  function splitV(val) { // split on ; that isn't escaped
    const out = []; let cur = "";
    for (let i = 0; i < val.length; i++) {
      const ch = val[i];
      if (ch === "\\" && i + 1 < val.length) { cur += ch + val[i + 1]; i++; }
      else if (ch === ";") { out.push(cur); cur = ""; }
      else cur += ch;
    }
    out.push(cur); return out;
  }

  function parseVCards(text) {
    const lines = String(text).replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "").split("\n");
    const out = [];
    let c = null;
    for (const raw of lines) {
      const line = raw.trim();
      if (/^BEGIN:VCARD/i.test(line)) { c = blank(); c.metAt = ""; c.imported = true; continue; }
      if (/^END:VCARD/i.test(line)) { if (c && c.prefix && c.name.toLowerCase().startsWith(c.prefix.toLowerCase() + " ")) c.name = c.name.slice(c.prefix.length + 1).trim(); if (c && (c.name || c.company || c.emails.length || c.phones.length)) out.push(c); c = null; continue; }
      if (!c) continue;
      const i = line.indexOf(":");
      if (i < 0) continue;
      const head = line.slice(0, i), val = line.slice(i + 1);
      const key = head.split(";")[0].replace(/^item\d+\./i, "").toUpperCase();
      if (key === "PHOTO" || key === "LOGO" || key === "SOUND") continue;
      const params = head.toUpperCase();
      if (key === "FN") c.name = unescV(val);
      else if (key === "N") { const p = splitV(val); if (p[3]) c.prefix = unescV(p[3]); if (!c.name) c.name = [p[1], p[0]].filter(Boolean).map(unescV).join(" "); }
      else if (key === "ORG") c.company = unescV(splitV(val)[0]);
      else if (key === "TITLE") c.title = unescV(val);
      else if (key === "TEL") {
        let label = "other";
        if (/CELL|MOBILE|IPHONE/.test(params)) label = "mobile"; else if (/FAX/.test(params)) label = "fax";
        else if (/WORK/.test(params)) label = "work"; else if (/HOME/.test(params)) label = "home";
        c.phones.push({ label, number: val.replace(/^tel:/i, "") });
      }
      else if (key === "EMAIL") c.emails.push(unescV(val));
      else if (key === "URL") { if (/linkedin\.com/i.test(val)) c.linkedin = val; else if (!c.website) c.website = val; }
      else if (key === "X-SOCIALPROFILE" && /linkedin/i.test(head + val)) c.linkedin = val.replace(/^x-apple:/i, "");
      else if (key === "ADR") { const p = splitV(val).map(unescV); c.address = [p[0], p[1], p[2]].filter(Boolean).join(", "); c.city = p[3] || ""; c.country = p[6] || ""; }
      else if (key === "NOTE") c.notes = unescV(val);
      else if (key === "BDAY") { const d = val.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3").replace(/^--(\d{2})-?(\d{2})$/, "--$1-$2"); if (/^(\d{4}|--)-?\d{2}-\d{2}/.test(d)) (c.dates = c.dates || []).push({ label: "Birthday", date: d.slice(0, 10) }); }
      else if (key === "X-CREATE-TIME" || key === "X-CAMCARD-CREATE-TIME") { const d = parseDate(val.slice(0, 10).replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3")); if (d) c.metAt = d; }
    }
    return out;
  }

  // tidy a contact from any source: older backups, other apps, hand edits
  function normalize(c) {
    if (!c || typeof c !== "object") return c;
    const o = Object.assign({}, c);
    o.phones = (Array.isArray(o.phones) ? o.phones : o.phones ? [o.phones] : []).map(p => typeof p === "string" ? { label: "mobile", number: p } : p && typeof p === "object" ? { label: p.label || "mobile", number: String(p.number || p.value || "") } : null).filter(p => p && p.number);
    o.emails = (Array.isArray(o.emails) ? o.emails : o.emails ? [o.emails] : []).map(e => typeof e === "string" ? e : e && (e.address || e.value || e.email) || "").map(e => String(e).trim()).filter(Boolean);
    o.tags = Array.isArray(o.tags) ? o.tags.map(String) : typeof o.tags === "string" && o.tags ? o.tags.split(/\s*,\s*/) : [];
    for (const k of ["name", "title", "company", "notes", "city", "country", "products", "website", "address", "event", "place"]) if (o[k] != null && typeof o[k] !== "string") o[k] = String(o[k]);
    if (o.stars != null) { const s = Math.round(+o.stars); o.stars = s >= 1 && s <= 5 ? s : 0; }
    return o;
  }
  function blank() {
    return {
      id: uid(), prefix: "", name: "", nameNative: "", title: "", company: "", companyNative: "", phones: [], emails: [],
      website: "", linkedin: "", address: "", city: "", country: "", products: "", notes: "", metAt: today(), place: "", event: "", introducedBy: "",
      followUp: "", tags: [], lang: "", original: "", front: "", back: "", created: Date.now(), updated: Date.now()
    };
  }

  // ---------- CSV ----------
  function csvCell(v) {
    v = v == null ? "" : String(v);
    return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  const GHEAD = ["Name", "Given Name", "Family Name", "Notes", "Group Membership",
    "E-mail 1 - Type", "E-mail 1 - Value", "E-mail 2 - Type", "E-mail 2 - Value",
    "Phone 1 - Type", "Phone 1 - Value", "Phone 2 - Type", "Phone 2 - Value", "Phone 3 - Type", "Phone 3 - Value",
    "Organization 1 - Name", "Organization 1 - Title", "Website 1 - Type", "Website 1 - Value", "Address 1 - Type", "Address 1 - Formatted", "Address 1 - City", "Address 1 - Country"];
  const GTYPE = { mobile: "Mobile", work: "Work", home: "Home", fax: "Work Fax", whatsapp: "Mobile", other: "Other" };

  function toGoogleCsv(list) {
    const rows = [GHEAD];
    for (const c of list) {
      const n = splitName(c.name), e = c.emails || [], p = c.phones || [];
      const groups = ["* myContacts"].concat(c.event ? [c.event] : [], c.tags || []).join(" ::: ");
      rows.push([c.name, n.given, n.family, metNote(c), groups,
        e[0] ? "Work" : "", e[0] || "", e[1] ? "Other" : "", e[1] || "",
        p[0] ? GTYPE[p[0].label] || "Other" : "", p[0] ? p[0].number : "",
        p[1] ? GTYPE[p[1].label] || "Other" : "", p[1] ? p[1].number : "",
        p[2] ? GTYPE[p[2].label] || "Other" : "", p[2] ? p[2].number : "",
        c.company, c.title, companySite(c) ? "Work" : "", companySite(c),
        (c.address || c.city || c.country) ? "Work" : "", c.address, c.city, c.country]);
    }
    return rows.map(r => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
  }

  function parseCsv(text) {
    const rows = []; let row = [], cell = "", q = false;
    text = String(text).replace(/^\uFEFF/, "");
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === ",") { row.push(cell); cell = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); rows.push(row); row = []; cell = "";
      } else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(x => x.trim()));
  }

  function parseDate(v) {
    if (v == null || v === "") return "";
    if (typeof v === "number" && v > 20000 && v < 80000) { // Excel serial day
      const d = new Date(Date.UTC(1899, 11, 30) + v * 864e5);
      return d.toISOString().slice(0, 10);
    }
    const s = String(v).trim();
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (m) return m[1] + "-" + m[2].padStart(2, "0") + "-" + m[3].padStart(2, "0");
    m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    if (m) { // day first, as in India, unless the first number can't be a day... month first if second > 12
      let d = +m[1], mo = +m[2];
      if (mo > 12 && d <= 12) { const t = d; d = mo; mo = t; }
      return m[3] + "-" + String(mo).padStart(2, "0") + "-" + String(d).padStart(2, "0");
    }
    const t = Date.parse(s);
    if (!isNaN(t)) { const d = new Date(t); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
    return "";
  }

  // Map any table of contacts (CamCard Excel, Google or Outlook CSV, our own CSV) to contacts.
  function contactsFromRows(head, rows) {
    const h = head.map(x => String(x == null ? "" : x).trim().toLowerCase().replace(/\s+/g, " "));
    const find = (re, not) => h.findIndex(x => re.test(x) && !(not && not.test(x)));
    const iName = find(/^(name|full name|display name|姓名)$/);
    const iGiven = find(/^(given name|first name|firstname|名)$/), iFam = find(/^(family name|last name|surname|lastname|姓)$/);
    const iOrg = find(/(organi[sz]ation( 1)?( - )?name|^company( name)?$|^organi[sz]ation$|^公司)/);
    const iTitle = find(/(organi[sz]ation( 1)? - title|organi[sz]ation title|job title|^title$|^position$|^designation$|^职位)/);
    const iDept = find(/^(department|organi[sz]ation( 1)? - department)$/);
    const iNotes = find(/^(notes?|memo|remarks?|备注)$/);
    const iSite = find(/(website( 1)?( - value)?$|^url$|^web( page)?$|^homepage$)/);
    const iAddr = find(/(address( 1)? - formatted|^address$|^work address$|^business address$|^company address$|^地址)/);
    const iDate = find(/(create[d]? ?(time|date|on)?$|^date added$|^scan(ned)? (time|date)$|^date$|^创建时间)/);
    const iGroup = find(/(group membership|^groups?$|^labels?$|^tags?$|^分组)/);
    const iLinked = find(/linkedin/);
    const iCity = find(/(^city$|address( 1)? - city|^town$|^城市)/), iCountry = find(/(^country( ?\/ ?region)?$|address( 1)? - country|^国家)/);
    const iProd = find(/(^products?$|^services?$|^industry$|^business$|^what they sell$)/);
    const out = [];
    for (const r of rows) {
      const g = k => (k >= 0 && r[k] != null ? String(r[k]).trim() : "");
      const c = blank();
      c.name = g(iName) || [g(iGiven), g(iFam)].filter(Boolean).join(" ");
      c.company = g(iOrg); c.title = [g(iTitle), g(iDept)].filter(Boolean).join(", ");
      c.notes = g(iNotes); c.website = g(iSite); c.address = g(iAddr); c.linkedin = g(iLinked);
      c.city = g(iCity); c.country = g(iCountry); c.products = g(iProd);
      const d = iDate >= 0 ? parseDate(r[iDate]) : "";
      c.metAt = d; c.lastTouch = d; c.imported = true;
      if (iGroup >= 0) c.tags = g(iGroup).split(/ ::: |[;,|]/).map(x => x.replace(/^\*\s*/, "").trim()).filter(x => x && !/^mycontacts$/i.test(x));
      h.forEach((name, k) => {
        const v = r[k] == null ? "" : String(r[k]).trim();
        if (!v) return;
        if (/e-?mail/.test(name) && !/type|label/.test(name)) v.split(/ ::: |[;,\s]+/).filter(x => x.includes("@")).forEach(x => c.emails.push(x));
        else if (/(phone|mobile|cell|tel|fax|手机|电话)/.test(name) && !/type|label/.test(name)) {
          let t = name;
          const m = name.match(/^phone (\d+) - value$/);
          if (m) { const ti = h.indexOf("phone " + m[1] + " - type"); t = ti >= 0 ? String(r[ti] || "").toLowerCase() : ""; }
          const label = /mobile|cell|手机/.test(t) ? "mobile" : /fax/.test(t) ? "fax" : /work|office|business|company|电话/.test(t) ? "work" : /home/.test(t) ? "home" : "other";
          v.split(/ ::: |;|\n/).map(x => x.trim()).filter(x => x.replace(/\D/g, "").length >= 5).forEach(x => c.phones.push({ label, number: x }));
        }
      });
      c.emails = [...new Set(c.emails)];
      if (c.name || c.company || c.emails.length || c.phones.length) out.push(c);
    }
    return out;
  }

  function contactsFromCsv(text) {
    const rows = parseCsv(text);
    if (rows.length < 2) return [];
    return contactsFromRows(rows[0], rows.slice(1));
  }

  // Fast duplicate lookup for large imports.
  function dupIndex(list) {
    const byEmail = new Map(), byPhone = new Map(), byName = new Map();
    const add = c => {
      (c.emails || []).forEach(e => { const k = String(e).toLowerCase().trim(); if (k && !byEmail.has(k)) byEmail.set(k, c); });
      (c.phones || []).forEach(p => { const k = last10(p.number); if (k.length >= 8 && !byPhone.has(k)) byPhone.set(k, c); });
      const n = String(c.name || "").toLowerCase().trim();
      if (n) { const k = n + "|" + String(c.company || "").toLowerCase().trim(); if (!byName.has(k)) byName.set(k, c); }
    };
    list.forEach(add);
    return {
      add,
      find(c) {
        for (const e of c.emails || []) { const o = byEmail.get(String(e).toLowerCase().trim()); if (o && o !== c) return o; }
        for (const p of c.phones || []) { const k = last10(p.number); if (k.length >= 8) { const o = byPhone.get(k); if (o && o !== c) return o; } }
        const n = String(c.name || "").toLowerCase().trim();
        if (n) { const o = byName.get(n + "|" + String(c.company || "").toLowerCase().trim()); if (o && o !== c) return o; }
        return null;
      }
    };
  }

  function mergeInto(a, b) { // b's details added to a, nothing of a's lost
    ["name", "title", "company", "website", "linkedin", "address", "city", "country", "products", "nameNative", "companyNative", "lang", "original", "translation", "event", "place", "introducedBy"].forEach(k => { if (!a[k] && b[k]) a[k] = b[k]; });
    const ph = new Set((a.phones || []).map(p => last10(p.number)));
    a.phones = (a.phones || []).concat((b.phones || []).filter(p => { const k = last10(p.number); if (ph.has(k)) return false; ph.add(k); return true; }));
    const em = new Set((a.emails || []).map(e => e.toLowerCase()));
    a.emails = (a.emails || []).concat((b.emails || []).filter(e => { const k = e.toLowerCase(); if (em.has(k)) return false; em.add(k); return true; }));
    a.tags = [...new Set((a.tags || []).concat(b.tags || []))];
    if (b.notes && b.notes !== a.notes) a.notes = [a.notes, b.notes].filter(Boolean).join("\n\n");
    if (b.metAt && (!a.metAt || b.metAt < a.metAt)) a.metAt = b.metAt;
    return a;
  }

  // ---------- zip (stored, no compression) ----------
  let CRC;
  function crc32(bytes) {
    if (!CRC) {
      CRC = new Uint32Array(256);
      for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; }
    }
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function zip(files) { // files: [{name, text}]
    const enc = new TextEncoder();
    const parts = [], central = [];
    let offset = 0;
    const d = new Date();
    const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const f of files) {
      const name = enc.encode(f.name), data = f.bytes || enc.encode(f.text), crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
      lh.setUint16(8, 0, true); lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
      lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true); ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + data.length;
    }
    const csize = central.reduce((s, a) => s + a.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, csize, true); end.setUint32(16, offset, true);
    const all = parts.concat(central, [new Uint8Array(end.buffer)]);
    const total = all.reduce((s, a) => s + a.length, 0);
    const out = new Uint8Array(total);
    let p = 0;
    for (const a of all) { out.set(a, p); p += a.length; }
    return out;
  }

  // ---------- reading a card's text on the phone (no Claude): turn lines of text into fields ----------
  const CITIES = ("Mumbai,Bombay,Delhi,New Delhi,Bengaluru,Bangalore,Hyderabad,Secunderabad,Chennai,Madras,Kolkata,Calcutta,Pune,Ahmedabad,Surat,Vadodara,Baroda,Rajkot,Jaipur,Udaipur,Jodhpur,Lucknow,Kanpur,Noida,Gurugram,Gurgaon,Ghaziabad,Faridabad,Chandigarh,Ludhiana,Amritsar,Indore,Bhopal,Nagpur,Nashik,Aurangabad,Thane,Navi Mumbai,Kochi,Cochin,Thiruvananthapuram,Trivandrum,Coimbatore,Madurai,Kanchipuram,Mysuru,Mysore,Mangaluru,Mangalore,Visakhapatnam,Vizag,Vijayawada,Guntur,Warangal,Bhubaneswar,Cuttack,Patna,Ranchi,Guwahati,Raipur,Dehradun,Goa,Panaji,Margao,Vapi,Ankleshwar,Bharuch,Hosur,Pondicherry,Puducherry,Tirupati,Nellore,Kakinada,Agra,Varanasi,Allahabad,Prayagraj,Meerut,Jammu,Srinagar,Shimla,Sangli,Kolhapur,Solapur,Belgaum,Belagavi,Hubli,Jamshedpur,Dhanbad,Siliguri,Durgapur,Baddi,Sikkim,Dubai,Abu Dhabi,Sharjah,Doha,Riyadh,Jeddah,Muscat,Kuwait,Manama,Singapore,Kuala Lumpur,Bangkok,Jakarta,Manila,Hong Kong,Shanghai,Beijing,Shenzhen,Guangzhou,Hangzhou,Taipei,Seoul,Tokyo,Osaka,Kyoto,Yokohama,Sydney,Melbourne,London,Manchester,Dublin,Paris,Lyon,Berlin,Munich,München,Frankfurt,Hamburg,Cologne,Köln,Düsseldorf,Stuttgart,Basel,Zurich,Zürich,Geneva,Vienna,Milan,Rome,Madrid,Barcelona,Amsterdam,Rotterdam,Brussels,Copenhagen,Stockholm,Oslo,Helsinki,Warsaw,Prague,Budapest,Istanbul,Moscow,Cairo,Lagos,Nairobi,Johannesburg,Cape Town,New York,Boston,Chicago,San Francisco,Los Angeles,Seattle,Houston,Dallas,Atlanta,Toronto,Vancouver,Montreal,Mexico City,São Paulo,Sao Paulo,Buenos Aires,Dhaka,Karachi,Lahore,Colombo,Kathmandu").split(",");
  const CITY_NATIVE = { "नई दिल्ली": "New Delhi", "दिल्ली": "Delhi", "मुंबई": "Mumbai", "लखनऊ": "Lucknow", "उदयपुर": "Udaipur", "जयपुर": "Jaipur", "पुणे": "Pune", "हैदराबाद": "Hyderabad", "बेंगलुरु": "Bengaluru", "चेन्नई": "Chennai", "कोलकाता": "Kolkata", "अहमदाबाद": "Ahmedabad", "इंदौर": "Indore", "भोपाल": "Bhopal", "नागपुर": "Nagpur", "पटना": "Patna", "वाराणसी": "Varanasi", "कानपुर": "Kanpur", "सूरत": "Surat", "वडोदरा": "Vadodara",
    "విజయవాడ": "Vijayawada", "హైదరాబాద్": "Hyderabad", "విశాఖపట్నం": "Visakhapatnam", "గుంటూరు": "Guntur", "వరంగల్": "Warangal", "சென்னை": "Chennai", "கோயம்புத்தூர்": "Coimbatore", "மதுரை": "Madurai", "காஞ்சிபுரம்": "Kanchipuram", "திருச்சி": "Tiruchirappalli", "ಬೆಂಗಳೂರು": "Bengaluru", "മുംബൈ": "Mumbai", "കൊച്ചി": "Kochi",
    "上海": "Shanghai", "北京": "Beijing", "深圳": "Shenzhen", "广州": "Guangzhou", "杭州": "Hangzhou", "香港": "Hong Kong", "台北": "Taipei", "東京": "Tokyo", "东京": "Tokyo", "大阪": "Osaka", "京都": "Kyoto", "横浜": "Yokohama", "名古屋": "Nagoya", "서울": "Seoul", "دبي": "Dubai", "أبوظبي": "Abu Dhabi", "ابوظبي": "Abu Dhabi", "الرياض": "Riyadh", "الدوحة": "Doha", "مسقط": "Muscat", "الشارقة": "Sharjah" };
  const TITLE_RE = /\b(manager|director|head|officer|ceo|cfo|coo|cto|cmo|md|founder|co-?founder|president|vice|vp|chairman|chairperson|partner|proprietor|owner|engineer|executive|analyst|consultant|specialist|lead|leader|associate|assistant|advisor|adviser|architect|designer|developer|scientist|chemist|pharmacist|doctor|surgeon|cardiologist|physician|professor|lecturer|accountant|auditor|advocate|lawyer|attorney|counsel|representative|coordinator|supervisor|administrator|secretary|treasurer|trustee|principal|dean|general manager|sales|marketing|purchase|procurement|operations|business development|key account|export|import|quality|qa|qc|r&d|research|production|plant|regional|zonal|area|territory|country|global|senior|sr\.?|jr\.?|junior|chief|deputy|joint|leiter|geschäftsführer|vertrieb)\b/i;
  const CO_RE = /\b(ltd|limited|pvt|private|llp|llc|inc|incorporated|gmbh|ag|s\.?a\.?|plc|co\.|company|corp|corporation|industries|enterprises|pharma|pharmaceuticals?|labs?|laboratories|technologies|technology|tech|systems|solutions|software|exports?|imports?|traders?|trading|group|hospital|clinic|hotels?|foods?|builders|construction|motors|automobiles|consulting|consultants|associates|studio|realty|real estate|infra|infrastructure|logistics|analytics|chem|chemicals|finance|financial|capital|bank|textiles|silks|marine|spices|energy|power|jewels|jewellers|agro|electronics|engineering|works|steel|polymers|plastics|biotech|bio|life ?sciences|healthcare|media|ventures|holdings|international|global|services|fiction|株式会社|有限公司)\b/i;
  const HONOR_RE = /^(mr|mrs|ms|miss|shri|sri|smt|kumari|selvi|thiru|herr|frau)\.?\s+/i;
  const PREFIX_RE = /^((?:dr|prof|ca|cs|adv|er)\.?(?:-ing\.?)?)\s+/i;
  const CCODE = { "1": 1, "7": 1, "20": 1, "27": 1, "30": 1, "31": 1, "32": 1, "33": 1, "34": 1, "39": 1, "41": 1, "44": 1, "49": 1, "60": 1, "61": 1, "62": 1, "63": 1, "64": 1, "65": 1, "66": 1, "81": 1, "82": 1, "84": 1, "86": 1, "90": 1, "91": 1, "92": 1, "94": 1, "966": 1, "971": 1, "974": 1, "977": 1, "880": 1, "852": 1, "886": 1 };
  function fmtPhone(raw, defaultCountry) {
    const br = String(raw).match(/^\s*\(\+?(\d{1,3})\)\s*([\d\s.-]{7,})$/); // "(65) 6000 1234"
    if (br && CCODE[br[1]] && br[2].replace(/\D/g, "").length >= 7 && br[2].replace(/\D/g, "").length <= 11) raw = "+" + br[1] + " " + br[2];
    const dash = String(raw).match(/^\s*(\d{2,3})-(\d{7,11})\s*$/); // "91-9800012345"
    if (dash && CCODE[dash[1]] && !/^0/.test(dash[1])) raw = "+" + dash[1] + " " + dash[2];
    let s = String(raw).replace(/[^\d+]/g, "");
    if (s.startsWith("00")) s = "+" + s.slice(2);
    if (!s.startsWith("+")) {
      const d = s.replace(/^0+/, "");
      if ((defaultCountry || "91") === "91" && /^[6-9]\d{9}$/.test(d)) s = "+91" + d;
      else if ((defaultCountry || "91") === "91" && /^\d{10}$/.test(d) && /^0/.test(s)) s = "+91" + d;
      else return String(raw).trim();
    }
    if (!/^\+91/.test(s) && /^\+/.test(s)) {
      const t = String(raw).replace(/[^\d+ ]/g, " ").replace(/\s+/g, " ").trim();
      if (/^\+\d{1,3} /.test(t) && CCODE[t.slice(1).split(" ")[0]]) return t;
      const d = t.replace(/\D/g, ""); const cc = [3, 2, 1].map(n => d.slice(0, n)).find(c => CCODE[c]);
      return cc ? "+" + cc + " " + t.replace(/^\+\s*/, "").replace(/\s+/g, " ").slice(cc.length).trim().replace(/^(\d)/, "$1") : t;
    }
    const m = s.match(/^\+91(\d{10})$/);
    if (m) return /^[6-9]/.test(m[1]) ? "+91 " + m[1].slice(0, 5) + " " + m[1].slice(5) : "+91 " + m[1].slice(0, 2) + " " + m[1].slice(2, 6) + " " + m[1].slice(6);
    return String(raw).replace(/[^\d+ ]/g, " ").replace(/\s+/g, " ").trim();
  }
  // lines: [{text, h}] top to bottom, h = letter height in pixels (bigger = larger print)
  function parseCardText(lines, opt) {
    opt = opt || {};
    const out = { name: "", prefix: "", title: "", company: "", phones: [], emails: [], website: "", linkedin: "", address: "", city: "", country: "", original: "" };
    const L = (lines || []).map(l => ({ text: String(l.text || "").replace(/[|¦•·]+/g, " · ").replace(/\s+/g, " ").trim(), h: +l.h || 0, conf: l.conf == null ? 90 : +l.conf, back: !!l.back }))
      .map(l => Object.assign(l, { text: l.text.replace(/^[^\p{L}\p{N}+@(]+|[^\p{L}\p{N}).]+$/gu, "").replace(/^(?:[0Oo@©®]\)?|\(?[0Oo]\)|[©®•]|[a-z0-9]\)|[a-z])\s+(?=\p{Lu})/u, "").trim() }))
      .map(l => { // an email read with spaces for dots: "rohit bhatt@ acme example"
        if (!/@/.test(l.text) || /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/.test(l.text)) return l;
        const m = l.text.match(/([A-Za-z0-9._%+-]+(?: [A-Za-z0-9._%+-]+)?) ?@ ?([A-Za-z0-9-]+(?:[ .][A-Za-z0-9-]+){1,3})/);
        if (!m) return l;
        return Object.assign(l, { text: l.text.replace(m[0], m[1].replace(/ /g, ".") + "@" + m[2].replace(/ /g, ".")), fixed: true });
      })
      .map(l => Object.assign(l, { text: l.text.replace(/(\d[A-Za-z]?)\s+[-–]\s+(?=\d)/g, "$1-") }))
      .flatMap(l => /@|https?:|www\./i.test(l.text) && !/\s[·•|]\s/.test(l.text) ? [l] : l.text.split(/\s+[·•|–—-]\s+|\s+\+\s+(?!\d)|\s+\/\s+/u).flatMap(t => { const m = t.match(/^([^,]{3,40}),\s+(.+)$/); return m && !TITLE_RE.test(m[1]) && !/\d/.test(m[1]) && TITLE_RE.test(m[2]) && /^\p{Lu}/u.test(m[1]) ? [m[1], m[2]] : [t]; }).map(t => ({ text: t.trim(), h: l.h, fixed: l.fixed, conf: l.conf, back: l.back })))
      .filter(l => l.text.length >= 2 && /[\p{L}\p{N}]/u.test(l.text));
    out.original = L.map(l => l.text).join("\n");
    const used = new Set();
    const all = L.map(l => l.text).join("\n");
    // emails
    const em = all.replace(/\s*@\s*/g, "@").replace(/(@[A-Za-z0-9-]+)\.\s+([A-Za-z]{2,10})\b/g, "$1.$2").match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g) || [];
    out.emails = [...new Set(em.map(e => e.replace(/[.,;]+$/, "").toLowerCase()))];
    // websites and LinkedIn
    const li = all.match(/linkedin\.com\/in\/[A-Za-z0-9_-]+/i); if (li) out.linkedin = "https://www." + li[0];
    const webs = (all.replace(/\bwww\s*\.\s*/gi, "www.").replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g, " ").match(/\b(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|co\.in|org|net|io|ai|co|biz|info|example|de|ae|cn|jp|uk|co\.uk|us|sg|ch|sa|ru|it|fr|es|nl|au|ca|health|com\.sa|com\.cn|co\.jp|be|se|pl|tr|eg|my|th|id|vn|kr|hk|tw|nz|za|ie|pt|at|dk|no|fi)\b/gi) || []).filter(w => !/linkedin/i.test(w));
    const cyrWeb = all.match(/[а-яё0-9-]{3,}\.рф(?![а-яё])/i); if (!webs.length && cyrWeb) webs.push(cyrWeb[0]);
    if (webs.length) out.website = webs[0].replace(/^https?:\/\//i, "").replace(/^(?:w[a-z]{0,4}|vv[a-z]{0,3})\./i, "").replace(/^www\./i, "").toLowerCase();
    if (out.website) { // "nbrightwavecanada.com" beside asha@brightwave.example
      const dw = ((out.emails[0] || "").split("@")[1] || "").split(".")[0];
      const lab = out.website.split(".")[0];
      if (dw.length >= 5 && lab !== dw && !lab.startsWith(dw) && edit(lab.slice(0, dw.length), dw) === 1) out.website = dw + lab.slice(dw.length) + out.website.slice(lab.length);
      if (dw.length >= 5 && lab.length >= dw.length - 1 && lab !== dw && edit(lab, dw) === 1) out.website = dw + out.website.slice(lab.length);
    }
    const COUNTRIES = [["India", "91"], ["Singapore", "65"], ["Canada", "1"], ["United States", "1"], ["USA", "1"], ["U.S.A", "1"], ["United Kingdom", "44"], ["UK", "44"], ["Germany", "49"], ["Deutschland", "49"], ["France", "33"], ["Switzerland", "41"], ["Netherlands", "31"], ["Italy", "39"], ["Spain", "34"], ["China", "86"], ["P.R.China", "86"], ["Japan", "81"], ["Korea", "82"], ["UAE", "971"], ["U.A.E", "971"], ["Dubai", "971"], ["Saudi Arabia", "966"], ["Qatar", "974"], ["Malaysia", "60"], ["Thailand", "66"], ["Indonesia", "62"], ["Vietnam", "84"], ["Australia", "61"], ["New Zealand", "64"], ["Bangladesh", "880"], ["Sri Lanka", "94"], ["Nepal", "977"], ["Hong Kong", "852"], ["Taiwan", "886"], ["Turkey", "90"], ["Egypt", "20"], ["South Africa", "27"]];
    for (const [c, code] of COUNTRIES) if (new RegExp("(^|[^A-Za-z])" + c.replace(/\./g, "\\.") + "($|[^A-Za-z])", c.length <= 3 ? "" : "i").test(all)) { out.country = c.replace(/^(USA|U\.S\.A)$/, "United States").replace(/^(UK)$/, "United Kingdom").replace(/^(U\.A\.E|Dubai)$/, "UAE").replace("Deutschland", "Germany").replace("P.R.China", "China"); opt.country = opt.country || code; break; }
    if (!out.country && /[\u4e00-\u9fff]{1,6}[省市](?:[\u4e00-\u9fff]|$)/.test(all) && !/[\u3040-\u30ff]/.test(all)) { out.country = "China"; opt.country = opt.country || "86"; }
    if (!out.country) {
      const TLD = { jp: ["Japan", "81"], ru: ["Russia", "7"], "рф": ["Russia", "7"], it: ["Italy", "39"], sa: ["Saudi Arabia", "966"], cn: ["China", "86"], sg: ["Singapore", "65"], de: ["Germany", "49"], fr: ["France", "33"], es: ["Spain", "34"], ae: ["UAE", "971"], uk: ["United Kingdom", "44"], ca: ["Canada", "1"], au: ["Australia", "61"], kr: ["Korea", "82"], ch: ["Switzerland", "41"], nl: ["Netherlands", "31"], in: ["India", "91"] };
      const ends = (all.match(/[A-Za-z0-9-]+\.(?:co\.)?([a-z]{2}|рф)\b/gi) || []).map(x => x.toLowerCase().split(".").pop());
      const hit = ends.map(e => TLD[e]).find(Boolean)
        || (/東京|大阪|京都|名古屋|横浜|株式会社|〒/.test(all) ? ["Japan", "81"] : null)
        || (/Москва|Санкт|Россия|\bг\.\s*[А-Я]/.test(all) ? ["Russia", "7"] : null);
      if (hit) { out.country = hit[0]; opt.country = opt.country || hit[1]; }
    }
    // phones, with a label from the word in front
    L.forEach((l, i) => {
      const t = l.text.replace(/\+\s+(?=\d)/g, "+");
      const re = /(?:(mob(?:ile)?|m|cell|tel|t|ph(?:one)?|off(?:ice)?|o|fax|f|w|whatsapp|direct|d|携帯|手机|电话|传真|固话|移动电话|qq)\.?\s*[:.：]?\s*)?(\+?\(?\d[\d\s().-]{6,}\d)/gi;
      let m, hit = false;
      while ((m = re.exec(t))) {
        const digits = m[2].replace(/\D/g, "");
        if (digits.length < 8 || digits.length > 15 || /^(\d)\1+$/.test(digits.replace(/^0+/, "")) || /^0+$/.test(digits.slice(0, 6))) continue;
        if (/^(19|20)\d{2}$/.test(digits)) continue;
        if (/\b(?:gst|gstin|cin|pan|pin|pincode|zip)\b/i.test(t.slice(Math.max(0, m.index - 10), m.index + 2))) continue;
        if (/qq/i.test(m[1] || "") || /qq\s*[:：]?\s*$/i.test(t.slice(Math.max(0, m.index - 6), m.index + (m[1] ? m[1].length : 0)))) { hit = true; continue; }
        if (/^\(\d{6}\)$/.test(m[2].trim())) continue;
        if (/^\d{6}$/.test(digits)) continue;
        const w = (m[1] || "").toLowerCase();
        const dg = m[2].replace(/\D/g, "");
        const label = /^f|传真/.test(w) ? "fax" : /^(tel|t|ph|phone|off|office|o|d|direct)$|电话|固话/.test(w) ? "work" : /whatsapp|^w$/.test(w) ? "whatsapp" : /手机|移动|^m/.test(w) ? "mobile" : (opt.country === "86" && /^0\d{2,3}/.test(dg)) ? "work" : "mobile";
        const n = fmtPhone(m[2], opt.country);
        const same = out.phones.find(p => p.number.replace(/\D/g, "").slice(-9) === n.replace(/\D/g, "").slice(-9));
        if (!same) out.phones.push({ label, number: n, explicit: !!w });
        else if (w && !same.explicit) { same.label = label; same.explicit = true; }
        hit = true;
      }
      if (hit || /@/.test(t) || (out.website && t.toLowerCase().includes(out.website))) used.add(i);
    });
    // what's left: name, title, company, address
    const rest = L.map((l, i) => Object.assign({ i }, l)).filter(l => !used.has(l.i));
    const isNameish = t => { const w = t.replace(PREFIX_RE, "").replace(HONOR_RE, "").replace(/(^|\s)l(?=[aeiouy][a-z])/g, "$1I").split(/\s+/); return w.length >= 1 && w.length <= 5 && w.every(x => /^[\p{Lu}][\p{L}'’.-]*$/u.test(x) || /^[\p{L}][\p{L}'’.-]*$/u.test(x) && !/^[a-z]/.test(x)) && !/\d/.test(t) && !TITLE_RE.test(t) && !CO_RE.test(t); };
    // company
    const dom = (out.emails[0] || "").split("@")[1] || out.website || "";
    const webWord = (out.website || "").split(".")[0].replace(/[^a-z]/g, "");
    const domWord = dom.split(".")[0].replace(/[^a-z]/g, "");
    const END_RE = /\b(ltd\.?|limited|pvt\.?|inc\.?|llp|llc|gmbh|plc|corporation|corp\.?|company|bank|ag|s\.a\.?|co\.)$|有限公司$|株式会社/i;
    const GENERIC = /^(gmail|yahoo|ymail|hotmail|outlook|live|icloud|me|aol|rediffmail|rediff|qq|163|126|188|sina|sohu|yandex|proton|protonmail|zoho|gmx|mail)$/;
    const coScore = l => (l.back ? -2 : 0) + (END_RE.test(l.text.trim()) ? 2 : 0) + (!/\p{Lu}/u.test(l.text) && /\p{Ll}/u.test(l.text) ? -3 : 0) + (CO_RE.test(l.text) ? 3 : 0) + (domWord.length > 3 && l.text.toLowerCase().replace(/[^a-z]/g, "").includes(domWord.slice(0, Math.min(6, domWord.length))) ? 2 : 0) + (l.text === l.text.toUpperCase() && /[A-Z]{3}/.test(l.text) && l.text.split(" ").length <= 6 ? 1 : 0) - (TITLE_RE.test(l.text) ? 2 : 0) - (l.text.split(" ").length > 7 ? 2 : 0);
    const coL = rest.filter(l => !/[\u3040-\u30ff\u3400-\u9fff]/.test(l.text)).sort((a, b) => coScore(b) - coScore(a) || b.h - a.h)[0];
    if (coL && coScore(coL) >= 2 && !(coL.back && coScore(coL) < 4) && !/^(private|limited|ltd|pvt|inc|company|group|pharma|bank|corporation|corp)\.?$/i.test(coL.text.trim())) {
      let co = coL.text.replace(/\s*·.*$/, ""); used.add(coL.i);
      // a brand word on the line just above: "AURORA" over "FICTION ENERGY"
      const up = rest.find(l => l.i === coL.i - 1 && !used.has(l.i));
      if (up && !(co.split(/\s+/).length >= 3 && END_RE.test(co.trim())) && up.text.split(/\s+/).length <= 2 && !TITLE_RE.test(up.text) && !/\d/.test(up.text) && /^\p{Lu}/u.test(up.text) && (up.text === up.text.toUpperCase() || up.h >= coL.h * 1.3) && up.text.length > 2 && !isNameish(up.text + " x x x x x")) { co = up.text + " " + co; used.add(up.i); }
      out.company = tidyCase(co);
    }
    // a logo wordmark like "Sbrightwave" (the logo's mark read as a letter): not a name or title
    if (domWord.length >= 4) rest.forEach(l => { const t = l.text.toLowerCase().replace(/[^a-z]/g, ""); if (!used.has(l.i) && l.text.split(/\s+/).length <= 2 && t.includes(domWord) && t.length <= domWord.length + 3) { used.add(l.i); if (!out.company) out.company = domWord[0].toUpperCase() + domWord.slice(1); } });
    if (!out.company && webWord.length >= 4 && !GENERIC.test(webWord)) { const hitL = L.find(l => !/@|www\.|\.\w{2,3}\b/.test(l.text) && new RegExp("\\b" + webWord + "\\b", "i").test(l.text)); if (hitL) { const w = hitL.text.match(new RegExp("\\b" + webWord + "\\b", "i"))[0]; out.company = w === w.toUpperCase() ? w[0] + w.slice(1).toLowerCase() : w[0].toUpperCase() + w.slice(1); } }
    // no company line printed (it's in the logo): use the email's own domain, unless it's a free mail service
    if (!out.company && domWord.length >= 3 && !GENERIC.test(domWord) && out.emails.length) out.company = domWord.length <= 3 ? domWord.toUpperCase() : domWord[0].toUpperCase() + domWord.slice(1);
    if (out.company && domWord.length > 5) { // "Fiction Energy" with auroraenergy.com: the brand word in a logo wasn't read
      const words = out.company.toLowerCase().replace(/[^a-z ]/g, "").split(/\s+/).filter(w => w.length >= 4);
      if (!words.some(w => domWord.startsWith(w.slice(0, 5)))) for (const w of words) { const p = domWord.indexOf(w.slice(0, Math.min(w.length, 7))); if (p >= 3) { out.company = domWord.slice(0, p)[0].toUpperCase() + domWord.slice(1, p) + " " + out.company; break; } }
    }
    out.emails = out.emails.map(e => repairEmail(e, out.company, out.name));
    // title
    const isCity = t => CITIES.some(c => c.toLowerCase() === t.toLowerCase().replace(/,.*$/, "").trim());
    const tiL = rest.find(l => !used.has(l.i) && TITLE_RE.test(l.text) && l.text.split(" ").length <= 9);
    if (tiL) {
      const parts = tiL.text.split(/\s+[·/]\s+/); out.title = (parts.find(p => /[a-z]/i.test(p) && TITLE_RE.test(p) && /\b(head|manager|director|officer|sales|ceo|partner|engineer|owner|founder|president|analyst|lead)\b/i.test(p)) || parts[parts.length - 1]).trim(); used.add(tiL.i);
      // "Director & Global Segment Executive" / "Local Corporates & …" / "Transaction Banking"
      const ix = rest.findIndex(l => l.i === tiL.i); let more = 0;
      for (let k = ix + 1; k < rest.length && more < 3; k++) {
        const l = rest[k]; if (used.has(l.i) || l.back) break;
        if (/\d|@|www\./i.test(l.text) || Math.abs(l.h - tiL.h) > tiL.h * 0.25 || !/^\p{Lu}/u.test(l.text) || l.text.split(/\s+/).length > 8) break;
        if (END_RE.test(l.text.trim()) || (coL && l.i === coL.i)) break;
        if (!(TITLE_RE.test(l.text) || /&/.test(l.text) || /^(\p{Lu}[\p{Ll}]+\s?){2,3}$/u.test(l.text))) break;
        if (isCity(l.text) || CITIES.some(c => new RegExp("(^|\\s)" + c + "($|[\\s,])", "i").test(l.text))) break;
        out.title += ", " + l.text; used.add(l.i); more++;
      }
    }
    // degrees under the name ("Ph.D, MBA, MS (Biotech)") go with the title
    const deg = rest.find(l => !used.has(l.i) && /\b(ph\.?\s?d|mba|m\.?s\b|m\.?sc|b\.?tech|m\.?tech|mbbs|m\.?d\b|b\.?e\b|llb|b\.?com|m\.?com|fca|cpa)\b/i.test(l.text) && l.text.split(/[,\s]+/).length <= 8 && !/@|\d{4}/.test(l.text));
    if (deg) { used.add(deg.i); out.degrees = deg.text; }
    // name: largest name-like line
    const STOP = /\b(our|portfolio|companies|company|here|for|good|passion|life|the|and|of|invest|impact|exit|welcome|thank|you|powered|by|with|your|best|quality|since|group|services|solutions|india|world|global)\b/i;
    const locals = out.emails.map(e => e.split("@")[0].toLowerCase());
    const mail = t => { const w = t.toLowerCase().normalize("NFKD").replace(/[^a-z ]/g, " ").split(/\s+/).filter(x => x.length >= 3); if (!w.length || !locals.length) return 0; return w.filter(x => locals.some(lc => lc.includes(x.slice(0, Math.min(5, x.length))))).length / w.length; };
    const tiIdx = tiL ? tiL.i : -9;
    const maxH = Math.max(1, ...rest.map(l => l.h));
    const cand = rest.filter(l => !used.has(l.i) && !l.back && !/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(l.text) && (l.text.split(/\s+/).length >= 2 || (l.text.length >= 4 && l.h >= maxH * 0.9 && (l.conf || 90) >= 88) || mail(l.text) > 0) && isNameish(l.text) && /\p{L}{2}/u.test(l.text) && !isCity(l.text) && !STOP.test(l.text) && !(out.company && l.text.toLowerCase() === out.company.toLowerCase()));
    const nScore = l => l.h / maxH * 3 + mail(l.text) * 6 + (Math.abs(l.i - tiIdx) === 1 ? 2 : 0) + (l.text.split(/\s+/).length >= 2 && l.text.split(/\s+/).length <= 4 ? 1.5 : 0) + ((l.conf || 90) - 75) / 25 - (l.text.split(/\s+/).length === 1 ? 1 : 0);
    const personish = !!(tiL || out.phones.length || out.emails.length || deg);
    const nameL = cand.filter(l => personish || ((l.conf || 90) >= 90 && l.text.replace(PREFIX_RE, "").split(/\s+/).length >= 2 && l.text.replace(PREFIX_RE, "").split(/\s+/).every(w => w.replace(/[^\p{L}]/gu, "").length >= 3) || PREFIX_RE.test(l.text) && l.text.replace(PREFIX_RE, "").replace(/[^\p{L}]/gu, "").length >= 4)).sort((a, b) => nScore(b) - nScore(a) || a.i - b.i)[0];
    if (nameL) {
      // a name printed over two lines: "ANNA" / "SOKOLOVA"
      if (nameL.text.split(/\s+/).length === 1) {
        const nb = [nameL.i + 1, nameL.i - 1].map(i => rest.find(l => l.i === i)).find(l => l && !used.has(l.i) && !l.back && l.text.split(/\s+/).length === 1 && /^\p{Lu}[\p{L}'’-]{2,}$/u.test(l.text) && Math.abs(l.h - nameL.h) <= nameL.h * 0.2 && !TITLE_RE.test(l.text) && !CO_RE.test(l.text) && !isCity(l.text) && !STOP.test(l.text));
        if (nb) { nameL.text = nb.i < nameL.i ? nb.text + " " + nameL.text : nameL.text + " " + nb.text; used.add(nb.i); }
      }
      let n = nameL.text.replace(HONOR_RE, "");
      const pm = n.match(PREFIX_RE); if (pm) { out.prefix = pm[1].replace(/\.?$/, ".").replace("..", "."); n = n.slice(pm[0].length); }
      out.name = tidyCase(n.replace(/\s*·.*$/, "")).replace(/(^|\s)l(?=[aeiouy][a-z])/g, "$1I"); used.add(nameL.i);
    }
    // the email often spells the name: "asha.verma@" fixes "Ashaverma", "Asha Varma", "Asha" or "Asha Verma Che"
    for (const lc of locals) {
      const parts = lc.split(/[._-]+/).filter(x => /^[a-z]{2,}$/.test(x)); if (parts.length < 2 || parts.length > 4) continue;
      const T = x => x[0].toUpperCase() + x.slice(1);
      const full = parts.map(T).join(" ");
      const nm = out.name.toLowerCase(), flat = nm.replace(/[^a-z]/g, "");
      const toks = nm.split(/\s+/).filter(Boolean);
      const near = (a, b) => a === b || (a.length >= 4 && edit(a, b) === 1);
      if (flat === parts.join("")) { out.name = full; break; }
      if (toks.length && toks.every((t, i) => parts[i] && near(t, parts[i])) && toks.length <= parts.length && (toks.length === parts.length || toks.length === 1)) { out.name = toks.length === 1 ? full : parts.slice(0, toks.length).map(T).join(" "); break; }
      const hit = toks.map(t => parts.findIndex(p => near(t, p)));
      if (hit.filter(x => x >= 0).length >= 2) { const kept = toks.map((t, i) => hit[i] >= 0 ? T(parts[hit[i]]) : null).filter(Boolean); out.name = kept.join(" "); break; }
      if (!out.name) { const ln = L.find(l => l.text.toLowerCase().replace(/[^a-z]/g, "") === parts.join("")); if (ln) { out.name = full; break; } }
      if (!out.name && parts.length >= 2 && parts.every(x => x.length >= 3) && !parts.some(x => /^(sales|info|contact|india|admin|support|office|hr|accounts|account|marketing|enquiry|enquiries|team|export|exports|import|purchase|mail|service|services|career|careers|hello|director|manager|ceo)$/.test(x))) { out.name = full; out.nameFromEmail = true; break; }
    }
    if (!out.company) { const big = rest.filter(l => !used.has(l.i) && !l.back && (l.conf || 90) >= 80 && !PREFIX_RE.test(l.text) && !TITLE_RE.test(l.text) && !/\d{3}/.test(l.text)).sort((a, b) => b.h - a.h)[0]; if (big && big.text.split(" ").length <= 6) { out.company = tidyCase(big.text); used.add(big.i); } }
    // city and address
    const left = rest.filter(l => !used.has(l.i));
    const CBYLEN = CITIES.slice().sort((a, b) => b.length - a.length);
    if (!out.city) { const flat = L.map(l => l.text.replace(/\s+/g, " ")).join("\n"), flatNS = flat.replace(/\s+/g, ""); for (const [k, v] of Object.entries(CITY_NATIVE).sort((a, b) => b[0].length - a[0].length)) if (flat.includes(k) || flatNS.includes(k.replace(/\s+/g, ""))) { out.city = v; break; } }
    for (const l of left.concat(L.map((x, i) => Object.assign({ i }, x)))) {
      const c = CBYLEN.find(c => new RegExp("(^|[^\\p{L}])" + c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "($|[^\\p{L}])", "iu").test(l.text));
      if (c) { out.city = c; break; }
    }
    const nat = L.map((l, i) => Object.assign({ i }, l)).filter(l => /[\u0900-\u0dff\u0600-\u06ff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(l.text) && l.text.split(/\s+/).length <= 5 && !CO_RE.test(l.text) && !Object.keys(CITY_NATIVE).some(k => l.text.includes(k))).sort((a, b) => b.h - a.h)[0];
    out.nameNative = nat ? nat.text : "";
    const CYR = /[\u0400-\u04ff]/;
    if (CYR.test(all)) {
      const RU_TITLE = [["генеральный директор", "General Director"], ["исполнительный директор", "Executive Director"], ["коммерческий директор", "Commercial Director"], ["финансовый директор", "Finance Director"], ["президент", "President"], ["вице-президент", "Vice President"], ["директор", "Director"], ["менеджер по закупкам", "Procurement Manager"], ["менеджер по продажам", "Sales Manager"], ["менеджер", "Manager"], ["руководитель", "Head"], ["начальник", "Head"], ["заместитель", "Deputy"], ["инженер", "Engineer"], ["специалист", "Specialist"]];
      const tl = L.find(l => CYR.test(l.text) && RU_TITLE.some(([k]) => l.text.toLowerCase().includes(k)) && l.text.split(/\s+/).length <= 6);
      if (tl) { out.titleNative = tl.text; if (!out.title || !/\p{Script=Latin}/u.test(out.title)) out.title = RU_TITLE.find(([k]) => tl.text.toLowerCase().includes(k))[1]; }
      const coN = L.find(l => CYR.test(l.text) && /(ООО|ОАО|ЗАО|ПАО|АО|ФГУП|компани|завод|фарм)/i.test(l.text)); if (coN) out.companyNative = coN.text;
      const adN = L.filter(l => CYR.test(l.text) && /\d/.test(l.text) && /(г\.|ул\.|проезд|проспект|пр-т|этаж|д\.|башня|офис)/i.test(l.text)); if (adN.length) out.addressNative = adN.map(l => l.text).join(", ");
      const nm = L.map((l, i) => Object.assign({ i }, l)).filter(l => CYR.test(l.text) && /^[А-ЯЁ][а-яё-]+(\s[А-ЯЁ][а-яё-]+){0,3}$/.test(l.text) && !RU_TITLE.some(([k]) => l.text.toLowerCase().includes(k)) && !/компани|завод|фарм|Москва/i.test(l.text));
      if (nm.length) {
        const big = nm.sort((a, b) => b.h - a.h || a.i - b.i)[0];
        const parts = [big]; for (const d of [-1, 1]) { const nb = nm.find(l => l.i === big.i + d && Math.abs(l.h - big.h) <= big.h * 0.2); if (nb) parts.push(nb); }
        out.nameNative = parts.sort((a, b) => a.i - b.i).map(l => l.text).join(" ");
        const T = { а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya" };
        const tr = t => t.split("").map(ch => { const lo = ch.toLowerCase(), v = T[lo]; if (v === undefined) return ch; return ch === lo ? v : v.charAt(0).toUpperCase() + v.slice(1); }).join("");
        if (!out.name || CYR.test(out.name)) out.name = tr(out.nameNative);
      }
      if (out.addressNative) out.address = out.addressNative;
    }
    const cjk = L.filter(l => /[\u3400-\u9fff]/.test(l.text));
    if (cjk.length) {
      const coN = cjk.find(l => /公司|集团|株式会社|有限|工厂|厂$/.test(l.text)); if (coN) out.companyNative = coN.text.replace(/\s+/g, "");
      const tiN = L.find(l => /[\u3040-\u30ff\u3400-\u9fff]/.test(l.text) && /经理|总监|主任|主管|董事|总裁|工程师|部长|代表|专员|助理|课长|社長|部長|ダイレクター|マネージャー|取締役|課長/.test(l.text)); if (tiN) { out.titleNative = tiN.text.replace(/^.*?(?=\S*(?:经理|总监|主任|主管|董事|总裁|工程师|部长|代表|专员|助理))/, "").trim() || tiN.text; }
      const adN = cjk.find(l => /地\s*址|[省市]\s*\S+\s*[路街道]/.test(l.text)); if (adN) out.addressNative = adN.text.replace(/^地\s*址\s*[:：]?\s*/, "").replace(/\s+(?=[\u3400-\u9fff(（])|(?<=[\u3400-\u9fff])\s+/g, "");
      const nmN = cjk.filter(l => { const t = l.text.replace(/\s+/g, ""); return t.length >= 2 && t.length <= 5 && /^[\u3400-\u9fff]+$/.test(t) && !/公司|会社|部|经理|总监|主任|省|市|区|路|电话|手机|传真|地址|法人|使用|健康/.test(t); }).sort((a, b) => b.h - a.h)[0];
      if (nmN) out.nameNative = nmN.text.replace(/\s+/g, "");
      if (out.nameNative && !out.name) out.name = out.nameNative;
      const TT = [["シニアダイレクター", "Senior Director"], ["ダイレクター", "Director"], ["代表取締役", "Representative Director"], ["取締役", "Director"], ["事業部長", "General Manager"], ["部長", "Department Manager"], ["課長", "Section Manager"], ["社長", "President"], ["マネージャー", "Manager"], ["総経理", "General Manager"], ["总经理", "General Manager"], ["副总经理", "Deputy General Manager"], ["销售经理", "Sales Manager"], ["业务经理", "Business Manager"], ["市场经理", "Marketing Manager"], ["经理", "Manager"], ["总监", "Director"], ["董事长", "Chairman"], ["总裁", "President"], ["工程师", "Engineer"], ["主管", "Supervisor"], ["助理", "Assistant"], ["代表", "Representative"]];
      if (out.titleNative && !out.title) { const hit = TT.find(([k]) => out.titleNative.includes(k)); if (hit) out.title = hit[1]; }
      if (!out.address && out.addressNative) out.address = out.addressNative;
    }
    const addr = left.filter(l => !/[\u3400-\u9fff]/.test(l.text) && !/subsidiary|division of|member of|a unit of|group company|powered by|since \d{4}|iso \d{4}/i.test(l.text) && !/^\(?\d{6}\)?$/.test(l.text)).filter(l => /\d/.test(l.text) && /[a-z]{3}/i.test(l.text) || (out.city && l.text.includes(out.city) && l.text.split(" ").length > 1));
    if (addr.length) out.address = addr.map(l => l.text.replace(/\s+(tel|mobile|fax|ph|phone)$/i, "")).join(", ");
    if (out.degrees) out.title = out.title ? out.title + " (" + out.degrees + ")" : out.degrees;
    out.title = tidyCase(out.title);
    out.company = out.company.replace(/[«»“”"]/g, "").replace(/\s+/g, " ").trim();
    out.phones.forEach(p => delete p.explicit);
    return out;
  }
  function edit(a, b) { const m = a.length, n = b.length; if (Math.abs(m - n) > 2) return 9; let p = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const q = [i]; for (let j = 1; j <= n; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q; } return p[n]; }
  // Fix letters the reader often mixes up (l/i, q/g, rn/m) in an email, but only toward words printed on the same card.
  function repairEmail(e, company, name) {
    const [local, domain] = e.split("@"); if (!domain) return e;
    const parts = domain.split(".");
    const TLDS = ["com", "in", "co", "org", "net", "io", "ai", "biz", "info", "example", "de", "ae", "cn", "jp", "uk", "sg", "ch", "us"];
    const last = parts[parts.length - 1]; if (!TLDS.includes(last)) { const t = TLDS.map(x => [x, edit(last, x)]).sort((a, b) => a[1] - b[1])[0]; if (t[1] <= 2 && last.length >= 3 && t[0].length >= 3) parts[parts.length - 1] = t[0]; }
    const cw = String(company || "").toLowerCase().replace(/[^a-z ]/g, "").split(/\s+/).filter(w => w.length >= 3 && w !== "fiction");
    const combos = new Set(); for (let i = 0; i < cw.length; i++) for (let j = i; j < Math.min(cw.length, i + 3); j++) combos.add(cw.slice(i, j + 1).join(""));
    let best = null; for (const c of combos) { const d = edit(parts[0], c); if (d <= 2 && d < parts[0].length / 4 && (!best || d < best[1])) best = [c, d]; }
    if (best && best[1] > 0) parts[0] = best[0];
    let loc = local;
    const nw = String(name || "").toLowerCase().normalize("NFKD").replace(/[^a-z ]/g, "").split(/\s+/).filter(Boolean);
    if (nw.length >= 2) { const [f, l] = [nw[0], nw[nw.length - 1]]; const cands = [f + "." + l, f + "_" + l, f + l, f + "." + l[0], f + "_" + l[0], f[0] + l, f[0] + "." + l, f]; for (const c of cands) if (c !== loc && c.length === loc.length && edit(loc, c) === 1) { loc = c; break; } }
    return loc + "@" + parts.join(".");
  }
  function tidyCase(s) { s = String(s || "").trim(); return s === s.toUpperCase() && /[A-Z]{3}/.test(s) ? s.toLowerCase().replace(/(^|[\s(&/-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\b(Llp|Llc|Gmbh|Plc|Ltd|Pvt|Inc|Ag)\b/g, w => ({ Llp: "LLP", Llc: "LLC", Gmbh: "GmbH", Plc: "PLC", Ltd: "Ltd", Pvt: "Pvt", Inc: "Inc", Ag: "AG" })[w]) : s; }

  // Read a .zip: stored files directly, compressed ones with the browser's own decompressor.
  async function unzip(u8) {
    if (!(u8 instanceof Uint8Array)) u8 = new Uint8Array(u8);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let e = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw { code: "not_zip" };
    const count = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
    const dec = new TextDecoder(), out = [];
    for (let k = 0; k < count; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw { code: "bad_zip" };
      const method = dv.getUint16(p + 10, true), crc = dv.getUint32(p + 16, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
      const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
      p += 46 + nlen + xlen + clen;
      const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
      let bytes = u8.subarray(start, start + csize);
      if (method === 8) {
        if (typeof DecompressionStream === "undefined") throw { code: "deflate_unsupported" };
        const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
        bytes = new Uint8Array(await new Response(ds).arrayBuffer());
      } else if (method !== 0) throw { code: "zip_method" };
      out.push({ name, bytes, ok: bytes.length === usize && crc32(bytes) === crc });
    }
    return out;
  }
  // A short fingerprint of the contacts, so a restore can tell a whole backup from a damaged one.
  function fingerprint(list) {
    const s = JSON.stringify((list || []).map(c => [c.id, c.name || "", c.company || "", (c.phones || []).map(p => p.number).join(","), (c.emails || []).join(","), c.updated || 0]).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, "0") + "-" + (list || []).length;
  }
  function makeBackup(contacts, myCards, settings, extra) {
    const clean = c => { const o = Object.assign({}, c); delete o._chunk; return o; };
    const cs = (contacts || []).map(clean), ms = (myCards || []).map(clean);
    const s = {}; for (const k of ["nudgeDays", "style", "sky", "look"]) if (settings && settings[k] != null) s[k] = settings[k];
    return Object.assign({ app: "cardbook", v: 2, at: new Date().toISOString(), counts: { contacts: cs.length, myCards: ms.length }, fingerprint: fingerprint(cs), settings: s, contacts: cs, myCards: ms }, extra || {});
  }
  // What a backup holds, and whether it's whole.
  function checkBackup(j) {
    if (!j || typeof j !== "object" || j.app !== "cardbook" || !Array.isArray(j.contacts)) return { ok: false, reason: "not_backup" };
    const n = j.contacts.length, m = Array.isArray(j.myCards) ? j.myCards.length : 0;
    if (j.v >= 2) {
      if (!j.counts || j.counts.contacts !== n || j.counts.myCards !== m) return { ok: false, reason: "counts", n, m };
      if (j.fingerprint && j.fingerprint !== fingerprint(j.contacts)) return { ok: false, reason: "changed", n, m };
    }
    return { ok: true, n, m, at: j.at || "", v: j.v || 1 };
  }

  function safeFile(s) {
    return (String(s || "contact").replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ").replace(/\s+/g, " ").trim() || "contact").slice(0, 60);
  }

  // ---------- calendar reminder ----------
  function icsEsc(s) { return String(s || "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;"); }
  function toIcs(c) {
    const day = (c.followUp || addDays(today(), 7)).replace(/-/g, "");
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const who = c.name || c.company || "contact";
    const desc = [c.title, c.company, (c.phones || []).map(p => p.number).join(", "), (c.emails || []).join(", "), c.notes].filter(Boolean).join("\n");
    return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Card book//EN", "BEGIN:VEVENT",
      "UID:" + c.id + "-followup@cardbook", "DTSTAMP:" + stamp,
      "DTSTART:" + day + "T100000", "DTEND:" + day + "T103000",
      "SUMMARY:" + icsEsc("Follow up with " + who), "DESCRIPTION:" + icsEsc(desc),
      "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + icsEsc("Follow up with " + who), "TRIGGER:-PT0M", "END:VALARM",
      "END:VEVENT", "END:VCALENDAR"].join("\r\n") + "\r\n";
  }

  // ---------- QR ----------
  function utf8Binary(s) { // the QR library's byte mode takes one char per byte
    const b = new TextEncoder().encode(s);
    let out = "";
    for (let i = 0; i < b.length; i++) out += String.fromCharCode(b[i]);
    return out;
  }

  function qrSvg(qrcodeLib, text, size) {
    const qr = qrcodeLib(0, "M");
    qr.addData(utf8Binary(text), "Byte");
    qr.make();
    const n = qr.getModuleCount(), m = 4, total = n + m * 2;
    let path = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) path += "M" + (c + m) + " " + (r + m) + "h1v1h-1z";
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + " " + total + '" width="' + size + '" height="' + size +
      '" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="100%" height="100%" fill="#fff"/><path d="' + path + '" fill="#0b1220"/></svg>';
  }

  // ---------- duplicates ----------
  function findDuplicate(list, c) {
    const em = new Set((c.emails || []).map(e => e.toLowerCase().trim()).filter(Boolean));
    const ph = new Set((c.phones || []).map(p => last10(p.number)).filter(x => x.length >= 8));
    const nm = String(c.name || "").toLowerCase().trim();
    return list.find(o => o.id !== c.id && (
      (o.emails || []).some(e => em.has(e.toLowerCase().trim())) ||
      (o.phones || []).some(p => ph.has(last10(p.number))) ||
      (nm && o.name && o.name.toLowerCase().trim() === nm && (o.company || "").toLowerCase() === (c.company || "").toLowerCase())
    )) || null;
  }

  // ---------- message to a new contact ----------
  function firstName(s) { return splitName(s).given.split(" ")[0] || ""; }

  function cardText(me) {
    return [me.name, [me.title, me.company].filter(Boolean).join(", "),
      ...(me.phones || []).filter(p => p.number).map(p => p.number), ...(me.emails || []).filter(Boolean),
      normUrl(me.website), normUrl(me.linkedin), me.address].filter(Boolean).join("\n");
  }

  function helloMessage(me, c) {
    const hi = firstName(c.name) || c.name || "there";
    const body = "Hi " + hi + ",\n\nIt's been a while, so I wanted to say hello and see how things are going" + (c.company ? " at " + c.company : "") +
      ". I'd love to catch up soon. Would a short call next week work for you?\n\n" + (firstName(me.name) || me.name || "") + "\n\n" + cardText(me);
    return { subject: "Hello from " + (firstName(me.name) || me.name || "me"), body };
  }

  function sendMessage(me, c) {
    const hi = firstName(c.name) || c.name || "there";
    const where = c.event ? " at " + c.event : c.place ? " at " + c.place : "";
    const body = "Hi " + hi + ",\n\nIt was good to meet you" + where + ". Here are my details so you can save them to your phone:\n\n" +
      cardText(me) + "\n\nLooking forward to staying in touch.\n\n" + (firstName(me.name) || me.name || "");
    const subject = "Good to meet you" + (me.name ? ", " + me.name : "");
    return { subject, body };
  }

  const CC = [["971","UAE"],["966","Saudi Arabia"],["974","Qatar"],["968","Oman"],["965","Kuwait"],["973","Bahrain"],["880","Bangladesh"],["977","Nepal"],["94","Sri Lanka"],["92","Pakistan"],["91","India"],["86","China"],["852","Hong Kong"],["81","Japan"],["82","South Korea"],["65","Singapore"],["60","Malaysia"],["66","Thailand"],["62","Indonesia"],["63","Philippines"],["84","Vietnam"],["61","Australia"],["64","New Zealand"],["44","UK"],["49","Germany"],["33","France"],["39","Italy"],["34","Spain"],["31","Netherlands"],["41","Switzerland"],["32","Belgium"],["46","Sweden"],["45","Denmark"],["47","Norway"],["353","Ireland"],["351","Portugal"],["48","Poland"],["7","Russia"],["90","Turkey"],["20","Egypt"],["27","South Africa"],["234","Nigeria"],["254","Kenya"],["55","Brazil"],["52","Mexico"],["1","USA or Canada"]];
  function countryOf(c) {
    if (c.country) return c.country;
    for (const p of c.phones || []) {
      const s = String(p.number || "").trim();
      if (!/^(\+|00)/.test(s)) continue;
      const d = s.replace(/\D/g, "").replace(/^00/, "");
      const hit = CC.find(([k]) => d.startsWith(k));
      if (hit) return hit[1];
    }
    return "";
  }

  function fromQrText(t) {
    t = String(t || "").trim();
    if (/BEGIN:VCARD/i.test(t)) return parseVCards(t)[0] || null;
    if (/^MECARD:/i.test(t)) {
      const c = blank(); c.metAt = today();
      t.replace(/^MECARD:/i, "").split(/;(?=[A-Z\-]+:)/).forEach(part => {
        const i = part.indexOf(":"); if (i < 0) return;
        const k = part.slice(0, i).toUpperCase(), v = part.slice(i + 1).replace(/\\([;:,\\])/g, "$1").replace(/;+$/, "");
        if (k === "N") { const p = v.split(","); c.name = p.length > 1 ? (p[1] + " " + p[0]).trim() : v; }
        else if (k === "TEL") c.phones.push({ label: "mobile", number: v });
        else if (k === "EMAIL") c.emails.push(v);
        else if (k === "ORG") c.company = v;
        else if (k === "URL") c.website = v;
        else if (k === "ADR") c.address = v;
        else if (k === "NOTE") c.notes = v;
        else if (k === "TITLE") c.title = v;
      });
      return c;
    }
    if (/^https?:\/\/([a-z]+\.)?linkedin\.com\/in\//i.test(t)) {
      const c = blank(); c.linkedin = t.replace(/^http:/i, "https:");
      const slug = t.split("/in/")[1].split(/[/?#]/)[0];
      c.name = decodeURIComponent(slug).replace(/-[0-9a-f]{6,}$/i, "").split("-").filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(" ");
      return c;
    }
    if (/^mailto:/i.test(t)) { const c = blank(); c.emails = [t.slice(7).split("?")[0]]; return c; }
    if (/^tel:/i.test(t)) { const c = blank(); c.phones = [{ label: "mobile", number: t.slice(4) }]; return c; }
    return null;
  }

  // Key dates: {label, date: "YYYY-MM-DD" or "--MM-DD" when the year isn't known}
  function nextOccurrence(date, fromIso) {
    const m = String(date || "").match(/(\d{4}|--)-?(\d{2})-(\d{2})$/); if (!m) return "";
    const from = fromIso || today(); const y = +from.slice(0, 4);
    for (const yy of [y, y + 1]) {
      const d = new Date(yy, +m[2] - 1, +m[3]);
      if (d.getMonth() !== +m[2] - 1) continue; // 29 Feb in a short year
      const iso = yy + "-" + m[2] + "-" + m[3];
      if (iso >= from) return iso;
    }
    return "";
  }
  function daysUntil(iso, fromIso) {
    if (!iso) return Infinity;
    const [a, b, c] = iso.split("-").map(Number), [d, e, f] = (fromIso || today()).split("-").map(Number);
    return Math.round((new Date(a, b - 1, c) - new Date(d, e - 1, f)) / 864e5);
  }
  function upcomingDates(c, within, fromIso) {
    return (c.dates || []).map(k => { const n = nextOccurrence(k.date, fromIso); return { label: k.label || "Key date", date: k.date, next: n, days: daysUntil(n, fromIso) }; })
      .filter(x => x.next && x.days <= (within == null ? 14 : within)).sort((a, b) => a.days - b.days);
  }
  function datesIcs(c) {
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const L2 = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Card book//EN"];
    (c.dates || []).forEach((k, i) => {
      const n = nextOccurrence(k.date); if (!n) return;
      const label = (k.label || "Key date") + ": " + (c.name || c.company || "contact");
      L2.push("BEGIN:VEVENT", "UID:" + c.id + "-date" + i + "@cardbook", "DTSTAMP:" + stamp, "DTSTART;VALUE=DATE:" + n.replace(/-/g, ""), "RRULE:FREQ=YEARLY",
        "SUMMARY:" + icsEsc(label), "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + icsEsc(label), "TRIGGER:-PT15H", "END:VALARM", "END:VEVENT");
    });
    L2.push("END:VCALENDAR");
    return L2.join("\r\n") + "\r\n";
  }
  // Email signature from my card: plain text and simple HTML (inline styles, as mail apps need)
  function signature(me, qrDataUrl) {
    const e = s => String(s || "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
    const phones = (me.phones || []).filter(p => p.number);
    const site = normUrl(me.website), li = normUrl(me.linkedin);
    const text = [me.name, [me.title, me.company].filter(Boolean).join(", "), phones.map(p => p.number).join("  |  "), (me.emails || []).join("  |  "), site.replace(/^https:\/\//, ""), li ? "LinkedIn: " + li : ""].filter(Boolean).join("\n");
    const line = [phones.map(p => '<a href="tel:' + e(p.number.replace(/[^\d+]/g, "")) + '" style="color:#0a64d8;text-decoration:none">' + e(p.number) + "</a>").join(" &nbsp;|&nbsp; "),
      (me.emails || []).map(m => '<a href="mailto:' + e(m) + '" style="color:#0a64d8;text-decoration:none">' + e(m) + "</a>").join(" &nbsp;|&nbsp; ")].filter(Boolean).join("<br>");
    const links = [site && '<a href="' + e(site) + '" style="color:#0a64d8;text-decoration:none">' + e(site.replace(/^https:\/\//, "")) + "</a>", li && '<a href="' + e(li) + '" style="color:#0a64d8;text-decoration:none">LinkedIn</a>'].filter(Boolean).join(" &nbsp;·&nbsp; ");
    const html = '<table cellpadding="0" cellspacing="0" style="font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.45;color:#1b2430"><tr>' +
      (qrDataUrl ? '<td style="padding-right:14px;vertical-align:top"><img src="' + qrDataUrl + '" width="72" height="72" alt="QR code to save my contact" style="display:block"></td>' : "") +
      '<td style="vertical-align:top;border-left:3px solid #0a84ff;padding-left:12px"><div style="font-size:15px;font-weight:bold">' + e(me.name) + "</div>" +
      (me.title || me.company ? '<div style="color:#5b6577">' + e([me.title, me.company].filter(Boolean).join(", ")) + "</div>" : "") +
      (line ? "<div>" + line + "</div>" : "") + (links ? "<div>" + links + "</div>" : "") + "</td></tr></table>";
    return { text, html };
  }

  return { nextOccurrence, daysUntil, upcomingDates, datesIcs, signature, fromQrText, countryOf, uid, today, addDays, splitName, digits, last10, domainOf, normUrl, companySite, lookups, toVCard, parseVCards,
    blank, normalize, toGoogleCsv, parseCsv, contactsFromCsv, contactsFromRows, parseDate, dupIndex, mergeInto, zip, unzip, parseCardText, fmtPhone, fingerprint, makeBackup, checkBackup, crc32, safeFile, toIcs, qrSvg, utf8Binary, findDuplicate,
    cardText, sendMessage, helloMessage, firstName, metNote };
})();
if (typeof module !== "undefined") module.exports = BC;
