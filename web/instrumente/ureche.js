// Recunoaște la microfon care notă a instrumentului tocmai a fost cântată.
// Caută doar notele lui, cu loc pentru un instrument ușor dezacordat.
export const WIN = 4096;
const hann = Float32Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / WIN));
const TRIG = 1.15, REL = 0.3; // reglate pe note simulate, nu pe instrumentele adevărate

const strength = (buf, rate, hz) => {
  const k = 2 * Math.cos(2 * Math.PI * hz / rate);
  let a = 0, b = 0;
  for (let i = 0; i < WIN; i++) { const s = buf[i] * hann[i] + k * a - b; b = a; a = s; }
  return Math.sqrt(Math.max(0, a * a + b * b - k * a * b)) * 4 / WIN;
};
const rms = (buf, from = WIN - 512, to = WIN) => { let s = 0; for (let i = from; i < to; i++) s += buf[i] * buf[i]; return Math.sqrt(s / (to - from)); };

// keys = notele instrumentului (midi). harmonics = sunet bogat (orgă, corzi): o notă aude și octava ei,
// deci dacă sună destul și cea de jos, aceea e nota cântată.
export function makeEar(keys, { harmonics = false } = {}) {
  const hz = keys.map(k => [-35, 0, 35].map(c => 440 * 2 ** ((k.midi - 69 + c / 100) / 12)));
  const below = keys.map(k => [24, 19, 12].map(d => keys.findIndex(q => q.midi === k.midi - d)).filter(i => i >= 0));
  const levels = (buf, rate) => hz.map(h => Math.max(...h.map(f => strength(buf, rate, f))));
  let past = [], hit = null, quietUntil = 0;
  // primește mereu ultimele WIN mostre + ceasul (s); întoarce numărul notei abia lovite sau -1.
  // Compară „după" cu „înainte": nota veche care încă răsună nu îl păcălește.
  return (buf, rate, now) => {
    if (hit) {
      if (now < hit.at + WIN / rate) return -1;
      const { before } = hit, rise = levels(buf, rate).map((v, i) => v - before[i]);
      let best = rise.indexOf(Math.max(...rise));
      if (harmonics) best = below[best].find(i => rise[i] > 0.35 * rise[best]) ?? best;
      hit = null; past = []; quietUntil = now + 0.03;
      return rise[best] > 0.004 && rise[best] > REL * before[best] ? best : -1;
    }
    const loud = rms(buf), old = past.filter(p => p.t < now - 0.02);
    if (now > quietUntil && old.length && loud > 0.006 && loud > Math.min(...old.map(p => p.loud)) * TRIG) {
      hit = { at: now, before: old.at(-1).lv }; return -1;
    }
    past.push({ t: now, loud, lv: levels(buf, rate) });
    past = past.filter(p => p.t > now - 0.12);
    return -1;
  };
}

// La acorduri nu verificăm ce acord e, doar că ai lovit corzile: 0 = o lovitură, -1 = nimic nou.
// Fereastra e lungă (43 ms) fiindcă la corzile groase una scurtă numără aceeași bătaie de două ori.
export function makeTap() {
  let quietUntil = 0;
  return (buf, rate, now) => {
    const loud = rms(buf, WIN / 2, WIN), before = rms(buf, 0, WIN / 2);
    if (now <= quietUntil || loud < 0.012 || loud < before * 1.25) return -1;
    quietUntil = now + 0.14;
    return 0;
  };
}
