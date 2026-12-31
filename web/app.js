// Shell-ul: banda de sus, „Toate”, căutarea, rutarea pe #/<id> și playerul comun
// (radioul nu se oprește când schimbi pagina).
import { matches, target } from "./cauta.js";
import { applyTheme, getMode, MODES, setMode } from "./tema.js";

export const MANYFOLD = "http://192.168.0.106:3214/";
// liniile din bandă; restul paginilor stau în „Toate”
export const LINES = [["notite", "Notițe"], ["bookmarks", "Marcaje"], ["jocuri", "Jocuri"]];
export const OTHERS = [["calendar", "Calendar"], ["unelte", "Unelte"], ["instrumente", "Instrumente"], ["karaoke", "Karaoke"], ["print3d", "3D Print"],
  ["media", "Media"], ["sport", "Sport"], ["studio", "Studio JcJ"], ["afara", "Ieșim afară?"], ["colete", "Colete"]];
// file din Media și 3D Print care au adresa lor
const ALIAS = { tv: "media", radio: "media", role: "print3d" };
const sections = new Map();
const $ = id => document.getElementById(id);
const view = $("view"), all = $("all");

export function registerSection(id, title, icon, render) {
  sections.set(id, { title, icon, render });
  route();
}

// ---- banda și „Toate” ----
const more = `<button type="button" class="more-btn" aria-expanded="false" aria-controls="all">Toate</button>`;
const out = `target="_blank" rel="noopener"`;
$("lines").innerHTML = `<a href="#/acasa" data-id="acasa">Acasă</a>${
  LINES.map(([id, name], i) => `<a href="#/${id}" data-id="${id}"><i>${i + 1}</i>${name}</a>`).join("")}<a href="${MANYFOLD}" ${out}><i>4</i>Modele 3D</a>${more}`;
$("dock").innerHTML = `<a href="#/acasa" data-id="acasa">Acasă</a>${LINES.map(([id, name]) => `<a href="#/${id}" data-id="${id}">${name}</a>`).join("")}${more}`;
all.innerHTML = `<div class="all-in"><a class="only-phone" href="${MANYFOLD}" ${out}>Modele 3D</a>${
  OTHERS.map(([id, name]) => `<a href="#/${id}" data-id="${id}">${name}</a>`).join("")}</div>
  <div class="tabs" id="theme" role="group" aria-label="Lumina paginii">${Object.entries(MODES).map(([m, name]) => `<button type="button" data-m="${m}">${name}</button>`).join("")}</div>`;

const moreBtns = document.querySelectorAll(".more-btn");
function openAll(yes) {
  all.hidden = !yes;
  moreBtns.forEach(b => b.setAttribute("aria-expanded", yes));
}
moreBtns.forEach(b => b.addEventListener("click", () => {
  openAll(all.hidden);
  if (!all.hidden) [...all.querySelectorAll("a")].find(a => a.offsetParent)?.focus({ preventScroll: true });
}));
document.addEventListener("pointerdown", e => { if (!all.hidden && !e.target.closest("#all, .more-btn")) openAll(false); });
document.addEventListener("keydown", e => {
  if (e.key !== "Escape" || all.hidden) return;
  openAll(false);
  [...moreBtns].find(b => b.offsetParent)?.focus();
});
all.addEventListener("click", e => { if (e.target.closest("a")) openAll(false); });

const drawTheme = () => $("theme").querySelectorAll("button").forEach(b => {
  const on = b.dataset.m === getMode();
  b.classList.toggle("on", on); b.setAttribute("aria-pressed", on);
});
$("theme").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { setMode(b.dataset.m); drawTheme(); } });
applyTheme(); drawTheme();

// ---- ceasul cu plăcuțe ----
let time = "";
function tick() {
  const now = new Date().toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });
  if (now === time) return;
  $("flaps").innerHTML = [...now].map((c, i) => c === ":" ? "<u>:</u>" : `<i class="${time && c !== time[i] ? "flip" : ""}">${c}</i>`).join("");
  $("flaps").setAttribute("aria-label", `Acasă, ora ${now}`);
  time = now;
  applyTheme(); // tabul stă deschis zile întregi: noaptea vine și fără reîncărcare
}
tick(); setInterval(tick, 1000);

// ---- căutarea ----
const q = $("find-q"), list = $("find-list");
let items = null, hits = [], at = -1;
async function index() {
  if (items) return;
  items = [...LINES, ...OTHERS].map(([id, name]) => ({ name, kind: "pagină", href: `#/${id}` }));
  items.push({ name: "Modele 3D", kind: "Manyfold", href: MANYFOLD }, { name: "TV", kind: "pagină", href: "#/tv" }, { name: "Radio", kind: "pagină", href: "#/radio" }, { name: "Rolele mele", kind: "pagină", href: "#/role" });
  const [tools, games] = await Promise.all([import("./tools/index.js").then(m => m.TOOLS).catch(() => []), api("/api/jocuri").catch(() => [])]);
  items.push(...tools.map(t => ({ name: t.name, kind: "unealtă", href: `#/unelte?u=${t.id}`, more: t.description })),
    ...games.filter(g => g.url).map(g => ({ name: g.name, kind: "joc", href: g.url, more: g.description })));
  drawHits();
}
const link = h => h.startsWith("#") ? "" : out;
function drawHits() {
  hits = matches(items ?? [], q.value); at = -1;
  const open = hits.length > 0 && document.activeElement === q;
  list.innerHTML = hits.map((h, i) => `<li role="option" id="hit-${i}"><a tabindex="-1" href="${esc(h.href)}" ${link(h.href)}>${esc(h.name)}<small>${h.kind}</small></a></li>`).join("");
  list.hidden = !open; q.setAttribute("aria-expanded", open); q.removeAttribute("aria-activedescendant");
}
const closeHits = () => { list.hidden = true; q.setAttribute("aria-expanded", false); at = -1; };
q.addEventListener("focus", index);
q.addEventListener("input", drawHits);
q.addEventListener("blur", closeHits);
q.addEventListener("keydown", e => {
  if (e.key === "Escape") { closeHits(); return; }
  if (list.hidden || e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  e.preventDefault();
  at = (at + (e.key === "ArrowDown" ? 1 : -1) + hits.length + 1) % (hits.length + 1);
  if (at === hits.length) at = -1; // înapoi pe text: Enter caută pe net
  [...list.children].forEach((li, i) => { li.classList.toggle("on", i === at); li.setAttribute("aria-selected", i === at); });
  if (at < 0) q.removeAttribute("aria-activedescendant"); else q.setAttribute("aria-activedescendant", `hit-${at}`);
});
list.addEventListener("mousedown", e => e.preventDefault()); // clicul nu închide lista înainte să ajungă la link
list.addEventListener("click", () => { q.value = ""; closeHits(); });
$("find").addEventListener("submit", e => {
  e.preventDefault();
  if (at >= 0) { list.children[at].firstElementChild.click(); q.blur(); return; }
  if (!q.value.trim()) return;
  window.open(target(q.value), "_blank", "noopener");
  q.value = ""; closeHits();
});

// ---- rutarea ----
function current() {
  const id = location.hash.replace(/^#\//, "").split("?")[0] || "acasa";
  if (sections.has(ALIAS[id])) return ALIAS[id];
  return sections.has(id) ? id : "acasa";
}

function markActive() {
  const id = current();
  document.body.classList.toggle("home", id === "acasa");
  document.querySelectorAll("[data-id]:is(.lines a, .dock a, .all a)").forEach(a => {
    a.classList.toggle("on", a.dataset.id === id);
    if (a.dataset.id === id) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  moreBtns.forEach(b => b.classList.toggle("on", OTHERS.some(o => o[0] === id)));
}

let shown = null;
async function route() {
  const id = current();
  markActive();
  if (id === shown || !sections.has(id)) return;
  shown = id;
  view.innerHTML = "";
  document.title = `${sections.get(id).title} · Cutia`;
  await sections.get(id).render(view);
}
window.addEventListener("hashchange", () => { shown = null; openAll(false); scrollTo(0, 0); route(); });

export function isShown(id) { return shown === id; }

export async function api(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
}

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ---- player comun (radio) ----
const bar = document.getElementById("player");
const audio = document.getElementById("player-audio");
const nameEl = document.getElementById("player-name");
let onStop = null;

export function play({ name, url, kind = "audio", hls = null }) {
  stop();
  bar.hidden = false;
  nameEl.textContent = `▶ ${name}`;
  if (hls) { onStop = hls(audio); }
  else { audio.src = url; }
  audio.play().catch(() => { nameEl.textContent = `${name} — indisponibil`; });
}

export function stop() {
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
  if (onStop) { onStop(); onStop = null; }
  bar.hidden = true;
}
audio.addEventListener("error", () => {
  if (!bar.hidden && audio.getAttribute("src")) nameEl.textContent = nameEl.textContent.replace("▶ ", "") + " — indisponibil";
});
document.getElementById("player-stop").addEventListener("click", stop);

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
