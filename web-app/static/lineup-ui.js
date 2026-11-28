/* Party Configuration card: the 4-member battle Line-Up (Joker + 3 others).
   Loaded by android_entry.py as a separate script, so app.js and index.html stay untouched.
   Data lives in CURRENT_SAVE.lineup and is posted back with the rest of the save;
   android_entry.py writes it via core/lineup.py (main copy + mirror). */
(function () {
  "use strict";
  if (window.__cohLineupUi) return;
  window.__cohLineupUi = true;

  function save() {
    try { return CURRENT_SAVE; } catch (e) { return null; }
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function ensureCard() {
    let box = document.getElementById("lineupSlots");
    if (box) return box;
    const stage = document.getElementById("stage-velvet_room");
    if (!stage) return null;
    const card = document.createElement("div");
    card.className = "p5-card";
    card.style.marginBottom = "15px";
    card.innerHTML =
      '<div class="p5-card-header"><span> PARTY CONFIGURATION: LINE-UP</span></div>' +
      '<div id="lineupSlots"></div>' +
      '<p style="font-size:11px; color:var(--p5-muted); margin-top:12px;">' +
      "<b>INFO:</b> The 4 fighters shown in battle. Joker is always slot 1. Picking someone who is already in the Line-Up swaps the two. " +
      "Applied when you press SAVE. Written to both save copies @ <code>0x1B00</code> / <code>0x1A010</code>.</p>";
    const head = stage.querySelector(".stage-headline");
    if (head && head.nextSibling) stage.insertBefore(card, head.nextSibling);
    else stage.appendChild(card);
    box = card.querySelector("#lineupSlots");

    box.addEventListener("change", (ev) => {
      const sel = ev.target;
      const S = save();
      if (!sel || !sel.dataset || sel.dataset.slot === undefined || !S || !S.lineup || !Array.isArray(S.lineup.members)) return;
      const slot = parseInt(sel.dataset.slot, 10);
      const id = parseInt(sel.value, 10) || 0;
      const m = S.lineup.members;
      const other = m.findIndex((v, i) => i !== slot && v === id && id !== 0);
      if (other !== -1) m[other] = m[slot]; // swap, never a duplicate
      m[slot] = id;
      render();
    });
    return box;
  }

  function nameOf(S, id) {
    if (!id) return "(empty)";
    const hit = (S.lineup.available || []).find((a) => a.id === id);
    if (hit) return hit.name;
    const names = S.lineup.names || [];
    const i = (S.lineup.members || []).indexOf(id);
    return (i !== -1 && names[i]) || "ID " + id;
  }

  function render() {
    const box = ensureCard();
    if (!box) return;
    const S = save();
    const L = S && S.lineup;
    if (!L || !Array.isArray(L.members)) {
      box.innerHTML = '<div style="font-size:12px; color:var(--p5-muted);">Not available for this save.</div>';
      return;
    }
    let html = "";
    if (L.mirror_ok === false) {
      html += '<div style="font-size:11px; color:var(--p5-yellow, #FFE600); margin-bottom:8px;">' +
        "ⓘ The two save copies of the Line-Up differ. The game uses the main copy. Saving writes both with the values shown.</div>";
    }
    html += '<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:10px;">';
    L.members.forEach((id, slot) => {
      let control;
      if (slot === 0) {
        control = '<div class="p5-select" style="width:100%; opacity:.8;">' + esc(nameOf(S, id)) + " (leader)</div>";
      } else {
        const opts = [];
        if (id === 0) opts.push('<option value="0" selected>(empty)</option>');
        (L.available || []).forEach((a) => {
          opts.push('<option value="' + a.id + '"' + (a.id === id ? " selected" : "") + ">" + esc(a.name) + "</option>");
        });
        if (id !== 0 && !(L.available || []).some((a) => a.id === id)) {
          opts.unshift('<option value="' + id + '" selected>' + esc(nameOf(S, id)) + "</option>");
        }
        control = '<select class="p5-select" style="width:100%;" data-slot="' + slot + '">' + opts.join("") + "</select>";
      }
      html += "<div><label style=\"font-size:10px; font-weight:900; color:var(--p5-muted);\">SLOT " + (slot + 1) + "</label>" + control + "</div>";
    });
    html += "</div>";
    box.innerHTML = html;
  }

  // Re-render whenever the editor (re)renders a loaded save.
  function hook(tries) {
    if (typeof window.renderSaveData === "function") {
      if (window.renderSaveData.__lineupHooked) return;
      const prev = window.renderSaveData;
      const wrapped = function () {
        const result = prev.apply(this, arguments);
        try { render(); } catch (e) { console.warn("lineup:", e); }
        return result;
      };
      wrapped.__lineupHooked = true;
      // keep the battle-ui hook marker so both wrappers chain without being dropped
      if (prev.__battleHooked) wrapped.__battleHooked = true;
      window.renderSaveData = wrapped;
      if (save()) render();
    } else if (tries > 0) {
      setTimeout(() => hook(tries - 1), 200);
    }
  }
  hook(25);
})();
