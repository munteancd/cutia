// Cât costă un print 3D și cu cât să-l vinzi. Gramele și timpul le poate lua din fișierul
// feliat (.gcode sau .gcode.3mf din ElegooSlicer / OrcaSlicer). Prețurile rămân ținute minte.
import { esc } from "../app.js";
import { loadScript } from "./lib.js";

const KEY = "cutia.costprint";
const PRINTERS = { "Centauri Carbon 2": 140, "Ender-3": 110 }; // wați în medie la PLA, cu patul cald
const DEF = { kg: 90, kwh: 1.4, w: 140, wear: 0.3, extra: 0, fail: 10, markup: 150, grams: 0, hours: 0, mins: 0, qty: 1 };
const FIELDS = [
  ["grams", "Filament", "g"], ["hours", "Timp", "ore"], ["mins", "", "min"], ["qty", "Bucăți pe placă", "buc"],
  ["kg", "Preț filament", "lei/kg"], ["kwh", "Curent", "lei/kWh"], ["w", "Consum imprimantă", "W"],
  ["wear", "Uzură (duză, placă, piese)", "lei/oră"], ["extra", "Altele pe bucată (LED, inel, ambalaj)", "lei"],
  ["fail", "Printuri ratate", "%"], ["markup", "Adaos", "%"],
];

const lei = v => `${v.toFixed(2).replace(".", ",")} lei`;
const secs = t => { // „4h 40m 29s” / „1d 2h 3m” → secunde
  let s = 0;
  for (const [, n, u] of t.matchAll(/(\d+)\s*([dhms])/g)) s += +n * { d: 86400, h: 3600, m: 60, s: 1 }[u];
  return s;
};

// din fișierul feliat: { grams, seconds }
async function readSliced(file) {
  if (/\.3mf$/i.test(file.name)) {
    await loadScript("https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js");
    const z = await window.JSZip.loadAsync(file), info = z.file("Metadata/slice_info.config");
    if (!info) throw new Error("nefeliat");
    const xml = await info.async("string");
    let grams = 0, seconds = 0;
    for (const m of xml.matchAll(/key="weight" value="([\d.]+)"/g)) grams += +m[1];       // toate plăcile
    for (const m of xml.matchAll(/key="prediction" value="([\d.]+)"/g)) seconds += +m[1];
    if (!grams && !seconds) throw new Error("nefeliat");
    return { grams, seconds };
  }
  const head = await file.slice(0, 64 * 1024).text(), tail = await file.slice(-256 * 1024).text(), t = head + tail;
  const g = t.match(/; total filament used \[g\] = ([\d.]+)/) || t.match(/; filament used \[g\] = ([\d.]+)/);
  const time = t.match(/; estimated printing time[^=]*= (.+)/) || t.match(/;TIME:(\d+)/);
  if (!g && !time) throw new Error("necunoscut");
  return { grams: g ? +g[1] : 0, seconds: time ? (/^\d+$/.test(time[1].trim()) ? +time[1] : secs(time[1])) : 0 };
}

export default {
  id: "costprint",
  name: "Cost print 3D",
  icon: "🧮",
  description: "Filament + curent + uzură → cât costă și cu cât îl vinzi",
  mount(el) {
    const saved = { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
    const inp = (k, unit) => `<input class="mini" id="k-${k}" type="number" min="0" step="any" value="${saved[k]}"> <span class="sub">${unit}</span>`;
    el.innerHTML = `<div class="tool-form">
      <div id="k-drop" class="drop">Trage aici fișierul feliat (<b>.gcode</b> sau <b>.gcode.3mf</b>) ca să iau gramele și timpul, sau
        <label class="link">alege-l<input id="k-in" type="file" accept=".gcode,.3mf,.bgcode" hidden></label>. Altfel le scrii mai jos.</div>
      <div><div class="sub">Imprimanta</div><div class="tabs">${Object.keys(PRINTERS).map(p => `<button type="button" data-p="${p}">${p}</button>`).join("")}</div></div>
      <table class="tbl cost-in">${FIELDS.filter(([k]) => k !== "mins").map(([k, label, unit]) => `<tr><td>${label}</td>
        <td>${inp(k, unit)}${k === "hours" ? " " + inp("mins", "min") : ""}</td></tr>`).join("")}</table>
      <div id="k-note" class="sub"></div>
      <div class="big" id="k-price"></div>
      <table class="tbl" id="k-out"></table>
    </div>`;
    const $ = s => el.querySelector(s);
    const val = k => Math.max(0, +$(`#k-${k}`).value || 0);

    function calc() {
      const v = Object.fromEntries(FIELDS.map(([k]) => [k, val(k)])), qty = Math.max(1, v.qty);
      localStorage.setItem(KEY, JSON.stringify(v));
      el.querySelectorAll("[data-p]").forEach(b => b.classList.toggle("on", PRINTERS[b.dataset.p] === v.w));
      const h = v.hours + v.mins / 60;
      const fil = v.grams / 1000 * v.kg, power = h * v.w / 1000 * v.kwh, wear = h * v.wear;
      const plate = (fil + power + wear) * (1 + v.fail / 100); // ratatele le plătesc cele reușite
      const one = plate / qty + v.extra, price = one * (1 + v.markup / 100);
      const rows = [["Filament", fil / qty], ["Curent", power / qty], ["Uzură", wear / qty],
        [`Ratate (${v.fail}%)`, (plate - fil - power - wear) / qty], ["Altele", v.extra]];
      $("#k-out").innerHTML = rows.filter(([, x]) => x > 0.004).map(([n, x]) => `<tr><td>${n}</td><td>${lei(x)}</td></tr>`).join("") +
        `<tr><th>Cost pe bucată</th><th>${lei(one)}</th></tr>` +
        `<tr><td>Câștig pe bucată</td><td>${lei(price - one)}</td></tr>` +
        `<tr><td>Preț rotunjit</td><td>${Math.ceil(price)} lei${qty > 1 ? ` · placa întreagă: ${lei(price * qty)}` : ""}</td></tr>`;
      $("#k-price").textContent = h || v.grams ? `Vinde cu ${lei(price)}` : "";
    }
    el.addEventListener("input", calc);
    el.addEventListener("click", e => {
      const b = e.target.closest("[data-p]");
      if (b) { $("#k-w").value = PRINTERS[b.dataset.p]; calc(); }
    });

    async function open(file) {
      if (!file) return;
      try {
        const { grams, seconds } = await readSliced(file);
        if (grams) $("#k-grams").value = +grams.toFixed(1);
        if (seconds) { $("#k-hours").value = Math.floor(seconds / 3600); $("#k-mins").value = Math.round(seconds % 3600 / 60); }
        $("#k-note").innerHTML = `Din <b>${esc(file.name)}</b>: ${grams ? `${grams.toFixed(1)} g` : "fără grame"}, ${seconds ? `${Math.floor(seconds / 3600)} h ${Math.round(seconds % 3600 / 60)} min` : "fără timp"}.`;
        calc();
      } catch {
        $("#k-note").textContent = `${file.name} nu e feliat sau nu-l recunosc. Scrie gramele și timpul de mână.`;
      }
    }
    $("#k-in").addEventListener("change", e => { open(e.target.files[0]); e.target.value = ""; });
    const drop = $("#k-drop");
    drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); open(e.dataTransfer.files[0]); });
    calc();
  },
};
