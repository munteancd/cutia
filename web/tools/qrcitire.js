// Citește un cod QR dintr-o poză, o captură lipită sau cu camera. La WiFi arată rețeaua și parola.
import { esc } from "../app.js";
import { loadScript, loadImage, openableImage, IMAGE_ACCEPT } from "./lib.js";

const JSQR = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js";

// WIFI:T:WPA;S:rețea;P:parolă;H:false;;  (\ scapă ; , : \)
function wifi(t) {
  if (!/^WIFI:/i.test(t)) return null;
  const out = {};
  for (const m of t.slice(5).matchAll(/([A-Z]):((?:\\.|[^;])*);/gi)) out[m[1].toUpperCase()] = m[2].replace(/\\(.)/g, "$1");
  return out;
}

function scan(source, w, h) {
  const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const x = c.getContext("2d", { willReadFrequently: true });
  x.drawImage(source, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h);
  return window.jsQR(d.data, w, h, { inversionAttempts: "attemptBoth" });
}

export default {
  id: "qrcitire",
  name: "Citește un QR",
  icon: "🔍",
  description: "Din poză, captură sau cu camera; la WiFi îți arată parola",
  mount(el) {
    el.innerHTML = `<div class="tool-form">
      <div id="q-drop" class="drop">Lipește o captură cu <b>Ctrl+V</b>, trage aici o poză, sau
        <label class="link">alege fișierul<input id="q-in" type="file" accept="${IMAGE_ACCEPT}" hidden></label></div>
      <button id="q-cam" type="button" class="player-btn">📷 Cu camera</button>
      <div id="q-note" class="sub"></div>
      <div id="q-out" style="width:100%"></div>
    </div><video id="q-vid" class="qr-vid" playsinline muted hidden></video>`;
    const $ = s => el.querySelector(s);
    let stream = null;

    const stop = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; $("#q-vid").hidden = true; $("#q-cam").textContent = "📷 Cu camera"; };
    function show(text) {
      const w = wifi(text), link = /^https?:\/\//i.test(text);
      const copy = (v, label) => `<button type="button" class="player-btn" data-copy="${esc(v)}">${label}</button>`;
      $("#q-out").innerHTML = w ? `<table class="tbl">
          <tr><td>Rețea WiFi</td><td><b>${esc(w.S || "")}</b></td></tr>
          <tr><td>Parolă</td><td><b>${esc(w.P || "(fără parolă)")}</b></td></tr>
          <tr><td>Tip</td><td>${esc(w.T || "")}</td></tr></table>
          <div class="row-btns" style="margin-top:10px">${w.P ? copy(w.P, "Copiază parola") : ""}${copy(w.S || "", "Copiază numele")}</div>`
        : `<textarea class="ocr-out" style="min-height:90px" readonly>${esc(text)}</textarea>
          <div class="row-btns" style="margin-top:10px">${copy(text, "Copiază")}${link ? `<a class="player-btn" href="${esc(text)}" target="_blank" rel="noopener noreferrer">Deschide linkul</a>` : ""}</div>
          ${link ? `<div class="sub">Linkul duce la: <b>${esc(new URL(text).hostname)}</b>. Deschide-l doar dacă știi de unde e codul.</div>` : ""}`;
    }
    $("#q-out").addEventListener("click", async e => {
      const b = e.target.closest("[data-copy]");
      if (!b) return;
      await navigator.clipboard.writeText(b.dataset.copy).catch(() => {});
      b.textContent = "Copiat ✓";
    });

    async function open(file) {
      if (!file) return;
      stop();
      try {
        await loadScript(JSQR);
        const img = await loadImage(URL.createObjectURL(await openableImage(file)));
        // încerc la mărimea ei și micșorată (codurile mici din poze mari se văd mai bine așa)
        let r = null;
        for (const max of [1600, 800, 2800]) {
          const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
          r = scan(img, Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k));
          if (r) break;
        }
        if (r?.data) { $("#q-note").textContent = ""; show(r.data); }
        else { $("#q-out").innerHTML = ""; $("#q-note").textContent = "N-am găsit niciun cod QR. Taie poza mai aproape de cod și încearcă iar."; }
      } catch { $("#q-note").textContent = `${file.name} nu se poate deschide.`; }
    }
    $("#q-in").addEventListener("change", e => { open(e.target.files[0]); e.target.value = ""; });
    const drop = $("#q-drop");
    drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); open(e.dataTransfer.files[0]); });
    const paste = e => {
      if (!el.isConnected) return removeEventListener("paste", paste);
      const f = [...e.clipboardData.files].find(f => f.type.startsWith("image/"));
      if (f) open(f);
    };
    addEventListener("paste", paste);

    $("#q-cam").addEventListener("click", async () => {
      if (stream) return stop();
      try {
        await loadScript(JSQR);
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      } catch { $("#q-note").textContent = "Camera nu pornește (n-ai dat voie sau nu există)."; return; }
      const v = $("#q-vid");
      v.srcObject = stream; v.hidden = false; await v.play();
      $("#q-cam").textContent = "Oprește camera"; $("#q-note").textContent = "Ține codul în fața camerei…";
      const tick = () => {
        if (!stream || !el.isConnected) return stop();
        if (v.videoWidth) {
          const k = Math.min(1, 800 / v.videoWidth), r = scan(v, Math.round(v.videoWidth * k), Math.round(v.videoHeight * k));
          if (r?.data) { stop(); $("#q-note").textContent = ""; show(r.data); return; }
        }
        requestAnimationFrame(tick);
      };
      tick();
    });
  },
};
