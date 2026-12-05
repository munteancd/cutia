// Filigran: un text peste poze sau peste fiecare pagină dintr-un PDF.
// Textul se desenează ca imagine, așa că diacriticele merg și în PDF.
import { pdflib, pdfjs, readBytes, loadImage, canvasBlob, download, renamed, size, zip, openableImage, IMAGE_ACCEPT } from "./lib.js";

const PLACES = ["Repetat", "Colț", "Centru"];
const COLORS = { Alb: "255,255,255", Negru: "0,0,0" };

const tabs = (name, keys, on) =>
  `<div class="tabs">${keys.map(k => `<button type="button" data-${name}="${k}" class="${k === on ? "on" : ""}">${k}</button>`).join("")}</div>`;

// desenează filigranul pe un context de w×h
function mark(x, w, h, o) {
  if (!o.text.trim()) return;
  const fs = Math.max(8, Math.min(w, h) * o.size / 100);
  x.save();
  x.font = `600 ${fs}px system-ui, "Segoe UI", sans-serif`;
  x.fillStyle = `rgba(${COLORS[o.color]},${o.alpha})`;
  x.strokeStyle = `rgba(${COLORS[o.color === "Alb" ? "Negru" : "Alb"]},${o.alpha * 0.35})`; // contur subțire: se vede și pe fond de aceeași culoare
  x.lineWidth = fs / 22;
  x.textBaseline = "middle";
  const tw = x.measureText(o.text).width;
  const put = (cx, cy) => { x.strokeText(o.text, cx - tw / 2, cy); x.fillText(o.text, cx - tw / 2, cy); };
  if (o.place === "Colț") put(w - tw / 2 - fs * 0.6, h - fs * 0.9);
  else if (o.place === "Centru") { x.translate(w / 2, h / 2); x.rotate(-Math.atan2(h, w)); put(0, 0); }
  else {
    x.translate(w / 2, h / 2); x.rotate(-Math.PI / 6);
    const r = Math.hypot(w, h) / 2, dx = tw + fs * 2.5, dy = fs * 4;
    for (let y = -r, row = 0; y <= r; y += dy, row++)
      for (let cx = -r - (row % 2) * dx / 2; cx <= r + dx; cx += dx) put(cx, y);
  }
  x.restore();
}

export default {
  id: "filigran",
  name: "Filigran",
  icon: "©️",
  description: "Numele tău peste poze sau PDF, ca să nu ți le ia alții",
  mount(el) {
    el.innerHTML = `<div class="tool-form">
      <label class="player-btn">Alege poze sau un PDF<input id="f-in" type="file" accept="${IMAGE_ACCEPT},application/pdf" multiple hidden></label>
      <input id="f-text" class="search inline" placeholder="Textul, de ex. © Cristi Print 3D" value="© ">
      <div><div class="sub">Unde</div>${tabs("place", PLACES, "Repetat")}</div>
      <div><div class="sub">Culoare</div>${tabs("color", Object.keys(COLORS), "Alb")}</div>
      <div><div class="sub">Mărime: <span id="f-sv">6</span>%</div><input id="f-s" type="range" min="2" max="20" value="6"></div>
      <div><div class="sub">Vizibil: <span id="f-av">35</span>%</div><input id="f-a" type="range" min="10" max="90" value="35"></div>
      <div id="f-note" class="sub">Alege una sau mai multe poze, sau un PDF.</div>
      <button id="f-dl" type="button" class="player-btn" hidden>Descarcă</button>
    </div><canvas id="f-prev" class="wm-prev" hidden></canvas>`;
    const $ = s => el.querySelector(s);
    const o = { place: "Repetat", color: "Alb" };
    let files = [], first = null;
    const opts = () => ({ ...o, text: $("#f-text").value, size: +$("#f-s").value, alpha: $("#f-a").value / 100 });

    async function preview() {
      if (!first) return;
      const c = $("#f-prev"), k = Math.min(1, 900 / Math.max(first.width, first.height));
      c.width = first.width * k; c.height = first.height * k;
      const x = c.getContext("2d");
      x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(first, 0, 0, c.width, c.height);
      mark(x, c.width, c.height, opts());
      c.hidden = false;
    }

    const isPdf = f => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
    $("#f-in").addEventListener("change", async e => {
      files = [...e.target.files]; e.target.value = "";
      if (!files.length) return;
      if (files.some(isPdf)) files = [files.find(isPdf)]; // un PDF o dată
      try {
        if (isPdf(files[0])) {
          const doc = await (await pdfjs()).getDocument({ data: await readBytes(files[0]) }).promise;
          const page = await doc.getPage(1), vp = page.getViewport({ scale: 1.5 });
          first = Object.assign(document.createElement("canvas"), { width: vp.width, height: vp.height });
          await page.render({ canvasContext: first.getContext("2d"), viewport: vp }).promise;
          el.querySelector('[data-color="Negru"]').click(); // pe foaie albă se vede doar negru
          $("#f-note").textContent = `${files[0].name}: ${doc.numPages} ${doc.numPages === 1 ? "pagină" : "pagini"}. Mai jos e prima.`;
        } else {
          first = await loadImage(URL.createObjectURL(await openableImage(files[0])));
          $("#f-note").textContent = files.length > 1 ? `${files.length} poze. Mai jos e prima.` : "";
        }
        $("#f-dl").hidden = false; preview();
      } catch { $("#f-note").textContent = "Fișierul nu se poate deschide."; }
    });
    el.addEventListener("click", e => {
      const b = e.target.closest("[data-place],[data-color]");
      if (!b) return;
      const k = b.dataset.place !== undefined ? "place" : "color";
      o[k] = b.dataset[k];
      el.querySelectorAll(`[data-${k}]`).forEach(x => x.classList.toggle("on", x === b));
      preview();
    });
    $("#f-text").addEventListener("input", preview);
    $("#f-s").addEventListener("input", e => { $("#f-sv").textContent = e.target.value; preview(); });
    $("#f-a").addEventListener("input", e => { $("#f-av").textContent = e.target.value; preview(); });

    $("#f-dl").addEventListener("click", async () => {
      const op = opts();
      if (!op.text.trim()) { $("#f-note").textContent = "Scrie întâi textul."; return; }
      if (isPdf(files[0])) {
        const { PDFDocument } = await pdflib();
        const doc = await PDFDocument.load(await files[0].arrayBuffer(), { ignoreEncryption: true });
        const cache = new Map(); // același filigran pentru paginile de aceeași mărime
        for (const [n, page] of doc.getPages().entries()) {
          $("#f-note").textContent = `Pagina ${n + 1} din ${doc.getPageCount()}…`;
          let { width: w, height: h } = page.getSize();
          const rot = page.getRotation().angle % 360, turned = rot % 180 !== 0;
          const [vw, vh] = turned ? [h, w] : [w, h], key = `${vw}x${vh}`;
          if (!cache.has(key)) {
            const c = Object.assign(document.createElement("canvas"), { width: vw * 2, height: vh * 2 });
            mark(c.getContext("2d"), c.width, c.height, op);
            cache.set(key, await doc.embedPng(await (await canvasBlob(c, "image/png")).arrayBuffer()));
          }
          const img = cache.get(key), { degrees } = window.PDFLib;
          // pe paginile rotite desenăm întors, ca filigranul să stea drept pe ecran
          const at = { 0: [0, 0], 90: [w, 0], 180: [w, h], 270: [0, h] }[rot] || [0, 0];
          page.drawImage(img, { x: at[0], y: at[1], width: vw, height: vh, rotate: degrees(rot) });
        }
        download(await doc.save(), renamed(files[0].name, "-filigran", ".pdf"));
        $("#f-note").textContent = "Gata, PDF-ul s-a descărcat.";
        return;
      }
      const out = [];
      for (const [n, f] of files.entries()) {
        $("#f-note").textContent = `Poza ${n + 1} din ${files.length}…`;
        const g = await openableImage(f), img = await loadImage(URL.createObjectURL(g));
        const c = Object.assign(document.createElement("canvas"), { width: img.naturalWidth, height: img.naturalHeight });
        const x = c.getContext("2d");
        x.drawImage(img, 0, 0); mark(x, c.width, c.height, op);
        const type = /png|webp/.test(g.type) ? g.type : "image/jpeg";
        out.push({ name: renamed(g.name, "-filigran", { "image/png": ".png", "image/webp": ".webp" }[type] || ".jpg"), blob: await canvasBlob(c, type, 0.92) });
      }
      if (out.length === 1) download(out[0].blob, out[0].name);
      else download(await zip(out), "poze-filigran.zip");
      $("#f-note").textContent = `Gata, ${out.length === 1 ? "poza s-a descărcat" : `${out.length} poze în .zip`} (${size(out.reduce((s, x) => s + x.blob.size, 0))}).`;
    });
  },
};
