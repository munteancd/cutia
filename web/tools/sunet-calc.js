// Calculele uneltei „Sunet", fără pagină: cât de tare se aude (ITU-R BS.1770, ca la YouTube),
// ridicat volumul fără să pârâie, lipit bucățile și scris WAV. Canal = Float32Array, între -1 și 1.

// filtrul care imită urechea: ridică puțin înaltele, taie joasele de tot
function kFilter(rate) {
  const biquad = (b0, b1, b2, a0, a1, a2) => [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
  let K = Math.tan(Math.PI * 1681.974450955533 / rate), Q = 0.7071752369554196;
  const Vh = 10 ** (3.999843853973347 / 20), Vb = Vh ** 0.4996667741545416;
  const shelf = biquad(Vh + Vb * K / Q + K * K, 2 * (K * K - Vh), Vh - Vb * K / Q + K * K, 1 + K / Q + K * K, 2 * (K * K - 1), 1 - K / Q + K * K);
  K = Math.tan(Math.PI * 38.13547087602444 / rate); Q = 0.5003270373238773;
  const a0 = 1 + K / Q + K * K;
  return [shelf, [1, -2, 1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]];
}

// LUFS pe toată înregistrarea; -Infinity = liniște
export function loudness(channels, rate) {
  const [[b0, b1, b2, a1, a2], [c0, c1, c2, d1, d2]] = kFilter(rate);
  const step = Math.round(rate / 10), n = channels[0].length, hops = Math.max(1, Math.floor(n / step));
  const power = new Float64Array(hops);
  for (const x of channels) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
    for (let h = 0, i = 0; h < hops; h++) {
      let sum = 0;
      for (const end = Math.min(n, (h + 1) * step); i < end; i++) {
        const y = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        const z = c0 * y + c1 * y1 + c2 * y2 - d1 * z1 - d2 * z2;
        x2 = x1; x1 = x[i]; y2 = y1; y1 = y; z2 = z1; z1 = z;
        sum += z * z;
      }
      power[h] += sum / Math.min(step, n);
    }
  }
  // ferestre de 0,4 s; cele de liniște nu trag media în jos
  const win = Math.min(4, hops), blocks = [];
  for (let h = 0; h + win <= hops; h++) {
    let s = 0;
    for (let k = 0; k < win; k++) s += power[h + k];
    blocks.push(s / win);
  }
  const lufs = p => -0.691 + 10 * Math.log10(p), mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  const loud = blocks.filter(p => lufs(p) > -70);
  if (!loud.length) return -Infinity;
  const gate = lufs(mean(loud)) - 10;
  return lufs(mean(loud.filter(p => lufs(p) > gate)));
}

// înmulțește cu gain; unde ar depăși ceil, coboară lin în jurul vârfului (nu îl retează)
export function amplify(channels, rate, gain, ceil = 0.89) {
  const n = channels[0].length, size = Math.round(rate / 200), blocks = Math.ceil(n / size);
  const g = new Float32Array(blocks + 1).fill(gain);
  for (let b = 0; b < blocks; b++) {
    let peak = 0;
    for (const x of channels) for (let i = b * size, e = Math.min(n, i + size); i < e; i++) peak = Math.max(peak, Math.abs(x[i]));
    if (peak * gain > ceil) { const k = ceil / peak; g[b] = Math.min(g[b], k); g[b + 1] = Math.min(g[b + 1], k); }
  }
  const up = 10 ** (0.15 / 20), before = 10 ** (1.5 / 20); // revine în ~30 dB/s, coboară cu ~20 ms înainte
  for (let b = 1; b <= blocks; b++) g[b] = Math.min(g[b], g[b - 1] * up);
  for (let b = blocks - 1; b >= 0; b--) g[b] = Math.min(g[b], g[b + 1] * before);
  for (const x of channels) for (let i = 0; i < n; i++) {
    const b = (i / size) | 0, t = i / size - b;
    x[i] *= g[b] + (g[b + 1] - g[b]) * t;
  }
}

export function fade(channels, inLen, outLen) {
  const n = channels[0].length;
  inLen = Math.min(inLen, n >> 1); outLen = Math.min(outLen, n >> 1);
  for (const x of channels) {
    for (let i = 0; i < inLen; i++) x[i] *= i / inLen;
    for (let i = 0; i < outLen; i++) x[n - 1 - i] *= i / outLen;
  }
}

export function join(pieces, gapLen) {
  const total = pieces.reduce((s, p) => s + p[0].length, 0) + gapLen * (pieces.length - 1);
  return pieces[0].map((_, c) => {
    const out = new Float32Array(total);
    let at = 0;
    for (const p of pieces) { out.set(p[c], at); at += p[c].length + gapLen; }
    return out;
  });
}

export function toInt16(x) {
  const out = new Int16Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = Math.round(Math.max(-1, Math.min(1, x[i])) * 32767);
  return out;
}

export function wav(channels, rate) {
  const c = channels.length, n = channels[0].length, bytes = n * c * 2;
  const buf = new ArrayBuffer(44 + bytes), v = new DataView(buf), pcm = new Int16Array(buf, 44);
  const text = (at, s) => [...s].forEach((ch, i) => v.setUint8(at + i, ch.charCodeAt(0)));
  text(0, "RIFF"); v.setUint32(4, 36 + bytes, true); text(8, "WAVEfmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, c, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * c * 2, true); v.setUint16(32, c * 2, true); v.setUint16(34, 16, true);
  text(36, "data"); v.setUint32(40, bytes, true);
  channels.map(toInt16).forEach((x, k) => { for (let i = 0; i < n; i++) pcm[i * c + k] = x[i]; });
  return buf;
}
