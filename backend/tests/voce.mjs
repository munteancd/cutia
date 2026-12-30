// Rulat de test_voce.py cu node: recunoașterea vocii, ținerea notei, verdictele microfonului, acordajul.
import assert from "node:assert/strict";
const at = f => new URL(`../../web/tools/${f}.js`, import.meta.url);
const { judge, makeHold, noteEn, noteName, pitch, span, toMidi, voiceType } = await import(at("voce-calc"));

// voce simulată: armonice cu a doua mai tare decât fundamentala, puțin zgomot
let seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 - 0.5;
for (const rate of [44100, 48000]) for (let m = 36; m <= 84; m++) {
  const f = 440 * 2 ** ((m - 69) / 12), buf = Float32Array.from({ length: 4096 }, (_, i) => [0.5, 0.8, 0.4, 0.3].reduce((s, v, k) => s + v * Math.sin(2 * Math.PI * f * (k + 1) * i / rate + k), 0) * 0.02 + rnd() * 0.002);
  const { hz } = pitch(buf, rate); assert.ok(hz, `${noteEn(m)} la ${rate}: nimic`); assert.ok(Math.abs(toMidi(hz) - m) < 0.3, `${noteEn(m)} la ${rate}: ${toMidi(hz).toFixed(2)}`);
}
assert.equal(pitch(Float32Array.from({ length: 4096 }, () => rnd() * 0.1), 48000).hz, null, "zgomotul nu e notă");
assert.equal(pitch(new Float32Array(4096), 48000).hz, null);

const h = makeHold(0.7); let r;
for (let t = 0; t < 0.6; t += 0.03) r = h(60 + 0.3 * Math.sin(t * 30), t);
assert.ok(r.note === 60 && r.part < 1);
for (let t = 0.6; t < 0.8; t += 0.03) r = h(60, t);
assert.equal(r.part, 1);
for (let t = 0.8; t < 1; t += 0.03) r = h(null, t);
assert.equal(r.part, 0);

assert.deepEqual([noteName(60), noteEn(69), span(45, 69), span(45, 58), voiceType(43, 67)], ["Do4", "A4", "2 octave", "o octavă și un semiton", "bariton"]);

const S = [[0, 2], [2, 8], [8, 12]], sim = f => Array.from({ length: 600 }, (_, i) => { const t = i / 50; return { t, db: f(t), peak: 0.3 }; }), kinds = f => judge(sim(f), S).out.map(o => o[0]);
assert.deepEqual(kinds(t => t < 2 ? -65 : -25), ["ok", "ok", "ok"]);
assert.deepEqual(kinds(t => t < 2 ? -65 : t < 9.5 ? -25 : -60), ["ok", "ok", "bad"]);
assert.deepEqual(kinds(() => -65), ["bad"]);
console.log("ok");
