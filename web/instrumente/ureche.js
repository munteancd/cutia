// Urechea: ce se aude la microfon și dacă nota așteptată tocmai a fost cântată.
export const WIN = 4096;
const hann = Float32Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / WIN));

const strength = (buf, rate, hz, from = 0) => {
  const k = 2 * Math.cos(2 * Math.PI * hz / rate);
  let a = 0, b = 0;
  for (let i = 0; i < WIN; i++) { const s = buf[from + i] * hann[i] + k * a - b; b = a; a = s; }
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

// Știm ce notă urmează, deci ascultăm doar după ea: notele vechi care încă sună nu mai contează. O voce trece prin
// aceeași notă, dar nu stă pe ea: cerem un sunet curat, neclintit HOLD secunde. buf = ultimele LONG mostre.
export const LONG = 16384;
export function makeWatch(keys, { sustain = false } = {}, { HOLD = 0.1, PURE = 0.45, DIP = 2.6 } = {}) {
  const STEP = 0.045; let last = { k: -1, t: -9 }, cand = null;
  return (buf, rate, now, k) => {
    const f = 440 * 2 ** ((keys[k].midi - 69) / 12), end = buf.length - WIN, at = (hz, back = 0) => strength(buf, rate, hz, end - back);
    if (cand && cand.k !== k) cand = null;
    const no = () => { if (cand && sustain && ++cand.miss <= 5) return false; cand = null; return false; }; // tremolul se stinge des, dar scurt
    const [s, c] = [-120, -90, -60, -30, 0, 30, 60, 90, 120].map(c => [at(f * 2 ** (c / 1200)), c]).reduce((a, b) => b[0] > a[0] ? b : a);
    if (s < 0.0005 || Math.abs(c) > 60) return no(); // prea slab, sau e nota vecină
    const hz = f * 2 ** (c / 1200), away = Math.max(2.3 * rate / WIN, hz * 0.11);
    if (s < 3 * Math.min(at(hz - away), at(hz + away)) || s < PURE * rms(buf, end, buf.length)) return no(); // zgomot sau voce
    if (cand) {
      if (Math.abs(c - cand.c) > 30) return no();
      if (now - cand.t < HOLD) return false;
      cand = null; last = { k, t: now }; return true;
    }
    const full = back => at(hz, back) + (sustain ? at(2 * hz, back) + at(3 * hz, back) : 0), again = last.k === k;
    let low = Infinity; // cât de slabă era nota chiar înainte; după o notă prinsă, abia după ce fereastra s-a umplut
    for (let j = 1; j <= 5; j++) if (!again || now - j * STEP > last.t) low = Math.min(low, full(Math.round(j * STEP * rate)));
    if (low === Infinity || full(0) < low * (again && sustain ? DIP : 1.5)) return false;
    // o notă mai groasă are și ea ecoul ăsta mai subțire: dacă a pornit și aceea, nu e nota noastră
    const back = Math.round(5 * STEP * rate), rose = x => at(x) - at(x, back);
    if ([2, 3, 4].some(d => rose(hz / d) > 0.6 * rose(hz))) return false;
    cand = { k, c, t: now, miss: 0 };
    return false;
  };
}
