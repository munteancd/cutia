// Zi / noapte: automat între 19:00 și 7:00, sau cum alegi din „Toate” (ținut minte pe fiecare aparat).
// Aceeași regulă e și în <head>-ul din index.html, ca pagina să nu clipească la încărcare.
const KEY = "cutia.tema";
export const MODES = { auto: "Automat", zi: "Zi", noapte: "Noapte" };
export const isNight = (mode, hour) => mode === "noapte" || mode !== "zi" && (hour >= 19 || hour < 7);

export function getMode() {
  try { const m = localStorage.getItem(KEY); return m in MODES ? m : "auto"; } catch { return "auto"; }
}
export function applyTheme(mode = getMode()) {
  const night = isNight(mode, new Date().getHours());
  document.documentElement.dataset.tema = night ? "noapte" : "zi";
  document.querySelector("meta[name=theme-color]").content = night ? "#0c1428" : "#ffcb05";
}
export function setMode(mode) {
  try { localStorage.setItem(KEY, mode); } catch { /* fără memorie: ține până la reîncărcare */ }
  applyTheme(mode);
}
