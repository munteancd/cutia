// Acordaj după ureche (nota corectă a fiecărei corzi, repetată) și metronom. Fără microfon.
import { stop as stopRadio } from "../app.js";

// nota, frecvența (La = 440 Hz) și cât de groasă e coarda
const N = { Do: 0, "Do♯": 1, Re: 2, Mi: 4, Fa: 5, Sol: 7, La: 9, Si: 11 };
const s = (name, oct, w) => ({ name, eng: `${"C D EF G A B"[N[name]]}${oct}`, hz: 440 * 2 ** ((N[name] + 12 * (oct + 1) - 69) / 12), w });
export const TUNE = {
  chitara: { name: "🎸 Chitară", tip: "De la coarda groasă (sus) la cea subțire.", strings: [s("Mi", 2, 7), s("La", 2, 6), s("Re", 3, 5), s("Sol", 3, 4), s("Si", 3, 3), s("Mi", 4, 2)] },
  ukulele: { name: "🪕 Ukulele", tip: "Prima coardă (Sol) e subțire, nu groasă: așa e la ukulele.", strings: [s("Sol", 4, 3), s("Do", 4, 5), s("Mi", 4, 4), s("La", 4, 3)] },
};
const BEATS = [2, 3, 4, 6], MIN = 30, MAX = 240;

export default {
  id: "acordaj",
  name: "Acordaj și metronom",
  icon: "🎼",
  description: "Nota corectă a fiecărei corzi, plus ritm de exersat",
  mount(el) {
    let was = {}; try { was = JSON.parse(localStorage.getItem("acordaj")) || {}; } catch { /* prima dată */ }
    let inst = TUNE[was.inst] ? was.inst : "chitara", bpm = Math.max(MIN, Math.min(MAX, +was.bpm || 80)), beats = BEATS.includes(was.beats) ? was.beats : 4;
    el.innerHTML = `<div class="tool-form wide"><h2>Acordaj</h2>
      <div class="tabs" id="t-inst">${Object.entries(TUNE).map(([k, v]) => `<button type="button" data-i="${k}">${v.name}</button>`).join("")}</div>
      <div id="t-str" class="strings"></div><div class="sub" id="t-tip"></div>
      <h2>Metronom</h2>
      <div id="t-dots" class="dots"></div>
      <div class="ins-bar"><button type="button" id="t-go" class="ins-b on"></button><button type="button" id="t-m" class="ins-b">−5</button><b id="t-bpm" class="bpm"></b><button type="button" id="t-p" class="ins-b">+5</button><button type="button" id="t-tap" class="ins-b">👆 Bate tu ritmul</button></div>
      <div><input type="range" id="t-r" min="${MIN}" max="${MAX}" aria-label="Bătăi pe minut"></div>
      <div class="tabs" id="t-beats">${BEATS.map(b => `<button type="button" data-b="${b}">${b} timpi</button>`).join("")}</div>
      <div class="sub"><b>Space</b> = pornește / oprește metronomul. „Bate tu ritmul”: apasă de câteva ori în ritmul piesei și îl prind eu.</div></div>`;
    const $ = q => el.querySelector(q), off = new AbortController(), on = { signal: off.signal };
    let ctx = null, ringing = -1, again = 0, voice = null, run = 0, next = 0, beat = 0, queue = [], taps = [];
    const audio = () => { ctx ??= new AudioContext(); ctx.resume(); stopRadio(); return ctx; };
    const save = () => localStorage.setItem("acordaj", JSON.stringify({ inst, bpm, beats }));

    // ca o coardă ciupită: armonicele se aud și din boxe mici, unde nota joasă singură nu se aude
    function pluck(hz) {
      const a = audio(), t = a.currentTime + 0.02, out = a.createGain(); out.connect(a.destination); voice = out;
      [1, 0.6, 0.45, 0.25, 0.15, 0.1].forEach((v, k) => {
        const o = a.createOscillator(), g = a.createGain(), d = 3.6 / (1 + k * 0.35); o.frequency.value = hz * (k + 1);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 0.22, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0004, t + d); o.connect(g).connect(out); o.start(t); o.stop(t + d);
      });
    }
    function mute() { clearInterval(again); if (voice && ctx) voice.gain.setTargetAtTime(0, ctx.currentTime, 0.03); voice = null; ringing = -1; }
    function ring(i) {
      const same = ringing === i; mute();
      if (!same) { ringing = i; const f = () => pluck(TUNE[inst].strings[i].hz); f(); again = setInterval(f, 2600); }
      ui();
    }

    // bătăile se programează puțin înainte, ca ritmul să nu depindă de cât de ocupată e pagina
    function plan() {
      while (next < ctx.currentTime + (document.hidden ? 1.5 : 0.15)) { // în alt tab browserul ne trezește doar o dată pe secundă
        const o = ctx.createOscillator(), g = ctx.createGain(), first = beat === 0; o.frequency.value = first ? 1800 : 1200;
        g.gain.setValueAtTime(first ? 0.5 : 0.28, next); g.gain.exponentialRampToValueAtTime(0.0004, next + 0.05); o.connect(g).connect(ctx.destination); o.start(next); o.stop(next + 0.06);
        queue.push([next, beat]); beat = (beat + 1) % beats; next += 60 / bpm;
      }
    }
    function toggle() {
      if (run) { clearInterval(run); run = 0; queue = []; el.querySelectorAll("#t-dots i").forEach(d => d.classList.remove("on")); }
      else { audio(); beat = 0; next = ctx.currentTime + 0.08; plan(); run = setInterval(plan, 40); }
      ui();
    }
    function tick() {
      if (off.signal.aborted) return;
      while (run && queue.length && queue[0][0] <= ctx.currentTime - (ctx.outputLatency || 0)) { const [, b] = queue.shift(); el.querySelectorAll("#t-dots i").forEach((d, i) => d.classList.toggle("on", i === b)); }
      requestAnimationFrame(tick);
    }
    const setBpm = v => { bpm = Math.max(MIN, Math.min(MAX, Math.round(v))); save(); ui(); };
    function ui() {
      const T = TUNE[inst];
      el.querySelectorAll("#t-inst button").forEach(b => b.classList.toggle("on", b.dataset.i === inst)); el.querySelectorAll("#t-beats button").forEach(b => b.classList.toggle("on", +b.dataset.b === beats));
      $("#t-str").innerHTML = T.strings.map((x, i) => `<button type="button" data-n="${i}" class="${i === ringing ? "on" : ""}"><b>${x.name}</b><span class="sub">${x.eng} · ${x.hz.toFixed(1).replace(".", ",")} Hz</span><i style="height:${x.w}px"></i><span>${i === ringing ? "⏹" : "🔊"}</span></button>`).join("");
      $("#t-tip").textContent = `${T.tip} Apasă pe o coardă: nota se repetă până o oprești. Ciupește-ți coarda și întinde sau slăbește până se aud la fel. Când sunt aproape, auzi o pulsație; când dispare, e gata.`;
      if ($("#t-dots").childElementCount !== beats) $("#t-dots").innerHTML = "<i></i>".repeat(beats);
      $("#t-go").textContent = run ? "⏹ Oprește" : "▶ Pornește"; $("#t-bpm").textContent = `${bpm} bătăi/min`; $("#t-r").value = bpm;
    }
    $("#t-inst").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { mute(); inst = b.dataset.i; save(); ui(); } });
    $("#t-str").addEventListener("click", e => { const b = e.target.closest("button"); if (b) ring(+b.dataset.n); });
    $("#t-beats").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { beats = +b.dataset.b; beat = 0; save(); ui(); } });
    $("#t-go").addEventListener("click", toggle); $("#t-m").addEventListener("click", () => setBpm(bpm - 5)); $("#t-p").addEventListener("click", () => setBpm(bpm + 5)); $("#t-r").addEventListener("input", e => setBpm(e.target.value));
    $("#t-tap").addEventListener("pointerdown", e => {
      if (taps.length && e.timeStamp - taps.at(-1) > 2500) taps = [];
      taps = [...taps, e.timeStamp].slice(-6); if (taps.length > 2) setBpm(60000 * (taps.length - 1) / (taps.at(-1) - taps[0]));
    });
    addEventListener("keydown", e => { if (e.code !== "Space") return; e.preventDefault(); if (!e.repeat) toggle(); }, on);
    addEventListener("keyup", e => { if (e.code === "Space") e.preventDefault(); }, on);
    document.addEventListener("visibilitychange", () => { if (run) plan(); }, on);
    addEventListener("hashchange", () => { off.abort(); mute(); clearInterval(run); ctx?.close(); }, on);
    ui(); requestAnimationFrame(tick);
  },
};
