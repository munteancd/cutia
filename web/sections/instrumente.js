// Instrumente: aceleași melodii pe fiecare instrument, în trei trepte (ascultă, pas cu pas, în ritm).
// Un instrument nou = un fișier în web/instrumente/ + o linie în INSTR.
import { esc, registerSection } from "../app.js";
import { SONGS, countIn, fit, phase } from "../instrumente/melodii.js";
import { LONG, WIN, heard, makeTap, makeWatch } from "../instrumente/ureche.js";
import kalimba from "../instrumente/kalimba.js";
import orga from "../instrumente/orga.js";
import ukulele from "../instrumente/ukulele.js";
import chitara from "../instrumente/chitara.js";
import muzicuta from "../instrumente/muzicuta.js";
import ocarina from "../instrumente/ocarina.js";

const INSTR = [kalimba, orga, ukulele, chitara, muzicuta, ocarina];
// ce se desenează și ce se cântă: la corzi sunt două feluri (acorduri / melodie), la restul instrumentul însuși
const viewOf = (inst, part) => inst.views ? inst.views.find(v => v.part === part) ?? inst.views[0] : inst;
const eventsOf = (view, song, easy) => view.events ? view.events(song, { easy }) : fit(song, view.keys)?.notes ?? null;
const SLACK = 0.28; // secunde: cât de departe de ritm mai e „prins"
const HINT = {
  asculta: "Doar privești: nota se face verde când e lovită. <b>Space</b> = pornește / pauză.",
  pas: "Te aștept la fiecare notă. Merg mai departe când te aud (🎤), când o apeși cu mouse-ul sau când apeși <b>Space</b>.",
  ex: "Cântă odată cu mine: repet rândul ales, rar la început, și cresc viteza după fiecare trei repetări. Nu te ascultă nimeni, tu auzi dacă a ieșit. Alegi rândul de sus sau apăsând pe o notă din listă. <b>Space</b> = pornește / pauză.",
  ritm: "Lovește nota când ajunge la instrument (cu 🎤) sau cu mouse-ul. Verde = ai prins-o, gri = a trecut.",
};
const LEVELS = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1], REPS = 3; // la „Exersează"
const saved = () => { try { return JSON.parse(localStorage.getItem("instrumente")) || {}; } catch { return {}; } };
const seg = (id, name, items) => `<div class="tabs" id="${id}">${items.map(([v, t]) => `<button type="button" data-${name}="${v}">${t}</button>`).join("")}</div>`;

registerSection("instrumente", "Instrumente", "🎸", el => {
  const was = saved();
  let inst = INSTR.find(i => i.id === was.inst) ?? kalimba, song = SONGS.find(s => s.id === was.song) ?? SONGS[0];
  let mode = HINT[was.mode] ? was.mode : "pas", speed = [0.5, 0.75, 1].includes(was.speed) ? was.speed : 0.75;
  let part = was.part ?? "acorduri", easy = was.easy ?? true, view = viewOf(inst, part), strum = null, bi = 0;
  let sound = false, playing = false, notes = [], pos = 0, shown = 0, idx = 0, msg = "", flash = [], wrong = [], ctx = null, mic = null, own = -9;

  el.innerHTML = `<div class="ins">
    <div class="ins-bar"><h1>Instrumente</h1><span></span><a class="ins-b" href="#/unelte?u=acordaj">🎼 Acordaj și metronom</a><a class="ins-b" href="#/unelte?u=exerseaza">🐢 Exersează o piesă</a><button type="button" id="i-snd" class="ins-b" aria-pressed="false"></button><button type="button" id="i-mic" class="ins-b" aria-pressed="false"></button></div>
    <div class="ins-bar">${seg("i-inst", "i", INSTR.map(i => [i.id, `${i.icon} ${i.name}`]))}<span></span>${seg("i-modes", "m", [["asculta", "1 Ascultă"], ["pas", "2 Pas cu pas"], ["ex", "3 Exersează"], ["ritm", "4 În ritm"]])}</div>
    <div class="ins-bar" id="i-parts">${seg("i-part", "p", [["acorduri", "Acorduri"], ["melodie", "Melodie"]])}${seg("i-easy", "e", [["1", "Bătaie ușoară ↓ ↓"], ["0", "Bătaie întreagă ↓ ↓↑"]])}</div>
    <div class="ins-bar">${seg("i-songs", "s", SONGS.map(s => [s.id, esc(s.name)]))}</div>
    <div class="ins-bar"><button type="button" id="i-go" class="player-btn"></button><button type="button" id="i-again" class="ins-b">⏮ De la capăt</button><span></span>
      ${seg("i-speeds", "v", [[0.5, "Viteză 50%"], [0.75, "75%"], [1, "100%"]])}</div>
    <div class="ins-bar" id="i-ex"><div class="tabs" id="i-lines"></div><span></span><b id="i-lvl"></b><button type="button" id="i-slow" class="ins-b">🐢 Prea repede</button><button type="button" id="i-fast" class="ins-b">🐇 Prea ușor</button></div>
    <canvas id="i-cv"></canvas><div id="i-ear" hidden><i><b></b></i><span></span></div><div id="i-now" aria-live="polite"></div><div id="i-sheet"></div><div id="i-extra"></div><div id="i-hint" class="sub"></div></div>`;
  const $ = s => el.querySelector(s), cv = $("#i-cv"), g = cv.getContext("2d");
  const save = () => localStorage.setItem("instrumente", JSON.stringify({ inst: inst.id, song: song.id, mode, speed, part, easy }));
  // „Exersează": rândul repetat (null = toată melodia), notele a…b din el, viteza și a câta repetare e
  let line = null, lvl = 0, rep = 0, loop = { a: 0, b: 0, from: 0, to: 0 };
  const pace = () => mode === "ex" ? LEVELS[lvl] : speed;
  const cur = () => mode === "ex" && idx >= loop.b ? undefined : notes[idx], slack = () => SLACK * song.bpm * pace() / 60;

  // ---- sunet și microfon ----
  const audio = () => { ctx ??= new AudioContext(); ctx.resume(); return ctx; };
  function tone(midi, late = 0, vol = 1, hold = 0.5) {
    if (!sound) return;
    const a = audio(), at = a.currentTime + late, hz = 440 * 2 ** ((midi - 69) / 12); own = a.currentTime + (view.sustain ? hold : 0);
    for (const [k, v, d] of view.voice) {
      const o = a.createOscillator(), e = a.createGain();
      o.frequency.value = hz * k; e.gain.setValueAtTime(0, at);
      if (view.sustain) { e.gain.linearRampToValueAtTime(v * vol, at + 0.03); e.gain.setValueAtTime(v * vol, at + hold); e.gain.linearRampToValueAtTime(0, at + hold + 0.05); }
      else { e.gain.linearRampToValueAtTime(v * vol, at + 0.004); e.gain.exponentialRampToValueAtTime(0.0004, at + d); }
      o.connect(e).connect(a.destination); o.start(at); o.stop(at + (view.sustain ? hold + 0.06 : d));
    }
  }
  function click(strong) {
    if (!sound) return;
    const a = audio(), at = a.currentTime, o = a.createOscillator(), e = a.createGain();
    o.frequency.value = strong ? 1900 : 1300; e.gain.setValueAtTime(strong ? 0.12 : 0.06, at); e.gain.exponentialRampToValueAtTime(0.0004, at + 0.04);
    o.connect(e).connect(a.destination); o.start(at); o.stop(at + 0.05);
  }
  const pluck = (i, hold) => { flash[i] = 1; tone(view.keys[i].midi, 0, 1, hold); };
  // o notă sau o bătaie întreagă; quiet = se aude deja de la el
  function sound1(n, quiet) {
    if (!n.strings) { if (quiet) flash[n.key] = 1; else pluck(n.key, mode === "pas" ? 0.5 : Math.max(0.1, n.dur * 60 / song.bpm / pace() - 0.07)); return; }
    n.strings.forEach(s => { flash[s] = 1; }); strum = { ...n, t: performance.now() };
    if (!quiet) for (const [m, late] of view.sounds(n)) tone(m, late);
  }
  // ce aude microfonul, notă cu notă, chiar dacă nu e de pe instrument: așa se vede dacă merge
  const NOTES = ["Do", "Do♯", "Re", "Re♯", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "La♯", "Si"];
  function hears({ loud, midi }, now) {
    $("#i-ear b").style.width = `${Math.max(0, Math.min(100, 100 + 20 * Math.log10(loud + 1e-6) * 1.45))}%`;
    if (midi !== null) mic.note = { midi, now };
    const n = mic.note, on = n && now - n.now < 1.5, off = on && !view.any && !view.keys.some(k => k.midi === n.midi);
    $("#i-ear span").textContent = on ? `Aud ${NOTES[n.midi % 12]} (octava ${Math.floor(n.midi / 12) - 1})${off ? ` – nota asta nu e pe ${inst.name.toLowerCase()} aici` : ""}` : `Ascult cu: ${mic.stream.getAudioTracks()[0]?.label || "microfon"}`;
  }
  // ce notă așteptată tocmai s-a auzit, sau -1; fiecare notă are urechea ei
  function ear() {
    if (view.any) { const tap = makeTap(); return (buf, rate, now) => tap(buf.subarray(LONG - WIN), rate, now); }
    const each = view.keys.map(() => makeWatch(view.keys, view));
    return (buf, rate, now) => {
      const wait = mode === "pas" ? (cur() ? [cur().key] : []) : mode === "ritm" && playing ? [...new Set(notes.filter(n => n.ok === undefined && Math.abs(n.at - pos + late()) < slack()).map(n => n.key))] : [];
      return wait.find(k => each[k](buf, rate, now, k)) ?? -1;
    };
  }
  const late = () => mic && !view.any ? 0.14 * song.bpm * pace() / 60 : 0; // cât îi ia urechii să fie sigură
  const micOff = () => { if (mic) { clearInterval(mic.timer); mic.stream.getTracks().forEach(t => t.stop()); mic = null; } };
  async function micOn() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      if (!el.contains(cv)) { stream.getTracks().forEach(t => t.stop()); return; }
      const a = audio(), an = a.createAnalyser(), low = a.createBiquadFilter(), buf = new Float32Array(LONG); an.fftSize = LONG;
      low.type = "highpass"; low.frequency.value = 110; a.createMediaStreamSource(stream).connect(low).connect(an); // fără huruitul camerei
      mic = { stream, ear: ear(), n: 0, timer: setInterval(() => {
        an.getFloatTimeDomainData(buf);
        if (mic && ++mic.n % 6 === 0) hears(heard(buf.subarray(LONG - WIN), a.sampleRate), a.currentTime);
        const i = mic.ear(buf, a.sampleRate, a.currentTime);
        // ce se aude din boxe nu e el
        if (i >= 0 && !(sound && (mode === "asculta" || a.currentTime - own < 0.6))) struck(i, true);
      }, 15) };
    } catch { msg = "Nu am voie la microfon. Merge și fără: Space sau mouse."; }
  }

  // ---- mersul melodiei ----
  function load() {
    view = viewOf(inst, part);
    if (!eventsOf(view, song, easy)) song = SONGS.find(s => eventsOf(view, s, easy));
    notes = eventsOf(view, song, easy).map(n => ({ ...n })); flash = view.keys.map(() => 0); wrong = view.keys.map(() => 0); strum = null;
    line = notes[0].line; lvl = 0;
    $("#i-lines").innerHTML = [...new Set(notes.map(n => n.line))].map((l, i) => `<button type="button" data-l="${l}">Rândul ${i + 1}</button>`).join("") + `<button type="button" data-l="">Tot</button>`;
    if (mic) mic.ear = ear();
    size(); sheet(); reset(); save();
  }
  // de la capătul rândului, cu numărătoare; first = abia pornim
  function rewind(first) {
    const a = line === null ? 0 : notes.findIndex(n => n.line === line), next = line === null ? -1 : notes.findIndex((n, k) => k > a && n.line !== line), b = next < 0 ? notes.length : next;
    loop = { a, b, from: notes[a].at, to: next < 0 ? song.end : notes[b].at };
    idx = a; bi = song.notes.findIndex(n => n.at >= loop.from); if (bi < 0) bi = song.notes.length;
    notes.forEach(n => { n.ok = undefined; });
    pos = shown = loop.from - countIn(song, loop.from, 60 / song.bpm / pace(), first);
  }
  function setLevel(l) { lvl = Math.max(0, Math.min(LEVELS.length - 1, l)); rep = 0; msg = ""; rewind(true); ui(); }
  function reset() {
    if (mode === "ex") { playing = false; msg = ""; rep = 0; rewind(true); ui(); return; }
    pos = shown = mode === "pas" ? notes[0]?.at ?? 0 : -song.beats; idx = 0; bi = 0; playing = false; msg = ""; notes.forEach(n => { n.ok = undefined; }); ui();
  }
  function finish() {
    playing = false;
    msg = mode === "ritm" ? `Gata! Ai prins ${notes.filter(n => n.ok).length} din ${notes.length} de ${view.any ? "bătăi" : "note"}.` : mode === "pas" ? "Bravo, ai dus-o până la capăt! Acum exerseaz-o rând cu rând." : "Gata. Treci la „Pas cu pas”.";
    ui();
  }
  function advance() { cur().ok = true; idx++; msg = ""; if (cur()) { pos = cur().at; ui(); } else { pos = song.end; finish(); } }
  function struck(i, fromMic) {
    const any = view.any || (view.tapAny && !fromMic); // la ocarină mouse-ul nu alege nota
    const when = fromMic ? pos - late() : pos;
    const near = mode === "ritm" && playing ? notes.filter(n => n.ok === undefined && (any || n.key === i) && Math.abs(n.at - when) < slack()).sort((a, b) => Math.abs(a.at - when) - Math.abs(b.at - when))[0] : null;
    if (view.any) sound1(near ?? cur() ?? notes.at(-1), fromMic); else if (fromMic) flash[i] = 1; else pluck(any && near ? near.key : i);
    if (mode === "pas" && cur()) { if (any || i === cur().key) advance(); else { wrong[i] = 1; msg = `Asta a fost ${view.keys[i].name}.`; ui(); } }
    if (mode === "ritm" && playing) { if (near) near.ok = true; else if (!any) wrong[i] = 1; }
  }
  function go() {
    if (!notes.length) return;
    if (!cur() && !playing) { reset(); if (mode === "pas") return; }
    if (mode === "pas") { sound1(cur()); advance(); return; }
    playing = !playing; msg = ""; ui();
  }

  // ---- desenul ----
  let W = 0, FALL = 0, L = null;
  function size() {
    W = cv.clientWidth; FALL = view.roll ?? Math.max(180, Math.min(300, innerHeight * 0.3)); L = view.layout(W);
    cv.style.height = `${FALL + view.body}px`; cv.width = W * devicePixelRatio; cv.height = (FALL + view.body) * devicePixelRatio;
  }
  const round = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  function draw(now) {
    // la „Exersează" se văd doar notele rândului repetat
    if (mode === "ex") { const { a, b } = loop; paint(now, notes.slice(a, b), idx - a); } else paint(now, notes, idx);
  }
  function paint(now, notes, idx) {
    const ppb = Math.min(62, FALL / 4), y = b => FALL - (b - shown) * ppb, next = notes[idx], nk = next && !view.roll && view.keys[next.key];
    g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0); g.clearRect(0, 0, W, FALL + view.body);
    g.save(); g.beginPath(); g.rect(0, 0, W, FALL); g.clip();
    if (view.roll) view.drawRoll(g, L, { h: FALL, shown, notes, idx, song, round, mode });
    else {
    view.keys.forEach((_, i) => { const s = L.stripe(i); if (s) { g.fillStyle = s[2] ? "#171a20" : "#12151a"; g.fillRect(s[0], 0, s[1], FALL); } });
    if (next) { const l = g.createLinearGradient(0, 0, 0, FALL), w = L.w(next.key) + 8; l.addColorStop(0, "transparent"); l.addColorStop(1, nk.color + "38"); g.fillStyle = l; g.fillRect(L.x(next.key) - w / 2, 0, w, FALL); }
    g.strokeStyle = "#2a2f38"; g.lineWidth = 1;
    for (const b of song.bars) { const yy = y(b); if (yy > 0 && yy < FALL) { g.beginPath(); g.moveTo(L.x0, yy); g.lineTo(L.x1, yy); g.stroke(); } }
    notes.forEach((n, k) => {
      const yb = y(n.at), h = Math.max(27, n.dur * ppb - 4), key = view.keys[n.key], w = L.w(n.key), x = L.x(n.key);
      if (yb < -4 || yb - h > FALL || (k < idx && mode !== "ritm")) return;
      g.globalAlpha = n === next || n.ok !== undefined ? 1 : 0.72; g.fillStyle = n.ok === false ? "#59606b" : n.ok ? "#3fbf5a" : key.color; round(x - w / 2, yb - h, w, h - 2, 8); g.fill();
      view.label(g, key, x, yb - 11, Math.min(17, L.lane * 0.42), "#10131a"); g.globalAlpha = 1;
    });
    }
    g.restore();
    const on = !!next && (mode === "pas" || playing);
    g.save(); g.translate(0, FALL + (view.roll ? 7 : 0)); view.draw(g, L, { now, flash, wrong, round, notes, idx, last: strum, lit: view.roll ? on : on ? next.key : -1 }); g.restore();
    const before = mode === "ex" ? loop.from : 0;
    if (playing && pos < before) { g.fillStyle = "rgba(12,13,16,.88)"; g.beginPath(); g.arc(W / 2, FALL / 2, 40, 0, 7); g.fill(); g.fillStyle = "#fff"; g.font = "700 64px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(mode === "ex" ? Math.floor(phase(song, Math.floor(pos))) + 1 : Math.ceil(-pos), W / 2, FALL / 2); }
  }
  let last = performance.now();
  function tick(now) {
    if (!el.contains(cv)) return; // a plecat pe altă pagină
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now;
    if (playing && mode !== "pas") {
      const was = pos; pos += dt * song.bpm * pace() / 60;
      if (mode === "ex" && Math.floor(pos) !== Math.floor(was)) click(phase(song, Math.floor(pos)) === 0);
      let moved = false;
      while (cur() && pos >= cur().at) { if (mode === "asculta" || mode === "ex") { sound1(cur()); cur().ok = true; } idx++; moved = true; }
      // la acorduri se aude încet și melodia, ca să știi unde ești
      if (view.backing) while (song.notes[bi] && pos >= song.notes[bi].at) { tone(song.notes[bi].midi, 0, 1.6); bi++; }
      if (mode === "ritm") for (const n of notes) if (n.ok === undefined && pos - n.at > slack() + late()) n.ok = false;
      if (mode === "ex") {
        if (pos >= loop.to) {
          msg = "";
          if (++rep >= REPS) { rep = 0; if (lvl < LEVELS.length - 1) { lvl++; msg = `Bine! Trecem la ${Math.round(LEVELS[lvl] * 100)}%.`; } }
          rewind(false); moved = true;
        }
        if (moved) ui();
      } else if (pos > song.end + 0.5) finish(); else if (moved) ui();
      shown = pos;
    } else shown += (pos - shown) * Math.min(1, dt * 9);
    flash = flash.map(v => Math.max(0, v - dt * 2.2)); wrong = wrong.map(v => Math.max(0, v - dt * 2.2));
    draw(now); requestAnimationFrame(tick);
  }

  // ---- textele și butoanele ----
  function ui() {
    for (const [id, name, v] of [["i-inst", "i", inst.id], ["i-songs", "s", song.id], ["i-modes", "m", mode], ["i-part", "p", view.part], ["i-easy", "e", easy ? "1" : "0"], ["i-speeds", "v", String(speed)], ["i-lines", "l", line === null ? "" : String(line)]])
      el.querySelectorAll(`#${id} button`).forEach(b => b.classList.toggle("on", b.dataset[name] === v));
    el.querySelectorAll("#i-songs button").forEach((b, i) => { const no = !eventsOf(view, SONGS[i], easy); b.disabled = no; b.title = no ? (SONGS[i].notes.length ? "Are note pe care instrumentul ăsta nu le are" : "Are doar acorduri") : ""; });
    $("#i-ear").hidden = !mic; $("#i-parts").hidden = !inst.views; $("#i-easy").hidden = !view.any;
    $("#i-speeds").style.visibility = mode === "pas" || mode === "ex" ? "hidden" : "";
    $("#i-ex").hidden = mode !== "ex"; $("#i-lvl").textContent = `Viteza ${Math.round(pace() * 100)}% · repetarea ${rep + 1} din ${REPS}`; $("#i-slow").disabled = lvl === 0; $("#i-fast").disabled = lvl === LEVELS.length - 1;
    $("#i-go").textContent = mode === "pas" ? (cur() ? (view.any ? "Bătaia următoare" : "Nota următoare") : "Încă o dată") : playing ? "⏸ Pauză" : "▶ Pornește";
    for (const [id, on, yes, no] of [["#i-snd", sound, "🔊 Sunet pornit", "🔇 Sunet oprit"], ["#i-mic", !!mic, "🎤 Te ascult", "🎤 Ascultă-mă"]]) { const b = $(id); b.textContent = on ? yes : no; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); }
    $("#i-now").innerHTML = (cur() ? (view.roll ? view.say(cur()) : view.say(view.keys[cur().key])) : "") + (msg ? ` <small>${cur() ? "· " : ""}${msg}</small>` : "");
    el.querySelectorAll("#i-sheet button").forEach((b, k, a) => { const from = +b.dataset.k, to = +(a[k + 1]?.dataset.k ?? notes.length); b.classList.toggle("cur", idx >= from && idx < to); b.classList.toggle("past", idx >= to); b.classList.toggle("out", mode === "ex" && (from < loop.a || from >= loop.b)); });
    $("#i-hint").innerHTML = `${view.any ? HINT[mode].replace("fiecare notă", "fiecare bătaie").replace("când o apeși", "când apeși corzile").replace("nota se face verde când e lovită", "săgeata trece peste corzi când le lovești").replace("Lovește nota când ajunge la instrument", "Lovește corzile când săgeata ajunge la linia galbenă").replace("ai prins-o", "ai prins bătaia") : HINT[mode]} ${view.legend}`;
  }
  function sheet() {
    const lines = [];
    const items = view.items ? view.items(notes) : notes.map((n, k) => ({ k, line: n.line, title: view.keys[n.key].name, html: view.short(view.keys[n.key]) }));
    for (const i of items) (lines[i.line] ??= []).push(`<button type="button" data-k="${i.k}" title="${i.title}">${i.html}</button>`);
    $("#i-sheet").classList.toggle("chords", !!view.any); $("#i-extra").innerHTML = view.extra?.(song) ?? "";
    $("#i-sheet").innerHTML = lines.map(l => `<div>${l.join("")}</div>`).join("");
  }
  const pick = (id, f) => $(id).addEventListener("click", e => { const b = e.target.closest("button"); if (b) f(b.dataset); });
  pick("#i-inst", d => { inst = INSTR.find(i => i.id === d.i); load(); });
  pick("#i-part", d => { part = d.p; load(); });
  pick("#i-easy", d => { easy = d.e === "1"; load(); });
  pick("#i-songs", d => { song = SONGS.find(s => s.id === d.s); load(); });
  pick("#i-modes", d => { mode = d.m; reset(); save(); });
  pick("#i-speeds", d => { speed = +d.v; ui(); save(); });
  pick("#i-lines", d => { line = d.l === "" ? null : +d.l; setLevel(0); });
  $("#i-slow").addEventListener("click", () => setLevel(lvl - 1));
  $("#i-fast").addEventListener("click", () => setLevel(lvl + 1));
  pick("#i-sheet", d => {
    if (mode === "ex") { const l = notes[+d.k].line; if (l !== line) { line = l; setLevel(0); } return; }
    idx = +d.k; notes.forEach((n, k) => { n.ok = k < idx ? n.ok ?? true : undefined; }); pos = cur().at - (mode === "pas" ? 0 : 0.01); bi = song.notes.findIndex(n => n.at >= pos); if (bi < 0) bi = song.notes.length; msg = ""; ui(); });
  $("#i-go").addEventListener("click", go);
  $("#i-again").addEventListener("click", reset);
  $("#i-snd").addEventListener("click", () => { sound = !sound; if (sound) audio(); ui(); });
  $("#i-mic").addEventListener("click", async () => { msg = ""; if (mic) micOff(); else await micOn(); if (el.contains(cv)) ui(); });
  cv.addEventListener("pointerdown", e => { const r = cv.getBoundingClientRect(), i = view.at(L, e.clientX - r.left, e.clientY - r.top - FALL); if (i >= 0) struck(i, false); });

  const off = new AbortController(), on = { signal: off.signal };
  const typing = e => e.code !== "Space" || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
  addEventListener("keydown", e => { if (typing(e)) return; e.preventDefault(); if (!e.repeat) go(); }, on);
  addEventListener("keyup", e => { if (!typing(e)) e.preventDefault(); }, on);
  addEventListener("resize", size, on);
  addEventListener("hashchange", () => { off.abort(); micOff(); ctx?.close(); }, on);
  load(); requestAnimationFrame(tick);
});
