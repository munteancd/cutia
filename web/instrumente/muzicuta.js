// Muzicuță tremolo de 24 de găuri, în Do. Numerele de pe ea: impar = sufli, par = tragi aer.
// Nota fiecărei găuri e după așezarea obișnuită a muzicuțelor tremolo de 24 (gaura 9 = Do din mijloc).
import { midiOf } from "./melodii.js";
const NAME = { C: "Do", D: "Re", E: "Mi", F: "Fa", G: "Sol", A: "La", B: "Si" };
const BLOW = "#5b9bff", DRAW = "#ffab4a";
const keys = "G3 D4 C4 F4 E4 A4 G4 B4 C5 D5 E5 F5 G5 A5 C6 B5 E6 D6 G6 F6 C7 A6 E7 B6".split(" ").map((id, i) => ({
  midi: midiOf(id), name: NAME[id[0]], hole: i + 1, blow: i % 2 === 0, color: i % 2 ? DRAW : BLOW,
}));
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
  legend: `<span style="color:${BLOW}">Albastru ↑</span> = sufli (găurile fără soț), <span style="color:${DRAW}">portocaliu ↓</span> = tragi aer (cele cu soț). Prinzi între buze ambele rânduri, sus și jos: sunt aceeași notă. Notele sunt pentru o muzicuță în Do.`,
  say: k => `<b style="color:${k.color}">${k.hole} ${k.blow ? "↑ suflă" : "↓ trage"}</b> ${k.name}`,
  short: k => `<i style="color:${k.color}">${k.blow ? "↑" : "↓"}</i>${k.hole}`,
  layout(W) {
    const lane = Math.min(42, (W - 28) / 24), x0 = (W - lane * 24) / 2;
    return { lane, x0, x1: x0 + lane * 24, x: i => x0 + lane * (i + 0.5), w: () => lane - Math.min(6, lane * 0.15), stripe: i => [x0 + i * lane, lane, i % 2] };
  },
  label(g, k, x, y, px, color) {
    const p = Math.max(px, 10);
    g.fillStyle = color; g.font = `700 ${p}px system-ui,"Segoe UI",sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(k.hole, x, y);
  },
  at: (L, x, y) => { const i = Math.floor((x - L.x0) / L.lane); return i >= 0 && i < 24 && y > 0 && y < HOLES + ROW * 2 + 60 ? i : -1; },
  draw(g, L, { now, lit, flash, wrong, round }) {
    const bx = L.x0 - 12, bw = L.lane * 24 + 24, hw = L.lane * 0.66, bottom = HOLES + ROW * 2 + 14, px = Math.min(15, L.lane * 0.5);
    const metal = g.createLinearGradient(0, 4, 0, HOLES); metal.addColorStop(0, "#8c9299"); metal.addColorStop(0.3, "#f0f2f4"); metal.addColorStop(1, "#9aa0a7");
    g.fillStyle = metal; round(bx, 4, bw, HOLES, [16, 16, 0, 0]); g.fill();
    g.fillStyle = "#1f7a4d"; g.fillRect(bx, HOLES - 8, bw, ROW * 2 + 14); // pieptenele cu găuri
    const low = g.createLinearGradient(0, bottom - 8, 0, bottom + 18); low.addColorStop(0, "#e6e9ec"); low.addColorStop(1, "#7c8289");
    g.fillStyle = low; round(bx, bottom - 8, bw, 24, [0, 0, 14, 14]); g.fill();
    keys.forEach((k, i) => {
      const x = L.x(i), on = lit === i;
      g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#1b1e24";
      g.font = `700 ${Math.max(px, 9)}px system-ui,"Segoe UI",sans-serif`; g.fillText(k.hole, x, 50);
      if (L.lane > 24) { g.font = `600 ${Math.min(12, L.lane * 0.32)}px system-ui`; g.fillStyle = "#3b4048"; g.fillText(k.name, x, 26); }
      for (const r of [0, 1]) {
        const y = HOLES + r * ROW; g.fillStyle = "#07110c"; round(x - hw / 2, y, hw, ROW - 8, 3); g.fill();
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
