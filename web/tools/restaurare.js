// Repară o poză veche, în browser: culori spălate/îngălbenite (nivele pe fiecare culoare),
// praf și zgârieturi mici (punctele care ies din jur iau valoarea vecinilor), puțină claritate.
// Nu e AI: fețele șterse și rupturile mari nu le reface.
import { loadImage, canvasBlob, download, renamed, openableImage, IMAGE_ACCEPT } from "./lib.js";

const MAXPX = 3000;
const DUST = { "Fără": null, "Puțin": [40, 1], "Mult": [25, 2] }; // [cât de diferit de vecini, raza]
const COLOR = ["Culori", "Alb-negru", "Sepia"];

const tabs = (name, keys, on) =>
  `<div class="tabs">${keys.map(k => `<button type="button" data-${name}="${k}" class="${k === on ? "on" : ""}">${k}</button>`).join("")}</div>`;

// nivele: întinde fiecare culoare între procentul `clip` de jos și de sus
function levels(d, clip, mix) {
  const n = d.length / 4, lo = [], hi = [];
  for (let c = 0; c < 3; c++) {
    const h = new Uint32Array(256);
    for (let i = c; i < d.length; i += 4) h[d[i]]++;
    let a = 0, s = 0; while (a < 255 && (s += h[a]) < n * clip) a++;
    let b = 255; s = 0; while (b > 0 && (s += h[b]) < n * clip) b--;
    lo.push(a); hi.push(Math.max(b, a + 1));
  }
  if (!mix) { const a = Math.min(...lo), b = Math.max(...hi); lo.fill(a); hi.fill(b); } // fără schimbat nuanța
  for (let i = 0; i < d.length; i += 4)
    for (let c = 0; c < 3; c++) d[i + c] = (d[i + c] - lo[c]) * 255 / (hi[c] - lo[c]);
}

// praf: punctul mult mai deschis/închis decât mediana vecinilor (după luminozitate)
// ia mediana lor, pe fiecare culoare. r = raza ferestrei (1 → 3×3, 2 → 5×5)
function dust(d, w, h, [limit, r]) {
  const src = d.slice(), n = w * h, lum = new Float32Array(n), v = [];
  for (let i = 0; i < n; i++) lum[i] = src[4 * i] * 0.299 + src[4 * i + 1] * 0.587 + src[4 * i + 2] * 0.114;
  const med = (get, x, y) => {
    v.length = 0;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) v.push(get((y + j) * w + x + i));
    v.sort((a, b) => a - b);
    return v[v.length >> 1];
  };
  for (let y = r; y < h - r; y++) for (let x = r; x < w - r; x++) {
    const p = y * w + x;
    if (Math.abs(lum[p] - med(q => lum[q], x, y)) <= limit) continue;
    for (let c = 0; c < 3; c++) d[4 * p + c] = med(q => src[4 * q + c], x, y);
  }
}

// claritate: pixel + (pixel − media vecinilor) × cât
function sharpen(d, w, h, amt) {
  const src = d.slice();
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) {
      const m = (src[p - 4 + c] + src[p + 4 + c] + src[p - w * 4 + c] + src[p + w * 4 + c]) / 4;
      d[p + c] = src[p + c] + (src[p + c] - m) * amt;
    }
  }
}

function tone(d, mode) {
  if (mode === "Culori") return;
  for (let i = 0; i < d.length; i += 4) {
    const g = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
    if (mode === "Alb-negru") d[i] = d[i + 1] = d[i + 2] = g;
    else { d[i] = g * 1.07 + 10; d[i + 1] = g * 0.95 + 6; d[i + 2] = g * 0.78; } // sepia caldă
  }
}

export default {
  id: "restaurare",
  name: "Repară poză veche",
  icon: "🎞️",
  description: "Culori spălate, îngălbenite, praf și zgârieturi mici",
  mount(el) {
    el.innerHTML = `<div class="tool-form">
      <label class="player-btn">Alege poza<input id="r-in" type="file" accept="${IMAGE_ACCEPT}" hidden></label>
      <div><div class="sub">Culori</div>${tabs("col", COLOR, "Culori")}</div>
      <div><label class="sub"><input id="r-cast" type="checkbox" checked> scoate tenta (galben, roșu, verde)</label></div>
      <div><div class="sub">Contrast: <span id="r-cv">mediu</span></div><input id="r-c" type="range" min="0" max="3" value="2"></div>
      <div><div class="sub">Praf și zgârieturi mici</div>${tabs("dust", Object.keys(DUST), "Puțin")}</div>
      <div><div class="sub">Claritate: <span id="r-sv">1</span></div><input id="r-s" type="range" min="0" max="3" step="0.5" value="1"></div>
      <div id="r-note" class="sub">Merge pe poze scanate sau fotografiate de pe hârtie. Fețele foarte șterse și rupturile mari nu le reface.</div>
      <button id="r-dl" type="button" class="player-btn" hidden>Descarcă</button>
    </div>
    <div id="r-cmp" class="cmp" hidden><img id="r-a" alt=""><div class="cmp-top"><img id="r-b" alt=""></div>
      <div class="cmp-line"></div><input id="r-x" type="range" min="0" max="100" value="50" aria-label="Înainte / după"></div>`;
    const $ = s => el.querySelector(s);
    const CLIP = [0, 0.002, 0.006, 0.015], CNAME = ["fără", "puțin", "mediu", "mult"];
    const opt = { col: "Culori", dust: "Puțin" };
    let img = null, name = "", out = null, timer = 0;

    async function go() {
      if (!img) return;
      $("#r-note").textContent = opt.dust === "Mult" ? "Repar… (la „Mult” durează câteva secunde)" : "Repar…";
      await new Promise(r => setTimeout(r, 30));
      const k = Math.min(1, MAXPX / Math.max(img.naturalWidth, img.naturalHeight));
      const c = Object.assign(document.createElement("canvas"), { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) });
      const x = c.getContext("2d");
      x.drawImage(img, 0, 0, c.width, c.height);
      const id = x.getImageData(0, 0, c.width, c.height), d = new Float32Array(id.data);
      if (DUST[opt.dust]) dust(d, c.width, c.height, DUST[opt.dust]);
      tone(d, opt.col === "Sepia" ? "Alb-negru" : opt.col);
      const clip = CLIP[$("#r-c").value];
      if (clip) levels(d, clip, $("#r-cast").checked && opt.col === "Culori");
      const s = +$("#r-s").value; if (s) sharpen(d, c.width, c.height, s * 0.35);
      if (opt.col === "Sepia") tone(d, "Sepia");
      id.data.set(d); // Uint8ClampedArray taie singur sub 0 și peste 255
      x.putImageData(id, 0, 0);
      out = await canvasBlob(c, "image/jpeg", 0.92);
      $("#r-b").src = URL.createObjectURL(out);
      $("#r-note").textContent = "Trage de bara de sub poză: stânga = după, dreapta = înainte.";
      $("#r-dl").hidden = false;
    }
    const later = () => { clearTimeout(timer); timer = setTimeout(go, 200); };

    $("#r-in").addEventListener("change", async e => {
      const f = e.target.files[0]; e.target.value = "";
      if (!f) return;
      try {
        const g = await openableImage(f);
        name = g.name; img = await loadImage(URL.createObjectURL(g));
        $("#r-a").src = img.src; $("#r-cmp").hidden = false;
        go();
      } catch { $("#r-note").textContent = `${f.name} nu se poate deschide.`; }
    });
    el.addEventListener("click", e => {
      const b = e.target.closest("[data-col],[data-dust]");
      if (!b) return;
      const k = b.dataset.col !== undefined ? "col" : "dust";
      opt[k] = b.dataset[k];
      el.querySelectorAll(`[data-${k}]`).forEach(x => x.classList.toggle("on", x === b));
      $("#r-cast").parentElement.hidden = opt.col !== "Culori";
      go();
    });
    $("#r-cast").addEventListener("change", go);
    $("#r-c").addEventListener("input", e => { $("#r-cv").textContent = CNAME[e.target.value]; later(); });
    $("#r-s").addEventListener("input", e => { $("#r-sv").textContent = e.target.value; later(); });
    const slide = () => { const v = $("#r-x").value;
      $(".cmp-top").style.clipPath = `inset(0 ${100 - v}% 0 0)`; $(".cmp-line").style.left = `${v}%`; };
    $("#r-x").addEventListener("input", slide); slide();
    $("#r-dl").addEventListener("click", () => download(out, renamed(name, "-reparata", ".jpg")));
  },
};
