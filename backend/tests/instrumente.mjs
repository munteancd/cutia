// Rulat de test_instrumente.py cu node: melodiile și recunoașterea notelor, pe sunete simulate.
import assert from "node:assert/strict";
const at = f => new URL(`../../web/instrumente/${f}.js`, import.meta.url);
const { SONGS, countIn, fit, phase } = await import(at("melodii")), { LONG, WIN, makeWatch } = await import(at("ureche"));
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

// numărătoarea de la „Exersează": începe pe 1, iar la repetări rare nu așteptăm o veșnicie
const by = id => SONGS.find(s => s.id === id);
assert.deepEqual([phase(by("auld"), 0), phase(by("auld"), 1), phase(by("oda"), 0), phase(by("oda"), -4)], [3, 0, 0, 0]);
assert.deepEqual([countIn(by("auld"), 0, 1, true), countIn(by("oda"), 16, 1, true), countIn(by("bella"), 0.5, 1, true)], [3, 4, 2.5]);
for (const s of SONGS) for (const l of new Set(s.notes.map(n => n.line))) for (const v of [0.3, 0.5, 1]) {
  const from = s.notes.find(n => n.line === l).at, sec = 60 / s.bpm / v, full = countIn(s, from, sec, true), n = countIn(s, from, sec, false);
  assert.equal(phase(s, from - full), 0); assert.ok(n >= 1 && n <= full && (n === full || n * sec >= 3) && (n * sec < 6.5 || n < 2), `${s.name}: ${n * sec} s`);
}

const rate = 48000;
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
const MUZ = (await import(at("muzicuta"))).default, OCA = (await import(at("ocarina"))).default;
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
// degetele stângii, de la capătul din stânga: arătător, mijlociu, inelar, mic; urcând, inelarul se ridică primul
const lifted = m => { const a = OCA.keys.find(k => k.midi === m), b = OCA.keys.find(k => k.midi > m && ![1, 3, 6, 8, 10].includes(k.midi % 12)); return [...a.closed].filter(h => !b.closed.has(h)).join(); };
assert.deepEqual([72, 74, 76, 77, 79, 81, 83, 84, 86, 88].map(lifted), ["Rp", "Rr", "Rm", "Ri", "Lr", "Lm", "Li", "Lt", "Rt", "Lp"]);

// microfonul ascultă după nota așteptată: încet, cu voci în cameră, dezacordat; vocea singură sau altă notă nu trec
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 1073741823.5 - 1;
function voice(x, vol) {
  let ph = 0, f = 210;
  for (let i = 0; i < x.length; i++) {
    const t = i / rate; if (i % 4800 === 0) f = 230 + 60 * rnd();
    const hz = f * (1 + 0.06 * Math.sin(2 * Math.PI * 1.9 * t)); ph += 2 * Math.PI * hz / rate; let v = 0;
    for (let h = 1; h <= 10; h++) v += (Math.exp(-(((h * hz - 600) / 350) ** 2)) + 0.5 * Math.exp(-(((h * hz - 1500) / 400) ** 2)) + 0.25 / h) * Math.sin(h * ph);
    x[i] += vol * 0.25 * v * Math.max(0, Math.sin(2 * Math.PI * 3.7 * t + Math.sin(t * 2.1) * 2));
  }
}
function listen(inst, played, want, { amp = 0.1, vol = 0, cents = 0 } = {}) {
  const len = 0.6, x = new Float32Array(Math.round(rate * (1 + want.length * len))), each = inst.keys.map(() => makeWatch(inst.keys, inst)); let p = 0;
  for (let i = 0; i < x.length; i++) x[i] = rnd() * 0.0005;
  if (vol) voice(x, vol);
  played.forEach((k, j) => {
    const s = Math.round(rate * (0.5 + j * len)), hz = 440 * 2 ** ((inst.keys[k].midi - 69 + cents / 100) / 12), hold = inst.sustain ? 0.53 : 1.5;
    for (let i = s; i < Math.min(x.length, s + rate * hold); i++) {
      const t = (i - s) / rate, e = inst.sustain ? Math.min(1, t / 0.03, (hold - t) / 0.03) : Math.min(1, t / 0.004);
      inst.voice.forEach(([m, v, d], h) => { x[i] += amp * v / inst.voice[0][1] * e * (d ? Math.exp(-6 * t / d) : 1) * Math.sin(2 * Math.PI * hz * m * t + j * h); });
    }
  });
  for (let e = LONG; e < x.length && p < want.length; e += 720) if (each[want[p]](x.subarray(e - LONG, e), rate, e / rate, want[p])) p++;
  return p;
}
const bad = [];
for (const i of [...INSTR, ...STR.map(s => s.views[1]), MUZ, OCA]) {
  const tune = (i.events ? i.events(SONGS[0]) : fit(SONGS[0], i.keys).notes).map(n => n.key).slice(0, 16), all = i.keys.map((_, k) => k), n = tune.length;
  const wrong = tune.map(k => i.keys[k + 1] ? k + 1 : k - 1);
  const got = { incet: listen(i, tune, tune, { amp: 0.003 }), voci: listen(i, tune, tune, { vol: 0.1 }), dezacordat: listen(i, tune, tune, { cents: 25 }), toate: listen(i, all, all), "doar voce": listen(i, [], tune, { vol: 0.1 }), "alta nota": listen(i, wrong.slice(0, 1).concat(Array(11).fill(wrong[0])), [tune[0]]) };
  console.log(`${i.id}: ${JSON.stringify(got)} din ${n} (toate: ${all.length})`);
  if (got.incet < n || got.voci < n || got.dezacordat < n || got.toate < all.length || got["doar voce"] > 1 || got["alta nota"]) bad.push(i.id);
}
assert.deepEqual(bad, []);
console.log("ok");
