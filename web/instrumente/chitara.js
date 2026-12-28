// Chitara acustică, acordaj obișnuit: Mi La Re Sol Si Mi. Acordurile = tasta pe fiecare coardă, de la cea groasă (-1 = nu se lovește).
import { makeStrings } from "./corzi.js";
const c = (frets, fingers) => ({ frets, fingers });
export default makeStrings({
  id: "chitara", name: "Chitară", icon: "🎸", tuning: [40, 45, 50, 55, 59, 64], gauge: [4.2, 3.6, 3, 2.4, 1.9, 1.5],
  look: { body: "#0a0a0c", inside: "#5a3216", bridge: "#1d1a19", head: "#101013", neck: "#2b1c15", fret: "#a9adb3", string: "#c8b48a" },
  chords: {
    C: c([-1, 3, 2, 0, 1, 0], [0, 3, 2, 0, 1, 0]), G: c([3, 2, 0, 0, 0, 3], [2, 1, 0, 0, 0, 3]), F: c([-1, -1, 3, 2, 1, 1], [0, 0, 3, 2, 1, 1]),
    D: c([-1, -1, 0, 2, 3, 2], [0, 0, 0, 1, 3, 2]), Am: c([-1, 0, 2, 2, 1, 0], [0, 0, 2, 3, 1, 0]), Dm: c([-1, -1, 0, 2, 3, 1], [0, 0, 0, 2, 3, 1]),
    Em: c([0, 2, 2, 0, 0, 0], [0, 2, 3, 0, 0, 0]), E7: c([0, 2, 0, 1, 0, 0], [0, 2, 0, 1, 0, 0]),
  },
  melody: { strings: [0, 1, 2, 3, 4, 5], frets: 5 },
  transpose: [-12, -17, -24, -19, -7, -14, -10, -15, -22, -5, -9, -16, -21, -8, -20, -11, -13, -18, -23],
});
