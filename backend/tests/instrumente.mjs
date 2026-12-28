// Rulat de test_instrumente.py cu node: melodiile și recunoașterea notelor, pe sunete simulate.
import assert from "node:assert/strict";
const at = f => new URL(`../../web/instrumente/${f}.js`, import.meta.url);
const { SONGS, fit } = await import(at("melodii")), { WIN, makeEar } = await import(at("ureche"));
const INSTR = [(await import(at("kalimba"))).default, (await import(at("orga"))).default];

for (const s of SONGS) {
  const len = s.bars.slice(1).map((b, i) => b - s.bars[i]);
  assert.ok(len.slice(1).every(l => l === s.beats) && len[0] <= s.beats, `${s.name}: măsuri ${len}`);
  assert.ok(s.end - s.bars.at(-1) <= s.beats, `${s.name}: ultima măsură`);
  for (const i of INSTR) assert.equal(fit(s, i.keys)?.shift, 0, `${s.name} pe ${i.name}`);
}
assert.deepEqual([INSTR[0].keys.length, INSTR[1].keys.length, INSTR[1].keys.filter(k => !k.black).length], [17, 37, 22]);
assert.equal(fit({ notes: [{ midi: 20 }, { midi: 100 }] }, INSTR[0].keys), null);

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
console.log("ok");
