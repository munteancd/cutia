// Instrumente cu corzi și taste: chitară și ukulele. Se văd ca în oglindă: gâtul spre stânga,
// coarda de sus în mână e sus pe ecran, deci bătaia ↓ chiar merge în jos.
import { fit } from "./melodii.js";

const NOTE = ["Do", "Do♯", "Re", "Re♯", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "La♯", "Si"];
const FINGER = ["#9aa3ae", "#5b9bff", "#ffab4a", "#c58cff", "#ff7eb6"]; // liberă, arătător, mijlociu, inelar, mic
const FNAME = ["", "arătătorul", "mijlociul", "inelarul", "degetul mic"];
const RO = { C: "Do", D: "Re", E: "Mi", F: "Fa", G: "Sol", A: "La", B: "Si" };
const roChord = c => c.replace(/^[A-G]/, l => RO[l]).replace(/m$/, " minor");
const HIT = "#ffd166";

// bătăile pe jumătăți de timp (la 6/8 pe timpi): D = jos, U = sus, . = mâna trece fără să atingă
export const STRUM = {
  4: { half: 0.5, full: "D.DU.UDU", split: "D.DUD.DU", easy: "D.D.D.D." },
  3: { half: 0.5, full: "D.DUDU", split: "D.DUDU", easy: "D.D.D." },
  6: { half: 1, full: "D.DUDU", split: "D.DUDU", easy: "D..D.." },
};

export function strums(song, chords, easy) {
  const S = STRUM[song.beats], out = [], grid = [];
  song.chords.forEach((c, seg) => {
    const barAt = song.bars[c.bar], last = c === song.chords.at(-1), inBar = song.chords.filter(q => q.bar === c.bar).length;
    const pat = easy ? S.easy : inBar > 1 ? S.split : S.full;
    for (let k = 0; k < pat.length; k++) {
      const at = barAt + k * S.half;
      if (at < c.at - 1e-6 || at >= c.at + c.dur - 1e-6) continue;
      const type = last && at > c.at ? "." : pat[k]; // ultimul acord: o lovitură și îl lași să sune
      grid.push({ at, type, count: S.half === 1 || k % 2 === 0 ? String(S.half === 1 ? k + 1 : k / 2 + 1) : "și" });
      if (type === ".") continue;
      const on = chords[c.name].frets.map((f, i) => f >= 0 ? i : -1).filter(i => i >= 0);
      out.push({ at, dur: S.half, dir: type, chord: c.name, seg, line: Math.floor((c.bar - (song.chords[0].bar)) / 4), strings: type === "D" ? on : on.slice(-(chords[c.name].frets.length > 4 ? 4 : 3)) });
    }
  });
  return { notes: out, grid };
}

function arrow(g, x, y, h, dir, color) {
  const s = dir === "D" ? 1 : -1, w = h * 0.26;
  g.strokeStyle = g.fillStyle = color; g.lineWidth = h * 0.13; g.lineCap = "round";
  g.beginPath(); g.moveTo(x, y - s * h / 2); g.lineTo(x, y + s * h * 0.2); g.stroke();
  g.beginPath(); g.moveTo(x - w, y + s * h * 0.1); g.lineTo(x + w, y + s * h * 0.1); g.lineTo(x, y + s * h / 2); g.closePath(); g.fill();
}
const text = (g, t, x, y, px, color, weight = 700, align = "center") => { g.fillStyle = color; g.font = `${weight} ${px}px system-ui,"Segoe UI",sans-serif`; g.textAlign = align; g.textBaseline = "middle"; g.fillText(t, x, y); };

// diagrama mică, cum se găsește peste tot: gâtul în picioare, coarda groasă în stânga
function diagram(name, { frets, fingers }) {
  const n = frets.length, w = 11 * (n - 1), x = i => 12 + i * 11;
  let o = `<svg viewBox="0 0 ${w + 24} 78" width="${w + 24}" height="78" role="img" aria-label="${roChord(name)}"><rect x="11" y="14" width="${w + 2}" height="3" fill="#e7e9ec"/>`;
  for (let i = 0; i < n; i++) o += `<path d="M${x(i)} 16V74" stroke="#6b727c"/>` + (frets[i] > 0 ? "" : `<text x="${x(i)}" y="10" fill="#8b929c" font-size="10" text-anchor="middle">${frets[i] ? "×" : "○"}</text>`);
  for (let f = 1; f <= 4; f++) o += `<path d="M12 ${16 + f * 14.5}H${12 + w}" stroke="#3a404a"/>`;
  frets.forEach((f, i) => { if (f > 0) o += `<circle cx="${x(i)}" cy="${16 + (f - 0.5) * 14.5}" r="5.4" fill="${FINGER[fingers[i]]}"/><text x="${x(i)}" y="${19.2 + (f - 0.5) * 14.5}" font-size="9" font-weight="700" text-anchor="middle" fill="#10131a">${fingers[i]}</text>`; });
  return `<figure>${o}</svg><figcaption><b>${name}</b> ${roChord(name)}</figcaption></figure>`;
}

// tuning = corzile libere (midi), de sus în jos pe ecran; melody = corzile folosite la melodie și până la ce tastă
export function makeStrings({ id, name, icon, tuning, gauge, look, chords, melody, transpose }) {
  const N = tuning.length, BODY = 250, TOP = 34, GAP = (BODY - 2 * TOP) / (N - 1), sy = s => TOP + s * GAP;
  const openName = tuning.map(m => NOTE[m % 12]);
  const layout = frets => W => {
    const nut = Math.max(46, W * 0.09), end = W * 0.62, r = 2 ** (-1 / 12), full = (end - nut) / (1 - r ** (frets + 0.6));
    const fx = f => nut + full * (1 - r ** f);
    return { W, lane: 40, x0: 0, x1: W, nut, end, fx, dot: f => f ? (fx(f - 1) + fx(f)) / 2 : nut - 16, hole: W * 0.76, frets };
  };

  // gâtul, corpul și corzile; marks = [{s, f, finger, ghost}], struck = corzile din bătaia care urmează
  function neck(g, L, { now, flash, round, marks, muted = [], next, dir, last }) {
    const { W, nut, end, fx, hole } = L, h = BODY;
    g.fillStyle = look.body; round(end + 6, -14, W - end + 40, h + 28, [60, 0, 0, 60]); g.fill();
    g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 2; for (const k of [0, 5]) { g.beginPath(); g.arc(hole, h / 2, Math.min(h * 0.4, W * 0.11) + k, 0, 7); g.stroke(); }
    g.fillStyle = look.inside; g.beginPath(); g.arc(hole, h / 2, Math.min(h * 0.4, W * 0.11) - 5, 0, 7); g.fill();
    g.fillStyle = look.bridge; round(W * 0.93, 18, Math.max(12, W * 0.022), h - 36, 4); g.fill();
    g.fillStyle = look.head; round(0, 10, nut, h - 20, [10, 0, 0, 10]); g.fill();
    g.fillStyle = look.neck; g.fillRect(nut, 14, end + 26 - nut, h - 28);
    for (let f = 1; f <= L.frets; f++) { g.fillStyle = look.fret; g.fillRect(fx(f) - 1.5, 14, 3, h - 28); text(g, f, L.dot(f), h - 4, 11, "#8b929c", 600); }
    for (const f of [3, 5, 7]) if (f <= L.frets) { g.fillStyle = "rgba(255,255,255,.35)"; g.beginPath(); g.arc(L.dot(f), h / 2, 5, 0, 7); g.fill(); }
    g.fillStyle = "#efe9d8"; g.fillRect(nut - 5, 14, 6, h - 28);
    for (let s = 0; s < N; s++) {
      const y = sy(s), a = flash[s] ?? 0, lit = next?.includes(s), mute = muted.includes(s);
      g.strokeStyle = a > 0.05 ? HIT : mute ? "#4b5058" : lit ? "#fff" : look.string; g.lineWidth = gauge[s] + (a > 0.05 ? 1.2 : 0);
      if (lit && !(a > 0.05)) { g.save(); g.shadowColor = HIT; g.shadowBlur = 8; }
      g.beginPath(); g.moveTo(nut, y); g.lineTo(end, y);
      const x1 = W * 0.94; for (let x = end; x <= x1; x += 6) g.lineTo(x, y + Math.sin((x - end) / (x1 - end) * Math.PI) * Math.sin(now / 9 + s) * a * 5);
      g.stroke(); if (lit && !(a > 0.05)) g.restore();
      text(g, openName[s], 6, y, 12, "#c9ced6", 600, "left");
    }
    for (const s of muted) text(g, "×", nut - 16, sy(s), 20, "#e5534b");
    for (const m of marks) {
      const x = L.dot(m.f), y = sy(m.s); g.globalAlpha = m.ghost ? 0.35 : 1;
      if (m.f) { g.fillStyle = FINGER[m.finger]; g.beginPath(); g.arc(x, y, 14, 0, 7); g.fill(); text(g, m.finger || "", x, y + 0.5, 16, "#10131a"); }
      else { g.strokeStyle = m.on ? HIT : "#c9ced6"; g.lineWidth = m.on ? 3.5 : 2; g.beginPath(); g.arc(x, y, 7, 0, 7); g.stroke(); }
      g.globalAlpha = 1;
    }
    // mâna care lovește: săgeata stă pe gaură până e rândul ei, apoi mătură corzile
    const swing = last ? (now - last.t) / 170 : 2;
    if (swing >= 0 && swing < 1) { const from = sy(last.strings[0]) - 16, to = sy(last.strings.at(-1)) + 16, y = last.dir === "D" ? from + (to - from) * swing : to - (to - from) * swing; arrow(g, hole, y, 54, last.dir, HIT); }
    else if (dir) { g.globalAlpha = 0.6 + 0.35 * Math.sin(now / 190); arrow(g, hole, h / 2, h * 0.62, dir, HIT); g.globalAlpha = 1; }
  }
  const stringAt = y => { const s = Math.round((y - TOP) / GAP); return s >= 0 && s < N ? s : -1; };
  const ghostly = (L, shown) => ({ x: (b, ppb) => L.W * 0.2 + (b - shown) * ppb });
  const hitLine = (g, L, h) => { g.strokeStyle = HIT; g.lineWidth = 2; g.beginPath(); g.moveTo(L.W * 0.2, 8); g.lineTo(L.W * 0.2, h - 6); g.stroke(); };

  // ---- Acorduri + strumming ----
  const grids = new WeakMap(); // melodie → toate timpii ei, și cei goi
  const chordView = {
    id, part: "acorduri", any: true, roll: 176, body: BODY + 14, backing: true, harmonics: true,
    keys: tuning.map((midi, s) => ({ midi, name: openName[s], color: HIT })),
    voice: [[1, 0.09, 1.5], [2, 0.04, 0.9], [3, 0.018, 0.5]],
    legend: "Ca în oglindă: coarda cea mai apropiată de fața ta e sus. Cercul gol = coardă liberă, × = nu o lovești. La 🎤 aud doar că ai lovit corzile, nu verific acordul.",
    events(song, { easy } = {}) {
      if (!song.chords.length || song.chords.some(c => !chords[c.name])) return null;
      const r = strums(song, chords, easy); grids.set(song, r.grid); return r.notes;
    },
    sounds: n => n.strings.map(s => tuning[s] + chords[n.chord].frets[s]).map((m, i, a) => [m, (n.dir === "D" ? i : a.length - 1 - i) * 0.014]),
    say: n => `<b style="color:${HIT}">${n.dir === "D" ? "↓ jos" : "↑ sus"}</b> ${n.chord} <small>${roChord(n.chord)}</small>`,
    items(notes) {
      const out = []; notes.forEach((n, k) => { const l = out.at(-1); if (l && l.seg === n.seg) l.arrows += n.dir === "D" ? "↓" : "↑"; else out.push({ k, seg: n.seg, line: n.line, chord: n.chord, arrows: n.dir === "D" ? "↓" : "↑" }); });
      return out.map(i => ({ ...i, html: `<b>${i.chord}</b><i>${i.arrows}</i>`, title: roChord(i.chord) }));
    },
    extra: song => [...new Set(song.chords.map(c => c.name))].map(c => diagram(c, chords[c])).join(""),
    layout: layout(4),
    at: (L, x, y) => y > 0 && y < BODY ? Math.max(0, stringAt(y)) : -1,
    drawRoll(g, L, { h, shown, notes, idx, song, round, mode }) {
      const ppb = song.beats === 6 ? 62 : 104, { x } = ghostly(L, shown);
      for (const b of song.bars) { const bx = x(b, ppb) - ppb * 0.22; if (bx > -5 && bx < L.W) { g.fillStyle = "#343a45"; g.fillRect(bx, 8, 1.5, h - 14); } }
      song.chords.forEach((c, i) => {
        const a = x(c.at, ppb) - ppb * 0.16, w = c.dur * ppb - 8; if (a + w < 0 || a > L.W) return;
        const on = notes[idx]?.seg === i; g.fillStyle = on ? "#4a7dff" : "#262a31"; round(a, 12, w, 40, 9); g.fill();
        text(g, c.name, Math.min(Math.max(a, 8) + 14, a + w - 26), 33, 22, on ? "#fff" : "#c9ced6", 700, "left");
      });
      const at = new Map(notes.map((n, k) => [n.at, k]));
      for (const s of grids.get(song) ?? []) {
        const sx = x(s.at, ppb); if (sx < -20 || sx > L.W + 20) continue;
        const k = at.get(s.at), n = notes[k];
        text(g, s.count, sx, h - 14, 13, s.count === "și" ? "#6b727c" : "#c9ced6", 600);
        if (!n) { g.fillStyle = "#4b5058"; g.beginPath(); g.arc(sx, 100, 3.5, 0, 7); g.fill(); continue; }
        const c = n.ok === false ? "#59606b" : n.ok ? "#3fbf5a" : k === idx ? HIT : n.dir === "D" ? "#5b9bff" : "#c58cff";
        g.globalAlpha = k < idx && mode !== "ritm" ? 0.35 : 1; arrow(g, sx, 100, k === idx ? 62 : 50, n.dir, c); g.globalAlpha = 1;
      }
      hitLine(g, L, h);
    },
    draw(g, L, o) {
      const n = o.notes[o.idx] ?? o.notes.at(-1); if (!n) return;
      const c = chords[n.chord], marks = c.frets.map((f, s) => ({ s, f, finger: c.fingers[s] })).filter(m => m.f >= 0);
      neck(g, L, { ...o, marks, muted: c.frets.flatMap((f, s) => f < 0 ? [s] : []), next: o.lit ? n.strings : null, dir: o.lit ? n.dir : null });
    },
  };

  // ---- Melodie, notă cu notă ----
  const spots = new Map();
  for (const s of melody.strings) for (let f = 0; f <= melody.frets; f++) { const m = tuning[s] + f; if (!spots.has(m) || spots.get(m).f > f) spots.set(m, { midi: m, s, f }); }
  const keys = [...spots.values()].sort((a, b) => a.midi - b.midi).map(k => ({ ...k, name: NOTE[k.midi % 12], finger: k.f > 4 ? 0 : k.f, color: k.f > 4 ? "#3ecfcf" : FINGER[k.f] }));
  const byMidi = new Map(keys.map(k => [k.midi, k]));
  // tonalitatea cu cele mai puține taste îndepărtate și cele mai multe corzi libere
  const shifts = song => transpose.map(t => [t, song.notes.reduce((c, n) => { const k = byMidi.get(n.midi + t); return c + (!k ? 1e6 : k.f > 4 ? 3 : k.f ? 0.3 : 0); }, 0) / song.notes.length + Math.abs(t - transpose[0]) * 0.03]).sort((a, b) => a[1] - b[1]).map(t => t[0]);
  const melodyView = {
    id, part: "melodie", roll: 176, body: BODY + 14, harmonics: true, keys,
    voice: [[1, 0.24, 1.4], [2, 0.09, 0.8], [3, 0.04, 0.5]],
    legend: "Ca în oglindă: coarda cea mai apropiată de fața ta e sus. Numărul = tasta, culoarea = degetul; 0 = coardă liberă.",
    events: song => song.notes.length ? fit(song, keys, shifts(song))?.notes ?? null : null,
    say: n => { const k = keys[n.key]; return `<b style="color:${k.color}">${k.f ? `tasta ${k.f}` : "liberă"}</b> coarda ${N - k.s} (${openName[k.s]}) <small>${k.name}${k.finger ? ` · ${FNAME[k.finger]}` : ""}</small>`; },
    items: notes => notes.map((n, k) => { const q = keys[n.key]; return { k, line: n.line, title: q.name, html: `<i>${openName[q.s]}</i>${q.f}` }; }),
    layout: layout(Math.max(5, melody.frets)),
    at(L, x, y) {
      const s = stringAt(y); if (s < 0 || y < 0) return -1;
      if (x > L.end) return this.want?.s === s ? keys.indexOf(this.want) : keys.findIndex(k => k.s === s);
      return keys.findIndex(k => k.s === s && (k.f ? x > L.fx(k.f - 1) && x <= L.fx(k.f) : x <= L.nut));
    },
    drawRoll(g, L, { h, shown, notes, idx, song, mode }) {
      const ppb = song.beats === 6 ? 52 : 84, { x } = ghostly(L, shown), y = s => 24 + s * (h - 48) / (N - 1);
      for (let s = 0; s < N; s++) { g.strokeStyle = "#3a404a"; g.lineWidth = Math.max(1, gauge[s] * 0.6); g.beginPath(); g.moveTo(0, y(s)); g.lineTo(L.W, y(s)); g.stroke(); }
      for (const b of song.bars) { const bx = x(b, ppb) - ppb * 0.25; if (bx > 0 && bx < L.W) { g.fillStyle = "#343a45"; g.fillRect(bx, 24, 1.5, h - 48); } }
      hitLine(g, L, h);
      notes.forEach((n, k) => {
        const nx = x(n.at, ppb), q = keys[n.key]; if (nx < -20 || nx > L.W + 20) return;
        g.globalAlpha = k < idx && mode !== "ritm" ? 0.3 : 1; g.fillStyle = n.ok === false ? "#59606b" : n.ok ? "#3fbf5a" : q.color;
        g.beginPath(); g.arc(nx, y(q.s), k === idx ? 16 : 13, 0, 7); g.fill(); text(g, q.f, nx, y(q.s) + 0.5, k === idx ? 18 : 15, "#10131a"); g.globalAlpha = 1;
      });
    },
    draw(g, L, o) {
      const q = o.lit ? keys[o.notes[o.idx].key] : null, onString = Array(N).fill(0), marks = []; this.want = q;
      keys.forEach((k, i) => { onString[k.s] = Math.max(onString[k.s], o.flash[i]); if (o.wrong[i]) marks.push({ s: k.s, f: k.f, finger: k.finger, ghost: true }); });
      if (q) marks.push({ s: q.s, f: q.f, finger: q.finger, on: true });
      neck(g, L, { ...o, flash: onString, marks, next: q ? [q.s] : null, dir: null, last: null });
      if (q && q.f > 4) { g.fillStyle = q.color; g.beginPath(); g.arc(L.dot(q.f), sy(q.s), 14, 0, 7); g.fill(); text(g, q.f, L.dot(q.f), sy(q.s) + 0.5, 15, "#10131a"); }
    },
  };
  return { id, name, icon, chords, tuning, views: [chordView, melodyView] };
}
