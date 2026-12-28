// Kalimba de 17 lamele, în Do, cu numerele de pe ea (punct = octava de sus).
import { midiOf } from "./melodii.js";
const NAME = { C: "Do", D: "Re", E: "Mi", F: "Fa", G: "Sol", A: "La", B: "Si" };
const LEFT = "#5b9bff", RIGHT = "#ffab4a", MID = "#c58cff";
const keys = "D6 B5 G5 E5 C5 A4 F4 D4 C4 E4 G4 B4 D5 F5 A5 C6 E6".split(" ").map((id, i) => ({
  midi: midiOf(id), name: NAME[id[0]], num: "CDEFGAB".indexOf(id[0]) + 1, dots: +id[1] - 4,
  color: i < 8 ? LEFT : i > 8 ? RIGHT : MID, hand: i < 8 ? "degetul mare stâng" : i > 8 ? "degetul mare drept" : "oricare deget mare",
}));
const tip = i => 238 - Math.abs(i - 8) * 13 - (i > 8 ? 4 : 0);

export default {
  id: "kalimba", name: "Kalimba", icon: "🎶", keys, harmonics: false, body: 300,
  voice: [[1, 0.32, 1.6], [2, 0.03, 0.5], [5.8, 0.05, 0.12]],
  legend: `<span style="color:${LEFT}">Albastru</span> = degetul mare stâng, <span style="color:${RIGHT}">portocaliu</span> = dreptul.`,
  say: k => `<b style="color:${k.color}">${k.num}${k.dots === 1 ? " cu un punct" : k.dots ? " cu două puncte" : ""}</b> ${k.name} <small>${k.hand}</small>`,
  short: k => `<i>${"•".repeat(k.dots)}</i>${k.num}`,
  layout(W) {
    const lane = Math.min(46, (W - 40) / 17), x0 = (W - lane * 17) / 2;
    return { lane, x0, x1: x0 + lane * 17, x: i => x0 + lane * (i + 0.5), w: () => lane - 8, stripe: i => [x0 + i * lane, lane, i % 2] };
  },
  label(g, k, x, y, px, color) {
    g.fillStyle = color; g.font = `700 ${px}px system-ui,"Segoe UI",sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(k.num, x, y);
    for (let d = 0; d < k.dots; d++) { g.beginPath(); g.arc(x + (d - (k.dots - 1) / 2) * px * 0.36, y - px * 0.66, px * 0.11, 0, 7); g.fill(); }
  },
  at: (L, x, y) => { const i = Math.floor((x - L.x0) / L.lane); return i >= 0 && i < 17 && y > 0 && y < tip(i) + 10 ? i : -1; },
  // y = 0 e marginea de sus a instrumentului; lit = lamela de lovit, flash / wrong = 0..1
  draw(g, L, { now, lit, flash, wrong, round }) {
    const bx = L.x0 - 16, bw = L.lane * 17 + 32, w = L.lane * 0.58, px = Math.min(17, L.lane * 0.42);
    const wood = g.createLinearGradient(0, 0, 0, 300); wood.addColorStop(0, "#b8743a"); wood.addColorStop(1, "#8f5426");
    g.save(); g.fillStyle = wood; round(bx, 0, bw, 296, [6, 6, 26, 26]); g.fill(); g.clip(); g.strokeStyle = "rgba(60,30,8,.13)"; g.lineWidth = 2;
    for (let k = 0; k < 13; k++) { g.beginPath(); for (let x = bx; x <= bx + bw + 24; x += 24) g.lineTo(x, 12 + k * 24 + Math.sin(x / 95 + k * 1.7) * 5); g.stroke(); }
    g.restore();
    keys.forEach((k, i) => {
      const x = L.x(i) - w / 2 + Math.sin(now / 14) * flash[i] * 2.2, h = tip(i);
      g.fillStyle = "rgba(40,18,4,.35)"; round(x + 5, 34, w, h - 28, 6); g.fill();
      const m = g.createLinearGradient(x, 0, x + w, 0); m.addColorStop(0, "#8d9299"); m.addColorStop(0.35, "#eef0f2"); m.addColorStop(1, "#a0a5ac");
      g.fillStyle = m; round(x, 6, w, h - 6, [4, 4, 8, 8]); g.fill();
      const tint = (c, a) => { g.globalAlpha = a; g.fillStyle = c; round(x, 46, w, h - 46, [2, 2, 8, 8]); g.fill(); g.globalAlpha = 1; };
      if (lit === i) { g.save(); g.shadowColor = k.color; g.shadowBlur = 20; tint(k.color, 0.62 + 0.3 * Math.sin(now / 190)); g.restore(); }
      if (wrong[i]) tint("#e5534b", wrong[i] * 0.8); else if (flash[i]) tint("#3fbf5a", flash[i] * 0.8);
      this.label(g, k, x + w / 2, h - 17, px, "#1b1e24");
      g.font = `600 ${Math.min(11, L.lane * 0.27)}px system-ui`; g.fillStyle = "#3b4048"; g.fillText(k.name, x + w / 2, h - 42);
    });
    const met = g.createLinearGradient(0, 24, 0, 44); met.addColorStop(0, "#d5d8dc"); met.addColorStop(1, "#7f858d");
    g.fillStyle = met; round(L.x0 - 6, 26, L.lane * 17 + 12, 15, 5); g.fill();
  },
};
