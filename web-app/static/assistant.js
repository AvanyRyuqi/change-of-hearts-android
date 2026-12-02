/* =========================================================================
   assistant.js — Asisten Claude di dalam app (opsional, perlu API key + internet).
   Alur: ketik kebutuhan -> Claude balas JSON (nama persona/trait/8 skill)
         -> dicocokkan ke database app (DB.personas / DB.skills / DB.traits)
         -> preview -> "Terapkan" memakai injectGodBuild() yang sudah ada.
   Yang dikirim ke API: HANYA teks permintaan kamu. Isi save tidak pernah dikirim.
   API key disimpan di localStorage perangkat ini.
   ========================================================================= */
(function () {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const safe = (fn) => { try { return fn(); } catch (err) { console.warn('[assistant]', err); } };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
    del(k) { try { localStorage.removeItem(k); } catch (_) {} },
  };
  const MODELS = [['claude-haiku-5-5', 'Haiku 5.5 · cepat, murah'], ['claude-sonnet-5-5', 'Sonnet 5.5 · lebih teliti']];
  const SYSTEM =
    'Kamu penyusun build Persona untuk Persona 5 Royal (PC). Balas HANYA satu objek JSON, tanpa teks lain, tanpa markdown:\n' +
    '{"persona":"<nama persona resmi bahasa Inggris>","trait":"<nama trait resmi atau kosong>","skills":["<tepat 8 nama skill resmi>"],"reason":"<1-2 kalimat alasan>"}\n' +
    'Aturan: pakai nama skill dan trait resmi P5R bahasa Inggris. Persona harus bisa dipakai Joker (Wild Card). ' +
    'Skill harus bisa dipelajari persona itu atau lewat skill card. Hormati batasan user (mis. tanpa lemah api). ' +
    'Kalau permintaan tidak masuk akal, tetap balas JSON dengan build terdekat dan jelaskan di reason.';

  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  function find(list, name) {
    const n = norm(name);
    if (!n || !list) return null;
    return list.find((x) => norm(x.name) === n)
      || list.find((x) => { const m = norm(x.name); return m.startsWith(n) || n.startsWith(m); })
      || null;
  }

  function css() {
    if ($('#aiCss')) return;
    const st = document.createElement('style');
    st.id = 'aiCss';
    st.textContent =
      '.ai-fab{position:fixed;right:12px;bottom:calc(var(--deck-h,58px) + var(--safe-b,0px) + 14px);z-index:580;min-height:44px;padding:8px 16px;background:#0a1a5c;color:#fff;border:2px solid #000;box-shadow:3px 3px 0 #000,inset 0 0 0 1px #e0be6a;font-family:var(--font-p5);font-size:18px;letter-spacing:1.5px;cursor:pointer;transform:skew(-9deg)}' +
      '.ai-fab>span{display:inline-block;transform:skew(9deg)}' +
      '@media (max-width:900px){.ai-fab{bottom:calc(var(--nav-h,62px) + var(--deck-h,58px) + var(--safe-b,0px) + 12px)}}' +
      '.ai-back{position:fixed;inset:0;z-index:9800;background:rgba(0,0,0,.7);display:none;align-items:flex-end;justify-content:center}' +
      '.ai-back.open{display:flex}' +
      '.ai-panel{width:min(100%,560px);max-height:88vh;overflow-y:auto;background:#0c0c14;border:3px solid #e0be6a;border-bottom:0;padding:14px 14px calc(18px + var(--safe-b,0px));box-shadow:0 -14px 40px #000}' +
      '@media (min-width:901px){.ai-back{align-items:center}.ai-panel{border-bottom:3px solid #e0be6a}}' +
      '.ai-h{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-family:var(--font-p5);font-size:24px;letter-spacing:2px;color:#e0be6a}' +
      '.ai-note{font-size:11px;line-height:1.5;color:var(--p5-muted);margin-bottom:10px}' +
      '.ai-row{display:flex;gap:8px;margin-bottom:10px}.ai-row>*{flex:1;min-width:0}' +
      '.ai-ta{width:100%;min-height:84px;resize:vertical;background:#0D0D15;color:#fff;border:2px solid #2C2C40;border-left:4px solid #e0be6a;padding:10px;font:700 16px var(--font-body);-webkit-user-select:text;user-select:text}' +
      '.ai-out{margin-top:12px;padding:12px;background:rgba(0,0,0,.5);border:1px solid var(--line-strong);border-left:4px solid #e0be6a;font-size:12px;line-height:1.55}' +
      '.ai-out h4{font-family:var(--font-p5);font-weight:400;font-size:20px;letter-spacing:1.4px;margin-bottom:4px}' +
      '.ai-sk{list-style:none;display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:8px 0}' +
      '.ai-sk li{padding:4px 8px;background:#12121c;border-left:3px solid var(--acc-lime);font-weight:800;font-size:11px}' +
      '.ai-sk li.bad{border-left-color:#ff4b4b;color:#ff8a8a;text-decoration:line-through}' +
      '.ai-err{color:#ff8a8a;font-weight:800}' +
      '.ai-btns{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}';
    document.head.appendChild(st);
  }

  function build() {
    if ($('.ai-fab')) return;
    css();
    const fab = document.createElement('button');
    fab.type = 'button'; fab.className = 'ai-fab'; fab.setAttribute('aria-label', 'Asisten Claude');
    fab.innerHTML = '<span>✦ ASISTEN</span>';
    const back = document.createElement('div');
    back.className = 'ai-back';
    back.innerHTML =
      '<div class="ai-panel" role="dialog" aria-label="Asisten Claude">' +
        '<div class="ai-h"><span>✦ ASISTEN CLAUDE</span><button type="button" class="icon-btn" id="aiClose" aria-label="Tutup"><svg><use href="#i-x"/></svg></button></div>' +
        '<p class="ai-note">Ketik build yang kamu mau. Claude menyusun persona, trait, dan 8 skill, lalu dicocokkan ke database app ini. Yang dikirim ke internet hanya teks permintaanmu. Isi save tidak dikirim.</p>' +
        '<div class="field" style="margin-bottom:10px"><label class="field-label" for="aiKey">API key Anthropic</label>' +
          '<div class="ai-row" style="margin:0"><input id="aiKey" type="password" class="p5-input" placeholder="sk-ant-..." autocomplete="off">' +
          '<button type="button" class="p5-btn-action secondary sm" id="aiKeyClear" style="flex:0 0 auto"><span>HAPUS</span></button></div>' +
          '<span class="hint">Disimpan di perangkat ini saja. Pakai key khusus dengan batas biaya.</span></div>' +
        '<div class="field" style="margin-bottom:10px"><label class="field-label" for="aiModel">Model</label><select id="aiModel" class="p5-select"></select></div>' +
        '<div class="field"><label class="field-label" for="aiPrompt">Permintaan</label>' +
          '<textarea id="aiPrompt" class="ai-ta" placeholder="Contoh: Persona fisik crit tanpa lemah api"></textarea></div>' +
        '<div class="ai-btns"><button type="button" class="p5-btn-action gold" id="aiGo"><span>SUSUN BUILD</span></button></div>' +
        '<div id="aiOut"></div>' +
      '</div>';
    document.body.appendChild(fab);
    document.body.appendChild(back);

    const sel = $('#aiModel');
    MODELS.forEach(([v, l]) => { const o = document.createElement('option'); o.value = v; o.textContent = l; sel.appendChild(o); });
    sel.value = store.get('coh.ai.model', MODELS[0][0]);
    sel.addEventListener('change', () => store.set('coh.ai.model', sel.value));
    const key = $('#aiKey');
    key.value = store.get('coh.ai.key', '');
    key.addEventListener('change', () => store.set('coh.ai.key', key.value.trim()));
    $('#aiKeyClear').addEventListener('click', () => { store.del('coh.ai.key'); key.value = ''; });

    const open = (on) => back.classList.toggle('open', on);
    fab.addEventListener('click', () => open(true));
    $('#aiClose').addEventListener('click', () => open(false));
    back.addEventListener('click', (e) => { if (e.target === back) open(false); });
    $('#aiGo').addEventListener('click', run);
  }

  let busy = false;
  async function run() {
    if (busy) return;
    const out = $('#aiOut');
    const prompt = ($('#aiPrompt').value || '').trim();
    const key = ($('#aiKey').value || '').trim();
    if (!key) { out.innerHTML = '<div class="ai-out ai-err">Isi API key dulu.</div>'; return; }
    if (!prompt) { out.innerHTML = '<div class="ai-out ai-err">Tulis permintaan dulu.</div>'; return; }
    store.set('coh.ai.key', key);
    busy = true;
    out.innerHTML = '<div class="ai-out">Menyusun build…</div>';
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({ model: $('#aiModel').value, max_tokens: 600, system: SYSTEM, messages: [{ role: 'user', content: prompt }] }),
      });
      if (!res.ok) {
        const t = await res.text();
        throw new Error(res.status === 401 ? 'API key ditolak (401).' : 'Gagal (' + res.status + '): ' + t.slice(0, 160));
      }
      const data = await res.json();
      const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').replace(/```json|```/g, '').trim();
      const j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
      render(j);
    } catch (err) {
      out.innerHTML = '<div class="ai-out ai-err">' + esc(err && err.message ? err.message : err) + '</div>';
    } finally { busy = false; }
  }

  function render(j) {
    const out = $('#aiOut');
    let db = {};
    try { db = DB; } catch (_) {}
    const per = find(db.personas, j.persona);
    const tr = j.trait ? find(db.traits, j.trait) : null;
    const names = Array.isArray(j.skills) ? j.skills.slice(0, 8) : [];
    const sk = names.map((n) => ({ n, hit: find(db.skills, n) }));
    const ok = per && sk.filter((s) => s.hit).length > 0;
    out.innerHTML =
      '<div class="ai-out"><h4>' + esc(per ? per.name : (j.persona || '?')) + (per ? '' : ' <span class="ai-err">(tidak ada di database)</span>') + '</h4>' +
      '<div>Trait: <b>' + esc(tr ? tr.name : (j.trait || '—')) + '</b>' + (j.trait && !tr ? ' <span class="ai-err">(tidak ketemu)</span>' : '') + '</div>' +
      '<ul class="ai-sk">' + sk.map((s) => '<li class="' + (s.hit ? '' : 'bad') + '">' + esc(s.hit ? s.hit.name : s.n) + '</li>').join('') + '</ul>' +
      '<div class="hint">' + esc(j.reason || '') + '</div>' +
      '<div class="hint" style="margin-top:6px">Skill yang dicoret tidak ada di database dan dilewati. Menerapkan = pakai jalur “God Build”: Level 99, stat 99, masuk stock Joker. Baru ditulis ke save saat kamu tekan SAVE.</div>' +
      '<div class="ai-btns"><button type="button" class="p5-btn-action lime" id="aiApply"' + (ok ? '' : ' disabled') + '><span>TERAPKAN</span></button></div></div>';
    const btn = $('#aiApply');
    if (btn && ok) btn.addEventListener('click', () => apply(per, tr, sk));
  }

  function apply(per, tr, sk) {
    safe(() => {
      if (typeof CURRENT_SAVE === 'undefined' || !CURRENT_SAVE) { alert('Buka file save dulu.'); return; }
      const ids = sk.map((s) => (s.hit ? s.hit.id : 0));
      while (ids.length < 8) ids.push(0);
      GOD_BUILDS.ai_custom = { persona_id: per.id, level: 99, trait_id: tr ? tr.id : 0, skills: ids };
      injectGodBuild('ai_custom');
      const back = $('.ai-back'); if (back) back.classList.remove('open');
      if (window.p5Toast) window.p5Toast('✔ Build dari asisten diterapkan. Cek lalu SAVE.');
    });
  }

  function boot() { safe(build); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
