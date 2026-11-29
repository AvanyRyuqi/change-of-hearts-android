/* =========================================================================
   ui-tidy.js — rapikan UI (Android). Muat SETELAH ui-redesign.js.
   Satu file, CSS ikut di dalam. Tidak mengubah logika editor.
   1) Bar atas: cuma [📁 slot] + [☰ MENU]. Enam tombol lama masuk ke MENU.
   2) Search global dihapus. Search sekarang ada DI DALAMNYA bagiannya:
      Persona, Skill, Trait (lewat ui-picker.js), Item, Compendium, Confidant.
   3) Rapikan jarak, ukuran input, kartu, header (mobile dulu).
   4) Memuat ui-picker.js: sheet pilih skill/persona/trait dengan search di dalam.
   Kalau ada yang rusak: hapus <script src="/ui-tidy.js"> dan semua kembali seperti semula.
   ========================================================================= */
(function () {
  "use strict";

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const safe = (fn) => { try { fn(); } catch (e) { console.warn("[ui-tidy]", e); } };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ------------------------------------------------------------------ CSS */
  const CSS = `
  /* ===== 1. BAR ATAS (Android): slot + menu saja ===== */
  .is-android .save-selector-box { display: flex; align-items: center; gap: 8px; flex: 1 1 auto; min-width: 0; }
  .is-android #toolsBtn, .is-android #tmBtn, .is-android #qbBtn, .is-android #moreBtn,
  .is-android #tools2Btn, .is-android #lookBtn,
  .is-android .save-selector-box > button[onclick*="manualFileInput"],
  .is-android .save-selector-box > button[onclick*="loadSaveFile"],
  .is-android .save-selector-box > button[onclick*="refreshDiscovery"],
  .is-android #saveFileDropdown { display: none !important; }
  .is-android #gameSavesBtn { order: 1; flex: 1 1 auto; min-width: 0; }
  .is-android #gameSavesBtn > span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #tzMenuBtn { order: 2; flex: 0 0 auto; }
  #tzMenuBtn > span { display: inline-flex; align-items: center; gap: 6px; }
  #tzMenuBtn svg { width: 16px; height: 16px; }

  /* ===== 2. SEARCH GLOBAL DIHAPUS (diganti search per bagian) ===== */
  #quickSearchBar, #qsToggle { display: none !important; }

  /* ===== 3. MENU SHEET ===== */
  #tzSheet { position: fixed; inset: 0; z-index: 940; display: none; align-items: flex-end; justify-content: center; background: rgba(0,0,0,.72); }
  #tzSheet.open { display: flex; }
  .tz-panel { width: 100%; max-width: 560px; max-height: 84vh; overflow-y: auto; background: #0E0E14;
    border: 2px solid var(--p5-crimson, #E31500); border-bottom: 0; box-shadow: 0 -4px 0 #000;
    padding: 10px 10px calc(14px + env(safe-area-inset-bottom, 0px)); }
  .tz-head { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
  .tz-head b { flex: 1; color: #fff; font-size: 14px; letter-spacing: 1px; }
  .tz-file { display: block; width: 100%; }
  .tz-sec { margin: 14px 0 6px; font-size: 10px; font-weight: 800; letter-spacing: .8px; color: var(--p5-yellow, #FFE600); text-transform: uppercase; }
  .tz-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .tz-item { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; padding: 10px; text-align: left; color: #fff;
    background: #16161f; border: 2px solid #000; border-left: 4px solid var(--tc, #00C4FE); box-shadow: 3px 3px 0 #000;
    font: inherit; cursor: pointer; min-height: 62px; }
  .tz-item b { font-size: 12px; letter-spacing: .5px; }
  .tz-item small { font-size: 10px; line-height: 1.3; color: var(--p5-muted, #8E8E9F); font-weight: 400; }
  .tz-item:active { transform: translate(2px, 2px); box-shadow: 1px 1px 0 #000; }
  html.coh-amoled .tz-panel { background: #000; }
  html.coh-amoled .tz-item { background: #0a0a0a; }

  /* ===== 4. SEARCH DI DALAM BAGIAN ===== */
  #tzPersonaSx { margin-bottom: 8px; }
  #tzPersonaSx .sx-search-inner > div { flex: 1; min-width: 0; margin: 0 !important; }
  #tzConfSx { margin-bottom: 8px; }

  /* ===== 5. RAPIKAN UMUM ===== */
  .p5-main-stage .stage-headline { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; margin-bottom: 10px; }
  .p5-main-stage .stage-headline h2 { margin: 0; line-height: 1.1; }
  .p5-main-stage .stage-headline p { margin: 0; flex: 1 1 100%; font-size: 12px; color: var(--p5-muted, #8E8E9F); }
  .p5-main-stage .stage-headline .stage-actions { display: flex; flex-wrap: wrap; gap: 6px; flex: 1 1 100%; }
  .p5-card-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
  .p5-card-header small { font-size: 10px; letter-spacing: .6px; color: var(--p5-muted, #8E8E9F); }
  .p5-input, .p5-select { min-height: 40px; font-size: 14px; }
  .field-label { display: block; margin-bottom: 4px; font-size: 10px; letter-spacing: .6px; }
  .hint { font-size: 11px; line-height: 1.4; }
  .toast-host { bottom: calc(76px + env(safe-area-inset-bottom, 0px)); }

  @media (max-width: 900px) {
    .p5-main-stage .stage-headline p { display: none; }
    .p5-stage-view .hub-tiles { display: none; }
    .p5-stage-view .grid-2, .p5-stage-view .grid-3 { grid-template-columns: 1fr; }
    .is-android .p5-top-strip { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; padding: 6px 8px; }
    .is-android .p5-top-strip .top-stats { flex: 1 1 100%; display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .p5-card { padding: 12px; }
    .p5-stage-view { gap: 10px; }
  }
  `;

  function injectCss() {
    if ($("#tzCss")) return;
    const st = document.createElement("style");
    st.id = "tzCss";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  /* ------------------------------------------------------- 1. MENU SHEET */
  // Tiap tile menekan tombol lama (yang disembunyikan), jadi semua logika tetap sama.
  const GROUPS = [
    { title: "Save & backup", tc: "#00C4FE", items: [
      ["tmBtn", "⏱ Snapshots", "Backup, compare, restore"],
      ["toolsBtn", "🧰 Tools", "Restore, copy slot, progress, presets, revert"],
    ] },
    { title: "Shortcuts", tc: "#FED023", items: [
      ["qbBtn", "⚡ Boosts", "Max stats, confidants, items, yen"],
      ["tools2Btn", "✨ Persona tools", "Skill picks, AMOLED, raw diff"],
    ] },
    { title: "App", tc: "#CBE337", items: [
      ["lookBtn", "🎨 Look", "Theme, effects, backups to keep"],
      ["moreBtn", "⋯ More", "Backup all, share presets, notes, safe mode"],
    ] },
  ];

  function closeSheet() { const s = $("#tzSheet"); if (s) s.classList.remove("open"); }

  function openSheet() {
    let s = $("#tzSheet");
    if (!s) {
      s = document.createElement("div");
      s.id = "tzSheet";
      s.setAttribute("role", "dialog");
      s.setAttribute("aria-label", "Menu");
      s.addEventListener("click", (ev) => {
        if (ev.target === s) { closeSheet(); return; }
        const t = ev.target.closest && ev.target.closest("[data-x],[data-tz]");
        if (!t) return;
        if (t.dataset.x) { closeSheet(); return; }
        const target = t.dataset.tz === "__open" ? $('.save-selector-box > button[onclick*="manualFileInput"]') || $("#manualFileInput") : document.getElementById(t.dataset.tz);
        closeSheet();
        if (target) setTimeout(() => target.click(), 60);
      });
      document.body.appendChild(s);
    }
    const sections = GROUPS.map((g) => {
      const tiles = g.items.filter((i) => document.getElementById(i[0])).map((i) =>
        '<button type="button" class="tz-item" style="--tc:' + g.tc + '" data-tz="' + i[0] + '"><b>' + esc(i[1]) + "</b><small>" + esc(i[2]) + "</small></button>").join("");
      return tiles ? '<div class="tz-sec">' + esc(g.title) + '</div><div class="tz-grid">' + tiles + "</div>" : "";
    }).join("");
    s.innerHTML =
      '<div class="tz-panel"><div class="tz-head"><b>MENU</b>' +
      '<button type="button" class="p5-btn-action secondary sm" data-x="1"><span>✕</span></button></div>' +
      '<button type="button" class="p5-btn-action tz-file" data-tz="__open"><span>📂 OPEN SAVE FILE</span></button>' +
      sections + "</div>";
    s.classList.add("open");
  }

  function addMenuButton() {
    const box = $(".save-selector-box");
    if (!box || $("#tzMenuBtn")) return !!$("#tzMenuBtn");
    const b = document.createElement("button");
    b.id = "tzMenuBtn";
    b.type = "button";
    b.className = "p5-btn-action secondary";
    b.setAttribute("aria-label", "Menu");
    b.innerHTML = '<span><svg><use href="#i-grid"/></svg>MENU</span>';
    b.addEventListener("click", openSheet);
    box.appendChild(b);
    return true;
  }

  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });

  /* ----------------------------------------- 2. SEARCH DI DALAM BAGIAN */
  const sxHead = (title, extra) =>
    '<button type="button" class="sx-head" data-sx-toggle aria-expanded="false">' +
    '<span class="sx-title">' + esc(title) + "</span>" + (extra || "") +
    '<span class="sx-hint">TAP TO SEARCH</span>' +
    '<span class="sx-ico"><svg><use href="#i-search"/></svg></span></button>';
  const sxClose = '<button type="button" class="icon-btn" data-sx-close aria-label="Close search"><svg><use href="#i-x"/></svg></button>';

  // Search persona (dibuat features2.js) -> masuk ke bagian Persona, muncul kalau diketuk
  function adoptPersonaSearch() {
    if ($("#tzPersonaSx")) return true;
    const input = $("#fxPersonaSearch"), sel = $("#personaSelect");
    if (!input || !sel) return false;
    const wrap = input.parentNode;
    const sx = document.createElement("div");
    sx.className = "sx";
    sx.id = "tzPersonaSx";
    sx.setAttribute("data-sx", "");
    sx.innerHTML = sxHead("SEARCH PERSONA") + '<div class="sx-search"><div class="sx-search-inner"></div></div>';
    const inner = $(".sx-search-inner", sx);
    inner.appendChild(wrap);
    inner.insertAdjacentHTML("beforeend", sxClose);
    sel.parentNode.insertBefore(sx, sel);
    return true;
  }

  // Search confidant (baru) -> di atas filter kartu, di dalam tab Confidants
  function addConfidantSearch() {
    if ($("#tzConfSx")) return true;
    const stage = $("#stage-confidants");
    const bar = stage && $(".confidant-filter-bar", stage);
    if (!bar) return false;
    const sx = document.createElement("div");
    sx.className = "sx";
    sx.id = "tzConfSx";
    sx.setAttribute("data-sx", "");
    sx.innerHTML = sxHead("CONFIDANTS", '<span class="sx-count" id="tzConfCount"></span>') +
      '<div class="sx-search"><div class="sx-search-inner">' +
      '<input type="search" id="tzConfInput" class="p5-input" placeholder="Name or arcana…" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">' +
      sxClose + "</div></div>";
    bar.insertAdjacentElement("beforebegin", sx);

    const input = $("#tzConfInput", sx), count = $("#tzConfCount", sx);
    const apply = () => {
      const q = input.value.trim().toLowerCase();
      const cards = $$("#confidantTarotRail > *");
      let shown = 0;
      cards.forEach((c) => {
        const hay = ((c.textContent || "") + " " + (c.getAttribute("title") || "") + " " + Object.values(c.dataset || {}).join(" ")).toLowerCase();
        const ok = !q || hay.includes(q);
        c.style.display = ok ? "" : "none";
        if (ok) shown++;
      });
      count.textContent = q ? shown + " / " + cards.length : "";
    };
    input.addEventListener("input", apply);
    const rail = $("#confidantTarotRail");
    if (rail) new MutationObserver(() => { if (input.value.trim()) apply(); }).observe(rail, { childList: true });
    return true;
  }

  /* ----------------------------------------------------------------- BOOT */
  function loadPicker() {
    if (window.TzPicker || $("#tzPickerScript")) return;
    const s = document.createElement("script");
    s.id = "tzPickerScript";
    s.src = "/ui-picker.js?v=1";
    s.onerror = () => console.warn("[ui-tidy] ui-picker.js failed to load; native dropdowns stay");
    document.body.appendChild(s);
  }

  function boot() {
    injectCss();
    safe(loadPicker);
    // Script lain (android.js, features*.js, coh-extras.js) membuat elemen belakangan -> coba ulang.
    let tries = 0;
    const iv = setInterval(() => {
      tries++;
      safe(addMenuButton);
      safe(adoptPersonaSearch);
      safe(addConfidantSearch);
      if (tries >= 30) clearInterval(iv);
    }, 400);
    safe(addMenuButton);
    safe(addConfidantSearch);
  }

  window.TidyUI = { open: openSheet, close: closeSheet };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
