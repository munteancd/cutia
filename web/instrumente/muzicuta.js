// Muzicuță tremolo de 24 de găuri, în Do. Cifrele tipărite pe ea sunt NOTE, nu numere de găuri: 1 = Do, 2 = Re … 7 = Si,
// punct dedesubt = octava de jos, fără punct = mijloc, puncte deasupra = octavele de sus. Găurile fără soț se suflă, cele cu soț se trag.
import { fit, midiOf } from "./melodii.js";
const NAME = { C: "Do", D: "Re", E: "Mi", F: "Fa", G: "Sol", A: "La", B: "Si" };
const BLOW = "#5b9bff", DRAW = "#ffab4a";
const keys = "G3 D4 C4 F4 E4 A4 G4 B4 C5 D5 E5 F5 G5 A5 C6 B5 E6 D6 G6 F6 C7 A6 E7 B6".split(" ").map((id, i) => ({
  midi: midiOf(id), name: NAME[id[0]], hole: i + 1, num: "CDEFGAB".indexOf(id[0]) + 1, up: Math.max(0, +id[1] - 5), down: +id[1] < 5 ? 1 : 0, blow: i % 2 === 0, color: i % 2 ? DRAW : BLOW,
}));
const dots = k => k.down ? " cu punct jos" : k.up === 1 ? " cu punct sus" : k.up ? " cu două puncte sus" : "";
// cifra cu punctele ei, ca pe capac
function digit(g, k, x, y, px, color) {
  g.fillStyle = color; g.font = `700 ${px}px system-ui,"Segoe UI",sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(k.num, x, y);
  const r = Math.max(1.2, px * 0.11), dot = (dx, dy) => { g.beginPath(); g.arc(x + dx, y + dy, r, 0, 7); g.fill(); };
  if (k.down) dot(0, px * 0.66);
  for (let d = 0; d < k.up; d++) dot(0, -px * (0.7 + d * 0.32));
}
// octava în care melodia stă cel mai mult pe mijloc, la cifrele fără punct: acolo e cel mai ușor de cântat
const shifts = song => [0, 12, -12].map(t => [t, song.notes.reduce((c, n) => c + Math.max(0, 72 - n.midi - t, n.midi + t - 84), 0)]).sort((a, b) => a[1] - b[1]).map(a => a[0]);
const TOP = 34, ROW = 38, HOLES = TOP + 44; // capacul de sus, un rând de găuri, unde încep găurile

// ↑ = aerul intră în muzicuță, ↓ = iese spre tine
function arrow(g, x, y, h, up, color) {
  const s = up ? -1 : 1, w = h * 0.3;
  g.strokeStyle = g.fillStyle = color; g.lineWidth = h * 0.16; g.lineCap = "round";
  g.beginPath(); g.moveTo(x, y - s * h / 2); g.lineTo(x, y + s * h * 0.12); g.stroke();
  g.beginPath(); g.moveTo(x - w, y + s * h * 0.06); g.lineTo(x + w, y + s * h * 0.06); g.lineTo(x, y + s * h / 2); g.closePath(); g.fill();
}

export default {
  id: "muzicuta", name: "Muzicuță", icon: "🌬️", keys, harmonics: true, sustain: true, body: 290,
  voice: [[0.9975, 0.1], [1.0025, 0.09], [1.996, 0.05], [2.004, 0.045], [3, 0.03], [4, 0.015]],
  legend: `<span style="color:${BLOW}">Albastru ↑</span> = sufli, <span style="color:${DRAW}">portocaliu ↓</span> = tragi aer. Cifrele sunt cele de pe muzicuță: 1 = Do, 2 = Re, 3 = Mi… Fără punct = mijlocul, punct jos = mai gros, punct sus = mai subțire. Prinzi între buze ambele rânduri, sus și jos: sunt aceeași notă. Notele sunt pentru o muzicuță în Do.`,
  events: song => fit(song, keys, shifts(song))?.notes ?? null,
  say: k => `<b style="color:${k.color}">${k.num}${dots(k)} ${k.blow ? "↑ suflă" : "↓ trage"}</b> ${k.name} <small>a ${k.hole}-a gaură din stânga</small>`.replace("a 1-a gaură", "prima gaură"),
  short: k => `<i style="color:${k.color}">${k.blow ? "↑" : "↓"}</i><u class="${k.down ? "jos" : ["", "sus", "sus2"][k.up]}">${k.num}</u>`,
  layout(W) {
    const lane = Math.min(42, (W - 28) / 24), x0 = (W - lane * 24) / 2;
    return { lane, x0, x1: x0 + lane * 24, x: i => x0 + lane * (i + 0.5), w: () => lane - Math.min(6, lane * 0.15), stripe: i => [x0 + i * lane, lane, i % 2] };
  },
  label: (g, k, x, y, px, color) => digit(g, k, x, y - (k.down ? 4 : 0), Math.max(px, 10), color),
  at: (L, x, y) => { const i = Math.floor((x - L.x0) / L.lane); return i >= 0 && i < 24 && y > 0 && y < HOLES + ROW * 2 + 60 ? i : -1; },
  draw(g, L, { now, lit, flash, wrong, round }) {
    const bx = L.x0 - 12, bw = L.lane * 24 + 24, hw = L.lane * 0.66, bottom = HOLES + ROW * 2 + 14, px = Math.min(15, L.lane * 0.5);
    const metal = g.createLinearGradient(0, 4, 0, HOLES); metal.addColorStop(0, "#123a86"); metal.addColorStop(0.3, "#2f6fd0"); metal.addColorStop(1, "#174497");
    g.fillStyle = metal; round(bx, 4, bw, HOLES, [16, 16, 0, 0]); g.fill();
    g.fillStyle = "#2b2d2f"; g.fillRect(bx, HOLES - 8, bw, ROW * 2 + 14); // pieptenele cu găuri
    const low = g.createLinearGradient(0, bottom - 8, 0, bottom + 18); low.addColorStop(0, "#2f6fd0"); low.addColorStop(1, "#123a86");
    g.fillStyle = low; round(bx, bottom - 8, bw, 24, [0, 0, 14, 14]); g.fill();
    keys.forEach((k, i) => {
      const x = L.x(i), on = lit === i;
      g.textAlign = "center"; g.textBaseline = "middle";       digit(g, k, x, 51, Math.max(px + 1, 10), on ? "#ffd166" : "#fff");
      if (L.lane > 24) { g.font = `600 ${Math.min(12, L.lane * 0.32)}px system-ui`; g.fillStyle = "#c4d6f5"; g.fillText(k.name, x, 20); }
      for (const r of [0, 1]) {
        const y = HOLES + r * ROW; g.fillStyle = "#050607"; round(x - hw / 2, y, hw, ROW - 8, 3); g.fill();
        const tint = (c, a) => { g.globalAlpha = a; g.fillStyle = c; round(x - hw / 2, y, hw, ROW - 8, 3); g.fill(); g.globalAlpha = 1; };
        if (on) { g.save(); g.shadowColor = k.color; g.shadowBlur = 16; tint(k.color, 0.7 + 0.25 * Math.sin(now / 190)); g.restore(); }
        if (wrong[i]) tint("#e5534b", wrong[i] * 0.85); else if (flash[i]) tint("#3fbf5a", flash[i] * 0.85);
      }
      // aerul: la suflat urcă spre gaură, la tras coboară din ea
      const go = (now / 700) % 1, y0 = bottom + 48;
      if (on) { arrow(g, x, y0 + (k.blow ? -1 : 1) * (go * 14 - 7), 46, k.blow, k.color); }
    });
    if (lit >= 0) {
      const k = keys[lit], t = k.blow ? "suflă" : "trage aer", x = Math.min(Math.max(L.x(lit), 50), L.x1 - 40);
      g.fillStyle = k.color; g.font = "700 20px system-ui"; g.textAlign = "center"; g.fillText(t, x, bottom + 96);
    }
  },
};
