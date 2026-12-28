// Ukulele soprano: Sol Do Mi La (Sol de sus e subțire, nu groasă, de-asta melodia merge doar pe Do, Mi și La).
import { makeStrings } from "./corzi.js";
const c = (frets, fingers) => ({ frets, fingers });
export default makeStrings({
  id: "ukulele", name: "Ukulele", icon: "🪕", tuning: [67, 60, 64, 69], gauge: [2, 2.8, 2.4, 1.9],
  look: { body: "#1a1a1d", inside: "#b98a55", bridge: "#0d0d0f", head: "#121215", neck: "#26262b", fret: "#c79a4b", string: "#d9dce2" },
  chords: {
    C: c([0, 0, 0, 3], [0, 0, 0, 3]), G: c([0, 2, 3, 2], [0, 1, 3, 2]), F: c([2, 0, 1, 0], [2, 0, 1, 0]), D: c([2, 2, 2, 0], [1, 2, 3, 0]),
    Am: c([2, 0, 0, 0], [2, 0, 0, 0]), Dm: c([2, 2, 1, 0], [2, 3, 1, 0]), Em: c([0, 4, 3, 2], [0, 3, 2, 1]), E7: c([1, 2, 0, 2], [1, 2, 0, 3]),
  },
  melody: { strings: [1, 2, 3], frets: 8 },
  transpose: [0, -7, -5, -2, -4, -3, -9, -8, -6, -1, -10, -11, -12, 2, 3, 5],
});
