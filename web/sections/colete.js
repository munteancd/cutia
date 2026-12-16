// Colete: se deschide din căsuța de pe Acasă, nu e în meniu.
import { api, esc, isShown, registerSection } from "../app.js";

const RO = { timeZone: "Europe/Bucharest" };
const hm = d => new Date(d).toLocaleTimeString("ro-RO", { ...RO, hour: "2-digit", minute: "2-digit" });
const day = d => new Date(d).toLocaleDateString("ro-RO", { ...RO, weekday: "long", day: "numeric", month: "short" });
const short = d => new Date(d).toLocaleDateString("ro-RO", { ...RO, day: "numeric", month: "short" });

export function until(iso) {
  if (!iso) return "";
  const d = day(iso), name = d === day(Date.now()) ? "azi" : d === day(Date.now() + 864e5) ? "mâine" : d;
  return `până ${name}, la ${hm(iso)}`;
}
export const pin = p => p ? `PIN <b class="pin">${esc(p)}</b>` : "";
export const when = p => p.today ? `azi${p.when ? `, ${esc(p.when)}` : ""}` : esc(p.when ?? "");

const list = p => p.items.length > 1 ? `<ul class="sub">${p.items.map(i => `<li>${esc(i)}</li>`).join("")}</ul>` : "";
const took = `<button type="button" class="quiet" data-took>L-am luat</button>`;
const ready = p => `<article class="parcel" data-id="${p.id}"><div><b>${esc(p.title)}</b>${list(p)}
    <div>${esc(p.place ?? "la punctul de ridicare")}</div></div>
  <div class="side"><div class="code">${pin(p.pin) || `<span class="sub">codul e în mail</span>`}</div><div>${until(p.until)}</div>${took}</div></article>`;
const way = p => `<article class="parcel" data-id="${p.id}"><div><b>${esc(p.title)}</b>${list(p)}
    <div class="sub">${[p.title.includes(p.shop) ? "" : p.shop, p.place && `spre ${p.place}`].filter(Boolean).map(esc).join(", ")}</div></div>
  <div class="side"><div ${p.today ? `class="warn-text"` : ""}>${when(p) || `<span class="sub">ultimul mail: ${short(p.at)}</span>`}</div>${p.pin ? `<div>${pin(p.pin)}</div>` : ""}${took}</div></article>`;

registerSection("colete", "Colete", "📦", async el => {
  el.innerHTML = `<a class="sub back" href="#/acasa">‹ Acasă</a><h1>Colete</h1><div class="parcels"><p class="sub">Citesc mailurile…</p></div>`;
  const box = el.lastElementChild;
  function draw(env) {
    if (!env.ok) { box.innerHTML = `<p class="sub">Gmail nu răspunde acum. Încearcă peste câteva minute.</p>`; return; }
    const v = env.value;
    box.innerHTML = `${env.stale ? `<p class="warn-text">Gmail nu răspunde acum; lista e de la ${hm(env.updated)}.</p>` : ""}
      ${!v.ready.length && !v.way.length ? `<p>Nu e nimic pe drum.</p>` : ""}
      ${v.ready.length ? `<h2>Te așteaptă</h2>${v.ready.map(ready).join("")}` : ""}
      ${v.way.length ? `<h2>Pe drum</h2>${v.way.map(way).join("")}` : ""}
      ${v.recent.length ? `<details class="anm" ${v.ready.length || v.way.length ? "" : "open"}><summary>Primite în ultimele 30 de zile: ${v.recent.length}</summary>${v.recent.map(p =>
        `<article class="parcel old" data-id="${p.id}"><div>${esc(p.title)}</div><div class="side sub">${short(p.at)}${p.sure ? "" : ", fără mail de primire"}</div></article>`).join("")}</details>` : ""}
      <p class="sub say" role="status"></p>`;
  }
  async function mark(id, undo) {
    const r = await fetch(`/api/colete/${id}/luat`, { method: undo ? "DELETE" : "PUT" }).catch(() => null);
    if (!r?.ok) { box.querySelector(".say").textContent = "Nu s-a salvat. Încearcă iar."; return; }
    draw(await r.json());
    if (undo) return;
    const say = box.querySelector(".say");
    say.innerHTML = `Mutat la primite. <button type="button" class="quiet">Pune-l la loc</button>`;
    say.firstElementChild.addEventListener("click", () => mark(id, true));
  }
  box.addEventListener("click", e => {
    if (e.target.matches("[data-took]")) mark(e.target.closest("[data-id]").dataset.id, false);
  });
  const env = await api("/api/colete").catch(() => ({ ok: false }));
  if (isShown("colete")) draw(env);
});
