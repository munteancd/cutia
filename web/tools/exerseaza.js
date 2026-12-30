// Exersează o piesă: orice cântec sau clip, mai rar fără să se schimbe tonul, cu o bucată repetată la nesfârșit.
import { esc, stop as stopRadio } from "../app.js";
import { BINS, MAX_SAMPLES, decode, mmss, peaksOf } from "./sunet.js";
import { stretcher } from "./ritm.js";

const REPS = 3, STEP = 5;
const WHY = { mut: "Clipul n-are sunet.", lung: "E prea lungă (încape cam o oră).", mare: "Fișierul e prea mare.", gol: "Fișierul n-are sunet." };

export default {
  id: "exerseaza",
  name: "Exersează o piesă",
  icon: "🐢",
  description: "Încetinește un cântec fără să-i schimbe tonul, repetă o bucată",
  mount(el) {
    el.innerHTML = `<div class="tool-form wide">
      <div id="e-drop" class="drop">Trage aici un cântec sau un clip, ori <label class="link">alege fișierul<input id="e-in" type="file" accept="audio/*,video/*,.opus,.m4a,.mkv" hidden></label></div>
      <div id="e-note" class="sub">Fișierul nu pleacă de pe aparatul tău.</div>
      <div id="e-box" hidden>
        <div class="snd"><div class="snd-top"><b id="e-name"></b> <span class="sub" id="e-len"></span></div><canvas id="e-cv" class="tall"></canvas>
          <div class="snd-bar"><button type="button" id="e-a">Începe aici</button><button type="button" id="e-b">Până aici</button><button type="button" id="e-all">Toată piesa</button>
            <span class="snd-gap"></span><span class="sub">de la</span> <input class="mini" id="e-na" type="number" min="0" step="0.1"> <span class="sub">la</span> <input class="mini" id="e-nb" type="number" min="0" step="0.1"> <span class="sub">s</span></div></div>
        <div class="ins-bar"><button type="button" id="e-go" class="ins-b on"></button><button type="button" id="e-again" class="ins-b">⏮ De la începutul bucății</button><span></span><b id="e-t" class="sub"></b></div>
        <div class="k-set"><label>Viteza <input type="range" id="e-v" min="30" max="130" step="5" value="100"> <b id="e-vv"></b></label>
          <div>Tonul <button type="button" id="e-dn" class="ins-b">▼ Mai jos</button> <b id="e-k"></b> <button type="button" id="e-up" class="ins-b">▲ Mai sus</button></div>
          <label><input type="checkbox" id="e-auto"> Crește singur viteza <span class="sub" id="e-rep"></span></label></div>
        <div class="sub"><b>Space</b> = pornește / pauză. Clic pe undă = sare acolo; capetele albe se trag. Cu bifa pusă, după ${REPS} repetări viteza crește cu ${STEP}%, până la 100%.</div>
      </div></div>`;
    const $ = s => el.querySelector(s), off = new AbortController(), on = { signal: off.signal };
    let p = null, ctx = null, node = null, playing = false, busy = false, a = 0, b = 0, pos = 0, from = 0, t0 = 0, speed = 1, key = 0, rep = 0, seen = 0;
    const note = t => { $("#e-note").textContent = t; };

    // locul din piesă, socotit la fel ca în nod: de la „from", cu întoarcere de la b la a
    const raw = () => Math.max(from, from + (ctx.currentTime - t0) * speed);
    const turns = x => x < b ? 0 : 1 + Math.floor((x - b) / (b - a));
    const here = () => { if (!playing) return pos; const x = raw(); return x < b ? x : a + (x - b) % (b - a); };
    function start(at) {
      ctx.resume(); stopRadio(); from = at >= a && at < b - 0.02 ? at : a; t0 = ctx.currentTime + 0.12; seen = 0; playing = true;
      node.schedule({ output: t0, active: true, input: from, rate: speed, semitones: key, loopStart: a, loopEnd: b });
    }
    function pause() { pos = here(); playing = false; node?.schedule({ active: false }); }
    const change = f => { const at = here(); f(); pos = at; if (playing) start(at); ui(); };
    const go = () => { if (!p || busy) return; if (playing) pause(); else start(pos); ui(); };
    function setAB(x, y) {
      if (!(y - x >= 0.3)) return;
      change(() => { a = Math.max(0, x); b = Math.min(p.len, y); rep = 0; });
    }

    function ui() {
      $("#e-go").textContent = playing ? "⏸ Pauză" : "▶ Pornește"; $("#e-v").value = Math.round(speed * 100); $("#e-vv").textContent = `${Math.round(speed * 100)}%`;
      $("#e-k").textContent = key ? `${key > 0 ? "+" : "−"}${Math.abs(key)}` : "original"; $("#e-dn").disabled = key <= -12; $("#e-up").disabled = key >= 12;
      $("#e-rep").textContent = $("#e-auto").checked && speed < 1 ? `(repetarea ${rep + 1} din ${REPS})` : "";
      if (!p) return;
      $("#e-len").textContent = b - a < p.len - 0.05 ? `repeți ${mmss(b - a)} din ${mmss(p.len)}` : mmss(p.len);
      if (document.activeElement !== $("#e-na")) $("#e-na").value = a.toFixed(1);
      if (document.activeElement !== $("#e-nb")) $("#e-nb").value = b.toFixed(1);
    }
    function draw() {
      const cv = $("#e-cv"), d = devicePixelRatio, w = Math.round(cv.clientWidth * d), h = Math.round(cv.clientHeight * d);
      if (!w) return;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      const g = cv.getContext("2d"), css = getComputedStyle(cv), bar = Math.max(2, 3 * d), x = t => t / p.len * w; g.clearRect(0, 0, w, h);
      for (let i = 0; i < w; i += bar) {
        const t = i / w * p.len, v = Math.max(0.03, p.peaks[Math.floor(i / w * BINS)]) * h * 0.9;
        g.fillStyle = css.getPropertyValue(t >= a && t <= b ? "--accent" : "--line"); g.fillRect(i, (h - v) / 2, bar * 0.7, v);
      }
      g.fillStyle = css.getPropertyValue("--text");
      for (const t of [a, b]) { const at = Math.min(w - bar, Math.max(0, x(t) - bar / 2)); g.fillRect(at, 0, bar, h); g.fillRect(Math.min(w - bar * 3, Math.max(0, at - bar)), h / 2 - bar * 3, bar * 3, bar * 6); }
      g.fillStyle = css.getPropertyValue("--warn"); g.fillRect(x(here()), 0, bar * 0.7, h);
    }
    function tick() {
      if (off.signal.aborted) return;
      if (p && !busy) {
        const n = playing ? turns(raw()) : 0;
        if (n > seen) {
          seen = n;
          if ($("#e-auto").checked && speed < 1) { if (++rep >= REPS) { rep = 0; change(() => { speed = Math.min(1, Math.round(speed * 100 + STEP) / 100); }); } ui(); }
        }
        draw(); $("#e-t").textContent = mmss(here());
      }
      requestAnimationFrame(tick);
    }

    async function open(file) {
      if (!file || busy) return;
      if (playing) pause();
      busy = true; $("#e-box").hidden = true; note(`Citesc ${file.name}…`);
      try {
        const q = await decode(file, MAX_SAMPLES, v => note(`Citesc ${file.name}… ${Math.round(v * 100)}%`));
        q.len = q.ch[0].length / q.rate; q.peaks = peaksOf(q.ch);
        if (off.signal.aborted) return;
        // nodul ia mostrele așa cum sunt, deci contextul merge la frecvența fișierului
        await ctx?.close(); node = null; ctx = new AudioContext({ sampleRate: q.rate });
        node = await stretcher(ctx, 2); node.connect(ctx.destination);
        const two = [q.ch[0], q.ch[1] ?? q.ch[0].slice()]; await node.addBuffers(two, two.map(x => x.buffer)); q.ch = null;
        if (off.signal.aborted) { ctx.close(); return; }
        p = q; a = pos = 0; b = p.len; speed = 1; key = 0; rep = 0; $("#e-name").textContent = file.name; $("#e-box").hidden = false;
        note("Pornește, apoi apasă „Începe aici” și „Până aici” la bucata care te încurcă.");
      } catch (err) { console.error(err); p = null; note(WHY[err.message] ?? "N-am putut deschide fișierul. Verifică și netul: încetinirea are nevoie de o bibliotecă de pe net."); }
      busy = false; ui();
    }

    $("#e-in").addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; open(f); });
    const drop = $("#e-drop");
    drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); open(e.dataTransfer.files[0]); });
    const click = (s, f) => $(s).addEventListener("click", e => { e.currentTarget.blur(); f(); });
    click("#e-go", go); click("#e-again", () => { pos = a; if (playing) start(a); });
    click("#e-a", () => { const t = here(); setAB(t, b - t >= 0.3 ? b : p.len); }); click("#e-b", () => { const t = here(); setAB(t - a >= 0.3 ? a : 0, t); }); click("#e-all", () => setAB(0, p.len));
    click("#e-dn", () => change(() => { key--; })); click("#e-up", () => change(() => { key++; }));
    $("#e-na").addEventListener("change", e => { setAB(+e.target.value || 0, b); e.target.blur(); ui(); });
    $("#e-nb").addEventListener("change", e => { setAB(a, +e.target.value || p.len); e.target.blur(); ui(); });
    $("#e-v").addEventListener("input", e => change(() => { speed = e.target.value / 100; rep = 0; }));
    $("#e-v").addEventListener("change", e => e.target.blur());
    $("#e-auto").addEventListener("change", e => { rep = 0; e.target.blur(); ui(); });
    $("#e-cv").addEventListener("pointerdown", e => {
      const cv = e.currentTarget, r = cv.getBoundingClientRect(), at = ev => Math.max(0, Math.min(p.len, (ev.clientX - r.left) / r.width * p.len)), t = at(e);
      const da = Math.abs(t - a), db = Math.abs(t - b), near = 14 / r.width * p.len;
      if (Math.min(da, db) > near) { if (t > a && t < b) { pos = t; if (playing) start(t); } return; }
      const end = db < da || (db === da && t > b) ? "b" : "a"; cv.setPointerCapture(e.pointerId);
      cv.onpointermove = ev => end === "a" ? setAB(Math.min(at(ev), b - 0.3), b) : setAB(a, Math.max(at(ev), a + 0.3));
      cv.onpointerup = cv.onpointercancel = () => { cv.onpointermove = null; };
    });
    addEventListener("keydown", e => { if (e.code !== "Space" || !p || e.target.type === "number") return; e.preventDefault(); if (!e.repeat) go(); }, on);
    addEventListener("hashchange", () => { off.abort(); playing = false; ctx?.close(); }, on);
    ui(); requestAnimationFrame(tick);
  },
};
