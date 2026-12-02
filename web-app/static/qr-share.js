/* =========================================================================
   qr-share.js — Share build/bag lewat QR (format COH1) + scan.
   1) CohQR: encoder QR kecil tanpa dependency (mode byte, koreksi level L, versi 1-40).
   2) UI: "Bag -> QR", "Build -> QR", "Scan QR".
   Scan: Android = pemindai bawaan Google (QrBridge, tanpa izin kamera);
         browser = BarcodeDetector dari gambar; selain itu = tempel kode.
   Kode COH1 lama tetap valid. Build memakai kunci tambahan "build" yang diabaikan
   parser lama.
   ========================================================================= */
(function (root) {
  'use strict';

  /* ------------------------- 1. ENCODER QR ------------------------- */
  const ECC_PER_BLOCK = [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30];
  const NUM_BLOCKS = [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25];

  function rawModules(v) {
    let r = (16 * v + 128) * v + 64;
    if (v >= 2) {
      const n = Math.floor(v / 7) + 2;
      r -= (25 * n - 10) * n - 55;
      if (v >= 7) r -= 36;
    }
    return r;
  }
  const dataCw = (v) => Math.floor(rawModules(v) / 8) - ECC_PER_BLOCK[v] * NUM_BLOCKS[v];

  function gfMul(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; }
    return z & 0xFF;
  }
  function rsGen(deg) {
    const r = new Array(deg).fill(0); r[deg - 1] = 1;
    let rt = 1;
    for (let i = 0; i < deg; i++) {
      for (let j = 0; j < deg; j++) { r[j] = gfMul(r[j], rt); if (j + 1 < deg) r[j] ^= r[j + 1]; }
      rt = gfMul(rt, 2);
    }
    return r;
  }
  function rsRem(data, gen) {
    const r = new Array(gen.length).fill(0);
    for (const b of data) {
      const f = b ^ r.shift(); r.push(0);
      for (let i = 0; i < gen.length; i++) r[i] ^= gfMul(gen[i], f);
    }
    return r;
  }

  function utf8(text) {
    if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(text));
    return Array.from(unescape(encodeURIComponent(text))).map((c) => c.charCodeAt(0));
  }

  function makeQR(text) {
    const bytes = utf8(text);
    let ver = 1;
    for (;; ver++) {
      if (ver > 40) throw new Error('Data terlalu besar untuk satu QR');
      if (4 + (ver <= 9 ? 8 : 16) + bytes.length * 8 <= dataCw(ver) * 8) break;
    }
    const bits = [];
    const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(4, 4); put(bytes.length, ver <= 9 ? 8 : 16);
    bytes.forEach((b) => put(b, 8));
    const cap = dataCw(ver) * 8;
    put(0, Math.min(4, cap - bits.length));
    while (bits.length % 8) bits.push(0);
    for (let pad = 0xEC; bits.length < cap; pad ^= 0xEC ^ 0x11) put(pad, 8);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; data.push(b); }

    // bagi blok + koreksi + interleave
    const nb = NUM_BLOCKS[ver], eccLen = ECC_PER_BLOCK[ver];
    const rawCw = Math.floor(rawModules(ver) / 8);
    const nShort = nb - (rawCw % nb), shortLen = Math.floor(rawCw / nb);
    const gen = rsGen(eccLen);
    const blocks = [];
    for (let i = 0, k = 0; i < nb; i++) {
      const dat = data.slice(k, k + shortLen - eccLen + (i < nShort ? 0 : 1));
      k += dat.length;
      const ecc = rsRem(dat, gen);
      if (i < nShort) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    const all = [];
    for (let i = 0; i < blocks[0].length; i++) {
      blocks.forEach((blk, j) => { if (i !== shortLen - eccLen || j >= nShort) all.push(blk[i]); });
    }

    // matriks
    const size = ver * 4 + 17;
    const mod = Array.from({ length: size }, () => new Array(size).fill(false));
    const fn = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, d) => { mod[y][x] = d; fn[y][x] = true; };
    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
      }
    };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    const pos = [];
    if (ver > 1) {
      const n = Math.floor(ver / 7) + 2;
      const step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
      pos.push(6);
      for (let p = size - 7; pos.length < n; p -= step) pos.splice(1, 0, p);
    }
    pos.forEach((cx, i) => pos.forEach((cy, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
    const formatBits = (mask) => {
      const d = (1 << 3) | mask; // level L = 01
      let rem = d;
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const b = ((d << 10) | rem) ^ 0x5412;
      const g = (i) => ((b >>> i) & 1) !== 0;
      for (let i = 0; i <= 5; i++) set(8, i, g(i));
      set(8, 7, g(6)); set(8, 8, g(7)); set(7, 8, g(8));
      for (let i = 9; i < 15; i++) set(14 - i, 8, g(i));
      for (let i = 0; i < 8; i++) set(size - 1 - i, 8, g(i));
      for (let i = 8; i < 15; i++) set(8, size - 15 + i, g(i));
      set(8, size - 8, true);
    };
    formatBits(0);
    if (ver >= 7) {
      let rem = ver;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      const b = (ver << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const c = ((b >>> i) & 1) !== 0, a = size - 11 + (i % 3), d = Math.floor(i / 3);
        set(a, d, c); set(d, a, c);
      }
    }
    // taruh data
    let k = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
          if (!fn[y][x] && k < all.length * 8) { mod[y][x] = ((all[k >>> 3] >>> (7 - (k & 7))) & 1) !== 0; k++; }
        }
      }
    }
    const maskFn = [
      (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
      (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
    ];
    const applyMask = (m) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && maskFn[m](x, y)) mod[y][x] = !mod[y][x]; };
    const penalty = () => {
      let p = 0;
      const line = (get) => {
        for (let a = 0; a < size; a++) {
          let run = 1, s = '';
          for (let b = 0; b < size; b++) {
            const c = get(a, b);
            s += c ? '1' : '0';
            if (b > 0 && c === get(a, b - 1)) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1;
          }
          const m = s.match(/(?=(00001011101|10111010000))/g);
          if (m) p += m.length * 40;
        }
      };
      line((y, x) => mod[y][x]); line((x, y) => mod[y][x]);
      for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) { const c = mod[y][x]; if (c === mod[y][x + 1] && c === mod[y + 1][x] && c === mod[y + 1][x + 1]) p += 3; }
      let dark = 0; mod.forEach((r) => r.forEach((c) => { if (c) dark++; }));
      p += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
      return p;
    };
    let best = 0, bestP = Infinity;
    for (let m = 0; m < 8; m++) {
      applyMask(m); formatBits(m);
      const p = penalty();
      if (p < bestP) { best = m; bestP = p; }
      applyMask(m); // balik
    }
    applyMask(best); formatBits(best);
    return { version: ver, size, modules: mod };
  }

  function qrSvg(text, px) {
    const q = makeQR(text), quiet = 4, n = q.size + quiet * 2;
    let d = '';
    for (let y = 0; y < q.size; y++) {
      for (let x = 0; x < q.size; x++) if (q.modules[y][x]) d += 'M' + (x + quiet) + ' ' + (y + quiet) + 'h1v1h-1z';
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + n + ' ' + n + '" width="' + (px || 280) + '" height="' + (px || 280) + '" shape-rendering="crispEdges">' +
      '<rect width="' + n + '" height="' + n + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  }

  root.CohQR = { makeQR, qrSvg };

  /* ------------------------- 2. UI SHARE / SCAN ------------------------- */
  if (typeof document === 'undefined') return;

  const $ = (s, r) => (r || document).querySelector(s);
  const safe = (fn) => { try { return fn(); } catch (err) { console.warn('[qr-share]', err); } };
  const toast = (m) => { try { if (root.p5Toast) root.p5Toast(m); } catch (_) {} };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MAX_CHARS = 2900;

  function css() {
    if ($('#qrCss')) return;
    const st = document.createElement('style');
    st.id = 'qrCss';
    st.textContent =
      '.qr-back{position:fixed;inset:0;z-index:9850;background:rgba(0,0,0,.8);display:none;align-items:center;justify-content:center;padding:14px}' +
      '.qr-back.open{display:flex}' +
      '.qr-box{width:min(100%,360px);background:#0c0c14;border:3px solid #e0be6a;padding:14px;box-shadow:8px 8px 0 #000;text-align:center}' +
      '.qr-h{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;font-family:var(--font-p5);font-size:22px;letter-spacing:2px;color:#e0be6a}' +
      '.qr-img{background:#fff;padding:6px;display:inline-block;line-height:0;max-width:100%}' +
      '.qr-img svg{width:min(78vw,300px);height:auto}' +
      '.qr-meta{margin:10px 0;font-size:11px;line-height:1.5;color:var(--p5-muted)}' +
      '.qr-btns{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}';
    document.head.appendChild(st);
  }
  function modal(title, html) {
    css();
    let b = $('.qr-back');
    if (!b) {
      b = document.createElement('div'); b.className = 'qr-back';
      b.addEventListener('click', (e) => { if (e.target === b) b.classList.remove('open'); });
      document.body.appendChild(b);
    }
    b.innerHTML = '<div class="qr-box"><div class="qr-h"><span>' + esc(title) + '</span><button type="button" class="icon-btn" id="qrClose" aria-label="Tutup"><svg><use href="#i-x"/></svg></button></div>' + html + '</div>';
    b.classList.add('open');
    $('#qrClose').addEventListener('click', () => b.classList.remove('open'));
    return b;
  }
  const closeModal = () => { const b = $('.qr-back'); if (b) b.classList.remove('open'); };

  function showQr(title, code, note) {
    if (code.length > MAX_CHARS) { alert('Data terlalu besar untuk satu QR (' + code.length + ' karakter). Pakai “Export bag” (salin kode) saja.'); return; }
    let svg;
    try { svg = qrSvg(code, 300); } catch (err) { alert('Gagal membuat QR: ' + err.message); return; }
    modal(title, '<div class="qr-img">' + svg + '</div><div class="qr-meta">' + esc(note) + '<br>' + code.length + ' karakter</div>' +
      '<div class="qr-btns"><button type="button" class="p5-btn-action sm" id="qrCopy"><span>SALIN KODE</span></button></div>');
    $('#qrCopy').addEventListener('click', () => { safe(() => navigator.clipboard.writeText(code)); toast('✔ Kode disalin'); });
  }

  // ----- ekspor -----
  function bagCode() {
    let counts = {};
    try { counts = INVENTORY_ITEM_COUNTS; } catch (_) {}
    const entries = Object.entries(counts).filter(([, q]) => q > 0);
    if (!entries.length) { alert('Bag kosong.'); return null; }
    return { code: makeShareCode(entries), n: entries.length };
  }
  function exportBagQr() {
    safe(() => {
      const r = bagCode(); if (!r) return;
      showQr('BAG → QR', r.code, r.n + ' jenis item. Teman: SCAN QR di menu Bag.');
    });
  }

  const skillId = (s) => (s && typeof s === 'object' ? Number(s.id) || 0 : Number(s) || 0);
  function statsArr(st) {
    if (Array.isArray(st)) return st.slice(0, 5).map((n) => Math.max(1, Math.min(99, Number(n) || 1)));
    if (st && typeof st === 'object') return ['st', 'ma', 'en', 'ag', 'lu'].map((k) => Math.max(1, Math.min(99, Number(st[k]) || 1)));
    return null;
  }
  function currentBuild() {
    const save = (typeof CURRENT_SAVE !== 'undefined') ? CURRENT_SAVE : null;
    if (!save) return null;
    const p = (save.joker_stock && save.joker_stock[0] && save.joker_stock[0].persona_id) ? save.joker_stock[0] : (save.party && save.party[0] && save.party[0].persona);
    if (!p || !p.persona_id) return null;
    const sk = (p.skills || []).slice(0, 8).map(skillId);
    while (sk.length < 8) sk.push(0);
    return { p: Number(p.persona_id), l: Number(p.level) || 1, t: Number(p.trait_id) || 0, s: sk, st: statsArr(p.stats) };
  }
  function exportBuildQr() {
    safe(() => {
      const b = currentBuild();
      if (!b) { alert('Buka save dulu dan pastikan Joker punya Persona.'); return; }
      const code = 'COH1.' + btoa(JSON.stringify({ items: [], build: b }));
      let name = 'Persona';
      try { name = DB.personas.find((x) => x.id === b.p).name; } catch (_) {}
      showQr('BUILD → QR', code, name + ' Lv ' + b.l + ' · 8 skill + stat. Teman: SCAN QR di Velvet Room.');
    });
  }

  // ----- impor -----
  function decode(text) {
    text = String(text || '').trim();
    if (!text.startsWith('COH1.')) return null;
    try { return JSON.parse(atob(text.slice(5))); } catch (_) { return null; }
  }
  function validBuild(b) {
    if (!b || typeof b !== 'object') return null;
    const p = Number(b.p), l = Math.max(1, Math.min(99, Number(b.l) || 1)), t = Number(b.t) || 0;
    if (!(p > 0)) return null;
    let okP = false;
    try { okP = DB.personas.some((x) => x.id === p); } catch (_) {}
    if (!okP) return null;
    let valid = null;
    try { valid = new Set(DB.skills.map((x) => x.id)); } catch (_) {}
    const s = (Array.isArray(b.s) ? b.s : []).slice(0, 8).map((n) => { n = Number(n) || 0; return valid && !valid.has(n) ? 0 : n; });
    while (s.length < 8) s.push(0);
    return { p, l, t, s, st: statsArr(b.st) };
  }
  function applyBuild(b) {
    if (typeof CURRENT_SAVE === 'undefined' || !CURRENT_SAVE) { alert('Buka file save dulu.'); return; }
    GOD_BUILDS.qr_build = { persona_id: b.p, level: b.l, trait_id: b.t, skills: b.s };
    injectGodBuild('qr_build');
    // injectGodBuild memakai stat 99; kembalikan stat asli dari QR
    safe(() => {
      if (!b.st) return;
      const stock = CURRENT_SAVE.joker_stock || [];
      if (stock[0]) { stock[0].stats = b.st.slice(); CURRENT_SAVE.party[0].persona = { ...stock[0] }; renderActiveMember(); }
    });
  }
  function applyItems(code) {
    // pakai importBagShareCode yang sudah ada (aturan key item tetap berlaku)
    const real = root.prompt;
    root.prompt = () => code;
    try { importBagShareCode(); } finally { root.prompt = real; }
  }
  function handleScanned(text) {
    const obj = decode(text);
    if (!obj) { alert('QR ini bukan kode Change of Heart (COH1).'); return; }
    const build = obj.build ? validBuild(obj.build) : null;
    const items = Array.isArray(obj.items) ? obj.items.length : 0;
    if (build) {
      let name = 'Persona #' + build.p;
      try { name = DB.personas.find((x) => x.id === build.p).name; } catch (_) {}
      if (confirm('Terapkan build ' + name + ' Lv ' + build.l + ' ke Joker?\nBaru ditulis ke save saat kamu tekan SAVE.')) applyBuild(build);
    } else if (obj.build) {
      alert('Build di QR ini tidak cocok dengan database app (persona tidak dikenal).');
    } else if (items) {
      if (confirm('Impor ' + items + ' jenis item dari QR?\nBaru ditulis ke save saat kamu tekan SAVE.')) applyItems(text);
    } else alert('QR kosong.');
  }

  // ----- scan -----
  root.__qrResult = (text, err) => {
    if (err) { if (err !== 'cancel') alert('Scan gagal: ' + err); return; }
    safe(() => handleScanned(text));
  };
  function scanQr() {
    if (root.QrBridge && typeof root.QrBridge.scan === 'function') { safe(() => root.QrBridge.scan()); return; }
    if ('BarcodeDetector' in root) {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = async () => {
        const f = inp.files && inp.files[0]; if (!f) return;
        try {
          const bmp = await createImageBitmap(f);
          const res = await new root.BarcodeDetector({ formats: ['qr_code'] }).detect(bmp);
          if (res && res[0]) handleScanned(res[0].rawValue); else alert('QR tidak terbaca di gambar itu.');
        } catch (err) { alert('Gagal membaca gambar: ' + err.message); }
      };
      inp.click();
      return;
    }
    alert('Scan kamera tidak tersedia di sini. Pakai Import bag dan tempel kode COH1.');
  }

  // ----- pasang tombol -----
  function addButtons() {
    const menu = $('#stage-inventory .pop-menu');
    if (menu && !$('#qrBagBtn')) {
      const mk = (id, label, sub, fn) => {
        const b = document.createElement('button');
        b.type = 'button'; b.id = id; b.className = 'pop-item';
        b.innerHTML = '<span>' + label + '<small>' + sub + '</small></span>';
        b.addEventListener('click', fn);
        return b;
      };
      const first = menu.firstChild;
      menu.insertBefore(mk('qrBagBtn', 'Bag → QR', 'Tampilkan QR untuk teman', exportBagQr), first);
      menu.insertBefore(mk('qrScanBagBtn', 'Scan QR', 'Impor bag atau build', scanQr), first);
    }
    const actions = $('#stage-velvet_room .stage-actions');
    if (actions && !$('#qrBuildBtn')) {
      const mk = (id, label, cls, fn) => {
        const b = document.createElement('button');
        b.type = 'button'; b.id = id; b.className = 'p5-btn-action sm ' + cls;
        b.innerHTML = '<span>' + label + '</span>';
        b.addEventListener('click', fn);
        return b;
      };
      actions.appendChild(mk('qrBuildBtn', 'BUILD → QR', 'secondary', exportBuildQr));
      actions.appendChild(mk('qrScanBtn', 'SCAN QR', 'secondary', scanQr));
    }
  }

  root.cohQr = { exportBagQr, exportBuildQr, scanQr, closeModal };
  const boot = () => safe(addButtons);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
