// Proba microfonului: 2 s liniște, 6 s vorbit, 4 s „aaa” → cât de tare, cât zgomot, se distorsionează, se taie sunetele lungi.
import { esc, stop as stopRadio } from "../app.js";
import { download } from "./lib.js";
import { judge, micError, openMic, wav } from "./voce-calc.js";

const STAGES = [[0, 2], [2, 8], [8, 12]], TEXT = ["🤫 Nu vorbi, ascult camera…", "🗣️ Vorbește normal, ca la un prieten…", "🎵 Ține un „aaaa” lung, fără oprire…"], LEN = 12;
const pct = db => Math.max(0, Math.min(1, (db + 80) / 80)), one = v => `${v.toFixed(0)} dB`;
export default {
  id: "microfon",
  name: "Proba microfonului",
  icon: "🎚️",
  description: "Cât de bine te aude: volum, zgomot, distorsiuni",
  mount(el) {
    el.innerHTML = `<div class="tool-form wide">
      <div class="ins-bar"><button type="button" id="m-go" class="ins-b on"></button><select id="m-dev" aria-label="Microfonul"><option value="">Microfonul obișnuit</option></select>
        <label><input type="checkbox" id="m-clean"> Cu filtrele browserului <span class="sub">(ca la apeluri)</span></label></div>
      <div id="m-say" class="m-say">Proba durează 12 secunde.</div>
      <canvas id="m-cv" class="m-cv"></canvas>
      <div id="m-takes"></div>
      <div class="sub">Fă două probe (alt microfon, mai aproape, cu și fără filtre) și ascultă-le una după alta. Înregistrările rămân doar în pagina asta până pleci din ea.</div></div>`;
    const $ = s => el.querySelector(s), off = new AbortController(), urls = []; let ctx = null, run = null, busy = false, count = 0;
    const say = t => { $("#m-say").textContent = t; };
    async function devices() {
      const keep = $("#m-dev").value, all = (await navigator.mediaDevices?.enumerateDevices?.().catch(() => []) ?? []).filter(d => d.kind === "audioinput" && d.label && !["default", "communications"].includes(d.deviceId));
      if (all.length) $("#m-dev").innerHTML = `<option value="">Microfonul obișnuit</option>` + all.map(d => `<option value="${esc(d.deviceId)}">${esc(d.label)}</option>`).join("");
      $("#m-dev").value = all.some(d => d.deviceId === keep) ? keep : "";
    }
    function draw(frames) {
      const cv = $("#m-cv"), d = devicePixelRatio, w = cv.width = cv.clientWidth * d, h = cv.height = cv.clientHeight * d, g = cv.getContext("2d"), css = getComputedStyle(cv);
      g.fillStyle = css.getPropertyValue("--panel-2"); g.fillRect(STAGES[1][0] / LEN * w, 0, (STAGES[1][1] - STAGES[1][0]) / LEN * w, h);
      g.fillStyle = css.getPropertyValue("--muted"); g.font = `${12 * d}px system-ui`; ["liniște", "vorbit", "„aaaa”"].forEach((t, i) => g.fillText(t, STAGES[i][0] / LEN * w + 6 * d, 16 * d));
      for (const f of frames) { g.fillStyle = css.getPropertyValue(f.peak >= 0.985 ? "--bad" : "--accent"); const y = pct(f.db) * (h - 24 * d); g.fillRect(f.t / LEN * w, h - y, Math.max(2, 2 * d), y); }
    }
    const release = r => { r.stream.getTracks().forEach(t => t.stop()); r.src.disconnect(); };
    async function start() {
      if (busy) return; busy = true;
      let stream; try { stream = await openMic($("#m-dev").value, $("#m-clean").checked); } catch (e) { say(micError(e)); busy = false; return; }
      if (off.signal.aborted) { stream.getTracks().forEach(t => t.stop()); return; }
      busy = false; stopRadio(); el.querySelectorAll("audio").forEach(a => a.pause()); ctx ??= new AudioContext(); await ctx.resume(); devices();
      const src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser(), rec = new MediaRecorder(stream), parts = []; an.fftSize = 2048; src.connect(an);
      const r = run = { stream, src, frames: [], t0: ctx.currentTime, whole: false, name: stream.getAudioTracks()[0].label || "microfon", clean: $("#m-clean").checked };
      rec.ondataavailable = e => parts.push(e.data);
      rec.onstop = () => { release(r); if (!off.signal.aborted && r.whole) take(r, new Blob(parts, { type: rec.mimeType })); };
      r.stop = () => { run = null; if (rec.state !== "inactive") rec.stop(); if (!off.signal.aborted) ui(); }; rec.start(); ui();
      const buf = new Float32Array(2048);
      const tick = () => {
        if (run !== r) return; const t = ctx.currentTime - r.t0;
        if (t >= LEN) { r.whole = true; r.stop(); return; }
        an.getFloatTimeDomainData(buf); let s = 0, peak = 0; for (const x of buf) { s += x * x; peak = Math.max(peak, Math.abs(x)); }
        r.frames.push({ t, db: 20 * Math.log10(Math.sqrt(s / buf.length) + 1e-6), peak }); draw(r.frames);
        const i = STAGES.findIndex(([, b]) => t < b); say(`${TEXT[i]} ${Math.ceil(STAGES[i][1] - t)}`); requestAnimationFrame(tick);
      };
      tick();
    }
    function take(r, blob) {
      const v = judge(r.frames, STAGES), url = URL.createObjectURL(blob), box = document.createElement("div"), n = ++count; urls.push(url); box.className = "snd";
      box.innerHTML = `<div class="snd-top"><b>Proba ${n}</b> <span class="sub">${esc(r.name)}${r.clean ? " · cu filtre" : ""} · vocea ${one(v.voice)}, zgomotul ${one(v.noise)}, diferența ${one(v.gap)}</span></div>
        <ul class="m-v">${v.out.map(([k, t]) => `<li class="${k}">${t}</li>`).join("")}</ul><audio controls src="${url}"></audio><div class="snd-bar"><button type="button" class="m-wav">Salvează WAV</button></div>`;
      box.querySelector(".m-wav").addEventListener("click", async () => {
        const b = await ctx.decodeAudioData(await blob.arrayBuffer()); download(wav(Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c)), b.sampleRate), `microfon-proba-${n}.wav`);
      });
      $("#m-takes").prepend(box); say("Gata. Ascultă-te mai jos.");
    }
    function ui() { $("#m-go").textContent = run ? "⏹ Oprește" : "🎤 Pornește proba"; $("#m-dev").disabled = $("#m-clean").disabled = !!run; if (!run) say("Proba durează 12 secunde."); }
    $("#m-go").addEventListener("click", () => run ? run.stop() : start());
    addEventListener("hashchange", () => { off.abort(); run?.stop(); urls.forEach(u => URL.revokeObjectURL(u)); ctx?.close(); }, { signal: off.signal });
    ui(); draw([]); devices();
  },
};
