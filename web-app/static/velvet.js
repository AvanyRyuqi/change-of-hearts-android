/* =========================================================================
   velvet.js — lapisan "Velvet Room". Dimuat SETELAH app.js & ui-redesign.js.
   Aditif: tidak mengubah logika save/edit. Semua dibungkus try/catch,
   kalau satu bagian gagal, UI lama tetap jalan.
   Bagian: FX (FULL/LITE) · tema bulan · wipe diagonal · Velvet Room hub ·
           kartu Persona holografik · Run Planner (kalender 365 hari) · lock aman
   ========================================================================= */
(function () {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const safe = (fn) => { try { return fn(); } catch (err) { console.warn('[velvet]', err); } };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
  };
  const toast = (m) => { try { if (window.p5Toast) window.p5Toast(m); } catch (_) {} };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- 1. FX: FULL / LITE ---------- */
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let fx = store.get('coh.fx', reduceMotion ? 'lite' : 'full');
  const isLite = () => fx === 'lite';
  function applyFx() {
    document.body.classList.toggle('fx-lite', isLite());
    const b = $('#vrFx');
    if (b) { b.textContent = isLite() ? 'FX LITE' : 'FX FULL'; b.classList.toggle('lite', isLite()); }
  }
  function addFxButton() {
    const stats = $('.top-stats');
    if (!stats || $('#vrFx')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'vrFx'; b.className = 'chip-stat vr-fx';
    b.title = 'FULL = animasi penuh · LITE = hemat baterai, latar hitam pekat';
    b.addEventListener('click', () => {
      fx = isLite() ? 'full' : 'lite';
      store.set('coh.fx', fx);
      applyFx();
      toast(isLite() ? 'FX LITE: animasi mati, hemat baterai' : 'FX FULL: animasi penuh');
    });
    stats.insertBefore(b, stats.firstChild);
    applyFx();
  }

  /* ---------- 2. TEMA BULAN + DEKOR MUSIMAN ---------- */
  const KIND = { 4: 'petal', 5: 'leaf', 6: 'rain', 7: 'glint', 8: 'glint', 9: 'leaf', 10: 'leaf', 11: 'leaf', 12: 'snow', 1: 'snow', 2: 'snow', 3: 'petal' };
  function readDay() {
    const el = $('#topDayText');
    const m = el && String(el.textContent || '').match(/(\d{1,2})\/(\d{1,2})/);
    return m ? { m: +m[1], d: +m[2] } : null;
  }
  function buildDecor() {
    if ($('.vr-decor')) return;
    const d = document.createElement('div');
    d.className = 'vr-decor';
    for (let i = 0; i < 14; i++) {
      const p = document.createElement('i');
      // sebaran deterministik (bukan acak) supaya rapi dan stabil
      p.style.cssText = '--x:' + ((i * 37 + 7) % 100) + '%;--z:' + (6 + (i * 5) % 7) + 'px;--s:' + (9 + (i * 3) % 8) + 's;--d:-' + ((i * 1.7) % 12).toFixed(1) + 's;--dx:' + (i % 2 ? 7 : -7) + 'vw';
      d.appendChild(p);
    }
    document.body.appendChild(d);
  }
  function applyMonth() {
    const day = readDay();
    document.body.dataset.month = day ? String(day.m) : '';
    const d = $('.vr-decor');
    if (d) d.dataset.kind = day ? (KIND[day.m] || 'petal') : '';
  }
  function watchDay() {
    const el = $('#topDayText');
    if (!el) return;
    new MutationObserver(() => { applyMonth(); if (isPlannerActive()) renderPlanner(); })
      .observe(el, { childList: true, characterData: true, subtree: true });
  }

  /* ---------- 3. WIPE DIAGONAL ANTAR TAB ---------- */
  function installWipe() {
    const orig = window.switchStage;
    if (typeof orig !== 'function' || $('.vr-wipe')) return;
    const ov = document.createElement('div');
    ov.className = 'vr-wipe';
    ov.innerHTML = '<i></i><i></i><i></i>';
    document.body.appendChild(ov);
    let busy = false;
    window.switchStage = function (id, btn) {
      const after = () => { if (id === 'run_planner') safe(renderPlanner); };
      if (busy || isLite() || document.body.dataset.stage === id) {
        const r = orig.call(this, id, btn); after(); return r;
      }
      busy = true;
      ov.classList.remove('run'); void ov.offsetWidth; ov.classList.add('run');
      const self = this;
      setTimeout(() => { safe(() => orig.call(self, id, btn)); after(); }, 190);
      setTimeout(() => { ov.classList.remove('run'); busy = false; }, 620);
    };
  }

  /* ---------- 4. VELVET ROOM HUB: Igor + lantai + pintu sel ---------- */
  function buildScene() {
    const tiles = $('.hub-tiles');
    if (!tiles || $('.vr-scene')) return;
    const scene = document.createElement('div');
    scene.className = 'vr-scene';
    const cap = document.createElement('div');
    cap.className = 'vr-cap';
    cap.innerHTML = '<span>VELVET ROOM</span><small>PILIH SEL</small>';
    const igor = document.createElement('div');
    igor.className = 'vr-igor';
    const img = new Image();
    img.alt = ''; img.src = '/assets/confidants_full/igor.png';
    img.onerror = () => { igor.style.display = 'none'; };
    igor.appendChild(img);
    const floor = document.createElement('div');
    floor.className = 'vr-floor';
    tiles.parentNode.insertBefore(scene, tiles);
    scene.appendChild(floor);
    scene.appendChild(cap);
    scene.appendChild(igor);
    scene.appendChild(tiles); // pindah, onclick lama tetap jalan
  }

  /* ---------- 5. KARTU PERSONA HOLOGRAFIK ---------- */
  const ARC = ['Fool', 'Magician', 'Priestess', 'Empress', 'Emperor', 'Hierophant', 'Lovers', 'Chariot', 'Justice', 'Hermit', 'Fortune', 'Strength', 'Hanged Man', 'Death', 'Temperance', 'Devil', 'Tower', 'Star', 'Moon', 'Sun', 'Judgement', 'World'];
  const ROMAN = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI'];

  function arcanaOf(p) {
    if (!p) return null;
    let a = p.arcana != null ? p.arcana : (p.arcana_id != null ? p.arcana_id : null);
    if (a == null) return null;
    if (typeof a === 'number') return ARC[a] ? { n: ROMAN[a], name: ARC[a] } : null;
    const i = ARC.findIndex((x) => String(a).toLowerCase().indexOf(x.toLowerCase()) === 0);
    return i >= 0 ? { n: ROMAN[i], name: ARC[i] } : { n: '—', name: String(a) };
  }

  function buildCard() {
    const hero = $('.persona-hero');
    if (!hero || $('.vr-card', hero)) return;
    const card = document.createElement('div');
    card.className = 'vr-card';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', 'Kartu Persona. Ketuk untuk membalik.');
    card.innerHTML =
      '<div class="vr-tilt"><div class="vr-flip">' +
        '<div class="vr-face vr-front">' +
          '<div class="vr-arc"><b data-k="an">—</b><span data-k="aname">ARCANA</span></div>' +
          '<div class="vr-art"><img data-k="img" alt=""></div>' +
          '<div class="vr-plate"><span class="vr-name" data-k="name">PERSONA</span><span class="vr-lv" data-k="lv"></span></div>' +
          '<div class="vr-foil"></div><div class="vr-glare"></div>' +
        '</div>' +
        '<div class="vr-face vr-back">' +
          '<div class="vr-back-head"><span data-k="name2">PERSONA</span><small data-k="id"></small></div>' +
          '<ol class="vr-skills" data-k="skills"></ol>' +
          '<div class="vr-hint">KETUK = BALIK</div>' +
          '<div class="vr-foil"></div>' +
        '</div>' +
      '</div></div>';
    hero.classList.add('vr-hero');
    hero.insertBefore(card, hero.firstChild);
    const flip = () => card.classList.toggle('flipped');
    card.addEventListener('click', flip);
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
  }

  function syncCard() {
    const card = $('.vr-card');
    if (!card) return;
    const sel = $('#personaSelect');
    const opt = sel && sel.selectedOptions && sel.selectedOptions[0];
    const name = ((opt && opt.textContent) || '').replace(/\s*\(ID:.*\)\s*$/, '').trim() || 'EMPTY SLOT';
    const idTxt = (($('#velvetPersonaIdBadge') || {}).textContent || '').trim();
    const lv = ($('#personaLevel') || {}).value || '';
    const pimg = $('#velvetPersonaPortrait');
    const src = pimg && pimg.style.display !== 'none' ? (pimg.getAttribute('src') || '') : '';
    const skills = [];
    for (let i = 0; i < 8; i++) {
      const s = $('#skillSlot_' + i);
      const o = s && s.selectedOptions && s.selectedOptions[0];
      skills.push(o ? o.textContent.trim() : '');
    }
    let p = null;
    try { const pid = parseInt(sel && sel.value, 10); p = (DB.personas || []).find((x) => x.id === pid) || null; } catch (_) {}
    const ar = arcanaOf(p);
    const key = [name, idTxt, lv, src, skills.join('|'), ar ? ar.name : ''].join('§');
    if (card._key === key) return;
    card._key = key;
    const set = (k, v) => { const el = $('[data-k="' + k + '"]', card); if (el) el.textContent = v; };
    set('name', name); set('name2', name); set('id', idTxt); set('lv', lv ? 'LV ' + lv : '');
    set('an', ar ? ar.n : '—'); set('aname', ar ? ar.name : 'ARCANA');
    const img = $('[data-k="img"]', card);
    if (img) { if (img.getAttribute('src') !== src) img.setAttribute('src', src); }
    card.classList.toggle('no-art', !src);
    const ol = $('[data-k="skills"]', card);
    if (ol) {
      ol.innerHTML = skills.map((t) => {
        const m = t.match(/^(.*?)\s*(\[[^\]]*\])?\s*$/);
        const nm = m ? m[1] : t;
        const tag = m && m[2] ? m[2].replace(/[\[\]]/g, '') : '';
        const empty = !nm || /empty|^--/i.test(nm);
        return '<li class="' + (empty ? 'empty' : '') + '"><b>' + esc(empty ? '—' : nm) + '</b><small>' + esc(tag) + '</small></li>';
      }).join('');
    }
  }

  // tilt: pointer (desktop) + giroskop (HP). Mati di mode LITE.
  function initTilt() {
    let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
    const apply = () => {
      raf = 0;
      const c = $('.vr-card');
      if (!c) return;
      cx += (tx - cx) * 0.25; cy += (ty - cy) * 0.25;
      c.style.setProperty('--rx', (-cy * 12).toFixed(2) + 'deg');
      c.style.setProperty('--ry', (cx * 14).toFixed(2) + 'deg');
      c.style.setProperty('--mx', ((cx + 1) * 50).toFixed(1) + '%');
      c.style.setProperty('--my', ((cy + 1) * 50).toFixed(1) + '%');
      if (Math.abs(tx - cx) > 0.01 || Math.abs(ty - cy) > 0.01) raf = requestAnimationFrame(apply);
    };
    const queue = () => { if (!raf) raf = requestAnimationFrame(apply); };
    const active = () => !isLite() && !document.hidden && document.body.dataset.stage === 'velvet_room';
    document.addEventListener('pointermove', (e) => {
      if (!active() || e.pointerType === 'touch') return;
      const c = $('.vr-card');
      if (!c) return;
      const r = c.getBoundingClientRect();
      if (!r.width) return;
      tx = clamp(((e.clientX - r.left) / r.width - 0.5) * 2, -1, 1);
      ty = clamp(((e.clientY - r.top) / r.height - 0.5) * 2, -1, 1);
      queue();
    }, { passive: true });
    window.addEventListener('deviceorientation', (e) => {
      if (!active() || e.gamma == null) return;
      tx = clamp(e.gamma / 25, -1, 1);
      ty = clamp(((e.beta || 0) - 45) / 25, -1, 1);
      queue();
    }, { passive: true });
  }

  /* ---------- 6. RUN PLANNER (kalender 365 hari + checklist + lock aman) ---------- */
  const MONTH_ORDER = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3];
  const MDAYS = { 4: 30, 5: 31, 6: 30, 7: 31, 8: 31, 9: 30, 10: 31, 11: 30, 12: 31, 1: 31, 2: 28, 3: 31 };
  const MNAME = { 1: 'JAN', 2: 'FEB', 3: 'MAR', 4: 'APR', 5: 'MEI', 6: 'JUN', 7: 'JUL', 8: 'AGU', 9: 'SEP', 10: 'OKT', 11: 'NOV', 12: 'DES' };
  const parseMD = (s) => { const m = String(s || '').match(/(\d{1,2})\/(\d{1,2})/); return m ? { m: +m[1], d: Math.min(+m[2], MDAYS[+m[1]] || 31) } : null; };
  const ord = (md) => { let n = 0; for (const mm of MONTH_ORDER) { if (mm === md.m) return n + md.d - 1; n += MDAYS[mm]; } return -1; };
  const keyOf = (md) => md.m + '/' + md.d;
  const isPlannerActive = () => document.body.dataset.stage === 'run_planner';
  let SEL_DAY = null;
  let safeLock = store.get('coh.safelock', '0') === '1';

  function collectEvents() {
    const ev = [];
    let profiles = {}, lore = {}, conf = {};
    try { profiles = DB.confidant_profiles || {}; } catch (_) {}
    try { lore = CONFIDANT_LORE || {}; } catch (_) {}
    try { conf = (CURRENT_SAVE && CURRENT_SAVE.confidants) || {}; } catch (_) {}
    Object.keys(profiles).forEach((arc) => {
      const p = profiles[arc] || {};
      const l = lore[arc] || {};
      const rank = (conf[arc] && conf[arc].rank) || 0;
      const meet = parseMD(p.unlock_date);
      if (meet) ev.push({ id: 'm:' + arc, kind: 'meet', md: meet, arc, name: p.name || arc, sub: p.unlock || '', met: rank > 0 });
      const dl = parseMD(typeof l.deadline === 'string' ? l.deadline : '');
      if (dl) ev.push({ id: 'd:' + arc, kind: 'dl', md: dl, arc, name: p.name || arc, sub: String(l.deadline || ''), met: false });
      let req = l.stat_req;
      if (req && typeof req === 'object') req = Object.keys(req).map((k) => k + ' ' + req[k]).join(', ');
      if (meet && req) ev[ev.length - (dl ? 2 : 1)].req = String(req);
    });
    ev.forEach((e) => { e.o = ord(e.md); });
    return ev.filter((e) => e.o >= 0).sort((a, b) => a.o - b.o);
  }

  function buildPlannerShell() {
    if ($('#stage-run_planner')) return;
    const main = $('.p5-main-stage'), deck = $('.p5-save-deck');
    if (!main) return;
    const sec = document.createElement('section');
    sec.id = 'stage-run_planner';
    sec.className = 'p5-stage-view';
    sec.innerHTML =
      '<div class="stage-headline"><h2>★ RUN PLANNER</h2><p>Peta 365 hari: kapan confidant bisa ditemui, deadline, dan checklist run kamu.</p></div>' +
      '<div class="pl-lock"><p><b>LOCK AMAN (main untuk cerita)</b>Mengunci tombol rank di tab Confidants supaya hangout dan cutscene tidak ke-skip.</p>' +
      '<label class="switch"><input type="checkbox" id="plLock"><span>LOCK</span></label></div>' +
      '<div id="plBody"></div>';
    main.insertBefore(sec, deck || null);

    const list = $('#mainNav'), more = $('.nav-more-btn');
    if (list) {
      const b = document.createElement('button');
      b.className = 'p5-nav-item sec';
      b.setAttribute('onclick', "switchStage('run_planner', this)");
      b.innerHTML = '<svg class="nav-ico"><use href="#i-cal"/></svg><span class="nav-lbl" data-short="PLAN">RUN PLANNER</span>';
      list.insertBefore(b, more || null);
    }
    const grid = $('#moreSheet .sheet-grid');
    if (grid) {
      const s = document.createElement('button');
      s.className = 'sheet-item';
      s.style.setProperty('--tc', '#5cc8ff');
      s.setAttribute('onclick', "switchStage('run_planner'); closeMoreSheet()");
      s.innerHTML = '<svg><use href="#i-cal"/></svg><span>RUN PLANNER<small>Kalender &amp; checklist</small></span>';
      grid.insertBefore(s, grid.firstChild);
    }
    const lock = $('#plLock', sec);
    lock.checked = safeLock;
    lock.addEventListener('change', () => setSafeLock(lock.checked));
  }

  function setSafeLock(on) {
    safeLock = !!on;
    store.set('coh.safelock', on ? '1' : '0');
    document.body.classList.toggle('safe-lock', safeLock);
    const l = $('#plLock'); if (l) l.checked = safeLock;
    toast(safeLock ? '🔒 Lock aman aktif' : 'Lock aman dimatikan');
  }

  // capture phase: blok tombol rank di tab Confidants saat lock aktif (onclick inline ikut terblok)
  document.addEventListener('click', (e) => {
    if (!safeLock) return;
    const t = e.target.closest && e.target.closest('#stage-confidants .rank-stepper-btn, #stage-confidants .star-node, #stage-confidants .stage-actions button, #stage-confidants .stage-actions input');
    if (!t) return;
    e.stopPropagation(); e.preventDefault();
    toast('🔒 Lock aman aktif — matikan di Run Planner untuk edit rank');
  }, true);

  function renderPlanner() {
    const body = $('#plBody');
    if (!body) return;
    const today = readDay();
    const todayO = today ? ord(today) : -1;
    const ev = collectEvents();
    const byDay = {};
    ev.forEach((e) => { (byDay[keyOf(e.md)] = byDay[keyOf(e.md)] || []).push(e); });
    const done = (id) => store.get('coh.plan.' + id, '0') === '1';

    // ringkasan
    const next = ev.find((e) => e.o >= todayO && !done(e.id) && !e.met);
    const nextTxt = next ? (MNAME[next.md.m] + ' ' + next.md.d + ' · ' + next.name) : '—';
    let html = '<div class="pl-head">' +
      '<div class="pl-stat"><small>HARI INI</small><b>' + (today ? today.m + '/' + today.d : '—') + '</b></div>' +
      '<div class="pl-stat"><small>HARI KE</small><b>' + (todayO >= 0 ? (todayO + 1) + ' / 365' : '—') + '</b></div>' +
      '<div class="pl-stat"><small>BERIKUTNYA</small><b style="font-size:20px">' + esc(nextTxt) + '</b></div>' +
      '<div class="pl-bar"><i style="width:' + (todayO >= 0 ? ((todayO + 1) / 365 * 100).toFixed(1) : 0) + '%"></i></div></div>';

    // kalender 12 bulan (weekday akurat: Apr 2016 – Mar 2017)
    html += '<div class="pl-months">';
    MONTH_ORDER.forEach((mm) => {
      const year = mm >= 4 ? 2016 : 2017;
      const first = new Date(year, mm - 1, 1).getDay(); // 0 = Minggu
      html += '<div class="pl-month"><h4>' + MNAME[mm] + '<small>' + year + '</small></h4><div class="pl-days">';
      ['M', 'S', 'S', 'R', 'K', 'J', 'S'].forEach((c) => { html += '<div class="pl-dow">' + c + '</div>'; });
      for (let i = 0; i < first; i++) html += '<div></div>';
      for (let d = 1; d <= MDAYS[mm]; d++) {
        const k = mm + '/' + d, es = byDay[k] || [];
        const o = ord({ m: mm, d });
        const cls = ['pl-day'];
        if (todayO >= 0 && o < todayO) cls.push('past');
        if (o === todayO) cls.push('today');
        if (es.length) cls.push('has');
        if (es.some((e) => e.kind === 'meet')) cls.push('meet');
        if (es.some((e) => e.kind === 'dl')) cls.push('dl');
        if (SEL_DAY === k) cls.push('sel');
        html += '<div class="' + cls.join(' ') + '" data-day="' + k + '">' + d + '</div>';
      }
      html += '</div></div>';
    });
    html += '</div><div class="pl-detail" id="plDetail"></div>';

    // checklist: 30 hari ke depan + sisanya
    const row = (e) => {
      const d = done(e.id) || e.met;
      return '<label class="pl-item ' + e.kind + (d ? ' done' : '') + '"><input type="checkbox" data-pid="' + esc(e.id) + '"' + (d ? ' checked' : '') + (e.met ? ' disabled' : '') + '>' +
        '<span class="pl-when">' + e.md.m + '/' + e.md.d + '</span>' +
        '<span class="pl-txt">' + esc(e.name) + (e.sub ? '<small>' + esc(e.sub) + '</small>' : '') + (e.req ? '<small>Butuh: ' + esc(e.req) + '</small>' : '') + '</span>' +
        (e.met ? '<span class="pl-tag met">SUDAH KENAL</span>' : '<span class="pl-tag">' + (e.kind === 'dl' ? 'DEADLINE' : 'BISA DITEMUI') + '</span>') + '</label>';
    };
    const upcoming = ev.filter((e) => e.o >= todayO && e.o <= todayO + 30);
    const later = ev.filter((e) => e.o > todayO + 30);
    const past = ev.filter((e) => todayO >= 0 && e.o < todayO && !e.met && e.kind === 'meet');
    html += '<div class="pl-list">';
    if (upcoming.length) html += '<div class="pl-sec">30 HARI KE DEPAN</div>' + upcoming.map(row).join('');
    if (later.length) html += '<div class="pl-sec">NANTI</div>' + later.map(row).join('');
    if (past.length) html += '<div class="pl-sec">SUDAH LEWAT, BELUM KENAL</div>' + past.map(row).join('');
    if (!ev.length) html += '<div class="pl-detail" style="display:block">Data confidant belum termuat. Buka save dulu.</div>';
    html += '</div>';
    body.innerHTML = html;
    body._ev = byDay;
    if (SEL_DAY) showDay(SEL_DAY);
  }

  function showDay(k) {
    const body = $('#plBody'), box = $('#plDetail');
    if (!body || !box) return;
    const es = (body._ev || {})[k] || [];
    box.innerHTML = es.length
      ? '<b>' + esc(k) + '</b><br>' + es.map((e) => (e.kind === 'dl' ? '⚠ DEADLINE · ' : '★ BISA DITEMUI · ') + esc(e.name) + (e.sub ? ' — ' + esc(e.sub) : '')).join('<br>')
      : '';
  }

  document.addEventListener('click', (e) => {
    safe(() => {
      const d = e.target.closest && e.target.closest('.pl-day.has');
      if (d) { SEL_DAY = d.dataset.day; $$('.pl-day.sel').forEach((x) => x.classList.remove('sel')); d.classList.add('sel'); showDay(SEL_DAY); }
    });
  });
  document.addEventListener('change', (e) => {
    safe(() => {
      const c = e.target;
      if (c && c.matches && c.matches('.pl-item input[data-pid]')) {
        store.set('coh.plan.' + c.dataset.pid, c.checked ? '1' : '0');
        const it = c.closest('.pl-item'); if (it) it.classList.toggle('done', c.checked);
      }
    });
  });

  /* ---------- 7. BOOT ---------- */
  function boot() {
    safe(buildDecor);
    safe(addFxButton);
    safe(applyFx);
    safe(buildPlannerShell);
    safe(buildScene);
    safe(buildCard);
    safe(installWipe);
    safe(initTilt);
    safe(watchDay);
    safe(applyMonth);
    document.body.classList.toggle('safe-lock', safeLock);
    // kartu: sinkron saat select berubah + polling ringan hanya saat tab Velvet Room terbuka
    document.addEventListener('change', () => safe(syncCard));
    setInterval(() => { if (!document.hidden && document.body.dataset.stage === 'velvet_room') safe(syncCard); }, 600);
    safe(syncCard);
    window.vrSetFx = (m) => { fx = m === 'lite' ? 'lite' : 'full'; store.set('coh.fx', fx); applyFx(); };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
