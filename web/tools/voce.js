// Întinderea vocii: cânți o notă ținută, se bifează pe claviatură; de la cea mai joasă la cea mai înaltă = întinderea ta.
// Merge și fără microfon: asculți nota, o cânți, și dacă îți iese o bifezi cu mouse-ul.
import { stop as stopRadio } from "../app.js";
import { makeHold, micError, noteEn, noteName, openMic, pitch, span, toMidi, voiceType } from "./voce-calc.js";

const LO = 33, HI = 88, BLACK = [1, 3, 6, 8, 10];
export default {
  id: "voce",
  name: "Întinderea vocii",
  icon: "🎙️",
  description: "Cea mai joasă și cea mai înaltă notă pe care o cânți",
  mount(el) {
    let was = []; try { was = JSON.parse(localStorage.getItem("voce")) || []; } catch { /* prima dată */ }
    const got = new Set(was.filter(m => m >= LO && m <= HI)), keys = Array.from({ length: HI - LO + 1 }, (_, i) => LO + i), whites = keys.filter(m => !BLACK.includes(m % 12)).length;
    let w = 0;
    el.innerHTML = `<div class="tool-form wide">
      <div class="ins-bar"><button type="button" id="v-mic" class="ins-b on"></button><button type="button" id="v-undo" class="ins-b">↩ Șterge ultima</button><button type="button" id="v-new" class="ins-b">Ia-o de la capăt</button></div>
      <div class="v-now"><b id="v-note">–</b><span class="sub" id="v-hint"></span><i><u id="v-bar"></u></i></div>
      <div class="v-keys" style="--n:${whites}">${keys.map(m => { const b = BLACK.includes(m % 12); if (!b) w++; return `<button type="button" data-m="${m}" class="${b ? "neg" : ""}" style="--i:${b ? w : w - 1}" title="${noteName(m)} (${noteEn(m)})">${m % 12 === 0 ? `<small>${noteName(m)}</small>` : ""}</button>`; }).join("")}</div>
      <div id="v-res" class="v-res"></div>
      <div class="sub">Începe cu o notă comodă, pe „aaa”, ținută până se umple bara. Coboară apoi treptat cât poți, pe urmă urcă. Nu forța: dacă te strânge gâtul, acolo te oprești.<br>
        Fără microfon: apasă pe o clapă ca să auzi nota și s-o bifezi dacă o poți cânta; încă o apăsare o scoate. Do4 e Do-ul din mijlocul pianului.</div></div>`;
    const $ = s => el.querySelector(s), off = new AbortController(); let ctx = null, mic = null, opening = false, order = [...got], held = null, mute = 0, msg = "";
    const audio = () => { ctx ??= new AudioContext(); ctx.resume(); return ctx; };
    function tone(m) {
      const a = audio(), t = a.currentTime + 0.01, g = a.createGain(); stopRadio(); g.connect(a.destination); mute = t + 1.3;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25, t + 0.03); g.gain.setValueAtTime(0.25, t + 0.8); g.gain.linearRampToValueAtTime(0, t + 1.1);
      [1, 0.4, 0.2].forEach((v, k) => { const o = a.createOscillator(), h = a.createGain(); o.frequency.value = 440 * 2 ** ((m - 69) / 12) * (k + 1); h.gain.value = v; o.connect(h).connect(g); o.start(t); o.stop(t + 1.2); });
    }
    function set(m, yes) { if (yes === got.has(m)) return; if (yes) { got.add(m); order.push(m); } else { got.delete(m); order = order.filter(x => x !== m); } localStorage.setItem("voce", JSON.stringify(order)); ui(); }
    function ui() {
      const all = [...got], lo = Math.min(...all), hi = Math.max(...all);
      $("#v-mic").textContent = mic ? "⏹ Oprește microfonul" : "🎤 Pornește microfonul"; $("#v-undo").disabled = $("#v-new").disabled = !all.length;
      el.querySelectorAll("[data-m]").forEach(b => { const m = +b.dataset.m; b.classList.toggle("got", got.has(m)); b.classList.toggle("in", m > lo && m < hi && !got.has(m)); });
      $("#v-hint").textContent = msg || (mic ? "Ține o notă pe „aaa”." : "Microfonul e oprit.");
      $("#v-res").innerHTML = !all.length ? "" : all.length === 1 ? `Ai bifat <b>${noteName(lo)}</b>. Încearcă mai jos și mai sus.`
        : `De la <b>${noteName(lo)}</b> la <b>${noteName(hi)}</b> <span class="sub">(${noteEn(lo)}–${noteEn(hi)})</span>: ${span(lo, hi)}.${hi - lo >= 12 ? ` Seamănă cu o voce de <b>${voiceType(lo, hi)}</b> <span class="sub">(orientativ; contează și unde îți sună bine)</span>.` : ""}`;
    }
    function micOff() { mic?.stream.getTracks().forEach(t => t.stop()); mic?.src.disconnect(); mic = null; if (el.contains($("#v-note"))) { $("#v-note").textContent = "–"; $("#v-bar").style.width = 0; } }
    async function micOn() {
      if (opening) return; opening = true; msg = "";
      try {
        const stream = await openMic(); if (off.signal.aborted) { stream.getTracks().forEach(t => t.stop()); return; }
        const a = audio(), src = a.createMediaStreamSource(stream), an = a.createAnalyser(); an.fftSize = 4096; src.connect(an); stopRadio();
        mic = { stream, src, an, buf: new Float32Array(4096), hold: makeHold(), n: 0 }; requestAnimationFrame(listen);
      } catch (e) { msg = micError(e); }
      opening = false; ui();
    }
    function listen() {
      if (!mic || off.signal.aborted) return; requestAnimationFrame(listen);
      if (++mic.n % 2 || ctx.currentTime < mute) return; // cât sună nota mea, nu mă ascult pe mine
      mic.an.getFloatTimeDomainData(mic.buf); const { hz } = pitch(mic.buf, ctx.sampleRate), midi = hz && toMidi(hz), h = mic.hold(midi, ctx.currentTime);
      $("#v-note").textContent = midi ? noteName(Math.round(midi)) : "–"; $("#v-bar").style.width = `${h.part * 100}%`;
      if (held !== h.note) { held = h.note; el.querySelectorAll("[data-m]").forEach(b => b.classList.toggle("now", +b.dataset.m === held)); }
      if (h.part >= 1 && h.note >= LO && h.note <= HI) set(h.note, true);
    }
    $("#v-mic").addEventListener("click", () => { if (mic) { micOff(); ui(); } else micOn(); });
    $("#v-undo").addEventListener("click", () => set(order.at(-1), false));
    $("#v-new").addEventListener("click", () => { got.clear(); order = []; localStorage.removeItem("voce"); ui(); });
    $(".v-keys").addEventListener("click", e => { const b = e.target.closest("[data-m]"); if (!b) return; const m = +b.dataset.m; if (!got.has(m)) tone(m); set(m, !got.has(m)); });
    addEventListener("hashchange", () => { off.abort(); micOff(); ctx?.close(); }, { signal: off.signal });
    ui();
  },
};
