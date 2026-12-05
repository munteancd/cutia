// Scoate din poze ce nu se vede dar se trimite: locul (GPS), telefonul, data, programul.
// La JPG taie doar bucățile cu date, fără să reîncarce poza (aceeași calitate);
// dacă poza e rotită prin EXIF sau e PNG/WebP/HEIC, o redesenează (altfel ar ieși culcată).
import { esc } from "../app.js";
import { loadScript, loadImage, canvasBlob, download, renamed, size, zip, openableImage, IMAGE_ACCEPT } from "./lib.js";

const EXIFR = "https://cdn.jsdelivr.net/npm/exifr@7.1.3/dist/full.umd.js";

// JPG fără APP1–APP15 (EXIF, XMP, Photoshop…) și comentarii; păstrează JFIF și profilul de culoare
function stripJpeg(b) {
  if (b[0] !== 0xFF || b[1] !== 0xD8) return null;
  const parts = [b.subarray(0, 2)];
  let p = 2;
  while (p + 4 <= b.length) {
    if (b[p] !== 0xFF) return null;
    const m = b[p + 1];
    if (m === 0xDA) { parts.push(b.subarray(p)); break; } // de aici e poza propriu-zisă
    const len = (b[p + 2] << 8) | b[p + 3], seg = b.subarray(p, p + 2 + len);
    const icc = m === 0xE2 && String.fromCharCode(...seg.subarray(4, 15)) === "ICC_PROFILE";
    if (!((m >= 0xE1 && m <= 0xEF) || m === 0xFE) || icc) parts.push(seg);
    p += 2 + len;
  }
  return new Blob(parts, { type: "image/jpeg" });
}

async function redraw(file) {
  const g = await openableImage(file), img = await loadImage(URL.createObjectURL(g));
  const c = Object.assign(document.createElement("canvas"), { width: img.naturalWidth, height: img.naturalHeight });
  c.getContext("2d").drawImage(img, 0, 0); // browserul aplică singur rotirea din EXIF
  const type = /png|webp/.test(g.type) ? g.type : "image/jpeg";
  return { blob: await canvasBlob(c, type, 0.95), ext: { "image/png": ".png", "image/webp": ".webp" }[type] || ".jpg" };
}

const fmtDate = d => d instanceof Date ? d.toLocaleString("ro-RO", { dateStyle: "medium", timeStyle: "short" }) : "";

export default {
  id: "curat",
  name: "Curăță pozele",
  icon: "🧹",
  description: "Scoate locul (GPS), telefonul și data din poze, înainte să le pui online",
  mount(el) {
    el.innerHTML = `<div class="tool-form">
      <label class="player-btn">Alege pozele<input id="c-in" type="file" accept="${IMAGE_ACCEPT}" multiple hidden></label>
      <div id="c-note" class="sub">Pozele de pe telefon au în ele locul unde au fost făcute. Facebook îl scoate singur, dar WhatsApp ca document, e-mailul, Reddit-ul sau un site de vânzări nu întotdeauna.</div>
      <button id="c-dl" type="button" class="player-btn" hidden>Descarcă</button>
      <div id="c-res" style="width:100%"></div>
    </div>`;
    const $ = s => el.querySelector(s);
    let out = [];

    $("#c-in").addEventListener("change", async e => {
      const files = [...e.target.files]; e.target.value = "";
      if (!files.length) return;
      out = []; $("#c-dl").hidden = true; $("#c-res").innerHTML = "";
      await loadScript(EXIFR);
      const rows = [];
      for (const [n, f] of files.entries()) {
        $("#c-note").textContent = `Poza ${n + 1} din ${files.length}…`;
        let info = null, orient = 1;
        try { info = await window.exifr.parse(f, { gps: true, xmp: true, iptc: true }); } catch {}
        try { orient = (await window.exifr.orientation(f)) || 1; } catch {}
        const found = [];
        if (info?.latitude != null) found.push(`📍 locul: <a class="link" target="_blank" rel="noopener" href="https://www.google.com/maps?q=${info.latitude},${info.longitude}">${info.latitude.toFixed(5)}, ${info.longitude.toFixed(5)}</a>`);
        if (info?.Make || info?.Model) found.push(`📱 ${esc([info.Make, info.Model].filter(Boolean).join(" "))}`);
        const when = fmtDate(info?.DateTimeOriginal || info?.CreateDate);
        if (when) found.push(`🕒 ${when}`);
        if (info?.Software) found.push(`💻 ${esc(String(info.Software))}`);
        if (info?.Artist || info?.Copyright) found.push(`✍️ ${esc([info.Artist, info.Copyright].filter(Boolean).join(" · "))}`);
        try {
          const isJpg = /jpe?g/i.test(f.type) || /\.jpe?g$/i.test(f.name);
          let blob = null, ext = ".jpg", how = "";
          if (isJpg && orient === 1) { blob = stripJpeg(new Uint8Array(await f.arrayBuffer())); how = "aceeași calitate"; }
          if (!blob) { ({ blob, ext } = await redraw(f)); how = "redesenată"; }
          out.push({ name: renamed(f.name, "", ext), blob });
          rows.push(`<tr><td>${esc(f.name)}<div class="sub">${found.length ? found.join("<br>") : "nu avea date ascunse"}</div></td>
            <td>${size(f.size)} → ${size(blob.size)}<div class="sub">${how}</div></td></tr>`);
        } catch { rows.push(`<tr><td>${esc(f.name)}</td><td class="warn-text">nu se poate deschide</td></tr>`); }
      }
      const withGps = rows.filter(r => r.includes("📍")).length;
      $("#c-res").innerHTML = `<table class="tbl">${rows.join("")}</table>`;
      $("#c-note").textContent = `Gata. ${withGps ? `${withGps} ${withGps === 1 ? "poză avea locul în ea" : "poze aveau locul în ele"}. ` : ""}Pozele descărcate nu mai au nimic din ce scrie mai jos.`;
      $("#c-dl").hidden = !out.length;
      $("#c-dl").textContent = out.length > 1 ? `Descarcă toate (${out.length}, .zip)` : "Descarcă poza curată";
    });
    $("#c-dl").addEventListener("click", async () => {
      if (out.length === 1) download(out[0].blob, out[0].name);
      else download(await zip(out), "poze-curate.zip");
    });
  },
};
