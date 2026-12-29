// Melodiile, scrise o singură dată pentru toate instrumentele. „G4:1.5" = nota și câți timpi ține,
// r = pauză, | desparte măsurile, / începe rând nou. O melodie nouă = un bloc aici (verificat după o partitură).
// Acordurile: câte unul pe măsură, „F+G" = jumate-jumate, - = nu lovești (măsura de intrare).
const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const midiOf = id => { const [, l, s, o] = id.match(/^([A-G])(#?)(\d)$/); return 12 * (+o + 1) + LETTER[l] + (s ? 1 : 0); };

function song(id, name, bpm, beats, text, chordText) {
  const notes = [], bars = [0]; let at = 0, line = 0;
  for (const w of text.trim().split(/\s+/)) {
    if (w === "|") { bars.push(at); continue; }
    if (w === "/") { line++; continue; }
    const [n, d] = w.split(":");
    if (n !== "r") notes.push({ midi: midiOf(n), at, dur: +d, line });
    at += +d;
  }
  const chords = [];
  chordText.trim().split(/\s+/).forEach((w, bar) => {
    const from = bars[bar], len = (bars[bar + 1] ?? at) - from, parts = w.split("+");
    if (w !== "-") parts.forEach((name, k) => chords.push({ name, bar, at: from + k * len / parts.length, dur: len / parts.length }));
  });
  return { id, name, bpm, beats, notes, bars, chords, chordBars: chordText.trim().split(/\s+/).length, end: at };
}

export const SONGS = [
  song("auld", "Auld Lang Syne", 84, 4, `
    G4:1 | C5:1.5 C5:.5 C5:1 E5:1 | D5:1.5 C5:.5 D5:1 E5:1 | C5:1.5 C5:.5 E5:1 G5:1 | A5:3 /
    A5:1 | G5:1.5 E5:.5 E5:1 C5:1 | D5:1.5 C5:.5 D5:1 E5:1 | C5:1.5 A4:.5 A4:1 G4:1 | C5:3 /
    A5:1 | G5:1.5 E5:.5 E5:1 C5:1 | D5:1.5 C5:.5 D5:1 A5:1 | G5:1.5 E5:.5 E5:1 G5:1 | A5:3 /
    C6:1 | G5:1.5 E5:.5 E5:1 C5:1 | D5:1.5 C5:.5 D5:1 E5:1 | C5:1.5 A4:.5 A4:1 G4:1 | C5:3`,
    "- C G C F C G F+G C C G C F C G F+G C"),
  song("oda", "Oda bucuriei", 100, 4, `
    E5:1 E5:1 F5:1 G5:1 | G5:1 F5:1 E5:1 D5:1 | C5:1 C5:1 D5:1 E5:1 | E5:1.5 D5:.5 D5:2 | /
    E5:1 E5:1 F5:1 G5:1 | G5:1 F5:1 E5:1 D5:1 | C5:1 C5:1 D5:1 E5:1 | D5:1.5 C5:.5 C5:2 | /
    D5:1 D5:1 E5:1 C5:1 | D5:1 E5:.5 F5:.5 E5:1 C5:1 | D5:1 E5:.5 F5:.5 E5:1 D5:1 | C5:1 D5:1 G4:2 | /
    E5:1 E5:1 F5:1 G5:1 | G5:1 F5:1 E5:1 D5:1 | C5:1 C5:1 D5:1 E5:1 | D5:1.5 C5:.5 C5:2`,
    "C G C G C G C G+C G+C G+C G C+G C G C G+C"),
  song("saints", "When the Saints", 120, 4, `
    r:1 C4:1 E4:1 F4:1 | G4:4 | r:1 C4:1 E4:1 F4:1 | G4:4 | /
    r:1 C4:1 E4:1 F4:1 | G4:2 E4:2 | C4:2 E4:2 | D4:4 | /
    r:1 E4:1 E4:1 D4:1 | C4:4 | E4:2 G4:2 | G4:1 F4:3 | /
    r:2 E4:1 F4:1 | G4:2 E4:2 | C4:2 D4:2 | C4:4`,
    "- C C C C C C G G C C F F C G C"),
  song("grace", "Amazing Grace", 80, 3, `
    G4:1 | C5:2 E5:.5 C5:.5 | E5:2 D5:1 | C5:2 A4:1 | G4:2 /
    G4:1 | C5:2 E5:.5 C5:.5 | E5:2 D5:1 | G5:3 | r:2 /
    E5:1 | G5:2 E5:.5 C5:.5 | E5:2 D5:1 | C5:2 A4:1 | G4:2 /
    G4:1 | C5:2 E5:.5 C5:.5 | E5:2 D5:1 | C5:3`,
    "- C C F C C Am G G C C F C C G C"),
  song("scarborough", "Scarborough Fair", 108, 3, `
    D4:2 D4:1 | A4:2 A4:1 | E4:1.5 F4:.5 E4:1 | D4:3 | /
    r:1 A4:1 C5:1 | D5:2 C5:1 | A4:1 B4:1 G4:1 | A4:3 | /
    A4:2 D5:1 | D5:2 D5:1 | C5:2 A4:1 | A4:1 G4:1 F4:1 | E4:1 C4:2 | r:3 | /
    D4:2 A4:1 | G4:2 F4:1 | E4:1 D4:1 C4:1 | D4:3`,
    "Dm Dm C Dm Dm Dm G Dm Dm Dm F F C C Dm C C Dm"),
  song("bella", "Bella Ciao", 112, 4, `
    r:.5 E4:.5 A4:.5 B4:.5 | C5:.5 A4:2 E4:.5 A4:.5 B4:.5 | C5:.5 A4:2 /
    E4:.5 A4:.5 B4:.5 | C5:1 B4:.5 A4:.5 C5:1 B4:.5 A4:.5 | E5:1 E5:1 /
    E5:.5 E5:.5 D5:.5 E5:.5 | F5:.5 F5:2 F5:.5 E5:.5 D5:.5 | F5:.5 E5:2 /
    E5:.5 D5:.5 C5:.5 | B4:1 E5:1 C5:1 B4:1 | A4:2`,
    "- Am Am Am E7 Dm Am E7 Am"),
  song("greensleeves", "Greensleeves", 200, 6, `
    A4:1 | C5:2 D5:1 E5:1.5 F#5:.5 E5:1 | D5:2 B4:1 G4:1.5 A4:.5 B4:1 | C5:2 A4:1 A4:1.5 G4:.5 A4:1 | B4:2 G4:1 E4:2 /
    A4:1 | C5:2 D5:1 E5:1.5 F#5:.5 E5:1 | D5:2 B4:1 G4:1.5 A4:.5 B4:1 | C5:1.5 B4:.5 A4:1 G#4:1.5 F#4:.5 G#4:1 | A4:5 r:1 | /
    G5:2 G5:1 G5:1 F#5:1 E5:1 | D5:2 B4:1 G4:1.5 A4:.5 B4:1 | C5:2 A4:1 A4:1.5 G4:.5 A4:1 | B4:2 G4:1 E4:3 | /
    G5:2 G5:1 G5:1 F#5:1 E5:1 | D5:2 B4:1 G4:1.5 A4:.5 B4:1 | C5:1.5 B4:.5 A4:1 G#4:1.5 F#4:.5 G#4:1 | A4:6`,
    "- Am G Am Em Am G Am+E7 Am C G Am Em C G Am+E7 Am"),
  // doar acorduri: melodia n-am găsit-o într-o partitură
  song("rising", "House of the Rising Sun", 210, 6, Array(16).fill("r:6").join(" | "),
    "Am C D F Am C E7 E7 Am C D F Am E7 Am E7"),
];

// Aceeași melodie pe notele instrumentului: întâi cum e scrisă, apoi urcată sau coborâtă. null = nu încape.
export function fit(song, keys, shifts) {
  if (!song.notes.length) return null;
  const at = new Map(keys.map((k, i) => [k.midi, i]));
  for (const s of shifts ?? [0, 12, -12, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8, -8, 9, -9, 10, -10, 11, -11])
    if (song.notes.every(n => at.has(n.midi + s))) return { shift: s, notes: song.notes.map(n => ({ ...n, key: at.get(n.midi + s) })) };
  return null;
}

// Al câtelea timp din măsură e momentul b (0 = primul), și înainte de începutul melodiei.
export function phase(song, b) {
  const partial = song.bars[1] - song.bars[0] < song.beats, zero = partial ? song.bars[1] : song.bars[0];
  return ((b - zero) % song.beats + song.beats) % song.beats;
}
// Câți timpi numărăm înainte de momentul from: de la „1" al măsurii. La repetări, dacă merge foarte rar, tăiem din așteptare.
export function countIn(song, from, beatSec, first) {
  let n = phase(song, from); if (n < 2) n += song.beats;
  if (!first) while (n - 1 >= 1 && (n - 1) * beatSec >= 3) n--;
  return n;
}
