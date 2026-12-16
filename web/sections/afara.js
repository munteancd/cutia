// „Ieșim afară?” — se deschide din căsuța Moșnița, nu e în meniu.
import { api, esc, registerSection } from "../app.js";

const LAT = 45.716, LON = 21.326, Z = 7, SIDE = 256; // RainViewer gratuit merge până la zoom 7
const RADAR = "https://api.rainviewer.com/public/weather-maps.json";
const hm = d => new Date(d).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Bucharest" });
const day = d => new Date(d).toLocaleDateString("ro-RO", { day: "numeric", month: "short", timeZone: "Europe/Bucharest" });
const until = iso => !iso ? "" : `până ${day(iso) === day(Date.now()) ? "" : `pe ${day(iso)}, `}la ${hm(iso)}`;

function rain(list) {
  if (!list.length) return `<p class="sub">Prognoza nu are date pentru orele următoare.</p>`;
  const top = Math.max(1, ...list.map(r => r.mm));
  const total = list.reduce((s, r) => s + r.mm, 0);
  if (!total) return ""; // mesajul de sus spune deja că nu plouă
  return `<div class="rain" role="img" aria-label="${total.toFixed(1)} mm în următoarele 3 ore">${
    list.map((r, i) => `<div title="${r.at}: ${r.mm} mm"><i class="${r.snow ? "snow" : ""}" style="height:${r.mm ? Math.max(6, r.mm / top * 100) : 0}%"></i><span>${i % 2 ? "" : r.at}</span></div>`).join("")
  }</div><p class="sub">${total.toFixed(1).replace(".", ",")} mm în total, din sfert în sfert de oră</p>`;
}

const row = (label, text) => `<li><span>${label}</span><span>${text}</span></li>`;
const DOWN = `<span class="sub">nu răspunde acum</span>`;

function facts(v) {
  const here = (v.anm ?? []).filter(a => a.here);
  return `<ul class="facts">
    ${row("Se simt", `${Math.round(v.feels)}°`)}
    ${row("Aer", v.air ? `${v.air.index}, ${v.air.word}` : DOWN)}
    ${row("Soare", v.uv ? `UV ${Math.round(v.uv.index)}, ${v.uv.word}` : DOWN)}
    ${row("Polen", !v.pollen ? DOWN : v.pollen.map(p => `${esc(p.name)} ${Math.round(p.value)}`).join(", ") || "nu e")}
    ${row("ANM", v.anm === null ? DOWN : here.length ? here.map(a => `<b class="warn-text">${esc(a.what)}</b> ${until(a.until)}`).join("<br>") : "nimic pentru Timiș")}
  </ul>`;
}

function country(anm) {
  const rest = (anm ?? []).filter(a => !a.here);
  return !rest.length ? "" : `<details class="anm"><summary>În țară: ${rest.length} ${rest.length === 1 ? "avertizare" : "avertizări"}</summary><ul>${
    rest.map(a => `<li><b>${esc(a.zone)}</b>: ${esc(a.what)} <span class="sub">${until(a.until)}</span></li>`).join("")}</ul></details>`;
}

async function radar(box) {
  const info = await fetch(RADAR).then(r => r.ok ? r.json() : null).catch(() => null);
  if (!box.isConnected) return;
  const frames = info?.radar?.past ?? [];
  if (!frames.length) { box.innerHTML = `<p class="sub">Radarul nu răspunde acum.</p>`; return; }
  const n = 2 ** Z, rad = LAT * Math.PI / 180;
  const fx = (LON + 180) / 360 * n, fy = (1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2 * n;
  const tiles = [];
  for (let x = Math.floor(fx) - 2; x <= Math.floor(fx) + 2; x++)
    for (let y = Math.floor(fy) - 1; y <= Math.floor(fy) + 1; y++) tiles.push([x, y]);
  const layer = (cls, url) => `<div class="${cls}">${tiles.map(([x, y]) =>
    `<img src="${url(x, y)}" alt="" style="left:${(x - fx) * SIDE}px;top:${(y - fy) * SIDE}px">`).join("")}</div>`;
  box.innerHTML = `<div class="map">
      ${layer("ground", (x, y) => `https://tile.openstreetmap.org/${Z}/${x}/${y}.png`)}
      ${frames.map(f => layer("echo", (x, y) => `${info.host}${f.path}/256/${Z}/${x}/${y}/2/1_1.png`)).join("")}
      <span class="here" title="Moșnița"></span>
    </div>
    <div class="map-bar"><button type="button" aria-label="Pornește radarul">▶</button>
      <input type="range" min="0" max="${frames.length - 1}" value="${frames.length - 1}" aria-label="Ora radarului"><b></b></div>
    <p class="sub map-src">Hartă © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · radar <a href="https://www.rainviewer.com/" target="_blank" rel="noopener">RainViewer</a></p>`;
  const echoes = box.querySelectorAll(".echo"), bar = box.querySelector("input"), btn = box.querySelector("button");
  const show = i => {
    bar.value = i;
    echoes.forEach((e, k) => e.classList.toggle("on", k === i));
    box.querySelector(".map-bar b").textContent = hm(frames[i].time * 1000);
  };
  let timer = null;
  const stop = () => { clearInterval(timer); timer = null; btn.textContent = "▶"; btn.setAttribute("aria-label", "Pornește radarul"); };
  btn.addEventListener("click", () => {
    if (timer) return stop();
    btn.textContent = "❚❚"; btn.setAttribute("aria-label", "Oprește radarul");
    timer = setInterval(() => box.isConnected ? show((+bar.value + 1) % frames.length) : stop(), 500);
  });
  bar.addEventListener("input", () => { stop(); show(+bar.value); });
  show(frames.length - 1);
}

registerSection("afara", "Ieșim afară?", "🌤️", async el => {
  el.innerHTML = `<a class="sub back" href="#/acasa">‹ Acasă</a><h1>Ieșim afară?</h1><div class="out"><div id="out-now"><p class="sub">Se încarcă…</p></div><div id="out-map"></div></div>`;
  const now = el.querySelector("#out-now");
  radar(el.querySelector("#out-map"));
  const env = await api("/api/afara").catch(() => null);
  if (!env || !env.ok) { now.innerHTML = `<p class="sub">Prognoza nu răspunde acum. Încearcă peste câteva minute.</p>`; return; }
  const v = env.value;
  now.innerHTML = `${env.stale ? `<p class="warn-text">Date vechi: sursa nu răspunde acum.</p>` : ""}
    <p class="verdict">${esc(v.verdict)}</p>${rain(v.rain)}${facts(v)}${country(v.anm)}`;
});
