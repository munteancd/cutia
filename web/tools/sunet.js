// Sunet: scoți sunetul dintr-un clip, tai, aduci la același volum, lipești → MP3 sau WAV.
// Totul în browser: Mediabunny citește fișierul, sunet-worker.js face calculele și MP3-ul.
import { esc } from "../app.js";
import { download, renamed, size, zip } from "./lib.js";

const MB = "https://cdn.jsdelivr.net/npm/mediabunny@1.66.5/dist/bundles/mediabunny.min.mjs";
const FORMATS = { "MP3 mic": 128, "MP3 bun": 192, "MP3 maxim": 320, "WAV": 0 };
export const MAX_SAMPLES = 3600 * 48000 * 2; // o oră stereo ≈ 1,4 GB de memorie
export const BINS = 1000;

const tabs = (name, keys, on) =>
  `<div class="tabs">${keys.map(k => `<button type="button" data-${name}="${k}" class="${k === on ? "on" : ""}">${k}</button>`).join("")}</div>`;
export const mmss = s => { const t = Math.round(s * 10) / 10; return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0").replace(".", ",")}`; };

// fișier (sunet sau video) → { rate, ch: [Float32Array] }; room = câte mostre mai încap
export async function decode(file, room, onProgress) {
  const lib = await import(MB);
  let track = null, input = null;
  try {
    input = new lib.Input({ source: new lib.BlobSource(file), formats: lib.ALL_FORMATS });
    track = await input.getPrimaryAudioTrack();
  } catch { /* format necunoscut lui Mediabunny: încearcă browserul, mai jos */ }
  if (input && !track && await input.getPrimaryVideoTrack().catch(() => null)) throw new Error("mut");
  if (!track || !(await track.canDecode())) {
    if (file.size > 300e6) throw new Error("mare");
    const b = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await file.arrayBuffer());
    const ch = Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, c) => b.getChannelData(c));
    if (ch[0].length * ch.length > room) throw new Error("lung");
    return { rate: b.sampleRate, ch };
  }
  const total = await track.computeDuration(), chunks = [];
  let rate = 0, count = 0, len = 0;
  for await (const { buffer, timestamp } of new lib.AudioBufferSink(track).buffers()) {
    rate ||= buffer.sampleRate; count ||= Math.min(2, buffer.numberOfChannels);
    const hole = Math.round(timestamp * rate) - len; // gol adevărat în înregistrare, nu rotunjire
    if (hole > rate * 0.05) len += hole;
    if ((len + buffer.length) * count > room) throw new Error("lung");
    chunks.push([len, Array.from({ length: count }, (_, c) => buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1)))]);
    len += buffer.length;
    onProgress(Math.min(1, timestamp / total));
  }
  if (!len) throw new Error("gol");
  const ch = Array.from({ length: count }, () => new Float32Array(len));
  for (const [at, data] of chunks) data.forEach((x, c) => ch[c].set(x, at));
  return { rate, ch };
}

export function peaksOf(ch) {
  const n = ch[0].length, out = new Float32Array(BINS);
  for (let b = 0; b < BINS; b++) {
    const from = Math.floor(b * n / BINS), to = Math.floor((b + 1) * n / BINS), jump = Math.max(1, Math.floor((to - from) / 400));
    for (const x of ch) for (let i = from; i < to; i += jump) out[b] = Math.max(out[b], Math.abs(x[i]));
  }
  const top = Math.max(...out) || 1;
  return out.map(v => v / top);
}

// bucata aleasă, la frecvența și numărul de canale al rezultatului (copie, originalul rămâne)
async function cut(p, rate, count) {
  const from = Math.round(p.a * p.rate), to = Math.min(p.ch[0].length, Math.round(p.b * p.rate));
  const part = p.ch.map(x => x.slice(from, to));
  if (p.rate === rate) return Array.from({ length: count }, (_, c) => part[c] ?? part[0].slice());
  const ctx = new OfflineAudioContext(count, Math.max(1, Math.round((to - from) * rate / p.rate)), rate);
  const buf = ctx.createBuffer(part.length, to - from, p.rate), src = ctx.createBufferSource();
  part.forEach((x, c) => buf.copyToChannel(x, c));
  src.buffer = buf; src.connect(ctx.destination); src.start();
  const out = await ctx.startRendering();
  return Array.from({ length: count }, (_, c) => out.getChannelData(c));
}

export default {
  id: "sunet",
  name: "Sunet",
  icon: "🎵",
  description: "Clip → MP3, taie, volum egal, lipește înregistrări",
  mount(el) {
    el.innerHTML = `<div class="tool-form">
      <div id="s-drop" class="drop">Trage aici un clip sau o înregistrare, ori
        <label class="link">alege fișierele<input id="s-in" type="file" accept="audio/*,video/*,.opus,.m4a,.amr,.mkv" multiple hidden></label></div>
      <div id="s-list"></div>
      <div id="s-opts" hidden>
        <label><input id="s-even" type="checkbox"> Volum egal <span class="sub">(ridică ce se aude încet, coboară ce e prea tare)</span></label><br>
        <label><input id="s-soft" type="checkbox"> Începe și se termină lin</label>
        <div id="s-gapbox">Pauză între ele <input id="s-gap" class="mini" type="number" min="0" max="30" step="0.5" value="0.5"> secunde</div>
        <div class="snd-fmt">${tabs("f", Object.keys(FORMATS), "MP3 bun")}</div>
      </div>
      <div id="s-note" class="sub">Fișierele nu pleacă de pe aparatul tău.</div>
      <progress id="s-bar" max="1" value="0" hidden style="width:100%"></progress>
      <button id="s-go" type="button" class="player-btn" hidden></button>
      <button id="s-each" type="button" class="player-btn" hidden>Fiecare separat</button>
      <div id="s-res" hidden><audio id="s-play" controls style="width:100%"></audio>
        <button id="s-dl" type="button" class="player-btn">Salvează</button></div>
    </div>`;
    const $ = s => el.querySelector(s);
    const note = t => { $("#s-note").textContent = t; };
    let pieces = [], fmt = "MP3 bun", busy = false, result = null, ctx = null, playing = null;

    // ---- ascultat ----
    function stop() {
      if (!playing) return;
      const { src, p } = playing;
      playing = null; src.onended = null; src.stop(); draw(p);
    }
    function play(p, from) {
      stop(); $("#s-play").pause();
      ctx ??= new AudioContext(); ctx.resume();
      const i = Math.floor(from * p.rate), n = Math.floor(p.b * p.rate) - i;
      if (n < 1) return;
      const buf = ctx.createBuffer(p.ch.length, n, p.rate), src = ctx.createBufferSource();
      p.ch.forEach((x, c) => buf.copyToChannel(x.subarray(i, i + n), c));
      src.buffer = buf; src.connect(ctx.destination); src.onended = stop; src.start();
      const now = playing = { p, src, from, t0: ctx.currentTime };
      const tick = () => {
        if (playing !== now) return;
        if (!el.isConnected || !p.row.isConnected) { stop(); return; }
        draw(p); requestAnimationFrame(tick);
      };
      tick();
    }
    window.addEventListener("hashchange", () => { stop(); ctx?.close(); ctx = null; }, { once: true });

    // ---- lista de înregistrări ----
    function draw(p) {
      const cv = p.row.querySelector("canvas"), w = cv.width = cv.clientWidth * devicePixelRatio, h = cv.height = cv.clientHeight * devicePixelRatio;
      const g = cv.getContext("2d"), css = getComputedStyle(cv), x = t => t / p.len * w, bar = Math.max(2, 3 * devicePixelRatio);
      for (let i = 0; i < w; i += bar) {
        const t = i / w * p.len, v = Math.max(0.03, p.peaks[Math.floor(i / w * BINS)]) * h * 0.9;
        g.fillStyle = css.getPropertyValue(t >= p.a && t <= p.b ? "--accent" : "--line");
        g.fillRect(i, (h - v) / 2, bar * 0.7, v);
      }
      g.fillStyle = css.getPropertyValue("--text");
      for (const t of [p.a, p.b]) {
        const at = Math.min(w - bar, Math.max(0, x(t) - bar / 2));
        g.fillRect(at, 0, bar, h); g.fillRect(Math.min(w - bar * 3, Math.max(0, at - bar)), h / 2 - bar * 3, bar * 3, bar * 6);
      }
      const on = playing?.p === p;
      if (on) { g.fillStyle = css.getPropertyValue("--warn"); g.fillRect(x(playing.from + ctx.currentTime - playing.t0), 0, bar * 0.7, h); }
      p.row.querySelector("[data-do=play]").textContent = on ? "⏸" : "▶";
      p.row.querySelector(".snd-len").textContent = p.b - p.a < p.len - 0.05 ? `păstrezi ${mmss(p.b - p.a)} din ${mmss(p.len)}` : mmss(p.len);
    }
    function setCut(p, a, b) {
      p.a = Math.max(0, Math.min(a, p.len)); p.b = Math.max(0, Math.min(b, p.len));
      const [ia, ib] = p.row.querySelectorAll("input");
      if (document.activeElement !== ia) ia.value = p.a.toFixed(1);
      if (document.activeElement !== ib) ib.value = p.b.toFixed(1);
      stale(); draw(p);
    }
    function addRow(p) {
      const row = p.row = document.createElement("div");
      row.className = "snd";
      row.innerHTML = `<div class="snd-top"><b>${esc(p.name)}</b> <span class="sub snd-len"></span></div>
        <canvas></canvas>
        <div class="snd-bar"><button type="button" data-do="play" title="Ascultă bucata aleasă">▶</button>
          <span class="sub">de la</span> <input class="mini" type="number" min="0" step="0.1"> <span class="sub">la</span> <input class="mini" type="number" min="0" step="0.1"> <span class="sub">s</span>
          <span class="snd-gap"></span><button type="button" data-do="up" title="Mai sus">↑</button><button type="button" data-do="down" title="Mai jos">↓</button><button type="button" data-do="del" title="Scoate">✕</button></div>`;
      $("#s-list").append(row);
      const [ia, ib] = row.querySelectorAll("input"), cv = row.querySelector("canvas");
      ia.addEventListener("input", () => setCut(p, +ia.value || 0, p.b));
      ib.addEventListener("input", () => setCut(p, p.a, ib.value ? +ib.value : p.len));
      row.addEventListener("click", e => {
        const what = e.target.closest("[data-do]")?.dataset.do, i = pieces.indexOf(p);
        if (!what || busy) return;
        if (what === "play") { playing?.p === p ? stop() : play(p, p.a); return; }
        if (what === "del") { if (playing?.p === p) stop(); pieces.splice(i, 1); row.remove(); }
        const to = what === "up" ? i - 1 : i + 1;
        if (what !== "del" && pieces[to]) {
          [pieces[i], pieces[to]] = [pieces[to], pieces[i]];
          pieces.forEach(q => $("#s-list").append(q.row));
        }
        refresh();
      });
      // tragi de capete; clic în rest = ascultă de acolo
      cv.addEventListener("pointerdown", e => {
        if (busy) return;
        const r = cv.getBoundingClientRect(), at = ev => (ev.clientX - r.left) / r.width * p.len;
        const da = Math.abs(at(e) - p.a), db = Math.abs(at(e) - p.b), near = 18 / r.width * p.len;
        if (Math.min(da, db) > near) { if (at(e) < p.b) play(p, at(e)); return; }
        const end = db < da || (db === da && at(e) > p.b) ? "b" : "a";
        stop(); document.activeElement?.blur(); cv.setPointerCapture(e.pointerId);
        cv.onpointermove = ev => end === "a" ? setCut(p, Math.min(at(ev), p.b - 0.1), p.b) : setCut(p, p.a, Math.max(at(ev), p.a + 0.1));
        cv.onpointerup = cv.onpointercancel = () => { cv.onpointermove = null; };
      });
      setCut(p, 0, p.len);
    }
    function stale() { if (result) { $("#s-play").pause(); URL.revokeObjectURL($("#s-play").src); } result = null; $("#s-res").hidden = true; }
    function refresh() {
      stale();
      const n = pieces.length;
      $("#s-opts").hidden = !n; $("#s-gapbox").hidden = n < 2;
      $("#s-go").hidden = !n || busy; $("#s-each").hidden = n < 2 || busy;
      $("#s-go").textContent = n > 1 ? "Lipește-le" : `Fă ${fmt.split(" ")[0]}`;
    }

    const WHY = { mut: "clipul n-are sunet", lung: "e prea lung (încape cam o oră în total)", mare: "e prea mare", gol: "n-are sunet" };
    async function add(files) {
      if (busy || !files.length) return;
      busy = true; refresh(); $("#s-bar").hidden = false;
      const bad = [];
      for (const file of files) {
        note(`Citesc ${file.name}…`); $("#s-bar").value = 0;
        try {
          const used = pieces.reduce((s, p) => s + p.ch.length * p.ch[0].length, 0);
          const p = { name: file.name, ...await decode(file, MAX_SAMPLES - used, v => { $("#s-bar").value = v; }) };
          p.len = p.ch[0].length / p.rate; p.peaks = peaksOf(p.ch);
          pieces.push(p); addRow(p);
        } catch (err) { bad.push(`${file.name}: ${WHY[err.message] || "nu se poate citi"}`); }
      }
      busy = false; $("#s-bar").hidden = true; refresh();
      note(bad.length ? bad.join(" · ") : "Trage de capetele undei ca să tai. Clic pe undă = ascultă de acolo.");
    }
    $("#s-in").addEventListener("change", e => { const f = [...e.target.files]; e.target.value = ""; add(f); });
    const drop = $("#s-drop");
    drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); add([...e.dataTransfer.files]); });

    // ---- rezultatul ----
    const work = (job, onProgress) => new Promise((ok, bad) => {
      const w = new Worker(new URL("./sunet-worker.js", import.meta.url), { type: "module" });
      w.onmessage = ({ data }) => {
        if (data.progress !== undefined) { onProgress(data.progress); return; }
        w.terminate(); data.blob ? ok(data.blob) : bad(new Error(data.error));
      };
      w.onerror = e => { w.terminate(); bad(new Error(e.message)); };
      w.postMessage(job, [...new Set(job.pieces.flat().map(x => x.buffer))]);
    });
    async function make(each) {
      if (pieces.some(p => p.b - p.a < 0.1)) { note("„De la” trebuie să fie înainte de „la”."); return; }
      stop(); busy = true; refresh(); $("#s-bar").hidden = false; $("#s-bar").value = 0; note("Lucrez…");
      el.querySelectorAll(".tool-form input, [data-f]").forEach(x => { x.disabled = true; });
      try {
        const ext = FORMATS[fmt] ? ".mp3" : ".wav", groups = each ? pieces.map(p => [p]) : [pieces], files = [];
        for (const [k, group] of groups.entries()) {
          const rate = group.every(p => p.rate === 48000) ? 48000 : 44100, count = Math.max(...group.map(p => p.ch.length)), parts = [];
          for (const p of group) parts.push(await cut(p, rate, count));
          const blob = await work({ pieces: parts, rate, even: $("#s-even").checked, soft: $("#s-soft").checked, gap: Math.max(0, +$("#s-gap").value || 0), kbps: FORMATS[fmt] },
            v => { $("#s-bar").value = (k + v) / groups.length; });
          files.push({ name: renamed(group[0].name, group.length > 1 ? "-lipit" : "-sunet", ext), blob });
        }
        busy = false; refresh();
        result = each ? { name: "sunete.zip", blob: await zip(files) } : files[0];
        $("#s-res").hidden = false; $("#s-play").hidden = each;
        if (!each) $("#s-play").src = URL.createObjectURL(result.blob);
        note(`Gata: ${result.name}, ${size(result.blob.size)}.`);
      } catch (err) {
        console.error(err); note("N-a mers. Verifică netul (MP3-ul are nevoie de o bibliotecă de pe net) și mai încearcă o dată.");
      } finally {
        busy = false; $("#s-bar").hidden = true;
        el.querySelectorAll(".tool-form input, [data-f]").forEach(x => { x.disabled = false; });
        $("#s-go").hidden = false; $("#s-each").hidden = pieces.length < 2;
      }
    }
    $("#s-go").addEventListener("click", () => make(false));
    $("#s-each").addEventListener("click", () => make(true));
    $("#s-dl").addEventListener("click", () => result && download(result.blob, result.name));
    $("#s-play").addEventListener("play", stop);
    $("#s-opts").addEventListener("change", refresh);
    $("#s-opts").addEventListener("click", e => {
      const b = e.target.closest("[data-f]");
      if (!b) return;
      fmt = b.dataset.f;
      el.querySelectorAll("[data-f]").forEach(x => x.classList.toggle("on", x === b));
      refresh();
    });
  },
};
