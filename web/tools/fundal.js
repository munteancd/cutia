// Scoate fundalul: un model AI (IS-Net, prin @imgly/background-removal) găsește obiectul, în browser, fără să plece poza.
// Prima dată descarcă modelul (câteva zeci de MB), apoi browserul îl ține minte. Rezultatul e o mască pe care o poți corecta cu pensula.
import { esc } from "../app.js";
import { IMAGE_ACCEPT, canvasBlob, download, loadImage, openableImage, renamed, zip } from "./lib.js";

const LIB = "https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm", MAX = 3000;
const BGS = { "Transparent": null, "Alb": "#ffffff", "Culoare": "pick" }, FRAMES = ["Ca în poză", "Strâns pe obiect", "Pătrat"], BRUSH = { "Fără pensulă": "", "Șterge": "del", "Adu înapoi": "add" };
const tabs = (name, keys, on) => `<div class="tabs">${keys.map(k => `<button type="button" data-${name}="${k}" class="${k === on ? "on" : ""}">${k}</button>`).join("")}</div>`;
const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });

// dreptunghiul în care se află obiectul, căutat pe o copie mică a măștii
function boundsOf(mask) {
  const k = Math.min(1, 400 / Math.max(mask.width, mask.height)), c = canvas(mask.width * k, mask.height * k), g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(mask, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return x1 < 0 ? null : { x: x0 / k, y: y0 / k, w: (x1 - x0 + 1) / k, h: (y1 - y0 + 1) / k };
}

export default {
  id: "fundal",
  name: "Scoate fundalul",
  icon: "✂️",
  description: "Rămâne doar obiectul, pe transparent, alb sau altă culoare",
  mount(el) {
    el.innerHTML = `<div class="tool-form">
      <div id="f-drop" class="drop">Trage aici una sau mai multe poze, lipește cu <b>Ctrl+V</b>, ori <label class="link">alege-le<input id="f-in" type="file" accept="${IMAGE_ACCEPT}" multiple hidden></label></div>
      <div id="f-note" class="sub">Pozele nu pleacă de pe aparatul tău. Prima dată se descarcă modelul care recunoaște obiectul, deci durează mai mult.</div>
      <div id="f-opts" hidden><div class="sub">Fundalul nou</div><div class="ins-bar">${tabs("bg", Object.keys(BGS), "Transparent")}<input type="color" id="f-col" value="#dfe6ee" aria-label="Culoarea fundalului" hidden></div>
        <div class="sub">Încadrare</div>${tabs("fr", FRAMES, "Ca în poză")}
        <p><label><input type="checkbox" id="f-sh"> Umbră moale sub obiect</label></p>
        <div class="sub">Corectează cu pensula</div><div class="ins-bar">${tabs("br", Object.keys(BRUSH), "Fără pensulă")}<label id="f-szb" hidden>Mărime <input type="range" id="f-sz" min="1" max="20" value="5"></label></div>
        <button id="f-dl" type="button" class="player-btn"></button></div>
    </div>
    <canvas id="f-cv" class="ed-cv chess" hidden></canvas>
    <div id="f-list" class="thumbs"></div>`;
    const $ = s => el.querySelector(s), off = new AbortController(), on = { signal: off.signal }, note = t => { $("#f-note").textContent = t; };
    const opt = { bg: "Transparent", fr: "Ca în poză", br: "Fără pensulă" }; let list = [], cur = null, queue = Promise.resolve(), left = 0, painting = false, view = null;

    const color = () => BGS[opt.bg] === "pick" ? $("#f-col").value : BGS[opt.bg];
    function cutOut(p) { const g = p.cut.getContext("2d"); g.globalCompositeOperation = "copy"; g.drawImage(p.img, 0, 0); g.globalCompositeOperation = "destination-in"; g.drawImage(p.mask, 0, 0); g.globalCompositeOperation = "source-over"; }
    function frameOf(p) {
      const all = { x: 0, y: 0, w: p.img.width, h: p.img.height }, b = p.box; if (!b || opt.fr === "Ca în poză") return all;
      const m = Math.max(b.w, b.h) * 0.08, cx = b.x + b.w / 2, cy = b.y + b.h / 2, sq = opt.fr === "Pătrat", side = Math.max(b.w, b.h) + 2 * m, w = sq ? side : b.w + 2 * m, h = sq ? side : b.h + 2 * m;
      return { x: cx - w / 2, y: cy - h / 2, w, h };
    }
    function render(p, max = Infinity, brush = false) {
      const f = brush ? { x: 0, y: 0, w: p.img.width, h: p.img.height } : frameOf(p), k = Math.min(1, max / Math.max(f.w, f.h)), c = canvas(f.w * k, f.h * k), g = c.getContext("2d"), bg = color();
      if (bg) { g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); }
      g.setTransform(k, 0, 0, k, -f.x * k, -f.y * k);
      if (brush && BRUSH[opt.br] === "add") { g.globalAlpha = 0.3; g.drawImage(p.img, 0, 0); g.globalAlpha = 1; } // ce lipsește se vede șters
      if ($("#f-sh").checked) { const s = Math.max(p.box?.w ?? 0, p.box?.h ?? 0) * k; g.shadowColor = "rgba(0,0,0,.4)"; g.shadowBlur = s * 0.04; g.shadowOffsetY = s * 0.02; }
      g.drawImage(p.cut, 0, 0); return { c, k, f };
    }
    function show() {
      const cv = $("#f-cv"); cv.hidden = $("#f-opts").hidden = !cur; if (!cur) return;
      const brush = !!BRUSH[opt.br], r = render(cur, 1100, brush); view = r; cv.width = r.c.width; cv.height = r.c.height; cv.getContext("2d").drawImage(r.c, 0, 0); cv.style.cursor = brush ? "crosshair" : "default";
      $("#f-col").hidden = BGS[opt.bg] !== "pick"; $("#f-szb").hidden = !brush;
    }
    function thumbs() {
      $("#f-list").innerHTML = list.map((p, i) => `<div class="thumb${p === cur ? " on" : ""}"><img class="chess" src="${p.url}" alt="" data-a="pick" data-i="${i}"><div class="thumb-bar"><span title="${esc(p.name)}">${p.done ? "gata" : p.bad ? "n-a mers" : "lucrez…"}</span><button type="button" data-a="del" data-i="${i}" title="Scoate">×</button></div></div>`).join("");
      const n = list.filter(p => p.done).length; $("#f-dl").textContent = n > 1 ? `Descarcă toate (${n}, .zip)` : "Descarcă"; $("#f-dl").disabled = !n;
    }
    async function thumbOf(p) { const old = p.url; p.url = URL.createObjectURL(await canvasBlob(render(p, 320).c, "image/png")); URL.revokeObjectURL(old); }

    async function work(p) {
      try {
        note(`Pregătesc ${p.name}…`);
        const { removeBackground } = await import(LIB), src = await canvasBlob(p.img, "image/png");
        const out = await removeBackground(src, { model: "isnet_fp16", output: { format: "image/png" }, progress: (key, at, all) => {
          if (/^fetch/.test(key)) note(`Descarc modelul (doar prima dată)… ${Math.round(at / all * 100)}%`); else note(`Caut obiectul în ${p.name}…`); } });
        const url = URL.createObjectURL(out), img = await loadImage(url); p.mask = canvas(p.img.width, p.img.height); p.mask.getContext("2d").drawImage(img, 0, 0, p.mask.width, p.mask.height); URL.revokeObjectURL(url);
        p.cut = canvas(p.img.width, p.img.height); cutOut(p); p.box = boundsOf(p.mask); p.done = true; if (!p.box) note(`În ${p.name} n-am găsit un obiect clar. Îl poți aduce înapoi cu pensula.`);
        await thumbOf(p); if (off.signal.aborted) return; if (!cur && list.includes(p)) cur = p;
      } catch (err) { console.error(err); p.bad = true; }
      left--; if (off.signal.aborted) return; thumbs(); show();
      if (p.bad) note(`${p.name} n-a mers. Verifică netul (modelul se descarcă prima dată) și mai încearcă.`); else if (!left && p.box) note("Gata. Dacă a rămas ceva în plus sau lipsește o bucată, corectează cu pensula.");
    }
    async function add(files) {
      for (const f of files) {
        try {
          const g = await openableImage(f), url = URL.createObjectURL(g), im = await loadImage(url), k = Math.min(1, MAX / Math.max(im.naturalWidth, im.naturalHeight)), c = canvas(im.naturalWidth * k, im.naturalHeight * k);
          c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); const p = { name: g.name || "captura.png", img: c, url }; list.push(p); left++; thumbs(); queue = queue.then(() => list.includes(p) && !off.signal.aborted ? work(p) : void left--);
        } catch { note(`${f.name} nu se poate deschide.`); }
      }
    }
    $("#f-in").addEventListener("change", e => { const f = [...e.target.files]; e.target.value = ""; add(f); });
    const drop = $("#f-drop");
    drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); }); drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); add([...e.dataTransfer.files]); });
    addEventListener("paste", e => { const f = [...e.clipboardData.files].filter(x => x.type.startsWith("image/")); if (f.length) add(f); }, on);
    el.addEventListener("click", e => {
      const b = e.target.closest("[data-bg],[data-fr],[data-br]"); if (!b) return; const k = ["bg", "fr", "br"].find(k => b.dataset[k] !== undefined);
      opt[k] = b.dataset[k]; el.querySelectorAll(`[data-${k}]`).forEach(x => x.classList.toggle("on", x === b)); show();
    });
    $("#f-col").addEventListener("input", show); $("#f-sh").addEventListener("change", show);
    $("#f-list").addEventListener("click", e => {
      const b = e.target.closest("[data-a]"); if (!b) return; const p = list[+b.dataset.i];
      if (b.dataset.a === "del") { list = list.filter(x => x !== p); URL.revokeObjectURL(p.url); if (cur === p) cur = list.find(x => x.done) ?? null; } else if (p.done) cur = p; thumbs(); show();
    });

    const cv = $("#f-cv");
    cv.addEventListener("pointerdown", e => {
      const mode = BRUSH[opt.br]; if (!mode || !cur) return; e.preventDefault(); cv.setPointerCapture(e.pointerId); painting = true;
      const p = cur, g = p.mask.getContext("2d"), R = Math.max(p.img.width, p.img.height) * $("#f-sz").value / 200, at = ev => { const r = cv.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width * p.img.width, (ev.clientY - r.top) / r.height * p.img.height]; };
      let last = at(e), due = false;
      const line = to => { g.globalCompositeOperation = mode === "del" ? "destination-out" : "source-over"; g.strokeStyle = "#000"; g.lineWidth = 2 * R; g.lineCap = "round"; g.beginPath(); g.moveTo(...last); g.lineTo(to[0] + 0.01, to[1]); g.stroke(); last = to; if (!due) { due = true; requestAnimationFrame(() => { due = false; cutOut(p); if (cur === p) show(); }); } };
      line(last); cv.onpointermove = ev => line(at(ev));
      cv.onpointerup = cv.onpointercancel = async () => { cv.onpointermove = cv.onpointerup = null; painting = false; cutOut(p); p.box = boundsOf(p.mask); await thumbOf(p); thumbs(); show(); };
    });
    $("#f-dl").addEventListener("click", async () => {
      const type = color() ? "image/jpeg" : "image/png", out = [];
      for (const p of list.filter(p => p.done)) out.push({ name: renamed(p.name, "-decupat", color() ? ".jpg" : ".png"), blob: await canvasBlob(render(p).c, type, 0.93) });
      if (out.length === 1) download(out[0].blob, out[0].name); else if (out.length) download(await zip(out), "decupate.zip"); note("S-a descărcat.");
    });
    addEventListener("hashchange", () => { off.abort(); list.forEach(p => URL.revokeObjectURL(p.url)); }, on);
  },
};
