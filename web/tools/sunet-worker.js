// Partea grea a uneltei „Sunet", pe alt fir, ca pagina să nu înghețe:
// volum egal → lipit → fade → MP3 (LAME) sau WAV.
import { amplify, fade, join, loudness, toInt16, wav } from "./sunet-calc.js";

const LAME = "https://cdn.jsdelivr.net/npm/@breezystack/lamejs@1.2.7/+esm";
const TARGET = -16;   // LUFS, nivelul obișnuit la podcasturi
const MAX_UP = 30;    // dB; mai mult ar ridica doar fâsâitul

async function mp3(channels, rate, kbps) {
  const lame = await import(LAME), Mp3Encoder = lame.Mp3Encoder ?? lame.default.Mp3Encoder;
  const enc = new Mp3Encoder(channels.length, rate, kbps), n = channels[0].length, out = [], step = 1152 * 50;
  for (let i = 0; i < n; i += step) {
    out.push(new Uint8Array(enc.encodeBuffer(...channels.map(x => toInt16(x.subarray(i, i + step))))));
    postMessage({ progress: Math.min(1, (i + step) / n) });
  }
  out.push(new Uint8Array(enc.flush()));
  return new Blob(out, { type: "audio/mpeg" });
}

onmessage = async ({ data: { pieces, rate, even, gap, soft, kbps } }) => {
  try {
    for (const p of pieces) {
      if (even) {
        const now = loudness(p, rate);
        if (now > -Infinity) amplify(p, rate, 10 ** (Math.min(MAX_UP, TARGET - now) / 20));
      }
      fade(p, Math.round(rate * 0.008), Math.round(rate * 0.008)); // fără „poc" la tăieturi
    }
    const all = pieces.length > 1 ? join(pieces, Math.round(gap * rate)) : pieces[0];
    if (soft) fade(all, Math.round(rate * 1), Math.round(rate * 2));
    postMessage({ blob: kbps ? await mp3(all, rate, kbps) : new Blob([wav(all, rate)], { type: "audio/wav" }) });
  } catch (err) { postMessage({ error: String(err) }); }
};
