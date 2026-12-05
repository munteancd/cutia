// Pagini PDF: pui unul sau mai multe PDF-uri, vezi toate paginile, le muți, rotești, scoți,
// apoi faci un singur PDF, doar cu cele bifate, sau îl tai în bucăți.
import { esc } from "../app.js";
import { pdfjs, pdflib, readBytes, download, renamed, zip } from "./lib.js";

export default {
  id: "paginipdf",
  name: "Pagini PDF",
  icon: "📑",
  description: "Unește, taie, rearanjează, rotește sau scoate pagini",
  mount(el) {
    el.innerHTML = `<div class="tool-form">
      <label class="player-btn">Adaugă PDF-uri<input id="g-in" type="file" accept="application/pdf" multiple hidden></label>
      <div id="g-note" class="sub">Poți pune mai multe PDF-uri: paginile lor apar una după alta și le aranjezi cum vrei.</div>
      <div id="g-acts" class="row-btns" hidden>
        <button id="g-all" type="button" class="player-btn">Fă un singur PDF</button>
        <button id="g-sel" type="button" class="player-btn">Doar paginile bifate</button>
        <button id="g-each" type="button" class="player-btn">Fiecare pagină separat</button>
      </div>
      <div id="g-split" hidden><span class="sub">Taie în bucăți:</span>
        <input id="g-ranges" class="search inline" placeholder="ex: 1-3, 4-10, 11" style="max-width:220px">
        <button id="g-cut" type="button" class="player-btn">Taie</button></div>
    </div><div id="g-list" class="thumbs"></div>`;
    const $ = s => el.querySelector(s);
    const docs = [];  // { name, bytes, pdf (pdf-lib, la nevoie) }
    let pages = [];   // { doc, index, rot, url, pick }

    const draw = () => {
      $("#g-list").innerHTML = pages.map((p, i) => `<div class="thumb${p.pick ? " on" : ""}">
        <img src="${p.url}" alt="" style="transform: rotate(${p.rot}deg)">
        <div class="thumb-bar"><label title="Bifează"><input type="checkbox" data-a="pick" data-i="${i}" ${p.pick ? "checked" : ""}> ${i + 1}</label><span></span>
          <button type="button" data-a="left" data-i="${i}" title="Mută în față">←</button>
          <button type="button" data-a="rot" data-i="${i}" title="Rotește">⟳</button>
          <button type="button" data-a="right" data-i="${i}" title="Mută în spate">→</button>
          <button type="button" data-a="del" data-i="${i}" title="Scoate">×</button></div></div>`).join("");
      $("#g-acts").hidden = $("#g-split").hidden = !pages.length;
      const picked = pages.filter(p => p.pick).length;
      $("#g-sel").hidden = !picked;
      $("#g-sel").textContent = `Doar paginile bifate (${picked})`;
      if (pages.length) $("#g-note").textContent = `${pages.length} ${pages.length === 1 ? "pagină" : "pagini"} din ${docs.length} ${docs.length === 1 ? "PDF" : "PDF-uri"}.`;
    };

    $("#g-in").addEventListener("change", async e => {
      const files = [...e.target.files]; e.target.value = "";
      const lib = await pdfjs();
      for (const f of files) {
        try {
          const bytes = await readBytes(f), d = docs.push({ name: f.name, bytes }) - 1;
          const doc = await lib.getDocument({ data: bytes.slice() }).promise; // pdf.js își ia copia lui
          for (let n = 1; n <= doc.numPages; n++) {
            $("#g-note").textContent = `${f.name}: pagina ${n} din ${doc.numPages}…`;
            const page = await doc.getPage(n), v1 = page.getViewport({ scale: 1 });
            const vp = page.getViewport({ scale: 260 / Math.max(v1.width, v1.height) });
            const c = Object.assign(document.createElement("canvas"), { width: vp.width, height: vp.height });
            const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
            await page.render({ canvasContext: x, viewport: vp }).promise;
            pages.push({ doc: d, index: n - 1, rot: 0, url: c.toDataURL("image/jpeg", 0.7), pick: false });
          }
        } catch { $("#g-note").textContent = `${esc(f.name)} nu se poate deschide (stricat sau cu parolă).`; }
      }
      draw();
    });
    $("#g-list").addEventListener("click", e => {
      const b = e.target.closest("[data-a]");
      if (!b) return;
      const i = +b.dataset.i, a = b.dataset.a, j = a === "left" ? i - 1 : i + 1;
      if (a === "pick") pages[i].pick = b.checked;
      else if (a === "del") pages.splice(i, 1);
      else if (a === "rot") pages[i].rot = (pages[i].rot + 90) % 360;
      else if (j >= 0 && j < pages.length) [pages[i], pages[j]] = [pages[j], pages[i]];
      draw();
    });

    async function build(list) {
      const { PDFDocument, degrees } = await pdflib();
      const out = await PDFDocument.create();
      for (const p of list) {
        const d = docs[p.doc];
        d.pdf ??= await PDFDocument.load(d.bytes, { ignoreEncryption: true });
        const [pg] = await out.copyPages(d.pdf, [p.index]);
        if (p.rot) pg.setRotation(degrees((pg.getRotation().angle + p.rot) % 360));
        out.addPage(pg);
      }
      return out.save();
    }
    const base = () => docs.length === 1 ? docs[0].name : "pagini.pdf";
    const busy = t => { $("#g-note").textContent = t; };

    $("#g-all").addEventListener("click", async () => {
      busy("Fac PDF-ul…");
      download(await build(pages), docs.length > 1 ? "unite.pdf" : renamed(base(), "-nou", ".pdf"));
      busy(`Gata: un PDF cu ${pages.length} ${pages.length === 1 ? "pagină" : "pagini"}.`);
    });
    $("#g-sel").addEventListener("click", async () => {
      const list = pages.filter(p => p.pick);
      busy("Fac PDF-ul…");
      download(await build(list), renamed(base(), "-extras", ".pdf"));
      busy(`Gata: ${list.length} ${list.length === 1 ? "pagină" : "pagini"}.`);
    });
    $("#g-each").addEventListener("click", async () => {
      const files = [];
      for (const [i, p] of pages.entries()) { busy(`Pagina ${i + 1} din ${pages.length}…`); files.push({ name: renamed(base(), `-p${i + 1}`, ".pdf"), blob: new Blob([await build([p])]) }); }
      download(await zip(files), renamed(base(), "-pagini", ".zip"));
      busy(`Gata: ${files.length} PDF-uri în .zip.`);
    });
    $("#g-cut").addEventListener("click", async () => {
      const parts = [];
      for (const r of $("#g-ranges").value.split(/[,;\s]+/).filter(Boolean)) {
        const m = r.match(/^(\d+)(?:-(\d+))?$/);
        const a = m && +m[1], b = m && +(m[2] || m[1]);
        if (!m || a < 1 || b > pages.length || a > b) { busy(`„${r}” nu e bun: scrie numere de la 1 la ${pages.length}, ca 1-3, 4-10.`); return; }
        parts.push([a, b]);
      }
      if (!parts.length) { busy("Scrie bucățile, ca 1-3, 4-10."); return; }
      const files = [];
      for (const [a, b] of parts) files.push({ name: renamed(base(), a === b ? `-p${a}` : `-p${a}-${b}`, ".pdf"), blob: new Blob([await build(pages.slice(a - 1, b))]) });
      if (files.length === 1) download(files[0].blob, files[0].name);
      else download(await zip(files), renamed(base(), "-bucati", ".zip"));
      busy(`Gata: ${files.length} ${files.length === 1 ? "bucată" : "bucăți"}.`);
    });
  },
};
