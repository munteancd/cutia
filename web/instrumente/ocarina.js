// Ocarină alto în Do, cu 12 găuri (La4 … Fa6). Văzută ca atunci când cânți: muștiucul spre tine. Mâna stângă vine pe
// dedesubt, deci de la capătul din stânga: arătător, mijlociu, inelar, mic. Dreapta vine pe deasupra: arătătorul lângă muștiuc, micul la vârf.
// Digitația e cea obișnuită (asiatică), luată la fel din două tabele; semitonurile pot diferi puțin de la o ocarină la alta.
import { fit } from "./melodii.js";
const NOTE = ["Do", "Do♯", "Re", "Re♯", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "La♯", "Si"];
// găurile: L = stânga, R = dreapta; p mic, r inelar, m mijlociu, i arătător, t mare, s = gaura mică de lângă mijlociu
const HOLE = { // x, y, raza, numele, unde stă numele (în jos dacă e pozitiv)
  Li: [44, 115, 13, "arătător", 26], Lm: [110, 119, 15, "mijlociu", -24], Lr: [184, 87, 15, "inelar", 27], Lp: [250, 47, 14, "mic", 26],
  Ri: [285, 166, 15, "arătător", 27], Rm: [339, 101, 15, "mijlociu", 27], Rr: [408, 63, 15, "inelar", 27], Rp: [480, 46, 13, "mic", 25],
  Ls: [126, 148, 8, "", 0], Rs: [321, 72, 8, "", 0], Lt: [62, 236, 18, "mare stâng", 32], Rt: [430, 236, 18, "mare drept", 32],
};
const FULL = { Lp: "micul stâng", Lr: "inelarul stâng", Lm: "mijlociul stâng", Li: "arătătorul stâng", Lt: "degetul mare stâng", Rt: "degetul mare drept",
  Ri: "arătătorul drept", Rm: "mijlociul drept", Rr: "inelarul drept", Rp: "micul drept", Ls: "găurica stângă", Rs: "găurica dreaptă" };
const ALL = "Lp Lr Lm Li Lt Rt Ri Rm Rr Rp", CLOSED = [
  `${ALL} Ls Rs`, `${ALL} Ls`, `${ALL} Rs`, ALL, "Lp Lr Lm Li Lt Rt Ri Rm Rr Rs", "Lp Lr Lm Li Lt Rt Ri Rm Rr", "Lp Lr Lm Li Lt Rt Ri Rm Rs", "Lp Lr Lm Li Lt Rt Ri Rm",
  "Lp Lr Lm Li Lt Rt Ri", "Lp Lr Lm Li Lt Rt Rr", "Lp Lr Lm Li Lt Rt", "Lp Lm Li Lt Rt Rr", "Lp Lm Li Lt Rt", "Lp Li Lt Rt Rr", "Lp Li Lt Rt", "Lp Lt Rt",
  "Lp Rt Rr", "Lp Rt", "Lp Rr", "Lp", "",
];
const keys = CLOSED.map((c, i) => ({ midi: 69 + i, name: NOTE[(69 + i) % 12], high: 69 + i >= 84, closed: new Set(c.split(" ").filter(Boolean)), color: `hsl(${200 - i * 8.5} 85% 66%)` }));
const label = k => k.name + (k.high ? "’" : k.midi < 72 ? "," : "");
const SHUT = "#ffb35c", CHANGED = "#fff";

// tonalitatea cu cele mai puține semitonuri, găurele și note foarte înalte
const cost = m => ([1, 3, 6, 8, 10].includes(m % 12) ? 1 : 0) + (m < 72 ? 0.6 : 0) + (m > 86 ? 0.4 : 0);
const shifts = song => Array.from({ length: 29 }, (_, i) => i - 4)
  .map(t => [t, song.notes.reduce((c, n) => c + (n.midi + t < 69 || n.midi + t > 89 ? 1e6 : cost(n.midi + t)), 0) / song.notes.length]).sort((a, b) => a[1] - b[1]).map(t => t[0]);

// conturul, după poza ocarinei lui, în unitățile desenului (620 × 290)
const SHAPE = "M12 110C14 70 70 55 138 45C210 36 330 24 414 14C480 7 540 3 566 5C600 8 614 30 593 41C560 58 520 72 483 93C440 116 410 138 386 159C340 200 300 225 278 280Q224 290 168 280C166 250 158 240 138 221C118 200 60 175 28 145C16 134 11 122 12 110Z";
let shape = null;
function picture(g, k, { x, y, s, big, was, pulse = 0, tint }) {
  g.save(); g.translate(x, y); g.scale(s, s);
  const glaze = g.createLinearGradient(0, 10, 0, 215); glaze.addColorStop(0, "#1c6ea6"); glaze.addColorStop(1, "#0f4672");
  shape ??= new Path2D(SHAPE); g.fillStyle = glaze; g.fill(shape); if (tint) { g.globalAlpha = tint[1]; g.fillStyle = tint[0]; g.fill(shape); g.globalAlpha = 1; }
  g.strokeStyle = "rgba(255,255,255,.28)"; g.lineWidth = 2; g.stroke(shape);
  for (const [id, [hx, hy, r, name, off]] of Object.entries(HOLE)) {
    const shut = k.closed.has(id), moved = was && was.closed.has(id) !== shut, under = id[1] === "t";
    g.beginPath(); g.arc(hx, hy, r, 0, 7); g.fillStyle = shut ? SHUT : "#07141a"; g.fill();
    g.lineWidth = 2.5; g.strokeStyle = shut ? "#7a4a12" : "#9fb6bc"; g.stroke();
    if (moved && big) { g.globalAlpha = 0.65 + 0.35 * pulse; g.strokeStyle = CHANGED; g.lineWidth = 3.5; g.beginPath(); g.arc(hx, hy, r + 5, 0, 7); g.stroke(); g.globalAlpha = 1; }
    if (big && name) { g.fillStyle = under ? "#c9ced6" : "rgba(255,255,255,.85)"; g.font = "600 12px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(name, hx, hy + off); }
  }
  g.restore();
}
function small(k) { // aceeași poză, ca SVG, pentru lista de note de exersat pe mut
  const c = Object.entries(HOLE).map(([id, [x, y, r]]) => `<circle cx="${x}" cy="${y}" r="${r + 5}" fill="${k.closed.has(id) ? SHUT : "#07141a"}" stroke="#9fb6bc" stroke-width="4"/>`).join("");
  return `<figure><svg viewBox="0 0 620 292" width="138" height="65" role="img" aria-label="${k.name}"><path d="${SHAPE}" fill="#1a5f91"/>${c}</svg><figcaption><b>${label(k)}</b></figcaption></figure>`;
}

const view = {
  id: "ocarina", name: "Ocarină", icon: "🏺", keys, harmonics: false, sustain: true, tapAny: true, roll: 176, body: 310,
  voice: [[1, 0.26], [2, 0.012], [3, 0.006]],
  legend: "Portocaliu = gaură acoperită, negru = liberă; inelul alb = degetul care se mută față de nota dinainte. Mâna stângă vine pe dedesubt, dreapta pe deasupra. Cele două cercuri din afara ocarinei sunt găurile din spate, pentru degetele mari. Do’ = octava de sus. Clic oriunde pe ocarină = ai cântat nota.",
  events(song) {
    const r = fit(song, keys, song.notes.length ? shifts(song) : []);
    return r && r.notes.map((n, i, a) => ({ ...n, prev: a[i - 1]?.key }));
  },
  say(n) {
    const k = keys[n.key], p = n.prev === undefined ? null : keys[n.prev], list = (a, b) => [...a].filter(h => !b.has(h)).map(h => FULL[h]);
    let t = k.closed.size ? `${k.closed.size} găuri acoperite` : "toate găurile libere";
    if (p) { const up = list(p.closed, k.closed), down = list(k.closed, p.closed); t = [up.length && `ridici ${up.join(", ")}`, down.length && `pui ${down.join(", ")}`].filter(Boolean).join(" · ") || "aceeași notă, sufli din nou"; }
    return `<b style="color:${k.color}">${label(k)}</b> <small>${t}</small>`;
  },
  short: k => label(k),
  extra: song => [...new Set(view.events(song).map(n => n.key))].sort((a, b) => a - b).map(i => small(keys[i])).join(""),
  layout(W) {
    const side = W > 720, s = Math.min(1.02, (side ? W * 0.66 : W - 8) / 620);
    return { W, lane: 40, x0: 0, x1: W, s, bx: side ? 0 : (W - 620 * s) / 2, by: (306 - 290 * s) / 2, side };
  },
  at(L, x, y) { return x > L.bx && x < L.bx + 620 * L.s && y > 0 && y < 290 ? this.want ?? -1 : -1; },
  // notele curg de la dreapta la stânga, mai sus = mai înalt
  drawRoll(g, L, { h, shown, notes, idx, song, round, mode }) {
    const ppb = song.beats === 6 ? 52 : 84, hit = L.W * 0.2, x = b => hit + (b - shown) * ppb;
    const all = notes.map(n => n.key), lo = Math.min(...all), hi = Math.max(...all), y = k => h - 26 - (k - lo) * (h - 52) / Math.max(1, hi - lo);
    for (const b of song.bars) { const bx = x(b) - ppb * 0.2; if (bx > 0 && bx < L.W) { g.fillStyle = "#343a45"; g.fillRect(bx, 8, 1.5, h - 16); } }
    g.strokeStyle = "#ffd166"; g.lineWidth = 2; g.beginPath(); g.moveTo(hit, 6); g.lineTo(hit, h - 6); g.stroke();
    notes.forEach((n, k) => {
      const nx = x(n.at), w = Math.max(30, n.dur * ppb - 5), q = keys[n.key]; if (nx + w < 0 || nx > L.W) return;
      g.globalAlpha = k < idx && mode !== "ritm" ? 0.3 : 1; g.fillStyle = n.ok === false ? "#59606b" : n.ok ? "#3fbf5a" : q.color;
      round(nx, y(n.key) - 13, w, 26, 8); g.fill(); if (k === idx) { g.strokeStyle = "#fff"; g.lineWidth = 2.5; g.stroke(); }
      g.fillStyle = "#10131a"; g.font = `700 ${w < 36 ? 12 : 14}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(label(q), nx + Math.min(w / 2, 22), y(n.key) + 0.5); g.globalAlpha = 1;
    });
  },
  draw(g, L, { now, flash, wrong, notes, idx }) {
    const n = notes[idx] ?? notes.at(-1); if (!n) return;
    this.want = n.key;
    const f = Math.max(...flash), e = Math.max(...wrong);
    picture(g, keys[n.key], { x: L.bx, y: L.by, s: L.s, big: true, was: n.prev === undefined ? null : keys[n.prev], pulse: Math.sin(now / 190), tint: e > 0 ? ["#e5534b", e * 0.6] : f > 0 ? ["#3fbf5a", f * 0.6] : null });
    if (!L.side) return;
    const x = 620 * L.s + 30, s = Math.min(0.4, (L.W - x - 10) / 620);
    g.textAlign = "left"; g.textBaseline = "middle";
    notes.slice(idx + 1, idx + 3).forEach((m, j) => {
      const y = 16 + j * 140; g.fillStyle = "#8b929c"; g.font = "600 13px system-ui"; g.fillText(j ? "Apoi" : "Urmează", x, y);
      g.fillStyle = keys[m.key].color; g.font = "700 18px system-ui"; g.fillText(label(keys[m.key]), x + 66, y);
      picture(g, keys[m.key], { x, y: y + 14, s });
    });
  },
};
export default view;
