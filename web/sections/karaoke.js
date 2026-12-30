// Karaoke: negativul, vocea originală pe volum, tonul, versurile colorate cuvânt cu cuvânt, un rând repetat și înregistrare.
// Mai rar, cu același ton: sunetul trece prin tools/ritm.js; la 100% se aude direct fișierul.
// Piesele se pregătesc pe laptop cu Karaoke.cmd (karaoke/karaoke.py) și stau în data/karaoke.
import { api, esc, isShown, registerSection, stop as stopRadio } from "../app.js";
import { stretcher } from "../tools/ritm.js";

const saved = () => { try { return JSON.parse(localStorage.getItem("karaoke")) || {}; } catch { return {}; } };
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

registerSection("karaoke", "Karaoke", "🎤", async el => {
  el.innerHTML = `<h1>Karaoke</h1><p class="sub">Se încarcă…</p>`;
  let songs;
  try { songs = await api("api/karaoke"); } catch { songs = null; }
  if (!isShown("karaoke")) return;
  if (!songs?.length) { el.innerHTML = `<h1>Karaoke</h1><p class="sub">${songs ? "Nicio piesă încă. Trimite-i lui Claude un link sau un nume de melodie." : "Serverul nu răspunde. Reîncarcă pagina."}</p>`; return; }

  const pref = saved(), perSong = pref.songs ??= {};
  let guide = pref.guide ?? 0.6, song = null, own = null;            // own = tonul și decalajul piesei
  let ctx = null, buf = {}, src = [], gains = {}, playing = false;   // buf: neg, voce, rec
  let speed = 1, slow = null;                                          // slow = { node, of: negativul din el }
  let pos = 0, from = 0, t0 = 0, loop = null, busy = "", msg = "", ticket = 0;
  let resume = false, url = null, rec = null, take = null, takeOn = false, shown = -2;           // take = { at, late } pentru înregistrarea păstrată

  el.innerHTML = `
    <div class="ins-bar"><h1>Karaoke</h1></div>
    <div class="tabs" id="k-songs">${songs.map(s => `<button type="button" data-s="${esc(s.id)}">${esc(s.title)}${s.artist ? ` <small>${esc(s.artist)}</small>` : ""}</button>`).join("")}</div>
    <div class="ins-bar"><button type="button" id="k-go" class="ins-b on"></button><button type="button" id="k-again" class="ins-b">⏮ De la capăt</button>
      <button type="button" id="k-loop" class="ins-b">🔁 Repetă rândul</button><button type="button" id="k-rec" class="ins-b">🔴 Înregistrează-mă</button></div>
    <div id="k-stage"><p id="k-now"></p><p id="k-next"></p><p id="k-next2"></p></div>
    <div class="k-seek"><span id="k-t"></span><input type="range" id="k-pos" min="0" step="0.1" aria-label="Locul din piesă"><span id="k-dur"></span></div>
    <div id="k-msg" class="sub"></div>
    <div class="k-set">
      <label>Vocea originală <input type="range" id="k-guide" min="0" max="1" step="0.05"> <b id="k-guide-v"></b></label>
      <div>Tonul <button type="button" id="k-down" class="ins-b">▼ Mai jos</button> <b id="k-key"></b> <button type="button" id="k-up" class="ins-b">▲ Mai sus</button></div>
      <label>Viteza <input type="range" id="k-speed" min="50" max="100" step="5" value="100"> <b id="k-speed-v"></b></label>
      <div>Versurile <button type="button" id="k-early" class="ins-b">Mai devreme</button> <b id="k-off"></b> <button type="button" id="k-late" class="ins-b">Mai târziu</button></div>
    </div>
    <div class="k-set" id="k-take" hidden><button type="button" id="k-hear" class="ins-b"></button>
      <label>Potrivește vocea ta <input type="range" id="k-lat" min="-0.2" max="0.6" step="0.01"> <b id="k-lat-v"></b></label>
      <a id="k-save" class="ins-b" download>💾 Păstrează</a></div>
    <div id="k-sheet"></div>
    <p class="sub"><b>Space</b> = pornește / pauză. Apasă pe un rând ca să sari la el. Pentru înregistrare pune căști, altfel se aude și negativul din boxe. Înregistrarea rămâne doar în pagina asta, până pleci din ea.</p>`;
  const $ = s => el.querySelector(s);
  const save = () => localStorage.setItem("karaoke", JSON.stringify({ guide, song: song?.id, songs: perSong }));
  const lines = () => song?.lines || [];
  const audio = () => { ctx ??= new AudioContext(); ctx.resume(); return ctx; };

  // ---- sunetul: toate pistele pornesc în aceeași clipă ----
  const here = () => playing ? Math.max(from, from + (ctx.currentTime - t0) * speed) : pos;
  function silence() { src.forEach(s => { s.onended = null; try { s.stop(); } catch { /* nu pornise */ } }); src = []; slow?.node?.schedule({ active: false }); }
  function start(at) {
    const a = audio(); silence(); stopRadio();
    from = Math.max(0, Math.min(at, song.dur - 0.05)); t0 = a.currentTime + 0.06; playing = true; msg = "";
    const put = (b, vol, shift = 0) => {
      const s = a.createBufferSource(), g = a.createGain(), o = from - shift; s.buffer = b; g.gain.value = vol; s.connect(g).connect(a.destination);
      if (o >= b.duration) return g;
      s.start(t0 + Math.max(0, -o), Math.max(0, o)); src.push(s); return g;
    };
    if (speed !== 1) { t0 += 0.1; slow.voce.gain.value = guide; gains.voce = slow.voce; slow.node.schedule({ output: t0, active: true, input: from, rate: speed }); return; }
    put(buf.neg, takeOn ? 0.7 : 1);
    gains.voce = put(buf.voce, takeOn ? 0 : guide);
    if (takeOn && buf.rec) put(buf.rec, 1, take.at - take.late);
  }
  // negativul și vocea merg împreună, ca 4 canale, ca să nu se depărteze unul de altul
  async function slowReady() {
    const a = audio(), want = buf.neg;
    if (!slow) {
      const node = await stretcher(a, 4), split = a.createChannelSplitter(4), voce = a.createGain(), pair = i => { const m = a.createChannelMerger(2); split.connect(m, i, 0); split.connect(m, i + 1, 1); return m; };
      node.connect(split); pair(0).connect(a.destination); pair(2).connect(voce).connect(a.destination); slow = { node, voce, of: null };
    }
    if (slow.of === want) return;
    const n = Math.max(buf.neg.length, buf.voce.length), ch = (b, c) => { const x = new Float32Array(n); x.set(b.getChannelData(Math.min(c, b.numberOfChannels - 1))); return x; };
    const parts = [ch(buf.neg, 0), ch(buf.neg, 1), ch(buf.voce, 0), ch(buf.voce, 1)];
    await slow.node.dropBuffers(); await slow.node.addBuffers(parts, parts.map(x => x.buffer)); slow.of = want;
  }
  async function setSpeed(v) {
    if (busy || !song || rec) { ui(); return; }
    const go = playing; if (go) pause();
    takeOn = false; speed = v;
    if (v !== 1) {
      const mine = ++ticket; busy = "Pregătesc piesa mai rară…"; ui();
      try { await slowReady(); busy = ""; } catch { busy = ""; speed = 1; msg = "Încetinirea n-a mers. Verifică netul și mai încearcă."; }
      if (mine !== ticket || off.signal.aborted) return;
    }
    if (go) start(pos); ui();
  }
  function pause() { pos = here(); playing = false; silence(); if (rec) recStop(); ui(); }
  function seek(at) { if (rec) recStop(); pos = Math.max(0, at); if (playing) start(pos); shown = -2; ui(); }
  function go() { if (busy || !song) return; if (playing) return pause(); if (pos >= song.dur - 0.3) pos = 0; start(pos); ui(); }

  async function bytes(name) {
    const r = await fetch(`api/karaoke/${encodeURIComponent(song.id)}/${name}`); if (!r.ok) throw new Error(name);
    return (ctx ??= new AudioContext()).decodeAudioData(await r.arrayBuffer());
  }
  async function tracks() { // tonul ales; dacă piesa merge, continuă de unde era
    const mine = ++ticket; if (playing) { pause(); resume = true; } busy = "Se încarcă piesa…"; ui();
    try {
      const [neg, voce] = await Promise.all([bytes(`negativ_${own.key}.m4a`), bytes(`voce_${own.key}.m4a`)]);
      if (mine !== ticket || off.signal.aborted) return;
      buf.neg = neg; buf.voce = voce; if (speed !== 1) await slowReady(); if (mine !== ticket || off.signal.aborted) return; busy = ""; if (resume) start(pos); resume = false;
    } catch { if (mine !== ticket || off.signal.aborted) return; busy = "Piesa nu s-a putut încărca. Alege-o din nou."; }
    ui();
  }
  async function load(id) {
    if (rec) recStop(); playing = resume = false; silence(); const mine = ++ticket;
    busy = "Se încarcă piesa…"; loop = null; pos = 0; shown = -2; dropTake(); ui();
    let s; try { s = { id, ...await api(`api/karaoke/${encodeURIComponent(id)}/piesa.json`) }; } catch { if (mine === ticket) { busy = "Piesa nu s-a putut încărca. Alege-o din nou."; ui(); } return; }
    if (mine !== ticket || off.signal.aborted) return;
    song = s; own = perSong[id] ??= { key: 0, off: 0 }; save();
    $("#k-sheet").innerHTML = song.lines.map((l, i) => `<button type="button" data-l="${i}">${esc(l.words.map(w => w[0]).join(" "))}</button>`).join("");
    $("#k-pos").max = song.dur; $("#k-dur").textContent = clock(song.dur);
    await tracks();
  }

  // ---- înregistrarea ----
  function dropTake() { take = null; takeOn = false; delete buf.rec; if (url) URL.revokeObjectURL(url); url = null; }
  async function recStart() {
    if (busy || !song) return;
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
    catch { msg = "Nu am voie la microfon. Dă-i voie din lacătul de lângă adresă."; ui(); return; }
    if (off.signal.aborted || busy) { stream.getTracks().forEach(t => t.stop()); return; }
    dropTake(); loop = null; speed = 1; // înregistrarea merge doar la viteza adevărată
    const m = new MediaRecorder(stream), parts = [], id = song.id; let at = 0;
    m.ondataavailable = e => parts.push(e.data);
    m.onstart = () => { if (rec !== m) return; start(pos); at = from - (t0 - ctx.currentTime); ui(); };
    m.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(parts, { type: m.mimeType });
      try {
        const b = await ctx.decodeAudioData(await blob.arrayBuffer());
        if (off.signal.aborted || song.id !== id) return;
        buf.rec = b; take = { at, late: Math.min(0.5, (ctx.outputLatency || 0) + (ctx.baseLatency || 0) + 0.02) };
        url = URL.createObjectURL(blob); $("#k-save").href = url; $("#k-save").download = `${song.title}.${/mp4/.test(m.mimeType) ? "m4a" : "webm"}`;
      } catch { msg = "Înregistrarea a ieșit goală. Mai încearcă o dată."; }
      ui();
    };
    rec = m; audio(); m.start();
  }
  function recStop() { const m = rec; rec = null; if (m?.state !== "inactive") m?.stop(); }

  // ---- ce se vede ----
  function ui() {
    if (!el.contains($("#k-go"))) return;
    $("#k-go").textContent = playing ? "⏸ Pauză" : "▶ Pornește"; $("#k-go").disabled = !!busy || !song;
    $("#k-loop").classList.toggle("on", !!loop); $("#k-rec").classList.toggle("on", !!rec); $("#k-rec").textContent = rec ? "⏹ Oprește înregistrarea" : "🔴 Înregistrează-mă";
    el.querySelectorAll("#k-songs button").forEach(b => b.classList.toggle("on", b.dataset.s === (song?.id)));
    $("#k-msg").textContent = busy || msg;
    $("#k-guide").value = guide; $("#k-guide-v").textContent = guide ? `${Math.round(guide * 100)}%` : "oprită";
    $("#k-speed").value = speed * 100; $("#k-speed").disabled = !!rec || !!busy; $("#k-speed-v").textContent = `${Math.round(speed * 100)}%`;
    const k = own?.key ?? 0, o = own?.off ?? 0, keys = song?.keys || [0];
    $("#k-key").textContent = k ? `${k > 0 ? "+" : "−"}${Math.abs(k)}` : "original"; $("#k-down").disabled = !!rec || k <= keys[0]; $("#k-up").disabled = !!rec || k >= keys.at(-1);
    $("#k-off").textContent = o ? `${o > 0 ? "+" : "−"}${Math.abs(o).toFixed(1)} s` : "la timp";
    $("#k-take").hidden = !take; $("#k-hear").textContent = takeOn ? "⏹ Gata" : "🎧 Ascultă-te";
    if (take) { $("#k-lat").value = take.late; $("#k-lat-v").textContent = `${Math.round(take.late * 1000)} ms`; }
  }
  const row = l => l ? l.words.map(w => `<span>${esc(w[0])}</span>`).join(" ") : "";
  function paint(p) {
    const L = lines(), t = p - (own?.off ?? 0); // timpul versurilor
    let i = L.findLastIndex(l => l.t <= t);
    // rândul cântat rămâne până aproape de următorul, apoi apare următorul cu numărătoare
    if (L[i + 1] && (i < 0 || (t > L[i].end + 0.4 && L[i + 1].t - t < Math.max(1.5, (L[i + 1].t - L[i].end) / 2)))) i++;
    if (i !== shown) {
      shown = i;
      $("#k-now").innerHTML = i < 0 ? "" : row(L[i]); $("#k-next").textContent = (L[i + 1]?.words || []).map(w => w[0]).join(" "); $("#k-next2").textContent = (L[i + 2]?.words || []).map(w => w[0]).join(" ");
      el.querySelectorAll("#k-sheet button").forEach((b, n) => { b.classList.toggle("cur", n === i); });
      const c = $("#k-sheet .cur"), box = $("#k-sheet"); if (c && playing) box.scrollTop = c.offsetTop - box.offsetTop - box.clientHeight / 2;
    }
    const l = L[i]; if (!l) return;
    $("#k-now").querySelectorAll("span").forEach((s, n) => {
      const a = l.words[n][1], b = Math.min(l.words[n + 1]?.[1] ?? l.end, a + 1.5);
      s.style.setProperty("--p", `${Math.max(0, Math.min(1, (t - a) / Math.max(0.05, b - a))) * 100}%`);
    });
    const wait = l.t - t, gap = i ? l.t - L[i - 1].end : l.t; // numărătoare după o pauză mai lungă
    $("#k-now").dataset.wait = gap > 2.5 && wait > 0 && wait <= 3 ? "●".repeat(Math.ceil(wait)) : "";
  }
  function tick() {
    if (!el.contains($("#k-go"))) return;
    if (song) {
      let p = here();
      if (playing && loop && p >= loop.to) { start(loop.from); p = loop.from; }
      if (playing && p >= song.dur) { pause(); takeOn = false; pos = p = 0; shown = -2; ui(); }
      paint(p - (playing ? (ctx.outputLatency || 0) * speed : 0));
      if (document.activeElement !== $("#k-pos") || playing) $("#k-pos").value = p; $("#k-t").textContent = clock(p);
    }
    requestAnimationFrame(tick);
  }

  // ---- butoanele ----
  const off = new AbortController(), on = { signal: off.signal }, click = (s, f) => $(s).addEventListener("click", f);
  const pickRow = i => { const l = lines()[i], n = lines()[i + 1], o = own.off; return { from: Math.max(0, l.t + o - 1.2), to: Math.min(song.dur - 0.1, Math.max(l.end + 0.5, Math.min(l.end + 1.2, n?.t ?? Infinity)) + o) }; };
  $("#k-songs").addEventListener("click", e => { const b = e.target.closest("button"); if (b) load(b.dataset.s); });
  $("#k-sheet").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; const r = pickRow(+b.dataset.l); if (loop) loop = r; seek(r.from); });
  click("#k-go", go); click("#k-again", () => seek(loop ? loop.from : 0));
  click("#k-loop", () => {
    if (loop) loop = null;
    else if (lines().length) { if (rec) recStop(); loop = pickRow(Math.max(0, shown)); if (here() < loop.from || here() > loop.to) seek(loop.from); }
    ui();
  });
  click("#k-rec", () => rec ? pause() : recStart());
  $("#k-pos").addEventListener("change", e => { loop = null; seek(+e.target.value); e.target.blur(); });
  $("#k-guide").addEventListener("input", e => { guide = +e.target.value; if (gains.voce && !takeOn) gains.voce.gain.value = guide; ui(); save(); });
  $("#k-speed").addEventListener("input", e => { $("#k-speed-v").textContent = `${e.target.value}%`; });
  $("#k-speed").addEventListener("change", e => { e.target.blur(); setSpeed(e.target.value / 100); });
  const key = d => { if (!song || rec) return; own.key = Math.max(song.keys[0], Math.min(song.keys.at(-1), own.key + d)); save(); tracks(); };
  click("#k-down", () => key(-1)); click("#k-up", () => key(1));
  const nudge = d => { if (!own) return; own.off = Math.round((own.off + d) * 10) / 10; if (loop && shown >= 0) loop = pickRow(shown); save(); ui(); };
  click("#k-early", () => nudge(-0.1)); click("#k-late", () => nudge(0.1));
  click("#k-hear", () => { takeOn = !takeOn; loop = null; if (takeOn) { if (playing) pause(); speed = 1; start(take.at); ui(); } else pause(); });
  $("#k-lat").addEventListener("input", e => { take.late = +e.target.value; ui(); });
  $("#k-lat").addEventListener("change", e => { if (takeOn && playing) start(here()); e.target.blur(); });
  addEventListener("keydown", e => { if (e.code !== "Space" || /TEXTAREA|SELECT/.test(e.target.tagName)) return; e.preventDefault(); if (!e.repeat) go(); }, on);
  addEventListener("keyup", e => { if (e.code === "Space") e.preventDefault(); }, on);
  addEventListener("hashchange", () => { off.abort(); playing = false; silence(); recStop(); dropTake(); ctx?.close(); }, on);
  load(songs.some(s => s.id === pref.song) ? pref.song : songs[0].id); requestAnimationFrame(tick);
});
