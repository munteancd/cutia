// Calculele pentru voce și microfon, fără pagină (se probează cu node: backend/tests/voce.mjs).
export const NOTE_RO = ["Do", "Do♯", "Re", "Re♯", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "La♯", "Si"];
const NOTE_EN = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
export const noteName = m => `${NOTE_RO[m % 12]}${Math.floor(m / 12) - 1}`;
export const noteEn = m => `${NOTE_EN[m % 12]}${Math.floor(m / 12) - 1}`;

// Înălțimea vocii (McLeod): { hz, clear 0…1, loud }. hz = null dacă nu e un sunet ținut. buf: cel puțin 4096 mostre.
export function pitch(buf, rate, lo = 60, hi = 1100) {
  const k = Math.max(1, Math.round(rate / 24000)), r = rate / k, n = Math.floor(buf.length / k), x = new Float32Array(n);
  let mean = 0; for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < k; j++) s += buf[i * k + j]; x[i] = s / k; mean += x[i] / n; }
  let e = 0; for (let i = 0; i < n; i++) { x[i] -= mean; e += x[i] * x[i]; }
  const loud = Math.sqrt(e / n), top = Math.min(Math.floor(n / 2), Math.ceil(r / lo) + 1), W = n - top, none = { hz: null, clear: 0, loud };
  if (loud < 0.0008) return none;
  const d = new Float32Array(top + 1);
  for (let t = 0; t <= top; t++) { let ac = 0, m = 0; for (let i = 0; i < W; i++) { ac += x[i] * x[i + t]; m += x[i] * x[i] + x[i + t] * x[i + t]; } d[t] = m ? 2 * ac / m : 0; }
  let t = 1; while (t < top && d[t] > 0) t++; // trece de vârful de la zero
  const peaks = []; let best = 0;
  for (t = Math.max(t, Math.floor(r / hi)); t < top; t++) if (d[t] > 0 && d[t] > d[t - 1] && d[t] >= d[t + 1]) { peaks.push(t); best = Math.max(best, d[t]); }
  const at = peaks.find(q => d[q] >= 0.93 * best); if (!at || best < 0.8) return none; // primul vârf mare = nota, nu octava de jos
  const a = d[at - 1], b = d[at], c = d[at + 1], shift = (a - c) / (2 * (a - 2 * b + c) || 1);
  return { hz: r / (at + shift), clear: best, loud };
}
export const toMidi = hz => 69 + 12 * Math.log2(hz / 440);

// O notă contează abia după ce e ținută `hold` secunde. Vocea tremură puțin, deci iertăm devieri scurte.
export function makeHold(hold = 0.7) {
  let note = -1, since = 0, last = -9;
  return (midi, now) => {
    const m = midi === null ? null : Math.round(midi);
    if (note >= 0 && midi !== null && Math.abs(midi - note) < 0.75) last = now;
    else if (now - last > 0.12) { note = m ?? -1; since = last = now; }
    return { note, part: note < 0 ? 0 : Math.min(1, (last - since) / hold) };
  };
}

// Cel mai apropiat tip de voce, orientativ: întinderile obișnuite din cor.
const TYPES = [["bas", 40, 64], ["bariton", 45, 69], ["tenor", 48, 72], ["alto", 53, 77], ["mezzosoprană", 57, 81], ["soprană", 60, 84]];
export const voiceType = (lo, hi) => TYPES.map(([n, a, b]) => [n, Math.abs(lo - a) + Math.abs(hi - b)]).sort((x, y) => x[1] - y[1])[0][0];
export function span(lo, hi) {
  const s = hi - lo, o = Math.floor(s / 12), r = s % 12, oct = o === 1 ? "o octavă" : `${o} octave`, semi = r === 1 ? "un semiton" : `${r} semitonuri`;
  return [o && oct, (r || !o) && semi].filter(Boolean).join(" și ");
}

// Proba microfonului: cadre { t, db, peak } + etapele [liniște, vorbit, „aaa”] → cifre și verdicte.
const mid = (v, q) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : -100; };
export function judge(frames, [quiet, talk, hold]) {
  const db = ([a, b]) => frames.filter(f => f.t >= a && f.t < b).map(f => f.db);
  const noise = mid(db(quiet), 0.5), voice = mid(db(talk), 0.8), gap = voice - noise, clipped = frames.filter(f => f.peak >= 0.985).length, out = [];
  if (voice < -75 || gap < 6) return { noise, voice, gap, clipped, out: [["bad", "Nu te-am auzit. Alege alt microfon din listă sau vezi dacă nu e oprit din tastă ori din Windows."]] };
  if (clipped > 2) out.push(["bad", "Sunetul se distorsionează: ești prea aproape sau microfonul e dat prea tare."]);
  else if (voice < -45) out.push(["warn", "Te aud încet. Apropie-te sau dă microfonul mai tare din Windows."]);
  else out.push(["ok", "Volumul vocii e bun."]);
  out.push(gap < 15 ? ["warn", "Zgomotul camerei e aproape la fel de tare ca vocea."] : gap < 28 ? ["ok", "Zgomot de fundal puțin, vocea se înțelege."] : ["ok", "Foarte puțin zgomot de fundal."]);
  // „aaa”: comparăm începutul cu sfârșitul; dacă vocea se stinge, fie te-ai oprit, fie un filtru o ia drept zgomot
  const len = hold[1] - hold[0], a = mid(db([hold[0] + 0.15 * len, hold[0] + 0.45 * len]), 0.8), b = mid(db([hold[0] + 0.7 * len, hold[1]]), 0.5);
  if (a - noise < 8) out.push(["warn", "N-am auzit „aaa”-ul, deci nu știu dacă se taie sunetele lungi."]);
  else if (a - b > 14) out.push(["bad", "„Aaa”-ul s-a stins pe drum. Dacă tu l-ai ținut până la capăt, un filtru de zgomot taie sunetele lungi (pe laptopurile Dell: MaxxAudioPro > Voice > Microphone > Remove Noise)."]);
  else out.push(["ok", "Sunetele lungi trec întregi, bun și pentru cântat."]);
  return { noise, voice, gap, clipped, out };
}

export function wav(ch, rate) { // 16 biți
  const n = ch[0].length, c = ch.length, v = new DataView(new ArrayBuffer(44 + n * c * 2)), s = (o, t) => [...t].forEach((x, i) => v.setUint8(o + i, x.charCodeAt(0)));
  s(0, "RIFF"); v.setUint32(4, 36 + n * c * 2, true); s(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, c, true); v.setUint32(24, rate, true); v.setUint32(28, rate * c * 2, true); v.setUint16(32, c * 2, true); v.setUint16(34, 16, true); s(36, "data"); v.setUint32(40, n * c * 2, true);
  for (let i = 0, o = 44; i < n; i++) for (let k = 0; k < c; k++, o += 2) v.setInt16(o, Math.max(-1, Math.min(1, ch[k][i])) * 32767, true);
  return new Blob([v], { type: "audio/wav" });
}
export async function openMic(id, clean = false) { // clean = cu filtrele browserului
  return navigator.mediaDevices.getUserMedia({ audio: { deviceId: id ? { exact: id } : undefined, echoCancellation: clean, noiseSuppression: clean, autoGainControl: clean } });
}
export const micError = e => e?.name === "NotAllowedError" ? "Nu am voie la microfon. Dă-i voie din lacătul de lângă adresă și mai apasă o dată." : e?.name === "NotFoundError" ? "Nu găsesc niciun microfon." : "Microfonul nu pornește. Poate îl folosește alt program.";
