/* =========================================================================
   ui-redesign.js — lapisan UI baru. Dimuat SETELAH app.js.
   Tidak mengubah logika save/edit. Hanya:
   - search reveal (tap judul bagian -> search bar muncul)
   - segmented tabs, popover menu, bottom sheet "MORE"
   - toast (mirror setStatus), status has-save / is-dirty
   - dossier item jadi bottom sheet di HP
   Semua dibungkus try/catch: kalau satu gagal, app lama tetap jalan.
   ========================================================================= */
(function () {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const isMobile = () => window.matchMedia('(max-width: 900px)').matches;
  const buzz = (ms) => { try { navigator.vibrate && navigator.vibrate(ms || 8); } catch (_) {} };
  const safe = (fn) => { try { fn(); } catch (err) { console.warn('[ui-redesign]', err); } };

  /* ---------- 1. SEARCH REVEAL ---------- */
  function sxSet(sx, open) {
    if (!sx) return;
    const input = $('input', sx);
    sx.classList.toggle('open', open);
    const head = $('[data-sx-toggle]', sx);
    if (head) head.setAttribute('aria-expanded', String(open));
    if (open) {
      setTimeout(() => { if (input) input.focus(); }, 140);
    } else if (input) {
      // tutup = bersihkan filter, supaya tidak ada filter tersembunyi
      if (input.value) {
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      input.blur();
      sx.classList.remove('has-value');
    }
  }

  document.addEventListener('click', (e) => {
    safe(() => {
      const t = e.target.closest('[data-sx-toggle]');
      if (t) {
        const sx = t.closest('[data-sx]');
        sxSet(sx, !sx.classList.contains('open'));
        buzz(6);
        return;
      }
      const c = e.target.closest('[data-sx-close]');
      if (c) sxSet(c.closest('[data-sx]'), false);
    });
  });

  document.addEventListener('input', (e) => {
    safe(() => {
      if (!e.target.matches || !e.target.matches('input')) return;
      const sx = e.target.closest('[data-sx]');
      if (sx) sx.classList.toggle('has-value', !!e.target.value);
    });
  });

  // Enter di search = tutup keyboard (hasil sudah terfilter live)
  document.addEventListener('keydown', (e) => {
    safe(() => {
      if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-sx] input')) e.target.blur();
      if (e.key === 'Escape') {
        closeMoreSheet();
        $$('[data-pop].open').forEach((p) => p.classList.remove('open'));
        const sx = e.target.closest && e.target.closest('[data-sx].open');
        if (sx) sxSet(sx, false);
      }
      // "/" = buka search di halaman aktif (desktop)
      if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test((e.target.tagName || ''))) {
        const stage = $('.p5-stage-view.active');
        const sx = stage && $('[data-sx]', stage);
        if (sx && !sx.classList.contains('open')) { e.preventDefault(); sxSet(sx, true); }
      }
    });
  });

  /* ---------- 2. SEGMENTED TABS (Velvet Room di HP) ---------- */
  document.addEventListener('click', (e) => {
    safe(() => {
      const b = e.target.closest('.seg-btn[data-seg]');
      if (!b) return;
      const bar = b.closest('.seg');
      const g = bar && bar.dataset.segGroup;
      if (!g) return;
      $$('.seg-btn', bar).forEach((x) => x.classList.toggle('active', x === b));
      $$('.seg-panel[data-seg-group="' + g + '"]').forEach((p) => p.classList.toggle('active', p.dataset.segPanel === b.dataset.seg));
      buzz(6);
    });
  });

  /* ---------- 3. POPOVER MENU ---------- */
  document.addEventListener('click', (e) => {
    safe(() => {
      const pop = e.target.closest('[data-pop]');
      const toggle = e.target.closest('[data-pop-toggle]');
      $$('[data-pop].open').forEach((p) => { if (p !== pop || !toggle) p.classList.remove('open'); });
      if (toggle && pop) pop.classList.toggle('open');
    });
  });

  /* ---------- 4. MORE SHEET ---------- */
  function openMoreSheet() { document.body.classList.add('sheet-open'); buzz(8); }
  function closeMoreSheet() { document.body.classList.remove('sheet-open'); }
  window.openMoreSheet = openMoreSheet;
  window.closeMoreSheet = closeMoreSheet;

  /* ---------- 5. TOAST ---------- */
  let lastToast = '', lastToastAt = 0;
  function toast(msg, kind) {
    safe(() => {
      const host = $('#toastHost');
      msg = String(msg || '').trim();
      if (!host || !msg) return;
      const now = Date.now();
      if (msg === lastToast && now - lastToastAt < 2000) return;
      lastToast = msg; lastToastAt = now;
      if (!kind) kind = /^✔/.test(msg) ? 'ok' : /^⚠/.test(msg) ? 'warn' : (/^✘|fail|error/i.test(msg) ? 'bad' : '');
      const el = document.createElement('div');
      el.className = 'toast ' + (kind || '');
      el.textContent = msg;
      host.appendChild(el);
      while (host.children.length > 3) host.removeChild(host.firstChild);
      setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, 3200);
    });
  }
  window.p5Toast = toast;

  /* ---------- 6. BUNGKUS FUNGSI LAMA (tanpa ubah isinya) ---------- */
  safe(() => {
    const origSwitch = window.switchStage;
    if (typeof origSwitch === 'function') {
      window.switchStage = function () {
        const r = origSwitch.apply(this, arguments);
        closeMoreSheet();
        document.body.classList.remove('dossier-open');
        $$('[data-pop].open').forEach((p) => p.classList.remove('open'));
        window.scrollTo(0, 0);
        buzz(8);
        return r;
      };
    }
    const origStatus = window.setStatus;
    if (typeof origStatus === 'function') {
      window.setStatus = function (msg) {
        const r = origStatus.apply(this, arguments);
        toast(msg);
        return r;
      };
    }
  });

  /* ---------- 7. STATE BODY: has-save & is-dirty ---------- */
  setInterval(() => {
    let has = false;
    try { has = !!CURRENT_SAVE; } catch (_) {}
    document.body.classList.toggle('has-save', has);
  }, 500);

  safe(() => {
    const badge = $('#stagedDirtyBadge');
    if (!badge) return;
    const sync = () => {
      const d = badge.style.display;
      document.body.classList.toggle('is-dirty', d !== 'none' && d !== '');
    };
    new MutationObserver(sync).observe(badge, { attributes: true, attributeFilter: ['style'] });
    sync();
  });

  /* ---------- 8. AUTO-SCROLL ITEM AKTIF KE TENGAH ---------- */
  function keepActiveVisible(rootSel, activeSel) {
    const root = $(rootSel);
    if (!root) return;
    let t = 0;
    new MutationObserver(() => {
      clearTimeout(t);
      t = setTimeout(() => {
        const a = $(activeSel, root);
        if (!a) return;
        // geser di dalam container saja, jangan lompatkan halaman
        const r = root.getBoundingClientRect(), x = a.getBoundingClientRect();
        if (root.scrollWidth > root.clientWidth + 4) root.scrollTo({ left: root.scrollLeft + (x.left - r.left) - (r.width - x.width) / 2, behavior: 'smooth' });
        else if (root.scrollHeight > root.clientHeight + 4) root.scrollTo({ top: root.scrollTop + (x.top - r.top) - (r.height - x.height) / 2, behavior: 'smooth' });
      }, 60);
    }).observe(root, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true });
  }
  safe(() => {
    keepActiveVisible('#phantomThiefRibbon', '.thief-placard.active');
    keepActiveVisible('#confidantTarotRail', '.p5-tarot-card.active');
  });

  // HP: pilih confidant -> langsung lompat ke dossier-nya
  document.addEventListener('click', (e) => {
    safe(() => {
      if (!isMobile()) return;
      if (!e.target.closest('.p5-tarot-card')) return;
      setTimeout(() => {
        const hero = $('#confidantHeroSpotlight');
        if (hero) hero.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 90);
    });
  });

  /* ---------- 9. DOSSIER ITEM = BOTTOM SHEET DI HP ---------- */
  safe(() => {
    const list = $('#unifiedItemListContainer');
    if (!list) return;
    list.addEventListener('click', (e) => {
      if (!isMobile()) return;
      const row = e.target.closest('#unifiedItemListContainer > div');
      if (row && typeof row.onclick === 'function') {
        setTimeout(() => document.body.classList.add('dossier-open'), 40);
      }
    });
  });
  window.closeDossierSheet = () => document.body.classList.remove('dossier-open');

  /* ---------- 10. INTEGRASI android.js ----------
     android.js (dimuat lebih dulu) membuat: #quickSearchBar, #skillSearchInput (+ #skillChips).
     Di sini semuanya dirapikan: dipindah masuk ke bagian masing-masing,
     dan baru tampil kalau bagian itu diketuk. */

  // Quick search global -> masuk top strip, muncul dari ikon kaca pembesar
  function adoptQuickSearch() {
    const bar = $('#quickSearchBar'), strip = $('.p5-top-strip');
    if (bar && strip && bar.parentNode !== strip) strip.appendChild(bar);
  }
  window.toggleQuickSearch = function (force) {
    const on = typeof force === 'boolean' ? force : !document.body.classList.contains('qs-open');
    document.body.classList.toggle('qs-open', on);
    const btn = $('#qsToggle');
    if (btn) btn.classList.toggle('on', on);
    const input = $('#quickSearchInput');
    if (on && input) setTimeout(() => input.focus(), 80);
    if (!on && input) { input.value = ''; input.blur(); const r = $('#quickSearchResults'); if (r) r.hidden = true; }
    buzz(6);
  };
  // pilih hasil -> tutup bar
  document.addEventListener('click', (e) => {
    safe(() => { if (e.target.closest && e.target.closest('#quickSearchResults .qs-row')) setTimeout(() => window.toggleQuickSearch(false), 30); });
  });

  // Search skill: pindahkan baris cari + chip elemen ke dalam bagian "8 LEARNED SKILLS"
  function adoptSkillSearch() {
    const slot = $('#skillSearchSlot');
    if (!slot) return;
    const input = $('#skillSearchInput');
    if (input && !slot.contains(input)) {
      const wrap = input.parentNode;
      if (wrap && wrap !== slot) slot.appendChild(wrap);
    }
    const chips = $('#skillChips');
    if (chips && !slot.contains(chips)) slot.appendChild(chips);
  }

  // Kalau ada kode lain mengisi kotak cari (mis. Quick Search -> Item), buka panelnya
  // supaya filter yang aktif tidak pernah tersembunyi.
  function syncSx() {
    $$('[data-sx]').forEach((sx) => {
      const i = $('input', sx);
      if (i && i.value && !sx.classList.contains('open')) { sx.classList.add('open', 'has-value'); }
    });
  }
  safe(() => {
    ['onGlobalSearchInput', 'filterCompendiumGrid', 'filterTraitDropdown'].forEach((name) => {
      const f = window[name];
      if (typeof f !== 'function') return;
      window[name] = function () { const r = f.apply(this, arguments); syncSx(); return r; };
    });
  });

  function adoptAll() { safe(adoptQuickSearch); safe(adoptSkillSearch); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', adoptAll);
  else adoptAll();
  // chip elemen dibuat belakangan oleh android.js -> cek ulang beberapa kali
  [400, 900, 1800, 3500].forEach((ms) => setTimeout(adoptAll, ms));

  /* ---------- 11. MODUL TAMBAHAN (dimuat setelah app.js siap) ---------- */
  // gear-armory.js: tab GEAR per anggota party. Dimuat dinamis supaya
  // index.html tidak perlu diubah tiap ada modul baru.
  safe(() => {
    const s = document.createElement('script');
    s.src = '/gear-armory.js?v=1';
    s.defer = true;
    s.onerror = () => console.warn('[ui-redesign] gear-armory.js not found — GEAR tab disabled');
    document.body.appendChild(s);
  });

  /* ---------- 12. BOOT ---------- */
  safe(() => {
    // pastikan nav aktif cocok dengan stage awal
    const stage = document.body.dataset.stage || 'daily_life';
    document.body.dataset.stage = stage;
  });
})();

/* ---------- 12. VELVET ROOM LAYER + ASISTEN + QR (velvet.css, velvet.js, assistant.js, qr-share.js) ----------
   Dimuat dinamis supaya index.html tidak perlu diubah. Kalau file gagal dimuat,
   UI lama tetap jalan seperti biasa. */
(function () {
  try {
    var l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = '/velvet.css?v=1';
    document.head.appendChild(l);
    ['/velvet.js?v=1', '/assistant.js?v=1', '/qr-share.js?v=1'].forEach(function (src) {
      var s = document.createElement('script');
      s.src = src;
      document.body.appendChild(s);
    });
  } catch (err) { console.warn('[velvet-loader]', err); }
})();

/* ---------- 13. TIDY LAYER (ui-tidy.js) ----------
   Bar atas ringkas + MENU, search per bagian, rapikan jarak.
   Hapus blok ini kalau mau kembali ke UI sebelumnya. */
(function () {
  try {
    var s = document.createElement('script');
    s.src = '/ui-tidy.js?v=1';
    document.body.appendChild(s);
  } catch (err) { console.warn('[tidy-loader]', err); }
})();
