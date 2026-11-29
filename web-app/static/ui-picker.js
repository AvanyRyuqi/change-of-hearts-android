/* =========================================================================
   ui-picker.js — pilih skill / persona / trait lewat sheet dengan SEARCH DI DALAMNYA.
   Menggantikan dropdown bawaan Android yang panjang (500+ pilihan, tanpa search).
   - Berlaku untuk <select> dengan 25+ pilihan (skill, persona, trait). Select kecil tetap bawaan.
   - Logika app tidak diubah: memilih = set select.value + event "change".
   - Muat lewat ui-tidy.js. Hapus pemuatnya untuk kembali ke dropdown lama.
   Perbaikan dibanding picker referensi (P4G Save Tool):
   - hitungan hasil tidak menimpa kotak search, daftar tidak terpotong di bawah hitungan
   - "1 result" (bukan "1 results"), pesan kosong yang jelas
   - "wind bo" cocok dengan "Wind Boost"; urutan kata bebas; nama dulu, deskripsi hanya jika nama tidak ada
   - daftar dirender bertahap (500+ item tidak membuat HP lag), item terpilih langsung terlihat
   - ikut tinggi keyboard, tombol Back menutup sheet, Esc menutup, Enter memilih hasil pertama
   ========================================================================= */
(function () {
  "use strict";

  /* ---------- fungsi murni (bisa dites di Node) ---------- */
  function norm(s) {
    return String(s == null ? "" : s).toLowerCase().normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9#\u3040-\u30ff\u4e00-\u9fff\s]/g, " ")
      .replace(/\s+/g, " ").trim();
  }
  function tokens(q) {
    return norm(q).split(" ").filter(Boolean).map(function (t) { return t.replace(/^#/, ""); }).filter(Boolean);
  }
  function tokMatch(r, k) {
    return r.nameN.indexOf(k) !== -1 || (/^\d+$/.test(k) && r.id !== "" && r.id.indexOf(k) === 0);
  }
  function rank(r, t) {
    if (t.length === 1 && r.id === t[0]) return -1;
    if (r.nameN.indexOf(t[0]) === 0) return 0;
    return r.nameN.split(" ").some(function (w) { return w.indexOf(t[0]) === 0; }) ? 1 : 2;
  }
  // rows: [{nameN, dhay, id, idx}] -> {list, mode: "all" | "name" | "desc" | "none"}
  function match(rows, q) {
    var t = tokens(q);
    if (!t.length) return { list: rows, mode: "all" };
    var byName = rows.filter(function (r) { return t.every(function (k) { return tokMatch(r, k); }); });
    if (byName.length) {
      byName.sort(function (a, b) { return (rank(a, t) - rank(b, t)) || (a.idx - b.idx); });
      return { list: byName, mode: "name" };
    }
    var byDesc = rows.filter(function (r) { return t.every(function (k) { return tokMatch(r, k) || r.dhay.indexOf(k) !== -1; }); });
    return { list: byDesc, mode: byDesc.length ? "desc" : "none" };
  }
  function countText(n, mode, total) {
    if (mode === "all") return total + (total === 1 ? " option" : " options");
    if (n === 0) return "No match";
    return n + (n === 1 ? " result" : " results") + (mode === "desc" ? " · matched in description" : "");
  }

  if (typeof document === "undefined") { // Node test
    if (typeof module !== "undefined") module.exports = { norm: norm, tokens: tokens, match: match, countText: countText };
    return;
  }

  /* ---------- konfigurasi ---------- */
  var ATTR = "data-tzpick";
  var MIN_OPTIONS = 25;
  var SKIP = { saveFileDropdown: 1, backupSelectDropdown: 1, partyMemberSelect: 1, partyEvolutionSelect: 1 };
  var CHUNK = 80;

  var CSS = [
    "select[" + ATTR + "]{pointer-events:none}",
    /* search lama tidak perlu lagi: picker punya search sendiri */
    "#tzPersonaSx{display:none!important}",
    "[data-seg-panel=\"skills\"] .sx>.sx-head .sx-hint,[data-seg-panel=\"skills\"] .sx>.sx-head .sx-ico,[data-seg-panel=\"skills\"] .sx>.sx-search{display:none!important}",
    ".sx:has(#personaTraitSearch)>.sx-head .sx-ico,.sx:has(#personaTraitSearch)>.sx-search{display:none!important}",
    ".sx:has(#personaTraitSearch)>.sx-head,[data-seg-panel=\"skills\"] .sx>.sx-head{pointer-events:none}",

    ".tzp{position:fixed;left:0;right:0;top:0;height:100%;z-index:100000;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.74)}",
    ".tzp-panel{width:100%;max-width:640px;height:min(88%,760px);display:flex;flex-direction:column;background:#0E0E14;border:2px solid var(--p5-crimson,#E31500);border-bottom:0;box-shadow:0 -4px 0 #000;overflow:hidden}",
    ".tzp-head{flex:none;display:flex;align-items:center;gap:10px;padding:12px 12px 12px 16px;background:var(--p5-crimson,#E31500);color:#fff}",
    ".tzp-title{flex:1;min-width:0;margin:0;font-size:20px;font-weight:900;letter-spacing:.5px;text-transform:uppercase;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".tzp-x{flex:none;width:44px;height:44px;display:flex;align-items:center;justify-content:center;border:2px solid #000;background:#000;color:#fff;cursor:pointer;padding:0}",
    ".tzp-x svg{width:18px;height:18px}",
    /* bar search: tinggi tetap, tidak ikut scroll, tidak ditimpa apa pun */
    ".tzp-bar{flex:none;padding:12px 14px 8px;background:#0E0E14;border-bottom:2px solid #000}",
    ".tzp-input{display:flex;align-items:center;gap:8px;height:48px;padding:0 6px 0 12px;background:#1a1a24;border:2px solid #3a3a4c}",
    ".tzp-input:focus-within{border-color:var(--p5-cyan,#00C4FE)}",
    ".tzp-input>svg{flex:none;width:18px;height:18px;color:var(--p5-muted,#8E8E9F)}",
    ".tzp-input input{flex:1;min-width:0;height:100%;border:0;outline:0;background:transparent;color:#fff;font:inherit;font-size:16px;-webkit-appearance:none;appearance:none}",
    ".tzp-input input::-webkit-search-cancel-button{display:none}",
    ".tzp-clear{flex:none;width:36px;height:36px;display:none;align-items:center;justify-content:center;border:0;background:transparent;color:#fff;cursor:pointer;padding:0}",
    ".tzp-clear.on{display:flex}",
    ".tzp-clear svg{width:16px;height:16px}",
    ".tzp-count{padding:8px 2px 0;font-size:12px;line-height:16px;color:var(--p5-muted,#8E8E9F)}",
    ".tzp-list{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:0 0 calc(12px + env(safe-area-inset-bottom,0px))}",
    ".tzp-row{display:flex;align-items:stretch;border-bottom:1px solid #23232f}",
    ".tzp-pick{flex:1;min-width:0;display:block;text-align:left;padding:12px 8px 12px 16px;background:transparent;border:0;border-left:4px solid transparent;color:#fff;font:inherit;cursor:pointer}",
    ".tzp-pick:active{background:#1a1a24}",
    ".tzp-top{display:flex;align-items:baseline;gap:8px}",
    ".tzp-name{flex:1;min-width:0;font-size:16px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".tzp-id{flex:none;font:12px ui-monospace,monospace;color:var(--p5-muted,#8E8E9F)}",
    ".tzp-sub{display:block;margin-top:2px;font-size:12px;color:var(--p5-muted,#8E8E9F);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".tzp-row.sel .tzp-pick{border-left-color:var(--p5-yellow,#FFE600)}",
    ".tzp-row.sel .tzp-name{color:var(--p5-yellow,#FFE600)}",
    ".tzp-row.dis{opacity:.4}",
    ".tzp-row.dis .tzp-pick{cursor:not-allowed}",
    ".tzp-info{flex:none;width:52px;display:flex;align-items:center;justify-content:center;border:0;background:transparent;color:var(--p5-yellow,#FFE600);font:700 15px/1 Georgia,serif;cursor:pointer}",
    ".tzp-info span{display:flex;align-items:center;justify-content:center;width:24px;height:24px;border:2px solid currentColor;border-radius:50%}",
    ".tzp-detail{padding:0 16px 12px 20px;font-size:13px;line-height:1.45;color:#ddd;white-space:normal}",
    ".tzp-row.open{flex-wrap:wrap}",
    ".tzp-row.open .tzp-detail{flex:1 0 100%}",
    ".tzp-row.open .tzp-sub{white-space:normal}",
    ".tzp-empty{padding:40px 20px;text-align:center;color:var(--p5-muted,#8E8E9F);font-size:14px}"
  ].join("\n");

  var X_ICON = '<svg viewBox="0 0 24 24"><path d="m5 5 14 14M19 5 5 19" stroke="currentColor" stroke-width="2.8" stroke-linecap="square" fill="none"/></svg>';
  var S_ICON = '<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="2.6" stroke-linecap="square"/></svg>';

  function injectCss() {
    if (document.getElementById("tzpCss")) return;
    var st = document.createElement("style");
    st.id = "tzpCss";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  /* ---------- info skill / trait (opsional, dari /api/skill-info dan /api/trait-info) ---------- */
  var INFO = {};
  function loadInfo(kind) {
    if (kind !== "skill" && kind !== "trait") return Promise.resolve({});
    if (!INFO[kind]) {
      INFO[kind] = fetch("/api/" + kind + "-info", { credentials: "same-origin" })
        .then(function (r) { return r.ok ? r.json() : {}; })
        .catch(function () { return {}; });
    }
    return INFO[kind];
  }
  function infoFor(map, id) {
    var v = map && id !== "" ? map[id] : null;
    if (!v) return { target: "", desc: "" };
    if (typeof v === "string") return { target: "", desc: v };
    return { target: String(v.target || ""), desc: String(v.desc || "") };
  }

  function kindOf(sel) {
    if (sel.id === "personaTraitSelect") return "trait";
    if (sel.id === "personaSelect") return "persona";
    if (sel.closest && sel.closest("#skillsGrid")) return "skill";
    return "generic";
  }
  function titleFor(sel, kind) {
    if (kind === "skill") {
      var all = Array.prototype.slice.call(document.querySelectorAll("#skillsGrid select"));
      return "Skill " + (all.indexOf(sel) + 1);
    }
    if (kind === "trait") return "Special Trait";
    if (kind === "persona") return "Persona";
    var lab = sel.id && document.querySelector('label[for="' + sel.id + '"]');
    return (lab && lab.textContent.trim()) || sel.getAttribute("aria-label") || "Choose";
  }

  /* ---------- sheet ---------- */
  var S = null; // state saat sheet terbuka
  var pushed = false;

  function fit() {
    var v = window.visualViewport;
    if (!S || !v) return;
    S.root.style.height = v.height + "px";
    S.root.style.top = v.offsetTop + "px";
  }

  function mk(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function open(sel) {
    if (S) return;
    var kind = kindOf(sel);
    var rows = Array.prototype.map.call(sel.options, function (o, i) {
      var name = (o.textContent || "").trim();
      var v = o.value;
      return {
        value: v, name: name, nameN: norm(name),
        id: /^\d{1,5}$/.test(v) ? String(parseInt(v, 10)) : "",
        disabled: !!o.disabled, idx: i, desc: "", target: "", dhay: ""
      };
    });

    var root = mk("div", "tzp");
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    var panel = mk("div", "tzp-panel");
    var head = mk("div", "tzp-head");
    head.appendChild(mk("h3", "tzp-title", titleFor(sel, kind)));
    var xBtn = mk("button", "tzp-x");
    xBtn.type = "button";
    xBtn.setAttribute("aria-label", "Close");
    xBtn.innerHTML = X_ICON;
    head.appendChild(xBtn);

    var bar = mk("div", "tzp-bar");
    var wrap = mk("div", "tzp-input");
    wrap.insertAdjacentHTML("afterbegin", S_ICON);
    var input = mk("input");
    input.type = "search";
    input.placeholder = "Search by name or ID…";
    input.autocomplete = "off";
    input.setAttribute("autocapitalize", "off");
    input.setAttribute("autocorrect", "off");
    input.spellcheck = false;
    input.setAttribute("enterkeyhint", "done");
    var clr = mk("button", "tzp-clear");
    clr.type = "button";
    clr.setAttribute("aria-label", "Clear search");
    clr.innerHTML = X_ICON;
    wrap.appendChild(input);
    wrap.appendChild(clr);
    var count = mk("div", "tzp-count");
    bar.appendChild(wrap);
    bar.appendChild(count);

    var list = mk("div", "tzp-list");
    list.setAttribute("role", "listbox");

    panel.appendChild(head);
    panel.appendChild(bar);
    panel.appendChild(list);
    root.appendChild(panel);
    document.body.appendChild(root);

    S = { root: root, sel: sel, rows: rows, view: rows, shown: 0, list: list, input: input, count: count, clr: clr,
          current: sel.value, prevOverflow: document.documentElement.style.overflow };
    document.documentElement.style.overflow = "hidden";
    fit();
    try { history.pushState({ tzp: 1 }, ""); pushed = true; } catch (e) { pushed = false; }

    /* events */
    xBtn.addEventListener("click", function () { close(); });
    root.addEventListener("click", function (e) { if (e.target === root) close(); });
    clr.addEventListener("click", function () { input.value = ""; refresh(); input.focus(); });
    input.addEventListener("input", refresh);
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        if (input.value.trim() && S.view.length) {
          var first = S.view.filter(function (r) { return !r.disabled; })[0];
          if (first) { choose(first.value); return; }
        }
        input.blur();
      }
    });
    list.addEventListener("click", function (e) {
      var info = e.target.closest(".tzp-info");
      if (info) {
        var row = info.closest(".tzp-row");
        row.classList.toggle("open");
        return;
      }
      var pick = e.target.closest(".tzp-pick");
      if (!pick) return;
      var r = pick.closest(".tzp-row");
      if (r.classList.contains("dis")) return;
      choose(r.getAttribute("data-v"));
    });
    list.addEventListener("scroll", function () {
      if (S && S.shown < S.view.length && list.scrollTop + list.clientHeight > list.scrollHeight - 500) appendChunk();
    });

    // info (deskripsi) menyusul tanpa memblokir pembukaan sheet
    loadInfo(kind).then(function (map) {
      if (!S || S.root !== root) return;
      rows.forEach(function (r) {
        var inf = infoFor(map, r.id);
        r.target = inf.target; r.desc = inf.desc;
        r.dhay = norm(inf.target + " " + inf.desc);
      });
      var q = input.value;
      var keep = list.scrollTop;
      refresh(true);
      list.scrollTop = keep;
      if (!q) scrollToCurrent();
    });

    refresh(false, true);
    setTimeout(function () { try { input.focus(); } catch (e) { /* ignore */ } }, 120);
  }

  function rowEl(r) {
    var sel = r.value === S.current;
    var row = mk("div", "tzp-row" + (sel ? " sel" : "") + (r.disabled ? " dis" : ""));
    row.setAttribute("data-v", r.value);
    row.setAttribute("role", "option");
    if (sel) row.setAttribute("aria-selected", "true");
    var pick = mk("button", "tzp-pick");
    pick.type = "button";
    var top = mk("span", "tzp-top");
    top.appendChild(mk("span", "tzp-name", r.name || "(empty)"));
    if (r.id) top.appendChild(mk("span", "tzp-id", "#" + r.id));
    pick.appendChild(top);
    var subText = [r.target, r.desc].filter(Boolean).join(" · ");
    if (subText) pick.appendChild(mk("span", "tzp-sub", subText));
    row.appendChild(pick);
    if (subText) {
      var ib = mk("button", "tzp-info");
      ib.type = "button";
      ib.setAttribute("aria-label", "Details");
      ib.appendChild(mk("span", "", "i"));
      row.appendChild(ib);
      row.appendChild(mk("div", "tzp-detail", subText));
    }
    return row;
  }

  function appendChunk(upTo) {
    var end = Math.min(S.view.length, upTo != null ? Math.max(upTo, S.shown + 1) : S.shown + CHUNK);
    var frag = document.createDocumentFragment();
    for (var i = S.shown; i < end; i++) frag.appendChild(rowEl(S.view[i]));
    S.list.appendChild(frag);
    S.shown = end;
  }

  function refresh(keepScroll, first) {
    if (!S) return;
    var q = S.input.value;
    S.clr.classList.toggle("on", !!q);
    var res = match(S.rows, q);
    S.view = res.list;
    S.list.textContent = "";
    S.shown = 0;
    S.count.textContent = countText(res.list.length, res.mode, S.rows.length);
    if (!res.list.length) {
      var emp = mk("div", "tzp-empty", "Nothing matches “" + q.trim() + "”. Try fewer letters or a number.");
      S.list.appendChild(emp);
      return;
    }
    var upTo = CHUNK;
    if (first || (!q && !keepScroll)) {
      var ci = S.view.findIndex(function (r) { return r.value === S.current; });
      if (ci >= 0) upTo = Math.max(CHUNK, ci + 40);
    }
    appendChunk(upTo);
    if (first) scrollToCurrent();
    else if (!keepScroll) S.list.scrollTop = 0;
  }

  function scrollToCurrent() {
    if (!S) return;
    var cur = S.list.querySelector(".tzp-row.sel");
    if (cur) S.list.scrollTop = Math.max(0, cur.offsetTop - 12);
  }

  function choose(value) {
    var sel = S.sel;
    close();
    try {
      sel.value = value;
      sel.dispatchEvent(new Event("input", { bubbles: true }));
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    } catch (e) { console.warn("[ui-picker]", e); }
  }

  function close(fromPop) {
    if (!S) return;
    var st = S;
    S = null;
    st.root.remove();
    document.documentElement.style.overflow = st.prevOverflow || "";
    if (pushed && !fromPop) { pushed = false; try { history.back(); } catch (e) { /* ignore */ } }
    else pushed = false;
  }

  /* ---------- pasang ke select yang panjang ---------- */
  function scan() {
    Array.prototype.forEach.call(document.querySelectorAll("select"), function (sel) {
      var ok = !SKIP[sel.id] && !sel.multiple && sel.options.length >= MIN_OPTIONS;
      var has = sel.hasAttribute(ATTR);
      if (ok && !has) sel.setAttribute(ATTR, "1");
      else if (!ok && has) sel.removeAttribute(ATTR);
    });
  }
  var timer = 0;
  function schedule() { clearTimeout(timer); timer = setTimeout(scan, 120); }

  // select dibuat nonaktif untuk sentuhan (CSS pointer-events), jadi ketukan jatuh ke elemen di bawahnya.
  // Cari select mana yang tepat di titik ketukan.
  document.addEventListener("click", function (e) {
    if (S) return;
    if (!(e.clientX || e.clientY)) return;
    var sels = document.querySelectorAll("select[" + ATTR + "]");
    for (var i = 0; i < sels.length; i++) {
      var sel = sels[i];
      if (sel.disabled) continue;
      var r = sel.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom &&
          (e.target === sel || (e.target.contains && e.target.contains(sel)))) {
        e.preventDefault();
        e.stopPropagation();
        open(sel);
        return;
      }
    }
  }, true);

  // keyboard (Tab ke select lalu Enter / Space / panah)
  document.addEventListener("keydown", function (e) {
    if (S) { if (e.key === "Escape") { e.preventDefault(); close(); } return; }
    var t = e.target;
    if (t && t.tagName === "SELECT" && t.hasAttribute(ATTR) &&
        (e.key === "Enter" || e.key === " " || e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      open(t);
    }
  }, true);

  window.addEventListener("popstate", function () { if (S) close(true); });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", fit);
    window.visualViewport.addEventListener("scroll", fit);
  }

  function boot() {
    injectCss();
    scan();
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  }
  window.TzPicker = { open: open, close: close };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
