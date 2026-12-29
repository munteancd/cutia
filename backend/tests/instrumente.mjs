// Rulat de test_instrumente.py cu node: melodiile și recunoașterea notelor, pe sunete simulate.
import assert from "node:assert/strict";
const at = f => new URL(`../../web/instrumente/${f}.js`, import.meta.url);
const { SONGS, fit } = await import(at("melodii")), { WIN, makeEar } = await import(at("ureche"));
const INSTR = [(await import(at("kalimba"))).default, (await import(at("orga"))).default];
const STR = [(await import(at("chitara"))).default, (await import(at("ukulele"))).default], { makeTap } = await import(at("ureche"));

for (const s of SONGS) {
  const len = s.bars.slice(1).map((b, i) => b - s.bars[i]);
  assert.ok(len.slice(1).every(l => l === s.beats) && len[0] <= s.beats, `${s.name}: măsuri ${len}`);
  assert.ok(s.end - s.bars.at(-1) <= s.beats, `${s.name}: ultima măsură`);
  assert.equal(s.chordBars, s.bars.length, `${s.name}: un acord pe măsură`);
  const sharp = s.notes.some(n => [1, 3, 6, 8, 10].includes(n.midi % 12));
  if (s.notes.length) assert.equal(fit(s, INSTR[1].keys)?.shift, 0, `${s.name} pe orgă`);
  assert.equal(!!fit(s, INSTR[0].keys), s.notes.length > 0 && !sharp, `${s.name} pe kalimba`);
  for (const i of STR) {
    const [ch, mel] = i.views, m = mel.events(s);
    assert.equal(!!m, s.notes.length > 0, `${s.name}: melodia pe ${i.name}`);
    if (m) assert.equal(new Set(m.map((n, k) => mel.keys[n.key].midi - s.notes[k].midi)).size, 1);
    if (m) console.log(`${s.name} / ${i.name}: mutat ${mel.keys[m[0].key].midi - s.notes[0].midi}, taste până la ${Math.max(...m.map(n => mel.keys[n.key].f))}`);
    for (const easy of [true, false]) {
      const e = ch.events(s, { easy });
      assert.ok(e.length && e.every((n, k) => !k || n.at > e[k - 1].at), `${s.name}: bătăi în ordine`);
      assert.deepEqual([...new Set(e.map(n => n.seg))], s.chords.map((_, k) => k), `${s.name}: fiecare acord are o bătaie`);
      assert.ok(!easy || e.every(n => n.dir === "D"));
    }
  }
}
assert.deepEqual([INSTR[0].keys.length, INSTR[1].keys.length, INSTR[1].keys.filter(k => !k.black).length], [17, 37, 22]);
assert.equal(fit({ notes: [{ midi: 20 }, { midi: 100 }] }, INSTR[0].keys), null);

// acordurile: toate notele sunt ale acordului și nu lipsește niciuna (F pe chitară și restul, fără greșeli de tastă)
const ROOT = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
for (const i of STR) for (const [name, { frets, fingers }] of Object.entries(i.chords)) {
  const third = name.includes("m") ? 3 : 4, want = [0, third, 7, ...(name.endsWith("7") ? [10] : [])].map(d => (ROOT[name[0]] + d) % 12).sort((a, b) => a - b);
  const got = [...new Set(frets.flatMap((f, s) => f < 0 ? [] : [(i.tuning[s] + f) % 12]))].sort((a, b) => a - b);
  assert.deepEqual(got, want, `${i.name} ${name}`);
  assert.ok(frets.every((f, s) => (f > 0) === (fingers[s] > 0)), `${i.name} ${name}: degete`);
}

const rate = 48000;
function hear(inst, seq, gap) {
  const n = Math.round(rate * (0.9 + seq.length * gap)), x = new Float32Array(n), ear = makeEar(inst.keys, inst), out = [];
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 1073741823.5 - 1;
  for (let i = 0; i < n; i++) x[i] = rnd() * 0.001;
  seq.forEach((k, j) => {
    const s = Math.round(rate * (0.4 + j * gap)), hz = 440 * 2 ** ((inst.keys[k].midi - 69) / 12);
    for (let i = s; i < Math.min(n, s + rate * 2); i++) for (const [m, v, d] of inst.voice)
      x[i] += 0.35 * v * Math.min(1, (i - s) / 150) * Math.exp(-6 * (i - s) / rate / d) * Math.sin(2 * Math.PI * hz * m * (i - s) / rate);
  });
  for (let e = WIN; e < n; e += 720) { const k = ear(x.subarray(e - WIN, e), rate, e / rate); if (k >= 0) out.push(k); }
  return out;
}
for (const i of INSTR) {
  const all = i.keys.map((_, k) => k), song = fit(SONGS[0], i.keys).notes.map(n => n.key).slice(0, 28);
  assert.deepEqual(hear(i, song, 0.5), song, `${i.name}: melodie`);
  assert.deepEqual(hear(i, all, 0.5), all, `${i.name}: toate notele`);
}
for (const i of STR) {
  const v = i.views[1], song = v.events(SONGS[0]).map(n => n.key).slice(0, 28);
  assert.deepEqual(hear(v, song, 0.5), song, `${i.name}: melodie la microfon`);
}
// bătăi peste corzi care încă sună: câte lovituri, atâtea auzite
for (const i of STR) {
  const v = i.views[0], ev = v.events(SONGS[0], { easy: false }).slice(0, 24), beat = 60 / (SONGS[0].bpm * 0.75), t0 = ev[0].at;
  const x = new Float32Array(Math.round(rate * ((ev.at(-1).at - t0) * beat + 1.5))), tap = makeTap(); let n = 0;
  for (const e of ev) for (const [m, late] of v.sounds(e)) {
    const s = Math.round(rate * (0.4 + (e.at - t0) * beat + late)), hz = 440 * 2 ** ((m - 69) / 12);
    for (let k = s; k < Math.min(x.length, s + rate); k++) for (const [h, a, d] of v.voice) x[k] += a * Math.min(1, (k - s) / 100) * Math.exp(-6 * (k - s) / rate / d) * Math.sin(2 * Math.PI * hz * h * (k - s) / rate);
  }
  for (let e = WIN; e < x.length; e += 720) if (tap(x.subarray(e - WIN, e), rate, e / rate) === 0) n++;
  console.log(`${i.name}: ${n} bătăi auzite din ${ev.length}`);
  assert.ok(Math.abs(n - ev.length) <= 2, `${i.name}: ${n} din ${ev.length} bătăi`);
}
// suflătorii: muzicuța cu tremol, ocarina aproape fluierat; legat (fără pauză), cu note repetate și toate notele
const { makeBlow } = await import(at("ureche")), MUZ = (await import(at("muzicuta"))).default, OCA = (await import(at("ocarina"))).default;
assert.deepEqual([MUZ.keys.length, OCA.keys.length, new Set(MUZ.keys.map(k => k.midi)).size], [24, 21, 24]);
assert.deepEqual([MUZ.keys[8].midi, MUZ.keys[2].midi, MUZ.keys[14].midi, MUZ.keys[20].midi], [72, 60, 84, 96]); // cei patru Do: 9, 3, 15, 21
// cifrele tipărite pe muzicuța lui, de la stânga (. = punct jos, ' = punct sus)
assert.equal(MUZ.keys.map(k => k.num + ".".repeat(k.down) + "'".repeat(k.up)).join(" "), "5. 2. 1. 4. 3. 6. 5. 7. 1 2 3 4 5 6 1' 7 3' 2' 5' 4' 1'' 6' 3'' 7'");
assert.ok(MUZ.keys.every(k => k.blow === [0, 4, 7].includes(k.midi % 12)), "sufli Do-Mi-Sol, tragi restul");
assert.equal(new Set(OCA.keys.map(k => [...k.closed].sort().join())).size, 21, "fiecare notă are digitația ei");
const scale = OCA.keys.filter(k => k.midi >= 72 && ![1, 3, 6, 8, 10].includes(k.midi % 12));
scale.forEach((k, i) => assert.equal(k.closed.size, 10 - [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10][i], `${k.name}: urcând ridici câte un deget`));
for (const s of SONGS) {
  const m = MUZ.events(s), o = OCA.events(s), sharp = s.notes.some(n => [6, 8].includes(n.midi % 12));
  assert.equal(!!m, s.notes.length > 0 && !sharp, `${s.name} pe muzicuță`); if (m) console.log(`${s.name} / Muzicuță: mutat ${MUZ.keys[m[0].key].midi - s.notes[0].midi}, pe cifrele fără punct ${m.filter(n => !MUZ.keys[n.key].up && !MUZ.keys[n.key].down).length} din ${m.length}`);
  assert.equal(!!o, s.notes.length > 0, `${s.name} pe ocarină`);
  if (o) console.log(`${s.name} / Ocarină: mutat ${OCA.keys[o[0].key].midi - s.notes[0].midi}, semitonuri ${o.filter(n => OCA.keys[n.key].name.includes("♯")).length} din ${o.length}`);
}
function blow(inst, seq, len, gap, cents = 0, vol = 1) { // gap = secunde de tăcere între note; 0 = legat
  const n = Math.round(rate * (0.6 + seq.length * len)), x = new Float32Array(n), ear = makeBlow(inst.keys, inst), out = [];
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 1073741823.5 - 1;
  for (let i = 0; i < n; i++) x[i] = rnd() * 0.0015 * Math.min(1, vol * 5);
  seq.forEach((k, j) => {
    const s = Math.round(rate * (0.3 + j * len)), hold = len - (gap || (seq[j + 1] === k ? 0.05 : 0)), hz = 440 * 2 ** ((inst.keys[k].midi - 69 + cents / 100) / 12), ph = inst.voice.map(() => Math.PI * rnd()); // tremolul pornește de oriunde
    for (let i = s; i < Math.min(n, s + rate * (hold + 0.02)); i++) { const t = (i - s) / rate, e = Math.min(1, t / 0.025, Math.max(0, (hold + 0.02 - t) / 0.02));
      inst.voice.forEach(([m, v], h) => { x[i] += 0.6 * vol * v * e * Math.sin(2 * Math.PI * hz * m * t + ph[h]); }); }
  });
  for (let e = WIN; e < n; e += 720) { const k = ear(x.subarray(e - WIN, e), rate, e / rate); if (k >= 0) out.push(k); }
  return out;
}
const bad = [];
for (const i of [MUZ, OCA]) {
  const all = i.keys.map((_, k) => k), tune = (i.events ? i.events(SONGS[0]) : fit(SONGS[0], i.keys).notes).map(n => n.key).slice(0, 24);
  for (const [what, seq, len, gap, c, vol] of [["melodie", tune, 0.35, 0.05, 0], ["legat", tune, 0.35, 0, 0], ["note lungi", tune.slice(0, 8), 1.8, 0.06, 0], ["dezacordat", tune, 0.4, 0.05, 25], ["foarte încet", tune, 0.4, 0.05, 0, 0.03], ["toate", all, 0.4, 0.05, 0], ["înapoi", all.toReversed(), 0.4, 0, 0]])
{
    const got = blow(i, seq, len, gap, c, vol), same = got.join() === seq.join();
    console.log(`${i.name}, ${what}: ${same ? "toate" : `${got.length} auzite`} din ${seq.length}`);
    bad.push(...same ? [] : [`${i.name}, ${what}: ${got} în loc de ${seq}`]);
  }
}
assert.deepEqual(bad, []);
console.log("ok");
