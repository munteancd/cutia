// Orga mică (Lidl HG12059): 37 de clape, trei octave de la Do la Do.
const NAMES = ["Do", "Do♯", "Re", "Re♯", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "La♯", "Si"];
const WHITE = "#5b9bff", BLACK = "#c58cff", OCT = ["octava din stânga", "octava din mijloc", "octava din dreapta", "ultima clapă din dreapta"];
let whites = 0;
const keys = Array.from({ length: 37 }, (_, i) => {
  const name = NAMES[i % 12], black = name.endsWith("♯");
  return { midi: 48 + i, name, black, slot: black ? whites : whites++, color: black ? BLACK : WHITE, oct: Math.floor(i / 12) };
});
const TALL = 190, SHORT = 118;

export default {
  id: "orga", name: "Orgă", icon: "🎹", keys, harmonics: true, body: TALL + 22,
  voice: [[1, 0.22, 1.1], [2, 0.08, 0.7], [3, 0.03, 0.4]],
  legend: "La microfon merge cel mai bine cu un ton de pian (TONES 00).",
  say: k => `<b style="color:${k.color}">${k.name}</b> <small>${OCT[k.oct]}</small>`,
  short: k => k.name,
  layout(W) {
    const lane = Math.min(46, (W - 24) / 22), x0 = (W - lane * 22) / 2;
    return {
      lane, x0, x1: x0 + lane * 22, x: i => x0 + lane * (keys[i].slot + (keys[i].black ? 0 : 0.5)),
      w: i => keys[i].black ? lane * 0.62 : lane - 6, stripe: i => keys[i].black ? null : [x0 + keys[i].slot * lane, lane, keys[i].oct % 2],
    };
  },
  label(g, k, x, y, px, color) {
    g.fillStyle = color; g.font = `700 ${px * 0.86}px system-ui,"Segoe UI",sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(k.name, x, y);
  },
  at(L, x, y) {
    if (y < 0 || y > TALL) return -1;
    if (y < SHORT) { const b = keys.findIndex((k, i) => k.black && Math.abs(x - L.x(i)) < L.lane * 0.31); if (b >= 0) return b; }
    return keys.findIndex((k, i) => !k.black && Math.abs(x - L.x(i)) <= L.lane / 2);
  },
  draw(g, L, { now, lit, flash, wrong, round }) {
    g.fillStyle = "#24272d"; round(L.x0 - 12, -2, L.lane * 22 + 24, TALL + 16, [4, 4, 14, 14]); g.fill();
    for (const black of [false, true]) keys.forEach((k, i) => {
      if (k.black !== black) return;
      const w = black ? L.lane * 0.62 : L.lane - 2, h = black ? SHORT : TALL, x = L.x(i) - w / 2, down = flash[i] > 0.4 ? 3 : 0;
      const c = g.createLinearGradient(0, 0, 0, h); c.addColorStop(0, black ? "#3a3e46" : "#d9dce2"); c.addColorStop(1, black ? "#0c0d10" : "#fbfbfd");
      g.fillStyle = c; round(x, down, w, h, [0, 0, 6, 6]); g.fill();
      const tint = (col, a) => { g.globalAlpha = a; g.fillStyle = col; round(x, down, w, h, [0, 0, 6, 6]); g.fill(); g.globalAlpha = 1; };
      if (lit === i) tint(k.color, 0.7 + 0.25 * Math.sin(now / 190));
      if (wrong[i]) tint("#e5534b", wrong[i] * 0.85); else if (flash[i]) tint("#3fbf5a", flash[i] * 0.85);
      if (!black) this.label(g, k, L.x(i), TALL - 18, Math.min(16, L.lane * 0.38), k.name === "Do" ? "#1b1e24" : "#747a85");
    });
  },
};
