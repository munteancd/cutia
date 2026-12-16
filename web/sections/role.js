// 3D Print > Rolele mele: câte grame mai sunt pe fiecare rolă.
import { api, esc } from "../app.js";

const g = n => `${Math.round(n).toLocaleString("ro-RO")} g`;
const newId = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const when = t => new Date(t * 1000).toLocaleString("ro-RO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const ring = c => `<span class="ring" ${/^#[0-9A-F]{6}$/i.test(c) ? `style="background:${c}"` : ""}></span>`;
const SPOOL = "cutia.mosor"; // greutatea mosorului gol, ținută minte de la ultima cântărire

function slot(r, shelf) {
  const state = !r.present ? "loc gol" : r.changed ? "altă culoare decât data trecută: cât e pe ea?" : r.grams === null ? "nu știu cât e pe ea" : r.active ? "trage din ea acum" : r.low ? "puțin" : "";
  return `<div class="roll ${r.low ? "low" : ""}" data-n="${r.n}">
    <b>${r.n}</b>${ring(r.present ? r.color : "")}
    <div>${r.present ? `${esc(r.name)} ${esc(r.type)}` : "–"}${state ? `<div class="${r.low || r.changed || (r.present && r.grams === null) ? "warn-text" : "sub"} notice">${state}</div>` : ""}</div>
    <span class="left">${r.grams === null ? "–" : `≈${g(r.grams)}`}</span>
    <div class="bar">${r.grams === null ? "" : `<i style="width:${Math.min(100, r.grams / r.full * 100)}%"></i>`}</div>
    ${!r.present ? "" : `<div class="acts"><button type="button" class="quiet" data-open="fix">${r.grams === null ? "Scrie cât e" : "Corectează"}</button>
      <button type="button" class="quiet" data-open="new">Am pus altă rolă</button></div>
    <form data-form="fix" hidden>
      <label>Cântărită acum (g)<input name="grams" type="number" min="0" max="10000" step="1" required inputmode="numeric"></label>
      <label>Din care mosorul gol (g)<input name="spool" type="number" min="0" max="2000" step="1" inputmode="numeric" placeholder="0"></label>
      <button class="player-btn">Salvează</button>
      <p class="sub say">Dacă știi direct cât filament e, lasă mosorul gol.</p></form>
    <form data-form="new" hidden>
      <label>Rola<select name="roll"><option value="">nouă</option>${shelf.map(x => `<option value="${esc(x.id)}">${esc(x.name)}, ${g(x.grams)}</option>`).join("")}</select></label>
      <label data-grams>Filament pe ea (g)<input name="grams" type="number" min="1" max="10000" step="1" value="1000" required inputmode="numeric"></label>
      ${r.grams > 0 || r.changed ? `<label class="tick"><input type="checkbox" name="keep" checked> cea veche merge pe raft</label>` : ""}
      <button class="player-btn">Salvează</button><p class="sub say">Dacă e altă culoare, schimb-o întâi pe imprimantă.</p></form>`}
  </div>`;
}

export async function renderRole(box) {
  box.className = "rolls";
  box.innerHTML = `<p class="sub">Se încarcă…</p>`;
  let data = null;

  function draw(d) {
    data = d;
    box.innerHTML = `
      ${d.job ? `<p>Printează <b>${esc(d.job.name)}</b>, ${d.job.progress}%${d.job.grams ? `, ${g(d.job.grams)} în total` : ""}.</p>` : ""}
      ${d.notices.filter(n => n.startsWith("printul")).map(n => `<p class="warn-text">⚠ ${esc(n)}</p>`).join("")}
      <h2>În imprimantă</h2>${d.slots.map(r => slot(r, d.shelf)).join("") || `<p class="sub">Imprimanta n-a spus încă ce role are.</p>`}
      <h2>Pe raft</h2>${d.shelf.map(r => `<div class="roll" data-shelf="${esc(r.id)}"><span></span>${ring(r.color)}<div>${esc(r.name)}</div><span class="left">${g(r.grams)}</span>
        <div><button type="button" class="quiet" data-del>Scoate</button></div></div>`).join("") || `<p class="sub">Nicio rolă pe raft.</p>`}
      <p><button type="button" class="quiet" data-add>+ Adaugă rolă</button></p>
      <form data-form="shelf" hidden><label>Culoare<input name="color" type="color" value="#f5d000"></label>
        <label>Nume<input name="name" maxlength="100" placeholder="galben PLA" required></label>
        <label>Filament pe ea (g)<input name="grams" type="number" min="1" max="10000" step="1" value="1000" required inputmode="numeric"></label>
        <button class="player-btn">Adaugă</button><p class="sub say"></p></form>
      <h2>Ultimele printuri</h2>${d.log.length ? `<ul class="roll-log">${d.log.map(l => `<li><span>${esc(l.name)} <span class="sub">${when(l.at)}${l.stopped ? ", oprit" : ""}</span></span>
        <span>${l.grams === null ? `<span class="sub">nu știu câte grame</span>` : l.parts.length ? l.parts.map(p => `${esc(p.name)} −${g(p.grams)}`).join("<br>") : `−${g(l.grams)}`}</span></li>`).join("")}</ul>`
        : `<p class="sub">Apar aici de la următorul print.</p>`}`;
    box.querySelectorAll("[name=spool]").forEach(i => { i.value = localStorage.getItem(SPOOL) ?? ""; });
  }

  async function send(method, path, body, say) {
    try {
      const r = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok) throw new Error(typeof d.detail === "string" ? d.detail : "verifică ce ai scris");
      draw(d);
    } catch (e) { if (say) say.textContent = `Nu s-a salvat: ${e.message}.`; }
  }

  box.onclick = e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.open) {
      const row = b.closest(".roll");
      row.querySelectorAll("form").forEach(f => { f.hidden = f.dataset.form !== b.dataset.open || !f.hidden; });
      row.querySelector("form:not([hidden]) input, form:not([hidden]) select")?.focus();
    } else if ("add" in b.dataset) {
      const f = box.querySelector("[data-form=shelf]");
      f.hidden = !f.hidden;
      if (!f.hidden) f.elements.name.focus();
    } else if ("del" in b.dataset) {
      const id = b.closest("[data-shelf]").dataset.shelf, r = data.shelf.find(x => x.id === id);
      if (confirm(`Scot de pe raft: ${r.name}, ${g(r.grams)}?`)) send("DELETE", `/api/raft/${id}`);
    }
  };
  box.onchange = e => {
    if (e.target.name !== "roll") return;
    const l = e.target.form.querySelector("[data-grams]");
    l.hidden = l.querySelector("input").disabled = !!e.target.value;
  };
  box.onsubmit = e => {
    e.preventDefault();
    const f = e.target, v = f.elements, say = f.querySelector(".say"), n = f.closest(".roll")?.dataset.n;
    if (f.dataset.form === "fix") {
      const left = +v.grams.value - +v.spool.value;
      if (left < 0) { say.textContent = "Mosorul gol nu poate fi mai greu decât toată rola."; return; }
      if (v.spool.value) localStorage.setItem(SPOOL, v.spool.value);
      send("PUT", `/api/role/${n}`, { grams: left }, say);
    } else if (f.dataset.form === "new") {
      send("POST", `/api/role/${n}/schimba`, { grams: v.roll.value ? null : +v.grams.value, shelf_id: v.roll.value || null, keep_old: v.keep?.checked ? newId() : null }, say);
    } else {
      send("PUT", `/api/raft/${newId()}`, { name: v.name.value, grams: +v.grams.value, color: v.color.value }, say);
    }
  };

  const load = () => api("/api/role");
  try { draw(await load()); } catch { box.innerHTML = `<p class="sub">Serverul nu răspunde acum.</p>`; return; }
  const timer = setInterval(async () => {
    if (!box.isConnected) return clearInterval(timer);
    if (box.querySelector("form:not([hidden])")) return; // nu ștergem ce scrii
    const d = await load().catch(() => null);
    if (d && box.isConnected && !box.querySelector("form:not([hidden])")) draw(d);
  }, 30000);
}
