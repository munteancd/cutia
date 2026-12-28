// Instrumente: aceleași melodii pe fiecare instrument, în trei trepte (ascultă, pas cu pas, în ritm).
// Un instrument nou = un fișier în web/instrumente/ + o linie în INSTR.
import { esc, registerSection } from "../app.js";
import { SONGS, fit } from "../instrumente/melodii.js";
import { WIN, makeEar } from "../instrumente/ureche.js";
import kalimba from "../instrumente/kalimba.js";
import orga from "../instrumente/orga.js";

const INSTR = [kalimba, orga];
const SLACK = 0.28; // secunde: cât de departe de ritm mai e „prins"
const HINT = {
  asculta: "Doar privești: nota se face verde când e lovită. <b>Space</b> = pornește / pauză.",
  pas: "Te aștept la fiecare notă. Merg mai departe când te aud (🎤), când o apeși cu mouse-ul sau când apeși <b>Space</b>.",
  ritm: "Lovește nota când ajunge jos, pe instrument (cu 🎤) sau cu mouse-ul. Verde = ai prins-o, gri = a trecut.",
};
const saved = () => { try { return JSON.parse(localStorage.getItem("instrumente")) || {}; } catch { return {}; } };
const seg = (id, name, items) => `<div class="tabs" id="${id}">${items.map(([v, t]) => `<button type="button" data-${name}="${v}">${t}</button>`).join("")}</div>`;

registerSection("instrumente", "Instrumente", "🎸", el => {
  const was = saved();
  let inst = INSTR.find(i => i.id === was.inst) ?? kalimba, song = SONGS.find(s => s.id === was.song) ?? SONGS[0];
  let mode = HINT[was.mode] ? was.mode : "pas", speed = [0.5, 0.75, 1].includes(was.speed) ? was.speed : 0.75;
  let sound = false, playing = false, notes = [], pos = 0, shown = 0, idx = 0, msg = "", flash = [], wrong = [], ctx = null, mic = null, own = -9;

  el.innerHTML = `<div class="ins">
    <div class="ins-bar"><h1>Instrumente</h1><span></span><button type="button" id="i-snd" class="ins-b" aria-pressed="false"></button><button type="button" id="i-mic" class="ins-b" aria-pressed="false"></button></div>
    <div class="ins-bar">${seg("i-inst", "i", INSTR.map(i => [i.id, `${i.icon} ${i.name}`]))}<span></span>${seg("i-modes", "m", [["asculta", "1 Ascultă"], ["pas", "2 Pas cu pas"], ["ritm", "3 În ritm"]])}</div>
    <div class="ins-bar">${seg("i-songs", "s", SONGS.map(s => [s.id, esc(s.name)]))}</div>
    <div class="ins-bar"><button type="button" id="i-go" class="player-btn"></button><button type="button" id="i-again" class="ins-b">⏮ De la capăt</button><span></span>
      ${seg("i-speeds", "v", [[0.5, "Viteză 50%"], [0.75, "75%"], [1, "100%"]])}</div>
    <canvas id="i-cv"></canvas><div id="i-now" aria-live="polite"></div><div id="i-sheet"></div><div id="i-hint" class="sub"></div></div>`;
  const $ = s => el.querySelector(s), cv = $("#i-cv"), g = cv.getContext("2d");
  const save = () => localStorage.setItem("instrumente", JSON.stringify({ inst: inst.id, song: song.id, mode, speed }));
  const cur = () => notes[idx], slack = () => SLACK * song.bpm * speed / 60;

  // ---- sunet și microfon ----
  const audio = () => { ctx ??= new AudioContext(); ctx.resume(); return ctx; };
  function pluck(i) {
    flash[i] = 1;
    if (!sound) return;
    const a = audio(), at = own = a.currentTime, hz = 440 * 2 ** ((inst.keys[i].midi - 69) / 12);
    for (const [k, v, d] of inst.voice) {
      const o = a.createOscillator(), e = a.createGain();
      o.frequency.value = hz * k; e.gain.setValueAtTime(0, at); e.gain.linearRampToValueAtTime(v, at + 0.004); e.gain.exponentialRampToValueAtTime(0.0004, at + d);
      o.connect(e).connect(a.destination); o.start(at); o.stop(at + d);
    }
  }
  const micOff = () => { if (mic) { clearInterval(mic.timer); mic.stream.getTracks().forEach(t => t.stop()); mic = null; } };
  async function micOn() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      if (!el.contains(cv)) { stream.getTracks().forEach(t => t.stop()); return; }
      const a = audio(), an = a.createAnalyser(), buf = new Float32Array(WIN); an.fftSize = WIN; a.createMediaStreamSource(stream).connect(an);
      mic = { stream, ear: makeEar(inst.keys, inst), timer: setInterval(() => {
        an.getFloatTimeDomainData(buf);
        const i = mic.ear(buf, a.sampleRate, a.currentTime);
        // ce se aude din boxe nu e el
        if (i >= 0 && !(sound && (mode === "asculta" || a.currentTime - own < 0.6))) struck(i, true);
      }, 15) };
    } catch { msg = "Nu am voie la microfon. Merge și fără: Space sau mouse."; }
  }

  // ---- mersul melodiei ----
  function load() { notes = fit(song, inst.keys)?.notes ?? []; flash = inst.keys.map(() => 0); wrong = inst.keys.map(() => 0); if (mic) mic.ear = makeEar(inst.keys, inst); size(); sheet(); reset(); save(); }
  function reset() { pos = shown = mode === "pas" ? notes[0]?.at ?? 0 : -song.beats; idx = 0; playing = false; msg = notes.length ? "" : `Melodia asta nu încape pe ${inst.name.toLowerCase()}.`; notes.forEach(n => { n.ok = undefined; }); ui(); }
  function finish() {
    playing = false;
    msg = mode === "ritm" ? `Gata! Ai prins ${notes.filter(n => n.ok).length} din ${notes.length} de note.` : mode === "pas" ? "Bravo, ai dus-o până la capăt! Acum încearc-o în ritm." : "Gata. Treci la „Pas cu pas”.";
    ui();
  }
  function advance() { cur().ok = true; idx++; msg = ""; if (cur()) { pos = cur().at; ui(); } else { pos = song.end; finish(); } }
  function struck(i, fromMic) {
    if (fromMic) flash[i] = 1; else pluck(i);
    if (mode === "pas" && cur()) { if (i === cur().key) advance(); else { wrong[i] = 1; msg = `Asta a fost ${inst.keys[i].name}.`; ui(); } }
    if (mode === "ritm" && playing) {
      const n = notes.find(n => n.ok === undefined && n.key === i && Math.abs(n.at - pos) < slack());
      if (n) n.ok = true; else wrong[i] = 1;
    }
  }
  function go() {
    if (!notes.length) return;
    if (!cur() && !playing) { reset(); if (mode === "pas") return; }
    if (mode === "pas") { pluck(cur().key); advance(); return; }
    playing = !playing; msg = ""; ui();
  }

  // ---- desenul ----
  let W = 0, FALL = 0, L = null;
  function size() {
    W = cv.clientWidth; FALL = Math.max(180, Math.min(300, innerHeight * 0.3)); L = inst.layout(W);
    cv.style.height = `${FALL + inst.body}px`; cv.width = W * devicePixelRatio; cv.height = (FALL + inst.body) * devicePixelRatio;
  }
  const round = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  function draw(now) {
    const ppb = Math.min(62, FALL / 4), y = b => FALL - (b - shown) * ppb, next = cur(), nk = next && inst.keys[next.key];
    g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0); g.clearRect(0, 0, W, FALL + inst.body);
    g.save(); g.beginPath(); g.rect(0, 0, W, FALL); g.clip();
    inst.keys.forEach((_, i) => { const s = L.stripe(i); if (s) { g.fillStyle = s[2] ? "#171a20" : "#12151a"; g.fillRect(s[0], 0, s[1], FALL); } });
    if (next) { const l = g.createLinearGradient(0, 0, 0, FALL), w = L.w(next.key) + 8; l.addColorStop(0, "transparent"); l.addColorStop(1, nk.color + "38"); g.fillStyle = l; g.fillRect(L.x(next.key) - w / 2, 0, w, FALL); }
    g.strokeStyle = "#2a2f38"; g.lineWidth = 1;
    for (const b of song.bars) { const yy = y(b); if (yy > 0 && yy < FALL) { g.beginPath(); g.moveTo(L.x0, yy); g.lineTo(L.x1, yy); g.stroke(); } }
    notes.forEach((n, k) => {
      const yb = y(n.at), h = Math.max(27, n.dur * ppb - 4), key = inst.keys[n.key], w = L.w(n.key), x = L.x(n.key);
      if (yb < -4 || yb - h > FALL || (k < idx && mode !== "ritm")) return;
      g.globalAlpha = n === next || n.ok !== undefined ? 1 : 0.72; g.fillStyle = n.ok === false ? "#59606b" : n.ok ? "#3fbf5a" : key.color; round(x - w / 2, yb - h, w, h - 2, 8); g.fill();
      inst.label(g, key, x, yb - 11, Math.min(17, L.lane * 0.42), "#10131a"); g.globalAlpha = 1;
    });
    g.restore();
    g.save(); g.translate(0, FALL); inst.draw(g, L, { now, flash, wrong, round, lit: next && (mode === "pas" || playing) ? next.key : -1 }); g.restore();
    if (playing && pos < 0) { g.fillStyle = "#fff"; g.font = "700 64px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(Math.ceil(-pos), W / 2, FALL / 2); }
  }
  let last = performance.now();
  function tick(now) {
    if (!el.contains(cv)) return; // a plecat pe altă pagină
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now;
    if (playing && mode !== "pas") {
      pos += dt * song.bpm * speed / 60;
      let moved = false;
      while (cur() && pos >= cur().at) { if (mode === "asculta") { pluck(cur().key); cur().ok = true; } idx++; moved = true; }
      if (mode === "ritm") for (const n of notes) if (n.ok === undefined && pos - n.at > slack()) n.ok = false;
      if (pos > song.end + 0.5) finish(); else if (moved) ui();
      shown = pos;
    } else shown += (pos - shown) * Math.min(1, dt * 9);
    flash = flash.map(v => Math.max(0, v - dt * 2.2)); wrong = wrong.map(v => Math.max(0, v - dt * 2.2));
    draw(now); requestAnimationFrame(tick);
  }

  // ---- textele și butoanele ----
  function ui() {
    for (const [id, name, v] of [["i-inst", "i", inst.id], ["i-songs", "s", song.id], ["i-modes", "m", mode], ["i-speeds", "v", String(speed)]])
      el.querySelectorAll(`#${id} button`).forEach(b => b.classList.toggle("on", b.dataset[name] === v));
    el.querySelectorAll("#i-songs button").forEach((b, i) => { const no = !fit(SONGS[i], inst.keys); b.disabled = no; b.title = no ? "Nu încape pe instrumentul ăsta" : ""; });
    $("#i-speeds").style.visibility = mode === "pas" ? "hidden" : "";
    $("#i-go").textContent = mode === "pas" ? (cur() ? "Nota următoare" : "Încă o dată") : playing ? "⏸ Pauză" : "▶ Pornește";
    for (const [id, on, yes, no] of [["#i-snd", sound, "🔊 Sunet pornit", "🔇 Sunet oprit"], ["#i-mic", !!mic, "🎤 Te ascult", "🎤 Ascultă-mă"]]) { const b = $(id); b.textContent = on ? yes : no; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); }
    $("#i-now").innerHTML = (cur() ? inst.say(inst.keys[cur().key]) : "") + (msg ? ` <small>${cur() ? "· " : ""}${msg}</small>` : "");
    el.querySelectorAll("#i-sheet button").forEach((b, k) => { b.classList.toggle("cur", k === idx); b.classList.toggle("past", k < idx); });
    $("#i-hint").innerHTML = `${HINT[mode]} ${inst.legend}`;
  }
  function sheet() {
    const lines = [];
    notes.forEach((n, k) => (lines[n.line] ??= []).push(`<button type="button" data-k="${k}" title="${inst.keys[n.key].name}">${inst.short(inst.keys[n.key])}</button>`));
    $("#i-sheet").innerHTML = lines.map(l => `<div>${l.join("")}</div>`).join("");
  }
  const pick = (id, f) => $(id).addEventListener("click", e => { const b = e.target.closest("button"); if (b) f(b.dataset); });
  pick("#i-inst", d => { inst = INSTR.find(i => i.id === d.i); if (!fit(song, inst.keys)) song = SONGS.find(s => fit(s, inst.keys)); load(); });
  pick("#i-songs", d => { song = SONGS.find(s => s.id === d.s); load(); });
  pick("#i-modes", d => { mode = d.m; reset(); save(); });
  pick("#i-speeds", d => { speed = +d.v; ui(); save(); });
  pick("#i-sheet", d => { idx = +d.k; notes.forEach((n, k) => { n.ok = k < idx ? n.ok ?? true : undefined; }); pos = cur().at - (mode === "pas" ? 0 : 0.01); msg = ""; ui(); });
  $("#i-go").addEventListener("click", go);
  $("#i-again").addEventListener("click", reset);
  $("#i-snd").addEventListener("click", () => { sound = !sound; if (sound) audio(); ui(); });
  $("#i-mic").addEventListener("click", async () => { msg = ""; if (mic) micOff(); else await micOn(); if (el.contains(cv)) ui(); });
  cv.addEventListener("pointerdown", e => { const r = cv.getBoundingClientRect(), i = inst.at(L, e.clientX - r.left, e.clientY - r.top - FALL); if (i >= 0) struck(i, false); });

  const off = new AbortController(), on = { signal: off.signal };
  const typing = e => e.code !== "Space" || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
  addEventListener("keydown", e => { if (typing(e)) return; e.preventDefault(); if (!e.repeat) go(); }, on);
  addEventListener("keyup", e => { if (!typing(e)) e.preventDefault(); }, on);
  addEventListener("resize", size, on);
  addEventListener("hashchange", () => { off.abort(); micOff(); ctx?.close(); }, on);
  load(); requestAnimationFrame(tick);
});
