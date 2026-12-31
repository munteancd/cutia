// Acasă: „Azi” (rânduri din /api/home, cele care cer atenție sus) și „Plecări”.
import { api, esc, isShown, LINES, MANYFOLD, OTHERS, registerSection } from "../app.js";
import { rows } from "../randuri.js";
import { newId, titleOf } from "./notite.js";

const ZILE = ["duminică", "luni", "marți", "miercuri", "joi", "vineri", "sâmbătă"];
const LUNI = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"];
const ext = h => /^https?:/.test(h) ? ` target="_blank" rel="noopener"` : "";

function row(r, open) {
  const inside = `<span class="r-l">${esc(r.label)}</span><span class="r-t"><b>${esc(r.title)}</b>${r.stale ? ` <small class="old">veche</small>` : ""}${
    r.sub ? `<small>${esc(r.sub)}</small>` : ""}${r.pin ? `<small>PIN <b class="pin">${esc(r.pin)}</b></small>` : ""}</span><span class="r-s">${esc(r.state)}</span>`;
  const cls = `az${r.alert ? " al" : ""}`;
  if (r.more) return `<details class="${cls}" data-r="${esc(r.id)}" ${open ? "open" : ""}><summary>${inside}</summary><ul>${r.more.map(m => `<li>${esc(m)}</li>`).join("")}</ul></details>`;
  const cam = r.cam ? `<img class="cam" alt="Camera imprimantei" hidden>` : "";
  return `<div class="${cls}" data-r="${esc(r.id)}">${r.href ? `<a href="${esc(r.href)}"${ext(r.href)}>${inside}</a>` : `<div>${inside}</div>`}${cam}</div>`;
}

// redesenează doar dacă s-a schimbat ceva; rândul schimbat se întoarce o dată, ca plăcuțele
let before = new Map(), html = "";
function drawRows(box, list) {
  const open = box.querySelector("details")?.open;
  const next = list.map(r => row(r, open)).join("");
  if (next !== html || !box.childElementCount) {
    html = next; box.innerHTML = next;
    const now = new Map(list.map(r => [r.id, JSON.stringify(r)]));
    if (before.size) box.querySelectorAll("[data-r]").forEach(e => { if (before.get(e.dataset.r) !== now.get(e.dataset.r)) e.classList.add("flip"); });
    before = now;
  }
  const cam = box.querySelector(".cam"); // poza din cameră, luată din nou la fiecare încărcare
  if (cam) { cam.onload = () => { cam.hidden = false; }; cam.onerror = () => { cam.hidden = true; }; cam.src = `/api/printer/snapshot?t=${Date.now()}`; }
}

function drawDay(w) {
  const n = new Date(), v = w?.value;
  document.getElementById("band-day").innerHTML = `<b>${ZILE[n.getDay()]}, ${n.getDate()} ${LUNI[n.getMonth()]}</b><a href="#/afara" title="Ieșim afară?">Moșnița, ${
    v ? `${Math.round(v.temp)}°, ${esc(v.desc)}, ${Math.round(v.min)}°/${Math.round(v.max)}°${w.stale ? " (veche)" : ""}` : w ? "vremea nu răspunde" : "…"}</a>`;
}

function shortcuts(list) {
  return list.map(s => {
    // claude://, steam://… deschid aplicația de pe PC; iconița vine din `icon`
    const app = !/^https?:/.test(s.url);
    const host = s.icon || new URL(s.url).hostname;
    return `<a class="shortcut" href="${esc(s.url)}" ${app ? "" : `target="_blank" rel="noopener"`}>
      <img src="https://icons.duckduckgo.com/ip3/${esc(host)}.ico" alt="" loading="lazy">${esc(s.name)}</a>`;
  }).join("");
}

async function speak(e) {
  e.preventDefault();
  const f = e.target, text = f.text.value.trim(), note = f.querySelector(".sub");
  if (!text) return;
  note.textContent = "Se pregătește vocea…"; f.querySelector("button").disabled = true;
  try {
    const r = await fetch("/api/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    note.textContent = r.ok ? (await r.json()).message : "Boxa nu răspunde acum.";
    if (r.ok) f.text.value = "";
  } catch { note.textContent = "Serverul nu răspunde."; }
  f.querySelector("button").disabled = false;
}

const line = (n, name, sub, href, extra = "") => `<a class="line" href="${href}"${ext(href)}><i>${n}</i><span><b>${name}</b><small>${sub}</small></span>${extra}</a>`;

function departures(note, games, m) {
  const pics = m?.models?.length ? `<div class="models">${m.models.map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${
    x.photo ? `<img src="${esc(x.photo)}" alt="" loading="lazy">` : `<span class="nophoto"></span>`}<small>${esc(x.name)}</small></a>`).join("")}</div>` : "";
  const ready = (games ?? []).filter(g => g.url);
  return line(1, "Notițe", note ? `ultima: ${esc(titleOf(note))}` : "PC și telefon, la un loc", "#/notite")
    + line(2, "Marcaje", "ce ai salvat în Karakeep", "#/bookmarks")
    + line(3, "Jocuri", ready.length ? `${ready.length} gata de jucat` : "cu prietenii sau singur", "#/jocuri")
    + line(4, "Modele 3D", m?.total ? `${m.total} în Manyfold, ultimele patru:` : "biblioteca din Manyfold", MANYFOLD) + pics
    + `<nav class="rest" aria-label="Celelalte pagini">${OTHERS.map(([id, name]) => `<a href="#/${id}">${name}</a>`).join("")}</nav>`;
}

async function saveNote(e) {
  e.preventDefault();
  const f = e.target, body = f.text.value.trim(), say = f.querySelector("[role=status]"), btn = f.querySelector("button");
  if (!body || btn.disabled) return;
  btn.disabled = true; say.textContent = "Se salvează…";
  const r = await fetch(`/api/notes/${newId()}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "", body }) }).catch(() => null);
  btn.disabled = false;
  if (r?.ok) { f.text.value = ""; say.innerHTML = `Salvată în <a class="link" href="#/notite">Notițe</a>.`; }
  else say.textContent = "Nu s-a salvat. Textul e încă aici, încearcă iar.";
}

let timer = null;
registerSection("acasa", "Acasă", "🏠", async el => {
  clearInterval(timer);
  before = new Map(); html = "";
  el.innerHTML = `<div class="gara"><section><h1>Azi</h1><div id="azi"><p class="sub">Se încarcă…</p></div>
      <form class="quick" id="quick"><textarea name="text" rows="2" placeholder="Notiță rapidă" aria-label="Notiță rapidă" maxlength="200000"></textarea>
        <button type="submit" class="player-btn">Salvează</button><span class="sub" role="status"></span></form></section>
    <section><h1>Plecări</h1><div id="plecari">${departures()}</div></section></div>
    <div class="shortcuts" id="shortcuts"></div>
    <form class="speak" id="speak"><input name="text" class="search" placeholder="Spune ceva pe boxa din casă…" aria-label="Spune ceva pe boxa din casă" maxlength="500" autocomplete="off">
      <button type="submit" class="player-btn">Spune</button><div class="sub" role="status"></div></form>`;
  const $ = s => el.querySelector(s), azi = $("#azi");
  $("#quick").addEventListener("submit", saveNote);
  $("#quick textarea").addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $("#quick").requestSubmit(); } });
  $("#speak").addEventListener("submit", speak);
  if (matchMedia("(pointer: fine)").matches) document.getElementById("find-q").focus({ preventScroll: true });
  let links = "";
  async function load() {
    if (!isShown("acasa") || !azi.isConnected) return;
    try {
      const d = await api("/api/home");
      if (!azi.isConnected) return; // ai plecat pe altă pagină cât se încărca
      drawRows(azi, rows(d));
      drawDay(d.weather);
      const s = shortcuts(d.shortcuts || []);
      if (s !== links) $("#shortcuts").innerHTML = links = s;
    } catch {
      if (!azi.isConnected) return;
      drawRows(azi, [{ id: "server", label: "Server", title: "Nu răspunde", sub: "", state: "", alert: true }]);
      drawDay({});
    }
  }
  drawDay();
  Promise.all(["/api/notes", "/api/jocuri", "/api/modele"].map(p => api(p).catch(() => null))).then(([notes, games, models]) => {
    if (azi.isConnected) $("#plecari").innerHTML = departures(notes?.find(n => n.title.trim() || n.body.trim()), games, models);
  });
  await load();
  timer = setInterval(load, 30000);
});
