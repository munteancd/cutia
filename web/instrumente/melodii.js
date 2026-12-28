// Melodiile, scrise o singură dată pentru toate instrumentele. „G4:1.5" = nota și câți timpi ține,
// r = pauză, | desparte măsurile, / începe rând nou. O melodie nouă = un bloc aici (verificat după o partitură).
const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const midiOf = id => { const [, l, s, o] = id.match(/^([A-G])(#?)(\d)$/); return 12 * (+o + 1) + LETTER[l] + (s ? 1 : 0); };

function song(id, name, bpm, beats, text) {
  const notes = [], bars = [0]; let at = 0, line = 0;
  for (const w of text.trim().split(/\s+/)) {
    if (w === "|") { bars.push(at); continue; }
    if (w === "/") { line++; continue; }
    const [n, d] = w.split(":");
    if (n !== "r") notes.push({ midi: midiOf(n), at, dur: +d, line });
    at += +d;
  }
  return { id, name, bpm, beats, notes, bars, end: at };
}

export const SONGS = [
  song("auld", "Auld Lang Syne", 84, 4, `
    G4:1 | C5:1.5 C5:.5 C5:1 E5:1 | D5:1.5 C5:.5 D5:1 E5:1 | C5:1.5 C5:.5 E5:1 G5:1 | A5:3 /
    A5:1 | G5:1.5 E5:.5 E5:1 C5:1 | D5:1.5 C5:.5 D5:1 E5:1 | C5:1.5 A4:.5 A4:1 G4:1 | C5:3 /
    A5:1 | G5:1.5 E5:.5 E5:1 C5:1 | D5:1.5 C5:.5 D5:1 A5:1 | G5:1.5 E5:.5 E5:1 G5:1 | A5:3 /
    C6:1 | G5:1.5 E5:.5 E5:1 C5:1 | D5:1.5 C5:.5 D5:1 E5:1 | C5:1.5 A4:.5 A4:1 G4:1 | C5:3`),
  song("oda", "Oda bucuriei", 100, 4, `
    E5:1 E5:1 F5:1 G5:1 | G5:1 F5:1 E5:1 D5:1 | C5:1 C5:1 D5:1 E5:1 | E5:1.5 D5:.5 D5:2 | /
    E5:1 E5:1 F5:1 G5:1 | G5:1 F5:1 E5:1 D5:1 | C5:1 C5:1 D5:1 E5:1 | D5:1.5 C5:.5 C5:2 | /
    D5:1 D5:1 E5:1 C5:1 | D5:1 E5:.5 F5:.5 E5:1 C5:1 | D5:1 E5:.5 F5:.5 E5:1 D5:1 | C5:1 D5:1 G4:2 | /
    E5:1 E5:1 F5:1 G5:1 | G5:1 F5:1 E5:1 D5:1 | C5:1 C5:1 D5:1 E5:1 | D5:1.5 C5:.5 C5:2`),
  song("saints", "When the Saints", 120, 4, `
    r:1 C4:1 E4:1 F4:1 | G4:4 | r:1 C4:1 E4:1 F4:1 | G4:4 | /
    r:1 C4:1 E4:1 F4:1 | G4:2 E4:2 | C4:2 E4:2 | D4:4 | /
    r:1 E4:1 E4:1 D4:1 | C4:4 | E4:2 G4:2 | G4:1 F4:3 | /
    r:2 E4:1 F4:1 | G4:2 E4:2 | C4:2 D4:2 | C4:4`),
  song("grace", "Amazing Grace", 80, 3, `
    G4:1 | C5:2 E5:.5 C5:.5 | E5:2 D5:1 | C5:2 A4:1 | G4:2 /
    G4:1 | C5:2 E5:.5 C5:.5 | E5:2 D5:1 | G5:3 | r:2 /
    E5:1 | G5:2 E5:.5 C5:.5 | E5:2 D5:1 | C5:2 A4:1 | G4:2 /
    G4:1 | C5:2 E5:.5 C5:.5 | E5:2 D5:1 | C5:3`),
  song("scarborough", "Scarborough Fair", 108, 3, `
    D4:2 D4:1 | A4:2 A4:1 | E4:1.5 F4:.5 E4:1 | D4:3 | /
    r:1 A4:1 C5:1 | D5:2 C5:1 | A4:1 B4:1 G4:1 | A4:3 | /
    A4:2 D5:1 | D5:2 D5:1 | C5:2 A4:1 | A4:1 G4:1 F4:1 | E4:1 C4:2 | r:3 | /
    D4:2 A4:1 | G4:2 F4:1 | E4:1 D4:1 C4:1 | D4:3`),
  song("bella", "Bella Ciao", 112, 4, `
    r:.5 E4:.5 A4:.5 B4:.5 | C5:.5 A4:2 E4:.5 A4:.5 B4:.5 | C5:.5 A4:2 /
    E4:.5 A4:.5 B4:.5 | C5:1 B4:.5 A4:.5 C5:1 B4:.5 A4:.5 | E5:1 E5:1 /
    E5:.5 E5:.5 D5:.5 E5:.5 | F5:.5 F5:2 F5:.5 E5:.5 D5:.5 | F5:.5 E5:2 /
    E5:.5 D5:.5 C5:.5 | B4:1 E5:1 C5:1 B4:1 | A4:2`),
];

// Aceeași melodie pe notele instrumentului: întâi cum e scrisă, apoi urcată sau coborâtă. null = nu încape.
export function fit(song, keys) {
  const at = new Map(keys.map((k, i) => [k.midi, i]));
  for (const s of [0, 12, -12, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8, -8, 9, -9, 10, -10, 11, -11])
    if (song.notes.every(n => at.has(n.midi + s))) return { shift: s, notes: song.notes.map(n => ({ ...n, key: at.get(n.midi + s) })) };
  return null;
}
