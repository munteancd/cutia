// Ocarină alto în Do, cu 12 găuri (La4 … Fa6). Văzută ca atunci când cânți: muștiucul spre tine, mâna stângă la stânga.
// Digitația e cea obișnuită (asiatică), luată la fel din două tabele; semitonurile pot diferi puțin de la o ocarină la alta.
import { fit } from "./melodii.js";
const NOTE = ["Do", "Do♯", "Re", "Re♯", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "La♯", "Si"];
// găurile: L = stânga, R = dreapta; p mic, r inelar, m mijlociu, i arătător, t mare, s = gaura mică de lângă mijlociu
const HOLE = {
  Lp: [66, 112, 15, "mic"], Lr: [116, 86, 15, "inelar"], Lm: [168, 76, 15, "mijlociu"], Li: [220, 80, 15, "arătător"],
  Ri: [342, 80, 15, "arătător"], Rm: [394, 80, 15, "mijlociu"], Rr: [446, 88, 15, "inelar"], Rp: [496, 106, 13, "mic"],
  Ls: [168, 42, 8, ""], Rs: [394, 48, 8, ""], Lt: [130, 236, 17, "mare stâng"], Rt: [432, 236, 17, "mare drept"],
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

const body = (g, k) => { // conturul, în unitățile desenului (620 × 270)
  g.beginPath(); g.moveTo(24, 104); g.bezierCurveTo(30, 34, 130, 8, 230, 16); g.bezierCurveTo(360, 22, 520, 50, 584, 88); g.bezierCurveTo(604, 100, 602, 118, 582, 126);
  g.bezierCurveTo(500, 152, 400, 164, 318, 168); g.lineTo(306, 214); g.quadraticCurveTo(278, 222, 250, 214); g.lineTo(238, 170); g.bezierCurveTo(120, 170, 20, 160, 24, 104); g.closePath();
};
function picture(g, k, { x, y, s, big, was, pulse = 0, tint }) {
  g.save(); g.translate(x, y); g.scale(s, s);
  const glaze = g.createLinearGradient(0, 10, 0, 215); glaze.addColorStop(0, "#3a7f8c"); glaze.addColorStop(1, "#173f4b");
  body(g); g.fillStyle = glaze; g.fill(); if (tint) { g.globalAlpha = tint[1]; g.fillStyle = tint[0]; g.fill(); g.globalAlpha = 1; }
  g.strokeStyle = "rgba(255,255,255,.28)"; g.lineWidth = 2; g.stroke();
  for (const [id, [hx, hy, r, name]] of Object.entries(HOLE)) {
    const shut = k.closed.has(id), moved = was && was.closed.has(id) !== shut, under = id[1] === "t";
    g.beginPath(); g.arc(hx, hy, r, 0, 7); g.fillStyle = shut ? SHUT : "#07141a"; g.fill();
    g.lineWidth = 2.5; g.strokeStyle = shut ? "#7a4a12" : "#9fb6bc"; g.stroke();
    if (moved && big) { g.globalAlpha = 0.65 + 0.35 * pulse; g.strokeStyle = CHANGED; g.lineWidth = 3.5; g.beginPath(); g.arc(hx, hy, r + 5, 0, 7); g.stroke(); g.globalAlpha = 1; }
    if (big && name) { g.fillStyle = under ? "#c9ced6" : "rgba(255,255,255,.85)"; g.font = "600 12px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(name, hx, hy + r + 13); }
  }
  g.restore();
}
function small(k) { // aceeași poză, ca SVG, pentru lista de note de exersat pe mut
  const c = Object.entries(HOLE).map(([id, [x, y, r]]) => `<circle cx="${x}" cy="${y}" r="${r + 5}" fill="${k.closed.has(id) ? SHUT : "#07141a"}" stroke="#9fb6bc" stroke-width="4"/>`).join("");
  return `<figure><svg viewBox="10 0 600 262" width="138" height="60" role="img" aria-label="${k.name}"><path d="M24 104C30 34 130 8 230 16C360 22 520 50 584 88C604 100 602 118 582 126C500 152 400 164 318 168L306 214Q278 222 250 214L238 170C120 170 20 160 24 104Z" fill="#2b6673"/>${c}</svg><figcaption><b>${label(k)}</b></figcaption></figure>`;
}

const view = {
  id: "ocarina", name: "Ocarină", icon: "🏺", keys, harmonics: false, sustain: true, tapAny: true, roll: 176, body: 310,
  voice: [[1, 0.26], [2, 0.012], [3, 0.006]],
  legend: "Portocaliu = gaură acoperită, negru = liberă; inelul alb = degetul care se mută față de nota dinainte. Cele două de jos sunt găurile de dedesubt, pentru degetele mari. Do’ = octava de sus. Clic oriunde pe ocarină = ai cântat nota.",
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
    const side = W > 720, s = Math.min(1.06, (side ? W * 0.66 : W - 8) / 620);
    return { W, lane: 40, x0: 0, x1: W, s, bx: side ? 0 : (W - 620 * s) / 2, by: (290 - 270 * s) / 2, side };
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
