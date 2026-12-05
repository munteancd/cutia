// Poză → contur vectorial (SVG sau DXF), pentru 3D print, laser, CAD.
// Alb-negru: prag → urmărire contur (ImageTracer, domeniu public) → SVG/DXF în milimetri.
// Culori: câteva culori → SVG (logo, autocolant).
import { loadScript, loadImage, download, renamed, openableImage, IMAGE_ACCEPT } from "./lib.js";

const TRACER = "https://cdn.jsdelivr.net/npm/imagetracerjs@1.2.6/imagetracer_v1.2.6.js";
const MAXPX = 1000; // mai mare = mai lent și nu mai fin la print
const DETAIL = { // pathomit = pete mai mici de atâția pixeli dispar; ltres/qtres = cât de lin
  "Neted": { pathomit: 16, ltres: 2, qtres: 2 },
  "Mediu": { pathomit: 8, ltres: 1, qtres: 1 },
  "Fin": { pathomit: 2, ltres: 0.5, qtres: 0.5 },
};

// pragul automat (Otsu): desparte cel mai bine închisul de deschis
function otsu(gray) {
  const h = new Array(256).fill(0);
  for (const v of gray) h[v]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * h[i];
  let sb = 0, wb = 0, best = 0, t = 128;
  for (let i = 0; i < 256; i++) {
    wb += h[i]; if (!wb) continue;
    const wf = gray.length - wb; if (!wf) break;
    sb += i * h[i];
    const mb = sb / wb, mf = (sum - sb) / wf, v = wb * wf * (mb - mf) ** 2;
    if (v > best) { best = v; t = i; }
  }
  return t;
}

const tabs = (name, keys, on) =>
  `<div class="tabs">${keys.map(k => `<button type="button" data-${name}="${k}" class="${k === on ? "on" : ""}">${k}</button>`).join("")}</div>`;

// un contur din ImageTracer → listă de puncte (curbele Q le împart în 6 bucăți)
function points(path) {
  const pts = [[path.segments[0].x1, path.segments[0].y1]];
  for (const s of path.segments) {
    if (s.type === "L") pts.push([s.x2, s.y2]);
    else for (let k = 1; k <= 6; k++) {
      const t = k / 6, u = 1 - t;
      pts.push([u * u * s.x1 + 2 * u * t * s.x2 + t * t * s.x3, u * u * s.y1 + 2 * u * t * s.y2 + t * t * s.y3]);
    }
  }
  return pts;
}

function svgFromLayer(layer, w, h, mm) {
  const k = mm / w, f = v => +(v * k).toFixed(3);
  const d = p => `M${f(p.segments[0].x1)} ${f(p.segments[0].y1)}` + p.segments.map(s => s.type === "L"
    ? ` L${f(s.x2)} ${f(s.y2)}` : ` Q${f(s.x2)} ${f(s.y2)} ${f(s.x3)} ${f(s.y3)}`).join("") + " Z";
  const paths = layer.filter(p => !p.isholepath)
    .map(p => d(p) + " " + p.holechildren.map(i => d(layer[i])).join(" "));
  const H = f(h);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${mm}mm" height="${H}mm" viewBox="0 0 ${mm} ${H}">` +
    `<path fill="#000" fill-rule="evenodd" d="${paths.join(" ")}"/></svg>`;
}

// DXF R12 simplu: fiecare contur e o polilinie închisă, în mm, cu Y în sus
function dxfFromLayer(layer, w, h, mm) {
  const k = mm / w, out = ["0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", "4", "0", "ENDSEC",
    "0", "SECTION", "2", "ENTITIES"];
  for (const p of layer) {
    out.push("0", "POLYLINE", "8", "0", "66", "1", "70", "1");
    for (const [x, y] of points(p)) out.push("0", "VERTEX", "8", "0", "10", (x * k).toFixed(3), "20", ((h - y) * k).toFixed(3));
    out.push("0", "SEQEND");
  }
  out.push("0", "ENDSEC", "0", "EOF");
  return out.join("\n");
}

export default {
  id: "vector",
  name: "Poză în SVG / DXF",
  icon: "✒️",
  description: "Desen, logo sau siluetă → contur pentru 3D print, laser, CAD",
  mount(el) {
    el.innerHTML = `<div class="tool-form">
      <div id="v-drop" class="drop">Trage aici o poză, lipește cu <b>Ctrl+V</b>, sau
        <label class="link">alege fișierul<input id="v-in" type="file" accept="${IMAGE_ACCEPT}" hidden></label></div>
      <div>${tabs("mode", ["Alb-negru", "Culori"], "Alb-negru")}</div>
      <div id="v-bw"><div class="sub">Prag: <span id="v-tv">auto</span> · <label><input id="v-inv" type="checkbox"> inversează</label></div>
        <input id="v-t" type="range" min="1" max="254" value="128"></div>
      <div id="v-col" hidden><div class="sub">Culori: <span id="v-nv">4</span></div><input id="v-n" type="range" min="2" max="16" value="4"></div>
      <div><div class="sub">Detaliu</div>${tabs("det", Object.keys(DETAIL), "Mediu")}</div>
      <div><span class="sub">Lățime</span> <input id="v-mm" type="number" min="1" step="1" value="100" style="width:90px"> <span class="sub">mm</span></div>
      <div id="v-note" class="sub">Merge cel mai bine pe desene, logo-uri și siluete pe fond deschis. Pozele „normale” ies ca un afiș.</div>
      <button id="v-svg" type="button" class="player-btn" hidden>Descarcă SVG</button>
        <button id="v-dxf" type="button" class="player-btn" hidden>Descarcă DXF</button>
    </div>
    <div id="v-prev" class="vec-prev" hidden><div><div class="sub">Original</div><img id="v-img" alt=""></div>
      <div><div class="sub">Contur</div><div id="v-out" class="vec-out"></div></div></div>`;
    const $ = s => el.querySelector(s);
    const opt = { mode: "Alb-negru", det: "Mediu" };
    let src = null, name = "", gray = null, cv = null, auto = true, res = null, timer = 0;

    async function open(file) {
      if (!file) return;
      try {
        const f = await openableImage(file);
        name = f.name;
        const img = await loadImage(URL.createObjectURL(f));
        const k = Math.min(1, MAXPX / Math.max(img.naturalWidth, img.naturalHeight));
        cv = Object.assign(document.createElement("canvas"), { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) });
        const x = cv.getContext("2d");
        x.fillStyle = "#fff"; x.fillRect(0, 0, cv.width, cv.height); // transparent = fond
        x.drawImage(img, 0, 0, cv.width, cv.height);
        src = x.getImageData(0, 0, cv.width, cv.height);
        gray = new Uint8Array(cv.width * cv.height);
        for (let i = 0; i < gray.length; i++) gray[i] = (src.data[4 * i] * 299 + src.data[4 * i + 1] * 587 + src.data[4 * i + 2] * 114) / 1000;
        auto = true;
        $("#v-img").src = img.src;
        $("#v-prev").hidden = false;
        go();
      } catch { $("#v-note").textContent = `${file.name} nu se poate deschide.`; }
    }

    async function go() {
      if (!src) return;
      $("#v-note").textContent = "Desenez conturul…";
      await loadScript(TRACER);
      await new Promise(r => setTimeout(r)); // lasă mesajul să apară
      const T = window.ImageTracer, det = DETAIL[opt.det], w = cv.width, h = cv.height;
      if (opt.mode === "Alb-negru") {
        if (auto) { const t = otsu(gray); $("#v-t").value = t; }
        const t = +$("#v-t").value, inv = $("#v-inv").checked;
        $("#v-tv").textContent = auto ? `auto (${t})` : t;
        const bw = new ImageData(w, h);
        for (let i = 0; i < gray.length; i++) {
          const v = (gray[i] < t) !== inv ? 0 : 255;
          bw.data[4 * i] = bw.data[4 * i + 1] = bw.data[4 * i + 2] = v; bw.data[4 * i + 3] = 255;
        }
        const td = T.imagedataToTracedata(bw, { ...det, colorsampling: 0, numberofcolors: 2, colorquantcycles: 1,
          pal: [{ r: 0, g: 0, b: 0, a: 255 }, { r: 255, g: 255, b: 255, a: 255 }] });
        const layer = td.layers[0];
        res = { layer, w, h };
        $("#v-out").innerHTML = svgFromLayer(layer, w, h, 100);
        $("#v-note").textContent = layer.length ? `${layer.length} contururi.` : "N-a ieșit niciun contur: mută pragul sau bifează „inversează”.";
        $("#v-dxf").hidden = !layer.length;
        $("#v-svg").hidden = !layer.length;
      } else {
        const n = +$("#v-n").value;
        const svg = T.imagedataToSVG(src, { ...det, numberofcolors: n, colorsampling: 2, strokewidth: 0, viewbox: true });
        res = { svg, w, h };
        $("#v-out").innerHTML = svg;
        $("#v-note").textContent = `${n} culori. DXF are doar alb-negru.`;
        $("#v-svg").hidden = false; $("#v-dxf").hidden = true;
      }
    }
    const later = () => { clearTimeout(timer); timer = setTimeout(go, 250); };

    el.addEventListener("click", e => {
      const b = e.target.closest("[data-mode],[data-det]");
      if (!b) return;
      const k = b.dataset.mode !== undefined ? "mode" : "det";
      opt[k] = b.dataset[k];
      el.querySelectorAll(`[data-${k}]`).forEach(x => x.classList.toggle("on", x === b));
      $("#v-bw").hidden = opt.mode !== "Alb-negru"; $("#v-col").hidden = opt.mode === "Alb-negru";
      go();
    });
    $("#v-t").addEventListener("input", () => { auto = false; $("#v-tv").textContent = $("#v-t").value; later(); });
    $("#v-inv").addEventListener("change", go);
    $("#v-n").addEventListener("input", () => { $("#v-nv").textContent = $("#v-n").value; later(); });
    $("#v-in").addEventListener("change", e => { open(e.target.files[0]); e.target.value = ""; });
    const drop = $("#v-drop");
    drop.addEventListener("dragover", e => e.preventDefault());
    drop.addEventListener("drop", e => { e.preventDefault(); open(e.dataTransfer.files[0]); });
    const paste = e => { if (!el.isConnected) return removeEventListener("paste", paste);
      const f = [...e.clipboardData.files].find(f => f.type.startsWith("image/")); if (f) open(f); };
    addEventListener("paste", paste);

    const mm = () => Math.max(1, +$("#v-mm").value || 100);
    $("#v-svg").addEventListener("click", () => {
      const svg = res.layer ? svgFromLayer(res.layer, res.w, res.h, mm())
        : res.svg.replace(/<svg /, `<svg width="${mm()}mm" height="${+(mm() * res.h / res.w).toFixed(2)}mm" `);
      download(new Blob([svg], { type: "image/svg+xml" }), renamed(name, "", ".svg"));
      $("#v-note").textContent = `SVG descărcat, ${mm()} × ${(mm() * res.h / res.w).toFixed(1)} mm.`;
    });
    $("#v-dxf").addEventListener("click", () => {
      download(new Blob([dxfFromLayer(res.layer, res.w, res.h, mm())], { type: "application/dxf" }), renamed(name, "", ".dxf"));
      $("#v-note").textContent = `DXF descărcat, ${mm()} × ${(mm() * res.h / res.w).toFixed(1)} mm.`;
    });
  },
};
