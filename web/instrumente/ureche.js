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

// Cât de tare trebuie să fie ca să conteze: după zgomotul camerei, nu un prag fix (microfonul de laptop aude încet).
const floor = () => { let low = 1; return loud => { low = Math.min(loud, low * 1.0015 + 1e-7); return Math.max(0.0008, low * 3); }; };

// Ce notă se aude, oricare ar fi ea: doar pentru afișat, ca să vezi că microfonul merge.
export function heard(buf, rate) {
  const loud = rms(buf, 0, WIN); let best = -1, top = 0; const lv = [];
  for (let m = 40; m <= 100; m++) { const v = strength(buf, rate, 440 * 2 ** ((m - 69) / 12)); lv[m] = v; if (v > top) { top = v; best = m; } }
  const low = [24, 19, 12].map(d => best - d).find(m => lv[m] > 0.3 * top && lv[m] >= Math.max(lv[m - 1] ?? 0, lv[m + 1]));
  return { loud, midi: loud > 0.0008 && top > 0.45 * loud ? low ?? best : null };
}

// keys = notele instrumentului (midi). harmonics = sunet bogat (orgă, corzi): o notă aude și octava ei,
// deci dacă sună destul și cea de jos, aceea e nota cântată.
export function makeEar(keys, { harmonics = false } = {}) {
  const hz = keys.map(k => [-35, 0, 35].map(c => 440 * 2 ** ((k.midi - 69 + c / 100) / 12)));
  const below = keys.map(k => [24, 19, 12].map(d => keys.findIndex(q => q.midi === k.midi - d)).filter(i => i >= 0));
  const levels = (buf, rate) => hz.map(h => Math.max(...h.map(f => strength(buf, rate, f))));
  let past = [], hit = null, quietUntil = 0; const min = floor();
  // primește mereu ultimele WIN mostre + ceasul (s); întoarce numărul notei abia lovite sau -1.
  // Compară „după" cu „înainte": nota veche care încă răsună nu îl păcălește.
  return (buf, rate, now) => {
    if (hit) {
      if (now < hit.at + WIN / rate) return -1;
      const { before } = hit, rise = levels(buf, rate).map((v, i) => v - before[i]);
      let best = rise.indexOf(Math.max(...rise));
      if (harmonics) best = below[best].find(i => rise[i] > 0.35 * rise[best]) ?? best;
      hit = null; past = []; quietUntil = now + 0.03;
      return rise[best] > 0.0006 && rise[best] > REL * before[best] ? best : -1;
    }
    const loud = rms(buf), need = min(loud), old = past.filter(p => p.t < now - 0.02);
    if (now > quietUntil && old.length && loud > need && loud > Math.min(...old.map(p => p.loud)) * TRIG) {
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
  let quietUntil = 0; const min = floor();
  return (buf, rate, now) => {
    const loud = rms(buf, WIN / 2, WIN), before = rms(buf, 0, WIN / 2);
    if (now <= quietUntil || loud < min(Math.min(loud, before)) * 1.3 || loud < before * 1.25) return -1;
    quietUntil = now + 0.14;
    return 0;
  };
}

// Pentru suflători: nota ține cât sufli și se poate schimba fără pauză, deci urmărim nota care sună, nu lovitura.
// Aceeași notă din nou se aude doar dacă ai întrerupt aerul („tu-tu"); tremolul muzicuței nu coboară atât de jos.
export function makeBlow(keys, { harmonics = false } = {}) {
  const hz = keys.map(k => [-35, 0, 35].map(c => 440 * 2 ** ((k.midi - 69 + c / 100) / 12)));
  const below = keys.map(k => [24, 19, 12].map(d => keys.findIndex(q => q.midi === k.midi - d)).filter(i => i >= 0));
  let peak = 0, since = null, said = -1, cand = -1, count = 0; const min = floor();
  return (buf, rate, now) => {
    const loud = rms(buf); let gap = loud; // cel mai slab moment dintre două ascultări
    for (let e = WIN - 512; e >= WIN - 1024; e -= 256) gap = Math.min(gap, rms(buf, e - 512, e));
    peak = Math.max(loud, peak * 0.985);
    const need = min(gap); // pornește doar ce trece bine de zgomot, dar nu se rupe la prima slăbire
    if (loud < (since === null ? need : need * 0.5) || gap < peak * 0.14) { said = cand = -1; count = 0; since = null; return -1; }
    since ??= now;
    if (now - since < 0.8 * WIN / rate) return -1; // în fereastră e încă nota dinainte
    const lv = hz.map(h => Math.max(...h.map(f => strength(buf, rate, f))));
    let best = lv.indexOf(Math.max(...lv));
    if (harmonics) best = below[best].find(i => lv[i] > 0.15 * lv[best]) ?? best;
    if (lv[best] < 0.3 * rms(buf, 0, WIN)) { cand = -1; count = 0; return -1; }
    if (best === cand) count++; else { cand = best; count = 1; }
    // tremolul stinge pe moment nota de bază și rămâne octava ei: un salt din ăsta, fără pauză, îl credem abia dacă ține
    if (best === said || count < (said >= 0 && below[best].includes(said) && harmonics ? 18 : 3)) return -1;
    return said = best;
  };
}
