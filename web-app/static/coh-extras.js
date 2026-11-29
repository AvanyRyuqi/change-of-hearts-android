/* coh-extras.js — hanya app Android (butuh AndroidBridge).
   1) Tema + efek latar (hujan, salju, uap, tetes, bara) dengan level Ringan/Normal/Epik
   2) Kartu confidant miring saat ditekan + bintang pecah saat rank berubah
   3) Pembersih backup otomatis: simpan N backup terbaru, snapshot bernama tidak pernah dihapus
   Semua pengaturan disimpan lewat AndroidBridge.setPref (localStorage tidak bertahan: origin WebView berubah tiap start). */
(function () {
  "use strict";
  var B = window.AndroidBridge;
  if (!B) return;

  var root = document.documentElement;
  var KEY = "cx_prefs";
  var P = { theme: "default", fx: "", keep: 10 };
  var THEMES = [["default", "Phantom (default)"], ["velvet", "Velvet Room"], ["leblanc", "Leblanc"], ["mementos", "Mementos"],
                ["palace", "Palace"], ["rain", "June rain"], ["snow", "December snow"]];
  var PARTICLE = { leblanc: "steam", mementos: "drip", palace: "embers", rain: "rain", snow: "snow" };
  var TIERS = ["lite", "normal", "epic"];

  function say(m) { if (typeof window.setStatus === "function") window.setStatus(m); }
  function loadPrefs() { try { var s = B.getPref ? B.getPref(KEY) : ""; if (s) Object.assign(P, JSON.parse(s)); } catch (e) { /* abaikan */ } }
  function savePrefs() { try { if (B.setPref) B.setPref(KEY, JSON.stringify(P)); } catch (e) { /* abaikan */ } }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function reduced() { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); }

  /* ---------------- level efek ---------------- */
  function tier() { return root.getAttribute("data-cx-fx") || "normal"; }
  function setTier(t, persist) {
    if (TIERS.indexOf(t) < 0) return;
    root.setAttribute("data-cx-fx", t);
    if (persist) { P.fx = t; savePrefs(); }
    syncFx();
  }
  function applyTheme() {
    if (P.theme && P.theme !== "default") root.setAttribute("data-cx-theme", P.theme);
    else root.removeAttribute("data-cx-theme");
    syncFx();
  }
  function watchFps(ms) {
    var n = 0, t0 = performance.now();
    (function f(t) {
      if (document.hidden) return;
      n++;
      if (t - t0 < ms) { requestAnimationFrame(f); return; }
      var fps = n / ((t - t0) / 1000), i = TIERS.indexOf(tier());
      if (fps < 38 && i > 0) { setTier(TIERS[i - 1], false); say("Effects lowered to " + TIERS[i - 1] + " (device ran at " + Math.round(fps) + " fps)."); }
    })(t0);
  }
  var autoPrev = null;
  function watchBattery() {
    if (!navigator.getBattery) return;
    navigator.getBattery().then(function (b) {
      function chk() {
        if (!b.charging && b.level < 0.2 && tier() !== "lite") { autoPrev = tier(); setTier("lite", false); say("Effects off: battery under 20%."); }
        else if (autoPrev && (b.charging || b.level >= 0.3)) { setTier(autoPrev, false); autoPrev = null; }
      }
      b.addEventListener("levelchange", chk); b.addEventListener("chargingchange", chk); chk();
    }).catch(function () { /* abaikan */ });
  }

  /* ---------------- partikel: satu path per frame ---------------- */
  var cv = null, ctx = null, parts = [], raf = 0, kind = "", W = 0, H = 0;
  function rnd(n) { return Math.random() * n; }
  var KINDS = {
    rain:   { col: "rgba(170,205,235,.5)", stroke: 1, init: function (p, f) { p.x = rnd(W); p.y = f ? rnd(H) : -20; p.vx = -1.5; p.vy = 10 + rnd(7); p.s = 9 + rnd(10); }, draw: function (p) { ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.vx, p.y + p.s); } },
    snow:   { col: "rgba(240,248,255,.8)", init: function (p, f) { p.x = rnd(W); p.y = f ? rnd(H) : -8; p.vx = rnd(.8) - .4; p.vy = .6 + rnd(1.2); p.s = 1 + rnd(2.5); }, draw: function (p) { ctx.moveTo(p.x + p.s, p.y); ctx.arc(p.x, p.y, p.s, 0, 6.283); } },
    steam:  { col: "rgba(255,230,200,.10)", init: function (p, f) { p.x = rnd(W); p.y = f ? rnd(H) : H + 24; p.vx = rnd(.6) - .3; p.vy = -(.4 + rnd(.6)); p.s = 10 + rnd(22); }, draw: function (p) { ctx.moveTo(p.x + p.s, p.y); ctx.arc(p.x, p.y, p.s, 0, 6.283); } },
    drip:   { col: "rgba(210,10,40,.55)", init: function (p, f) { p.x = rnd(W); p.y = f ? rnd(H) : -10; p.vx = 0; p.vy = 1 + rnd(2.5); p.s = 1.5 + rnd(2); }, draw: function (p) { ctx.moveTo(p.x + p.s, p.y); ctx.arc(p.x, p.y, p.s, 0, 6.283); ctx.rect(p.x - .6, p.y - p.s * 5, 1.2, p.s * 5); } },
    embers: { col: "rgba(255,190,70,.85)", init: function (p, f) { p.x = rnd(W); p.y = f ? rnd(H) : H + 8; p.vx = rnd(1) - .5; p.vy = -(.6 + rnd(1.4)); p.s = 1 + rnd(1.8); }, draw: function (p) { ctx.moveTo(p.x + p.s, p.y); ctx.arc(p.x, p.y, p.s, 0, 6.283); } }
  };
  function stopFx() { if (raf) cancelAnimationFrame(raf); raf = 0; if (cv && cv.parentNode) cv.parentNode.removeChild(cv); cv = ctx = null; parts = []; kind = ""; }
  function loop() {
    if (!cv) return;
    var K = KINDS[kind], i, p;
    ctx.clearRect(0, 0, W, H); ctx.beginPath();
    for (i = 0; i < parts.length; i++) {
      p = parts[i]; p.x += p.vx; p.y += p.vy;
      if (kind === "embers") p.vx += rnd(.1) - .05;
      if (p.y > H + 30 || p.y < -60 || p.x < -30 || p.x > W + 30) K.init(p, false);
      K.draw(p);
    }
    if (K.stroke) { ctx.strokeStyle = K.col; ctx.lineWidth = 1; ctx.stroke(); } else { ctx.fillStyle = K.col; ctx.fill(); }
    raf = requestAnimationFrame(loop);
  }
  function syncFx() {
    var k = PARTICLE[P.theme], t = tier();
    if (!k || t === "lite" || reduced() || document.hidden) { stopFx(); return; }
    if (!cv) {
      cv = el("canvas", "cx-fx"); cv.setAttribute("aria-hidden", "true"); document.body.appendChild(cv);
      ctx = cv.getContext("2d"); W = cv.width = window.innerWidth; H = cv.height = window.innerHeight;
    }
    kind = k; parts = [];
    var count = t === "epic" ? 90 : 40;
    for (var i = 0; i < count; i++) { var p = {}; KINDS[k].init(p, true); parts.push(p); }
    if (!raf) loop();
  }
  document.addEventListener("visibilitychange", syncFx);
  window.addEventListener("resize", function () { if (cv) { W = cv.width = window.innerWidth; H = cv.height = window.innerHeight; } });

  /* ---------------- kartu confidant: miring + bintang ---------------- */
  var tilt = null;
  function tiltTo(e) {
    var r = tilt.c.getBoundingClientRect(), k = tier() === "epic" ? 14 : 8;
    var x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
    tilt.c.style.transform = "perspective(600px) rotateY(" + (x * k).toFixed(1) + "deg) rotateX(" + (-y * k).toFixed(1) + "deg) " + tilt.base;
  }
  function tiltEnd() {
    if (!tilt) return;
    var c = tilt.c; tilt = null; c.classList.remove("cx-tilting"); c.style.transform = "";
  }
  document.addEventListener("pointerdown", function (e) {
    if (tier() === "lite" || reduced()) return;
    var c = e.target.closest ? e.target.closest("#confidantTarotRail > *") : null;
    if (!c) return;
    var base = getComputedStyle(c).transform;
    tilt = { c: c, base: base === "none" ? "" : base, id: e.pointerId };
    c.classList.add("cx-tilting"); tiltTo(e);
  }, true);
  document.addEventListener("pointermove", function (e) { if (tilt && e.pointerId === tilt.id) tiltTo(e); }, true);
  ["pointerup", "pointercancel"].forEach(function (ev) { document.addEventListener(ev, tiltEnd, true); });

  function burst(x, y) {
    for (var i = 0; i < 10; i++) {
      var s = el("span", "cx-star"), a = rnd(6.283), d = 40 + rnd(50);
      s.style.left = x + "px"; s.style.top = y + "px";
      s.style.setProperty("--dx", Math.cos(a) * d + "px"); s.style.setProperty("--dy", Math.sin(a) * d + "px");
      document.body.appendChild(s);
      setTimeout((function (n) { return function () { if (n.parentNode) n.parentNode.removeChild(n); }; })(s), 700);
    }
  }
  document.addEventListener("click", function (e) {
    if (tier() === "lite" || reduced()) return;
    var b = e.target.closest ? e.target.closest("#confidantHeroSpotlight button") : null;
    if (!b) return;
    var t = (b.textContent || "").trim();
    if (/^[+\uFF0B]|rank|max/i.test(t) || /rank/i.test(b.className || "")) burst(e.clientX, e.clientY);
  }, true);

  /* ---------------- pembersih backup ---------------- */
  function call(fn, arg) { try { return JSON.parse(B[fn](arg)); } catch (e) { return { ok: false }; } }
  function prune() {
    var keep = P.keep | 0;
    if (!keep || !B.listBackups || !B.deleteBackup) return;
    var L = window.CohSaves && window.CohSaves.getLinked ? window.CohSaves.getLinked() : null;
    if (!L) return;
    var r = call("listBackups", L.path);
    if (!r.ok || !r.backups) return;
    var plain = r.backups.filter(function (b) { return !b.label; });   // yang berlabel = snapshot, aman
    var n = 0;
    plain.slice(keep).forEach(function (b) { if (call("deleteBackup", b.name).ok) n++; });
    if (n) say("Cleaned " + n + " old backup" + (n > 1 ? "s" : "") + " of " + L.rel + " (kept the newest " + keep + "; named snapshots are never removed).");
  }
  var lastPrune = 0;
  function watchSaves() {
    var targets = ["status-text", "bottomStatus"].map(function (id) { return document.getElementById(id); }).filter(Boolean);
    if (!targets.length) return;
    var mo = new MutationObserver(function () {
      var now = Date.now();
      if (now - lastPrune < 4000) return;
      for (var i = 0; i < targets.length; i++) {
        if ((targets[i].textContent || "").indexOf("\u2714 Saved directly to") === 0) { lastPrune = now; setTimeout(prune, 700); return; }
      }
    });
    targets.forEach(function (t) { mo.observe(t, { childList: true, characterData: true, subtree: true }); });
  }

  /* ---------------- menu LOOK ---------------- */
  var look = null;
  function closeLook() { if (look && look.parentNode) look.parentNode.removeChild(look); look = null; }
  function seg(label, opts, cur, onPick) {
    var f = el("div", "cx-field"); f.appendChild(el("span", "", label));
    var row = el("div", "cx-seg");
    opts.forEach(function (o) {
      var b = el("button", "", o[1]); b.type = "button"; b.setAttribute("aria-pressed", String(cur === o[0]));
      b.addEventListener("click", function () {
        Array.prototype.forEach.call(row.children, function (x) { x.setAttribute("aria-pressed", "false"); });
        b.setAttribute("aria-pressed", "true"); onPick(o[0]);
      });
      row.appendChild(b);
    });
    f.appendChild(row); return f;
  }
  function openLook() {
    closeLook();
    look = el("div", "cx-ov");
    var pn = el("div", "cx-panel"), head = el("div", "cx-head"), body = el("div", "cx-body");
    head.appendChild(el("b", "", "LOOK"));
    var x = el("button", "p5-btn-action secondary", "\u2715"); x.type = "button"; x.addEventListener("click", closeLook); head.appendChild(x);

    var tf = el("label", "cx-field"); tf.appendChild(el("span", "", "Theme"));
    var sel = el("select"); sel.setAttribute("aria-label", "Theme");
    THEMES.forEach(function (t) { var o = el("option", "", t[1]); o.value = t[0]; o.selected = P.theme === t[0]; sel.appendChild(o); });
    sel.addEventListener("change", function () { P.theme = sel.value; savePrefs(); applyTheme(); });
    tf.appendChild(sel); body.appendChild(tf);

    body.appendChild(seg("Effects", [["lite", "Light"], ["normal", "Normal"], ["epic", "Epic"]], tier(), function (v) { setTier(v, true); watchFps(3000); }));

    var kf = el("label", "cx-field"); kf.appendChild(el("span", "", "Automatic backups to keep"));
    var ks = el("select"); ks.setAttribute("aria-label", "Backups to keep");
    [[0, "Keep all (never delete)"], [5, "Newest 5"], [10, "Newest 10"], [20, "Newest 20"], [50, "Newest 50"]].forEach(function (k) {
      var o = el("option", "", k[1]); o.value = String(k[0]); o.selected = (P.keep | 0) === k[0]; ks.appendChild(o);
    });
    ks.addEventListener("change", function () { P.keep = parseInt(ks.value, 10) || 0; savePrefs(); if (P.keep) prune(); });
    kf.appendChild(ks);
    kf.appendChild(el("span", "cx-note", "Runs after each direct save. Snapshots you name in Time Machine are never deleted."));
    body.appendChild(kf);

    pn.appendChild(head); pn.appendChild(body); look.appendChild(pn);
    look.addEventListener("click", function (e) { if (e.target === look) closeLook(); });
    document.body.appendChild(look);
  }

  function addButton(tries) {
    if (document.getElementById("lookBtn")) return;
    var box = document.querySelector(".save-selector-box");
    if (!box) { if (tries > 0) setTimeout(function () { addButton(tries - 1); }, 300); return; }
    var tools = document.getElementById("toolsBtn");
    if (!tools && tries > 0) { setTimeout(function () { addButton(tries - 1); }, 300); return; }  // tunggu android.js
    var b = el("button", "p5-btn-action secondary sm"); b.id = "lookBtn"; b.type = "button";
    b.appendChild(el("span", "", "LOOK"));
    b.addEventListener("click", openLook);
    if (tools && tools.parentNode === box) box.insertBefore(b, tools.nextSibling); else box.appendChild(b);
  }

  /* ---------------- start ---------------- */
  function init() {
    try {
      loadPrefs();
      setTier(P.fx || (reduced() ? "lite" : "normal"), false);
      if (reduced()) setTier("lite", false);
      applyTheme();
      watchBattery();
      if (tier() !== "lite") setTimeout(function () { watchFps(3000); }, 1500);
      watchSaves();
      addButton(20);
    } catch (e) { if (window.console) console.warn("coh-extras:", e); }
  }
  window.CohExtras = { open: openLook, setTheme: function (t) { P.theme = t; savePrefs(); applyTheme(); }, setFx: function (t) { setTier(t, true); }, prune: prune };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
