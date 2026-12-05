// Editor de capturi: săgeți, chenare, text și părți ascunse (negru, blur, pixeli).
// Aceeași unealtă apare de două ori pe raft: „Ascunde din poză” și „Săgeți pe captură”,
// diferă doar unealta cu care pornește.
import { loadImage, canvasBlob, download, renamed, openableImage, IMAGE_ACCEPT } from "./lib.js";

const TOOLS = { arrow: "➜ Săgeată", box: "▭ Chenar", text: "T Text", black: "■ Negru", blur: "◌ Blur", pixel: "▦ Pixeli" };
const COLORS = { Roșu: "#e5302a", Galben: "#ffcc00", Verde: "#22b14c", Albastru: "#2f6bff", Alb: "#ffffff" };
const HIDE = new Set(["black", "blur", "pixel"]);

function make({ id, name, icon, description, start, hint }) {
  return {
    id, name, icon, description,
    mount(el) {
      el.innerHTML = `<div class="tool-form">
        <div id="e-drop" class="drop">Lipește o captură cu <b>Ctrl+V</b>, trage aici o poză, sau
          <label class="link">alege fișierul<input id="e-in" type="file" accept="${IMAGE_ACCEPT}" hidden></label></div>
        <div class="tabs">${Object.entries(TOOLS).map(([k, l]) => `<button type="button" data-t="${k}" class="${k === start ? "on" : ""}">${l}</button>`).join("")}</div>
        <div id="e-cols" class="tabs">${Object.entries(COLORS).map(([k, c], i) => `<button type="button" data-c="${k}" class="${i ? "" : "on"}"><span class="swatch" style="background:${c}"></span>${k}</button>`).join("")}</div>
        <div id="e-note" class="sub">${hint}</div>
        <div id="e-acts" class="row-btns" hidden>
          <button id="e-undo" type="button" class="player-btn">↶ Anulează</button>
          <button id="e-copy" type="button" class="player-btn">Copiază</button>
          <button id="e-dl" type="button" class="player-btn">Descarcă PNG</button>
        </div>
      </div><canvas id="e-cv" class="ed-cv" hidden></canvas>`;
      const $ = s => el.querySelector(s), cv = $("#e-cv"), x = cv.getContext("2d");
      let tool = start, color = "Roșu", img = null, fname = "captura.png", shapes = [], cur = null;

      const showCols = () => { $("#e-cols").hidden = HIDE.has(tool); };
      showCols();
      const lw = () => Math.max(3, cv.width / 250);

      function drawShape(s) {
        const x1 = Math.min(s.x1, s.x2), y1 = Math.min(s.y1, s.y2), w = Math.abs(s.x2 - s.x1), h = Math.abs(s.y2 - s.y1);
        x.save();
        if (s.t === "black") { x.fillStyle = "#000"; x.fillRect(x1, y1, w, h); }
        else if (s.t === "blur") {
          x.beginPath(); x.rect(x1, y1, w, h); x.clip();
          x.filter = `blur(${Math.max(10, cv.width / 70)}px)`;
          x.drawImage(cv, 0, 0); x.drawImage(cv, 0, 0); // de două ori: textul nu se mai ghicește
        } else if (s.t === "pixel") {
          const b = Math.max(8, cv.width / 60), tw = Math.max(1, Math.round(w / b)), th = Math.max(1, Math.round(h / b));
          if (w >= 2 && h >= 2) {
            const t = Object.assign(document.createElement("canvas"), { width: tw, height: th });
            t.getContext("2d").drawImage(cv, x1, y1, w, h, 0, 0, tw, th);
            x.imageSmoothingEnabled = false; x.drawImage(t, 0, 0, tw, th, x1, y1, w, h);
          }
        } else if (s.t === "box") {
          x.strokeStyle = COLORS[s.c]; x.lineWidth = lw(); x.strokeRect(x1, y1, w, h);
        } else if (s.t === "arrow") {
          const a = Math.atan2(s.y2 - s.y1, s.x2 - s.x1), L = Math.hypot(s.x2 - s.x1, s.y2 - s.y1), head = Math.min(L * 0.5, lw() * 5);
          x.strokeStyle = x.fillStyle = COLORS[s.c]; x.lineWidth = lw(); x.lineCap = "round";
          x.shadowColor = "rgba(0,0,0,.45)"; x.shadowBlur = lw();
          x.beginPath(); x.moveTo(s.x1, s.y1); x.lineTo(s.x2 - Math.cos(a) * head * 0.8, s.y2 - Math.sin(a) * head * 0.8); x.stroke();
          x.beginPath(); x.moveTo(s.x2, s.y2);
          x.lineTo(s.x2 - head * Math.cos(a - 0.45), s.y2 - head * Math.sin(a - 0.45));
          x.lineTo(s.x2 - head * Math.cos(a + 0.45), s.y2 - head * Math.sin(a + 0.45)); x.closePath(); x.fill();
        } else if (s.t === "text") {
          const fs = Math.max(18, cv.width / 28);
          x.font = `700 ${fs}px system-ui, "Segoe UI", sans-serif`; x.textBaseline = "top";
          x.lineWidth = fs / 6; x.lineJoin = "round"; x.strokeStyle = s.c === "Alb" || s.c === "Galben" ? "#000" : "#fff";
          x.strokeText(s.text, s.x1, s.y1); x.fillStyle = COLORS[s.c]; x.fillText(s.text, s.x1, s.y1);
        }
        x.restore();
      }
      function render() {
        if (!img) return;
        x.drawImage(img, 0, 0);
        for (const s of shapes) drawShape(s);
        if (cur) drawShape(cur);
        $("#e-undo").disabled = !shapes.length;
      }

      async function open(file) {
        if (!file) return;
        try {
          const g = await openableImage(file);
          img = await loadImage(URL.createObjectURL(g));
          fname = g.name && g.name !== "image.png" ? g.name : "captura.png";
          cv.width = img.naturalWidth; cv.height = img.naturalHeight;
          shapes = []; cv.hidden = false; $("#e-acts").hidden = false;
          render();
        } catch { $("#e-note").textContent = `${file.name} nu se poate deschide.`; }
      }
      $("#e-in").addEventListener("change", e => { open(e.target.files[0]); e.target.value = ""; });
      const drop = $("#e-drop");
      drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); });
      drop.addEventListener("dragleave", () => drop.classList.remove("over"));
      drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); open(e.dataTransfer.files[0]); });
      const paste = e => {
        if (!el.isConnected) return removeEventListener("paste", paste);
        const f = [...e.clipboardData.files].find(f => f.type.startsWith("image/"));
        if (f) { e.preventDefault(); open(f); }
      };
      addEventListener("paste", paste);
      const keys = e => {
        if (!el.isConnected) return removeEventListener("keydown", keys);
        if ((e.ctrlKey || e.metaKey) && e.key === "z" && shapes.length) { e.preventDefault(); shapes.pop(); render(); }
      };
      addEventListener("keydown", keys);

      el.addEventListener("click", e => {
        const b = e.target.closest("[data-t],[data-c]");
        if (!b) return;
        if (b.dataset.t) { tool = b.dataset.t; el.querySelectorAll("[data-t]").forEach(x => x.classList.toggle("on", x === b)); showCols(); }
        else { color = b.dataset.c; el.querySelectorAll("[data-c]").forEach(x => x.classList.toggle("on", x === b)); }
      });

      const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
      cv.addEventListener("pointerdown", e => {
        if (!img) return;
        e.preventDefault();
        const [px, py] = at(e);
        if (tool === "text") {
          const text = prompt("Textul:");
          if (text?.trim()) { shapes.push({ t: "text", c: color, text: text.trim(), x1: px, y1: py, x2: px, y2: py }); render(); }
          return;
        }
        cv.setPointerCapture(e.pointerId);
        cur = { t: tool, c: color, x1: px, y1: py, x2: px, y2: py };
        const move = ev => { [cur.x2, cur.y2] = at(ev); render(); };
        const up = () => {
          cv.removeEventListener("pointermove", move); cv.removeEventListener("pointerup", up);
          if (Math.hypot(cur.x2 - cur.x1, cur.y2 - cur.y1) > 6) shapes.push(cur);
          cur = null; render();
        };
        cv.addEventListener("pointermove", move); cv.addEventListener("pointerup", up);
      });

      $("#e-undo").addEventListener("click", () => { shapes.pop(); render(); });
      $("#e-dl").addEventListener("click", async () => download(await canvasBlob(cv, "image/png"), renamed(fname, "-editat", ".png")));
      $("#e-copy").addEventListener("click", async () => {
        try {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": canvasBlob(cv, "image/png") })]);
          $("#e-note").textContent = "Copiată. O lipești cu Ctrl+V în WhatsApp, e-mail etc.";
        } catch { $("#e-note").textContent = "Browserul n-a lăsat copierea; folosește Descarcă."; }
      });
    },
  };
}

export const ascunde = make({
  id: "ascunde", name: "Ascunde din poză", icon: "🙈", start: "black",
  description: "Acoperă CNP-ul, numărul de mașină sau adresa înainte s-o trimiți",
  hint: "Trage un dreptunghi peste ce vrei să ascunzi. Pentru CNP, IBAN, parole: Negru (blurul se mai poate ghici uneori).",
});
export const sageti = make({
  id: "sageti", name: "Săgeți pe captură", icon: "➜", start: "arrow",
  description: "Săgeți, chenare și text, ca să explici „apasă aici”",
  hint: "Trage cu mouse-ul (sau degetul) de unde pornește săgeata până unde arată. La Text, apasă unde vrei să scrii.",
});
