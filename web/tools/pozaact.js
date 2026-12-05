// Poză de act: încadrezi capul în ghidaj, iese poza la mărimea exactă și o foaie
// cu mai multe, de printat acasă (A4, PDF) sau la un automat foto (10×15 cm).
import { pdflib, loadImage, canvasBlob, download, renamed, openableImage, IMAGE_ACCEPT } from "./lib.js";

// w×h în mm; capul (creștet → bărbie) între top și chin, în mm de sus
const SIZES = {
  "Pașaport 3,5×4,5": { w: 35, h: 45, top: 4.5, chin: 38.5, note: "pașaport, viză, majoritatea actelor din UE" },
  "Legitimație 3×4": { w: 30, h: 40, top: 4, chin: 32, note: "legitimații, abonamente, dosare" },
  "SUA 5×5 (2×2 in)": { w: 51, h: 51, top: 7, chin: 38, note: "viză și pașaport SUA" },
};
const DPI = 300, MM = DPI / 25.4;

const tabs = (name, keys, on) =>
  `<div class="tabs">${keys.map(k => `<button type="button" data-${name}="${k}" class="${k === on ? "on" : ""}">${k}</button>`).join("")}</div>`;

export default {
  id: "pozaact",
  name: "Poză de act",
  icon: "📸",
  description: "Poză de pașaport sau legitimație + foaie de printat",
  mount(el) {
    el.innerHTML = `<div class="tool-form">
      <label class="player-btn">Alege poza<input id="i-in" type="file" accept="${IMAGE_ACCEPT}" hidden></label>
      <div><div class="sub">Mărime</div>${tabs("sz", Object.keys(SIZES), "Pașaport 3,5×4,5")}<div id="i-sn" class="sub"></div></div>
      <div id="i-note" class="sub">Fă poza pe un perete alb, cu lumină din față, fără umbre. Ține telefonul la nivelul ochilor.</div>
    </div>
    <div id="i-ed" class="id-ed" hidden>
      <canvas id="i-cv" class="id-cv"></canvas>
      <div class="tool-form">
        <div class="sub">Trage de poză ca să muți capul. Creștetul pe linia de sus, bărbia pe cea de jos.</div>
        <div><div class="sub">Mărire</div><input id="i-z" type="range" min="1" max="5" step="0.01" value="1.6"></div>
        <div><div class="sub">Luminozitate</div><input id="i-b" type="range" min="70" max="140" value="100"></div>
        <div><label class="sub"><input id="i-g" type="checkbox" checked> arată ghidajul</label></div>
        <button id="i-one" type="button" class="player-btn">Poza (JPG)</button>
        <button id="i-a4" type="button" class="player-btn">Foaie A4 (PDF)</button>
        <button id="i-10" type="button" class="player-btn">Foaie 10×15 (JPG)</button>
        <div id="i-res" class="sub"></div>
      </div>
    </div>`;
    const $ = s => el.querySelector(s);
    let sz = "Pașaport 3,5×4,5", img = null, name = "", cx = 0, cy = 0;
    const S = () => SIZES[sz];

    // desenează poza încadrată pe W×H px
    function render(x, W, H, guide) {
      const s = Math.max(W / img.naturalWidth, H / img.naturalHeight) * +$("#i-z").value;
      x.fillStyle = "#fff"; x.fillRect(0, 0, W, H);
      x.filter = `brightness(${$("#i-b").value}%)`;
      x.drawImage(img, W / 2 - cx * s, H / 2 - cy * s, img.naturalWidth * s, img.naturalHeight * s);
      x.filter = "none";
      if (!guide) return;
      const k = H / S().h, t = S().top * k, c = S().chin * k;
      x.strokeStyle = "rgba(74,125,255,.9)"; x.lineWidth = 2; x.setLineDash([6, 5]);
      x.beginPath(); x.moveTo(0, t); x.lineTo(W, t); x.moveTo(0, c); x.lineTo(W, c); x.stroke();
      x.setLineDash([]); x.strokeStyle = "rgba(255,255,255,.6)";
      x.beginPath(); x.ellipse(W / 2, (t + c) / 2, (c - t) * 0.37, (c - t) / 2, 0, 0, 2 * Math.PI); x.stroke();
    }
    const show = () => {
      if (!img) return;
      const cv = $("#i-cv"); cv.width = 320; cv.height = Math.round(320 * S().h / S().w);
      render(cv.getContext("2d"), cv.width, cv.height, $("#i-g").checked);
    };
    const sizeNote = () => { $("#i-sn").textContent = `${S().w}×${S().h} mm · ${S().note}`; };
    sizeNote();

    $("#i-in").addEventListener("change", async e => {
      const f = e.target.files[0]; e.target.value = "";
      if (!f) return;
      try {
        const g = await openableImage(f);
        name = g.name; img = await loadImage(URL.createObjectURL(g));
        cx = img.naturalWidth / 2; cy = img.naturalHeight * 0.42;
        $("#i-ed").hidden = false; show();
      } catch { $("#i-note").textContent = `${f.name} nu se poate deschide.`; }
    });
    el.addEventListener("click", e => {
      const b = e.target.closest("[data-sz]");
      if (!b) return;
      sz = b.dataset.sz;
      el.querySelectorAll("[data-sz]").forEach(x => x.classList.toggle("on", x === b));
      sizeNote(); show();
    });
    ["#i-z", "#i-b"].forEach(s => $(s).addEventListener("input", show));
    $("#i-g").addEventListener("change", show);

    const cv = $("#i-cv");
    cv.addEventListener("pointerdown", e => {
      e.preventDefault(); cv.setPointerCapture(e.pointerId);
      const s = Math.max(cv.clientWidth / img.naturalWidth, cv.clientHeight / img.naturalHeight) * +$("#i-z").value;
      let px = e.clientX, py = e.clientY;
      const move = ev => { cx -= (ev.clientX - px) / s; cy -= (ev.clientY - py) / s; px = ev.clientX; py = ev.clientY; show(); };
      const up = () => { cv.removeEventListener("pointermove", move); cv.removeEventListener("pointerup", up); };
      cv.addEventListener("pointermove", move); cv.addEventListener("pointerup", up);
    });
    cv.addEventListener("wheel", e => {
      e.preventDefault();
      const z = $("#i-z"); z.value = Math.min(5, Math.max(1, +z.value * (e.deltaY < 0 ? 1.05 : 0.95))); show();
    }, { passive: false });

    // poza la mărimea reală, 300 dpi
    const photo = () => {
      const c = Object.assign(document.createElement("canvas"), { width: Math.round(S().w * MM), height: Math.round(S().h * MM) });
      render(c.getContext("2d"), c.width, c.height, false);
      return c;
    };
    // câte încap pe o foaie W×H mm, cu 3 mm între ele și margine
    const grid = (W, H, m) => {
      const g = 3, nx = Math.floor((W - 2 * m + g) / (S().w + g)), ny = Math.floor((H - 2 * m + g) / (S().h + g));
      const ox = (W - nx * S().w - (nx - 1) * g) / 2, oy = (H - ny * S().h - (ny - 1) * g) / 2, out = [];
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out.push([ox + i * (S().w + g), oy + j * (S().h + g)]);
      return out;
    };
    const res = t => { $("#i-res").textContent = t; };

    $("#i-one").addEventListener("click", async () => {
      download(await canvasBlob(photo(), "image/jpeg", 0.95), renamed(name, `-act-${S().w}x${S().h}`, ".jpg"));
      res(`O poză de ${S().w}×${S().h} mm, la 300 dpi.`);
    });
    $("#i-a4").addEventListener("click", async () => {
      const { PDFDocument, rgb } = await pdflib(), pt = 72 / 25.4;
      const doc = await PDFDocument.create(), page = doc.addPage([210 * pt, 297 * pt]);
      const jpg = await doc.embedJpg(await (await canvasBlob(photo(), "image/jpeg", 0.95)).arrayBuffer());
      const spots = grid(210, 297, 10);
      for (const [x, y] of spots) {
        page.drawImage(jpg, { x: x * pt, y: (297 - y - S().h) * pt, width: S().w * pt, height: S().h * pt });
        page.drawRectangle({ x: x * pt, y: (297 - y - S().h) * pt, width: S().w * pt, height: S().h * pt, borderColor: rgb(0.8, 0.8, 0.8), borderWidth: 0.3 });
      }
      download(await doc.save(), renamed(name, "-act-A4", ".pdf"));
      res(`${spots.length} poze pe A4. La print alege „Mărime reală” / 100%, nu „Potrivește în pagină”.`);
    });
    $("#i-10").addEventListener("click", async () => {
      const W = 102, H = 152, c = Object.assign(document.createElement("canvas"), { width: Math.round(W * MM), height: Math.round(H * MM) });
      const x = c.getContext("2d"), p = photo();
      x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
      x.strokeStyle = "#ccc"; x.lineWidth = 1;
      const spots = grid(W, H, 3);
      for (const [a, b] of spots) { x.drawImage(p, a * MM, b * MM, p.width, p.height); x.strokeRect(a * MM, b * MM, p.width, p.height); }
      download(await canvasBlob(c, "image/jpeg", 0.95), renamed(name, "-act-10x15", ".jpg"));
      res(`${spots.length} poze pe o foaie 10×15 cm (300 dpi), bună de dus la un automat foto.`);
    });
  },
};
