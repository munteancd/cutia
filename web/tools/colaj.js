// Colaj foto: până la 12 poze într-una singură, pentru postări sau pentru print.
import { IMAGE_ACCEPT, canvasBlob, download, loadImage, openableImage } from "./lib.js";

const SIZES = { "Pătrat": [1080, 1080], "Postare 4:5": [1080, 1350], "Story": [1080, 1920], "Lat 16:9": [1920, 1080], "Foto 10×15": [1800, 1200], "Foto 15×10": [1200, 1800], "A4": [2480, 3508], "A4 culcat": [3508, 2480] };
const LAYOUTS = ["Grilă", "Una mare", "Șir"], MAX = 12;
const tabs = (name, keys, on) => `<div class="tabs">${keys.map(k => `<button type="button" data-${name}="${k}" class="${k === on ? "on" : ""}">${k}</button>`).join("")}</div>`;

// n căsuțe într-un dreptunghi, pe rânduri, cât mai aproape de proporția pozelor
export function grid(n, X, Y, W, H, want = 1.2) {
  let best = null;
  for (let rows = 1; rows <= n; rows++) {
    const per = Array.from({ length: rows }, (_, r) => Math.floor(n / rows) + (r < n % rows ? 1 : 0)), cost = per.reduce((s, c) => s + c * Math.abs(Math.log(W / c / (H / rows) / want)), 0);
    if (!best || cost < best.cost) best = { cost, per, rows };
  }
  return best.per.flatMap((c, r) => Array.from({ length: c }, (_, i) => ({ x: X + W * i / c, y: Y + H * r / best.rows, w: W / c, h: H / best.rows })));
}
export function place(kind, n, W, H, want) {
  if (n < 2 || kind === "Grilă") return grid(n, 0, 0, W, H, want);
  if (kind === "Șir") return Array.from({ length: n }, (_, i) => W >= H ? { x: W * i / n, y: 0, w: W / n, h: H } : { x: 0, y: H * i / n, w: W, h: H / n });
  const k = n === 2 ? 0.6 : 0.64;
  return W > H ? [{ x: 0, y: 0, w: W * k, h: H }, ...grid(n - 1, W * k, 0, W * (1 - k), H, want)] : [{ x: 0, y: 0, w: W, h: H * k }, ...grid(n - 1, 0, H * k, W, H * (1 - k), want)];
}

export default {
  id: "colaj",
  name: "Colaj foto",
  icon: "🖼️",
  description: "Mai multe poze într-una, pentru postare sau print",
  mount(el) {
    el.innerHTML = `<div class="tool-form">
      <div id="j-drop" class="drop">Trage aici pozele (până la ${MAX}), ori <label class="link">alege-le<input id="j-in" type="file" accept="${IMAGE_ACCEPT}" multiple hidden></label></div>
      <div id="j-note" class="sub">Pozele nu pleacă de pe aparatul tău.</div>
      <div id="j-opts" hidden><div class="sub">Mărime</div>${tabs("sz", Object.keys(SIZES), "Pătrat")}<div class="sub">Așezare</div>${tabs("ly", LAYOUTS, "Grilă")}
        <div class="ins-bar" style="margin-top:10px"><label>Spațiu <input type="range" id="j-gap" min="0" max="50" value="12"></label><label>Colțuri <input type="range" id="j-rad" min="0" max="50" value="0"></label><label>Culoarea dintre poze <input type="color" id="j-bg" value="#ffffff"></label></div>
        <div class="ins-bar"><button id="j-dl" type="button" class="player-btn">Descarcă colajul</button><span></span><label id="j-zb">Mărește poza aleasă <input type="range" id="j-z" min="1" max="4" step="0.02" value="1"></label></div></div>
    </div>
    <canvas id="j-cv" class="ed-cv" style="cursor:grab" hidden></canvas><div id="j-list" class="thumbs"></div>`;
    const $ = s => el.querySelector(s), opt = { sz: "Pătrat", ly: "Grilă" }; let list = [], cur = 0; // { img, url, cx, cy: punctul din mijloc, 0…1, z: mărirea }
    const cells = (W, H) => { const r = list.map(p => p.img.naturalWidth / p.img.naturalHeight).sort((a, b) => a - b); return place(opt.ly, list.length, W, H, r[Math.floor(r.length / 2)]); };
    // căsuța cu spațiul scos: marginea din jur e la fel de lată ca spațiul dintre poze
    const inner = (c, W, H, gap) => { const k = q => gap + q * (1 - gap / W), v = q => gap + q * (1 - gap / H); return { x: k(c.x), y: v(c.y), w: k(c.x + c.w) - gap - k(c.x), h: v(c.y + c.h) - gap - v(c.y) }; };
    const scale = (p, c) => Math.max(c.w / p.img.naturalWidth, c.h / p.img.naturalHeight) * p.z;
    function clamp(p, c) { const s = scale(p, c), hx = c.w / 2 / s / p.img.naturalWidth, hy = c.h / 2 / s / p.img.naturalHeight; p.cx = Math.max(hx, Math.min(1 - hx, p.cx)); p.cy = Math.max(hy, Math.min(1 - hy, p.cy)); }
    function boxes(W, H) { const gap = $("#j-gap").value / 1000 * Math.min(W, H); return cells(W, H).map(c => inner(c, W, H, gap)); }
    function render(W, H, mark) {
      const c = Object.assign(document.createElement("canvas"), { width: W, height: H }), g = c.getContext("2d"), rad = $("#j-rad").value / 100; g.fillStyle = $("#j-bg").value; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = "high";
      boxes(W, H).forEach((b, i) => {
        const p = list[i]; clamp(p, b); const s = scale(p, b); g.save(); g.beginPath(); g.roundRect(b.x, b.y, b.w, b.h, rad * Math.min(b.w, b.h)); g.clip();
        g.drawImage(p.img, b.x + b.w / 2 - p.cx * p.img.naturalWidth * s, b.y + b.h / 2 - p.cy * p.img.naturalHeight * s, p.img.naturalWidth * s, p.img.naturalHeight * s);
        if (mark && i === cur && list.length > 1) { g.strokeStyle = "#4a7dff"; g.lineWidth = 8; g.stroke(); } g.restore();
      });
      return c;
    }
    const preview = () => { const [W, H] = SIZES[opt.sz], k = Math.min(1, 1000 / Math.max(W, H)); return [Math.round(W * k), Math.round(H * k)]; };
    function show() {
      const cv = $("#j-cv"), n = list.length; cv.hidden = $("#j-opts").hidden = !n; if (!n) return; cur = Math.min(cur, n - 1);
      const [W, H] = preview(); cv.width = W; cv.height = H; cv.getContext("2d").drawImage(render(W, H, true), 0, 0); $("#j-z").value = list[cur].z;
    }
    function thumbs() {
      $("#j-list").innerHTML = list.map((p, i) => `<div class="thumb"><img src="${p.url}" alt=""><div class="thumb-bar"><span>${i + 1}</span><button type="button" data-a="up" data-i="${i}" title="Mai în față" ${i ? "" : "disabled"}>←</button><button type="button" data-a="down" data-i="${i}" title="Mai în spate" ${i < list.length - 1 ? "" : "disabled"}>→</button><button type="button" data-a="del" data-i="${i}" title="Scoate">×</button></div></div>`).join("");
    }
    async function add(files) {
      const bad = []; let over = 0;
      for (const f of files) {
        if (list.length >= MAX) { over++; continue; }
        try { const url = URL.createObjectURL(await openableImage(f)); list.push({ img: await loadImage(url), url, cx: 0.5, cy: 0.45, z: 1 }); } catch { bad.push(f.name); }
      }
      $("#j-note").textContent = [bad.length && `Nu se pot deschide: ${bad.join(", ")}.`, over && `Încap ${MAX} poze, ${over === 1 ? "una a rămas" : `${over} au rămas`} pe dinafară.`].filter(Boolean).join(" ") || "Trage de o poză în colaj ca să alegi ce se vede; cu rotița o mărești. Săgețile de jos schimbă ordinea."; thumbs(); show();
    }
    $("#j-in").addEventListener("change", e => { const f = [...e.target.files]; e.target.value = ""; add(f); });
    const drop = $("#j-drop");
    drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); }); drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); add([...e.dataTransfer.files].filter(f => f.type.startsWith("image/") || /\.hei[cf]$/i.test(f.name))); });
    el.addEventListener("click", e => { const b = e.target.closest("[data-sz],[data-ly]"); if (!b) return; const k = b.dataset.sz ? "sz" : "ly"; opt[k] = b.dataset[k]; el.querySelectorAll(`[data-${k}]`).forEach(x => x.classList.toggle("on", x === b)); show(); });
    ["#j-gap", "#j-rad", "#j-bg"].forEach(s => $(s).addEventListener("input", show)); $("#j-z").addEventListener("input", e => { list[cur].z = +e.target.value; show(); });
    $("#j-list").addEventListener("click", e => {
      const b = e.target.closest("[data-a]"); if (!b) return; const i = +b.dataset.i, to = b.dataset.a === "up" ? i - 1 : i + 1;
      if (b.dataset.a === "del") URL.revokeObjectURL(list.splice(i, 1)[0].url); else { [list[i], list[to]] = [list[to], list[i]]; cur = to; } thumbs(); show();
    });
    const cv = $("#j-cv"), hit = e => { const r = cv.getBoundingClientRect(), k = cv.width / r.width, x = (e.clientX - r.left) * k, y = (e.clientY - r.top) * k; return boxes(cv.width, cv.height).findIndex(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h); };
    cv.addEventListener("pointerdown", e => {
      const i = hit(e); if (i < 0) return; e.preventDefault(); cv.setPointerCapture(e.pointerId); cur = i; show();
      const p = list[i], k = cv.width / cv.getBoundingClientRect().width, s = scale(p, boxes(cv.width, cv.height)[i]) / k; let x = e.clientX, y = e.clientY;
      cv.onpointermove = ev => { p.cx -= (ev.clientX - x) / s / p.img.naturalWidth; p.cy -= (ev.clientY - y) / s / p.img.naturalHeight; x = ev.clientX; y = ev.clientY; show(); };
      cv.onpointerup = cv.onpointercancel = () => { cv.onpointermove = null; };
    });
    cv.addEventListener("wheel", e => { const i = hit(e); if (i < 0) return; e.preventDefault(); cur = i; list[i].z = Math.max(1, Math.min(4, list[i].z * (e.deltaY < 0 ? 1.06 : 0.94))); show(); }, { passive: false });
    $("#j-dl").addEventListener("click", async () => { const [W, H] = SIZES[opt.sz]; download(await canvasBlob(render(W, H, false), "image/jpeg", 0.93), `colaj-${W}x${H}.jpg`); $("#j-note").textContent = `S-a descărcat, ${W}×${H} px.`; });
    addEventListener("hashchange", () => list.forEach(p => URL.revokeObjectURL(p.url)), { once: true });
  },
};
