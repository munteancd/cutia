// Micșorează un clip ca să încapă pe WhatsApp / e-mail: alegi mărimea, eu calculez calitatea.
// Merge cu encoderul video al telefonului/PC-ului (WebCodecs, prin Mediabunny), deci repede, fără upload.
import { download, renamed, size } from "./lib.js";

const MB = "https://cdn.jsdelivr.net/npm/mediabunny@1.66.5/dist/bundles/mediabunny.min.mjs";
const TARGETS = { "16 MB (WhatsApp)": 16, "25 MB (e-mail)": 25, "50 MB": 50, "Doar mai mic": 0 };

const tabs = (name, keys, on) =>
  `<div class="tabs">${keys.map(k => `<button type="button" data-${name}="${k}" class="${k === on ? "on" : ""}">${k}</button>`).join("")}</div>`;
const mmss = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const even = v => Math.max(2, Math.round(v / 2) * 2);

export default {
  id: "video",
  name: "Micșorează un clip",
  icon: "🎬",
  description: "Clip prea mare → încape pe WhatsApp sau e-mail; poți tăia capetele",
  mount(el) {
    el.innerHTML = `<div class="tool-form">
      <label class="player-btn">Alege clipul<input id="w-in" type="file" accept="video/*" hidden></label>
      <div><div class="sub">Să iasă cel mult</div>${tabs("t", Object.keys(TARGETS), "16 MB (WhatsApp)")}</div>
      <div><span class="sub">Păstrează de la</span> <input id="w-a" class="mini" type="number" min="0" step="0.1" value="0">
        <span class="sub">la</span> <input id="w-b" class="mini" type="number" min="0" step="0.1"> <span class="sub">secunde</span>
        · <label class="sub"><input id="w-mute" type="checkbox"> fără sunet</label></div>
      <div id="w-note" class="sub">Merge în Chrome și Edge (și pe telefon, în Chrome).</div>
      <progress id="w-bar" max="1" value="0" hidden style="width:100%"></progress>
      <button id="w-go" type="button" class="player-btn" hidden>Micșorează</button>
      <button id="w-stop" type="button" class="player-btn" hidden>Oprește</button>
      <video id="w-prev" class="qr-vid" controls playsinline hidden></video>
    </div>`;
    const $ = s => el.querySelector(s);
    let target = "16 MB (WhatsApp)", file = null, info = null, conv = null, lib = null;
    const note = t => { $("#w-note").textContent = t; };

    el.addEventListener("click", e => {
      const b = e.target.closest("[data-t]");
      if (!b) return;
      target = b.dataset.t;
      el.querySelectorAll("[data-t]").forEach(x => x.classList.toggle("on", x === b));
    });

    $("#w-in").addEventListener("change", async e => {
      file = e.target.files[0] || null; e.target.value = "";
      if (!file) return;
      $("#w-go").hidden = true; $("#w-prev").hidden = true;
      note("Citesc clipul…");
      try {
        lib ??= await import(MB);
        const input = new lib.Input({ source: new lib.BlobSource(file), formats: lib.ALL_FORMATS });
        const v = await input.getPrimaryVideoTrack();
        if (!v) { note("Fișierul are doar sunet, fără imagine."); return; }
        const duration = await input.computeDuration();
        info = { duration, w: v.displayWidth, h: v.displayHeight };
        $("#w-a").value = 0; $("#w-b").value = duration.toFixed(1);
        note(`${file.name}: ${size(file.size)}, ${mmss(duration)}, ${info.w}×${info.h}.`);
        $("#w-go").hidden = false;
      } catch { note("Clipul nu se poate citi (format necunoscut sau stricat)."); }
    });

    $("#w-go").addEventListener("click", async () => {
      const start = Math.max(0, +$("#w-a").value || 0), end = Math.min(info.duration, +$("#w-b").value || info.duration);
      const len = end - start;
      if (len <= 0.5) { note("„De la” trebuie să fie înainte de „la”."); return; }
      const mute = $("#w-mute").checked, audio = mute ? 0 : 96_000, mb = TARGETS[target];
      // bitul pe secundă care încape în mărime, cu 7% loc pentru „ambalaj”
      const video = mb ? Math.min(4_000_000, (mb * 1024 * 1024 * 8 * 0.93) / len - audio) : 2_000_000;
      if (video < 150_000) { note(`La ${mmss(len)} nu încape în ${mb} MB cu o calitate de privit. Taie din el sau alege o mărime mai mare.`); return; }
      const long = video >= 2_000_000 ? 1280 : video >= 900_000 ? 960 : video >= 450_000 ? 854 : 640; // latura mare
      const k = Math.min(1, long / Math.max(info.w, info.h));
      const opts = {
        video: { width: even(info.w * k), height: even(info.h * k), fit: "fill", codec: "avc", bitrate: Math.round(video), forceTranscode: true },
        audio: mute ? { discard: true } : { codec: "aac", bitrate: audio, forceTranscode: true },
        trim: { start, end },
      };
      try {
        const output = new lib.Output({ format: new lib.Mp4OutputFormat({ fastStart: "in-memory" }), target: new lib.BufferTarget() });
        const input = new lib.Input({ source: new lib.BlobSource(file), formats: lib.ALL_FORMATS });
        conv = await lib.Conversion.init({ input, output, ...opts });
        if (!conv.isValid) throw new Error("invalid");
        $("#w-bar").hidden = false; $("#w-go").hidden = true; $("#w-stop").hidden = false;
        const t0 = Date.now();
        conv.onProgress = p => {
          $("#w-bar").value = p;
          const left = p > 0.03 ? (Date.now() - t0) / p * (1 - p) / 1000 : 0;
          note(`Lucrez… ${Math.round(p * 100)}%${left ? `, mai durează ~${mmss(left)}` : ""}`);
        };
        await conv.execute();
        const blob = new Blob([output.target.buffer], { type: "video/mp4" });
        download(blob, renamed(file.name, "-mic", ".mp4"));
        note(`Gata: ${size(file.size)} → ${size(blob.size)} (${opts.video.width}×${opts.video.height}, ${mmss(len)}).`);
        $("#w-prev").src = URL.createObjectURL(blob); $("#w-prev").hidden = false;
      } catch (err) {
        note(conv?.state === "canceled" ? "Oprit." : "Nu merge în browserul ăsta (îi lipsește encoderul video). Încearcă în Chrome.");
      } finally {
        conv = null; $("#w-bar").hidden = true; $("#w-stop").hidden = true; $("#w-go").hidden = false;
      }
    });
    $("#w-stop").addEventListener("click", () => conv?.cancel());
  },
};
