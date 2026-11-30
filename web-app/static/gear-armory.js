/* =========================================================================
   gear-armory.js — GEAR per anggota party (Velvet Room)

   Apa yang dilakukan:
   - Tab "GEAR" di Velvet Room. Pilih anggota party -> lihat senjata, gun,
     armor, outfit, accessory milik / yang bisa dipakai anggota itu.
   - Ketuk item = punya / tidak punya. Semua lewat jalur staging inventory
     yang sudah ada (INVENTORY_ITEM_COUNTS + _markDirty), jadi SAVE, DISCARD,
     backup, dan CRC tetap sama. Tidak ada offset baru yang ditulis.
   - Tiap bagian punya search sendiri (ketuk judul bagian).

   Yang SENGAJA tidak dilakukan:
   - Slot "dipakai/equipped" per anggota. Offsetnya belum diverifikasi di
     repo (lihat docs/EQUIPMENT.md). Menulis tebakan ke save = risiko korup.
     Gunakan scripts/equip_probe.py untuk mencarinya dulu.
   - Outfit tetap read-only (keputusan D008).
   ========================================================================= */
(function () {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const OWNER_RE = /\s*\((Joker|Ryuji|Morgana|Ann|Yusuke|Makoto|Haru|Futaba|Akechi|Kasumi|All)\)\s*$/;

  // writable=false -> hanya tampil (Outfit dibekukan, D008)
  const SECTIONS = [
    { cat: 'Melee',     title: 'MELEE WEAPON', byOwner: true,  writable: true,  glyph: 'BLD' },
    { cat: 'Ranged',    title: 'GUN',          byOwner: true,  writable: true,  glyph: 'GUN' },
    { cat: 'Protector', title: 'ARMOR',        byOwner: true,  writable: true,  glyph: 'ARM' },
    { cat: 'Outfit',    title: 'OUTFIT',       byOwner: true,  writable: false, glyph: 'CLO' },
    { cat: 'Accessory', title: 'ACCESSORY',    byOwner: false, writable: true,  glyph: 'ACC' },
  ];
  const state = {};
  SECTIONS.forEach((s) => { state[s.cat] = { q: '', all: false, limit: 40 }; });

  /* ---------- akses state app.js (let/const global, dibaca lewat typeof) ---------- */
  const A = {
    save:   () => (typeof CURRENT_SAVE !== 'undefined' ? CURRENT_SAVE : null),
    idx:    () => (typeof ACTIVE_MEMBER_INDEX !== 'undefined' ? ACTIVE_MEMBER_INDEX : 0),
    db:     () => (typeof DB !== 'undefined' && DB ? DB : {}),
    owners: () => (typeof ITEM_OWNER_BY_ID !== 'undefined' ? ITEM_OWNER_BY_ID : null),
    counts: () => (typeof INVENTORY_ITEM_COUNTS !== 'undefined' ? INVENTORY_ITEM_COUNTS : null),
  };
  function member() {
    const save = A.save();
    const idx = A.idx() || 0;
    return save && save.party && save.party[idx] ? save.party[idx] : null;
  }
  function ownerOf(id) {
    const m = A.owners();
    return m ? (m.get(String(id)) || null) : null;
  }
  function qtyOf(id) {
    const c = A.counts() || {};
    return Number(c[id] || 0);
  }
  function itemsFor(sec, who) {
    const db = A.db();
    return (db.items || []).filter((it) => {
      if (it.category !== sec.cat) return false;
      if (!sec.byOwner) return true;
      const o = ownerOf(it.id);
      return o === who || o === 'All';   // tanpa data pemilik -> disembunyikan, bukan ditebak
    });
  }

  /* ---------- CSS ---------- */
  function injectCss() {
    if ($('#gearCss')) return;
    const st = document.createElement('style');
    st.id = 'gearCss';
    st.textContent = `
    #gearPanel .gear-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}
    #gearPanel .gear-who{font-family:var(--font-p5);font-size:22px;letter-spacing:1.6px}
    #gearPanel .gear-lock{display:flex;gap:10px;align-items:flex-start;margin-bottom:12px;padding:10px 12px;background:rgba(255,159,28,.12);border:1px solid #FF9F1C;border-left:5px solid #FF9F1C;font-size:12px;line-height:1.5;color:#FFC36B}
    #gearPanel .gear-lock b{color:#fff}
    #gearPanel .gear-lock code{white-space:normal;word-break:break-all}
    #gearPanel .gear-sec{margin-bottom:14px;padding:12px;background:rgba(0,0,0,.3);border:1px solid var(--line);border-left:3px solid var(--stage-accent)}
    #gearPanel .gear-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px}
    #gearPanel .gear-list{display:flex;flex-direction:column;gap:6px}
    #gearPanel .gear-row{display:flex;align-items:center;gap:10px;min-height:46px;padding:6px 10px;background:#12121B;border:2px solid #000;border-left:5px solid #333;cursor:pointer;transition:background .12s,border-color .12s}
    #gearPanel .gear-row:hover{background:#1E1E2C}
    #gearPanel .gear-row.own{border-left-color:var(--acc-lime);background:rgba(203,227,55,.08)}
    #gearPanel .gear-row.ro{cursor:default;opacity:.85}
    #gearPanel .gear-glyph{flex:none;min-width:38px;text-align:center;font-family:var(--font-p5);font-size:12px;letter-spacing:1px;padding:2px 4px;background:#000;color:#9696AC}
    #gearPanel .gear-row.own .gear-glyph{background:var(--acc-lime);color:#000}
    #gearPanel .gear-name{flex:1;min-width:0;font-weight:800;font-size:13px;overflow-wrap:anywhere}
    #gearPanel .gear-tag{flex:none;font-size:9px;font-weight:900;letter-spacing:1px;padding:2px 6px;background:#000;color:#9696AC}
    #gearPanel .gear-row.own .gear-tag{color:var(--acc-lime)}
    #gearPanel .gear-step{display:flex;align-items:center;gap:4px;flex:none}
    #gearPanel .gear-step button{width:34px;height:34px;background:var(--p5-crimson);color:#fff;border:2px solid #000;font-weight:900;cursor:pointer}
    #gearPanel .gear-step span{min-width:28px;text-align:center;font-family:var(--font-p5);font-size:18px}
    #gearPanel .gear-empty{padding:14px;text-align:center;font-size:12px;color:var(--p5-muted)}
    @media (max-width:900px){#gearPanel .gear-row{min-height:50px}}
    `;
    document.head.appendChild(st);
  }

  /* ---------- DOM: tab + panel ---------- */
  function ensureShell() {
    if ($('#gearPanel')) return true;
    const bar = $('.seg-bar[data-seg-group="velvet"]');
    const skills = $('.seg-panel[data-seg-panel="skills"]');
    if (!bar || !skills) return false;
    const btn = document.createElement('button');
    btn.className = 'seg-btn';
    btn.dataset.seg = 'gear';
    btn.textContent = 'GEAR';
    bar.appendChild(btn);
    const panel = document.createElement('div');
    panel.className = 'seg-panel';
    panel.id = 'gearPanel';
    panel.dataset.segGroup = 'velvet';
    panel.dataset.segPanel = 'gear';
    skills.after(panel);
    panel.addEventListener('click', onClick);
    panel.addEventListener('input', onInput);
    return true;
  }

  /* ---------- render ---------- */
  function rowHtml(it, sec) {
    const name = esc(it.name.replace(OWNER_RE, ''));
    const q = qtyOf(it.id);
    const own = q > 0;
    if (!sec.writable) {
      return `<div class="gear-row ro ${own ? 'own' : ''}"><span class="gear-glyph">${sec.glyph}</span><span class="gear-name">${name}</span><span class="gear-tag">${own ? 'OWNED' : '—'} · READ-ONLY</span></div>`;
    }
    if (sec.cat === 'Accessory') {
      return `<div class="gear-row ${own ? 'own' : ''}" data-id="${it.id}"><span class="gear-glyph">${sec.glyph}</span><span class="gear-name">${name}</span>
        <span class="gear-step"><button data-act="dec" aria-label="Less">−</button><span>${q}</span><button data-act="inc" aria-label="More">+</button></span></div>`;
    }
    return `<div class="gear-row ${own ? 'own' : ''}" data-id="${it.id}" data-act="toggle"><span class="gear-glyph">${sec.glyph}</span><span class="gear-name">${name}</span><span class="gear-tag">${own ? 'OWNED' : 'TAP TO OWN'}</span></div>`;
  }

  function listHtml(sec, who) {
    const st = state[sec.cat];
    let items = itemsFor(sec, who);
    const total = items.length;
    const owned = items.filter((it) => qtyOf(it.id) > 0).length;
    const q = st.q.trim().toLowerCase();
    if (q) items = items.filter((it) => it.name.toLowerCase().includes(q));
    else if (!st.all) items = items.filter((it) => qtyOf(it.id) > 0);
    items.sort((a, b) => (qtyOf(b.id) > 0) - (qtyOf(a.id) > 0));
    const shown = items.slice(0, st.limit);
    let html = shown.map((it) => rowHtml(it, sec)).join('');
    if (!shown.length) {
      html = `<div class="gear-empty">${total ? (q ? 'No match.' : 'Nothing owned yet — tap ALL to browse.') : 'No data for this member.'}</div>`;
    }
    if (items.length > shown.length) {
      html += `<button class="p5-btn-action secondary sm" data-act="more" style="align-self:center"><span>SHOW MORE (${items.length - shown.length})</span></button>`;
    }
    return { html, total, owned };
  }

  function sectionShell(sec) {
    const st = state[sec.cat];
    return `
    <div class="gear-sec" data-cat="${sec.cat}">
      <div class="sx${st.q ? ' open has-value' : ''}" data-sx>
        <button type="button" class="sx-head" data-sx-toggle aria-expanded="${st.q ? 'true' : 'false'}">
          <span class="sx-title">${sec.title}</span>
          <span class="sx-count" data-count></span>
          <span class="sx-hint">TAP TO SEARCH</span>
          <span class="sx-ico"><svg><use href="#i-search"/></svg></span>
        </button>
        <div class="sx-search"><div class="sx-search-inner">
          <input type="search" class="p5-input gear-q" placeholder="Search ${sec.title.toLowerCase()}…" autocomplete="off" value="${esc(st.q)}">
          <button type="button" class="icon-btn" data-sx-close aria-label="Close search"><svg><use href="#i-x"/></svg></button>
        </div></div>
      </div>
      <div class="gear-bar">
        <button class="filter-pill ${st.all ? '' : 'active'}" data-act="view-owned"><span>OWNED</span></button>
        <button class="filter-pill ${st.all ? 'active' : ''}" data-act="view-all"><span>ALL</span></button>
        <span class="spacer"></span>
        ${sec.writable ? `<button class="p5-btn-action sm" data-act="own-all"><span>OWN ALL</span></button>
        <button class="p5-btn-action secondary sm" data-act="clear"><span>CLEAR</span></button>` : `<span class="gear-tag">FROZEN · D008</span>`}
      </div>
      <div class="gear-list" data-list></div>
    </div>`;
  }

  function refreshList(cat) {
    const sec = SECTIONS.find((s) => s.cat === cat);
    const m = member();
    const root = $(`#gearPanel .gear-sec[data-cat="${cat}"]`);
    if (!sec || !m || !root) return;
    const { html, total, owned } = listHtml(sec, m.name);
    $('[data-list]', root).innerHTML = html;
    const c = $('[data-count]', root);
    if (c) c.textContent = `${owned}/${total}`;
    const st = state[cat];
    root.querySelectorAll('[data-act="view-owned"]').forEach((b) => b.classList.toggle('active', !st.all));
    root.querySelectorAll('[data-act="view-all"]').forEach((b) => b.classList.toggle('active', st.all));
  }

  function render() {
    if (!ensureShell()) return;
    injectCss();
    const panel = $('#gearPanel');
    const m = member();
    const db = A.db();
    if (!m || !(db.items || []).length) {
      panel.innerHTML = '<div class="gear-empty">Load a save to manage gear.</div>';
      panel.dataset.sig = '';
      return;
    }
    panel.innerHTML = `
      <div class="gear-top"><span class="gear-who">GEAR · ${esc(m.name.toUpperCase())}</span><span class="hint">Slot ${m.slot}</span></div>
      <div class="gear-lock"><span>🔒</span><span><b>Equipped slot is locked.</b> Here you set what ${esc(m.name)} <b>owns</b>. Choosing which item is <i>worn</i> needs its save offset to be verified first —
        run <code>python scripts/equip_probe.py before.DAT after.DAT</code> (see <code>docs/EQUIPMENT.md</code>).</span></div>
      ${SECTIONS.map(sectionShell).join('')}
      <p class="hint">Guns outside the verified list are skipped by the server on save. Protector &amp; accessory counts are stored as stacks.</p>`;
    SECTIONS.forEach((s) => refreshList(s.cat));
  }

  /* ---------- aksi ---------- */
  function setCount(id, n) {
    const counts = A.counts();
    if (!counts) return;
    counts[id] = n;
    try { _markDirty(id); } catch (_) { /* helper app.js */ }
  }
  function afterChange(cat) {
    try { renderUnifiedItemList(); } catch (_) {}
    refreshList(cat);
  }

  function onClick(e) {
    const secEl = e.target.closest('.gear-sec');
    if (!secEl) return;
    const cat = secEl.dataset.cat;
    const sec = SECTIONS.find((s) => s.cat === cat);
    const st = state[cat];
    const row = e.target.closest('.gear-row');
    const actEl = e.target.closest('[data-act]');
    const act = actEl ? actEl.dataset.act : null;
    const m = member();
    if (!sec || !m) return;

    if (row && row.dataset.id && sec.writable) {
      const id = Number(row.dataset.id);
      if (act === 'inc') { setCount(id, Math.min(99, qtyOf(id) + 1)); afterChange(cat); return; }
      if (act === 'dec') { setCount(id, Math.max(0, qtyOf(id) - 1)); afterChange(cat); return; }
      if (act === 'toggle') { setCount(id, qtyOf(id) > 0 ? 0 : 1); afterChange(cat); return; }
    }
    if (act === 'view-owned') { st.all = false; refreshList(cat); return; }
    if (act === 'view-all') { st.all = true; st.limit = 40; refreshList(cat); return; }
    if (act === 'more') { st.limit += 40; refreshList(cat); return; }
    if ((act === 'own-all' || act === 'clear') && sec.writable) {
      const items = itemsFor(sec, m.name);
      const msg = act === 'own-all'
        ? `Own ALL ${items.length} ${sec.title.toLowerCase()} items for ${m.name}? (staged, not saved until SAVE)`
        : `Remove ALL ${sec.title.toLowerCase()} items ${m.name} can use? (staged, not saved until SAVE)`;
      if (!confirm(msg)) return;
      items.forEach((it) => {
        const cur = qtyOf(it.id);
        if (act === 'own-all' && cur === 0) setCount(it.id, 1);
        if (act === 'clear' && cur > 0) setCount(it.id, 0);
      });
      afterChange(cat);
    }
  }

  function onInput(e) {
    if (!e.target.classList.contains('gear-q')) return;
    const cat = e.target.closest('.gear-sec').dataset.cat;
    state[cat].q = e.target.value;
    state[cat].limit = 40;
    refreshList(cat);
  }

  /* ---------- sinkron dengan app.js ---------- */
  let lastSig = '';
  function sig() {
    const m = member();
    const db = A.db();
    return [m ? m.slot : 'x', (db.items || []).length, m ? 1 : 0].join('|');
  }
  function tick() {
    if (!ensureShell()) return;
    const s = sig();
    if (s !== lastSig) { lastSig = s; render(); }
  }
  function wrap(name) {
    const f = window[name];
    if (typeof f !== 'function') return;
    window[name] = function () {
      const r = f.apply(this, arguments);
      try { lastSig = ''; tick(); } catch (_) {}
      return r;
    };
  }
  // re-render saat inventory dibatalkan / dimuat ulang
  function boot() {
    try { wrap('renderActiveMember'); wrap('discardStagedChanges'); } catch (_) {}
    setInterval(tick, 700);
    tick();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
