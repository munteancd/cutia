// Scoate parola dintr-un PDF (extrase, facturi), știind parola, sau doar restricțiile de print/copiere.
// Singura unealtă PDF care merge prin server2 (pikepdf); fișierul nu se păstrează acolo.
import { download, renamed } from "./lib.js";

export default {
  id: "deblocare",
  name: "Scoate parola din PDF",
  icon: "🔓",
  description: "Extrase și facturi cu parolă → PDF normal (știind parola)",
  mount(el) {
    el.innerHTML = `<div class="tool-form">
      <label class="player-btn">Alege PDF-ul<input id="d-in" type="file" accept="application/pdf" hidden></label>
      <input id="d-pw" class="search inline" type="password" placeholder="Parola (goală dacă doar nu te lasă să-l printezi)" autocomplete="off">
      <button id="d-go" type="button" class="player-btn" hidden>Scoate parola</button>
      <div id="d-note" class="sub">Trebuie să știi parola (de obicei CNP-ul sau o parte din el, la bănci). Merge și pe PDF-urile care se deschid, dar nu te lasă să printezi sau să copiezi.</div>
    </div>`;
    const $ = s => el.querySelector(s);
    let file = null;

    async function go() {
      if (!file) return;
      $("#d-note").textContent = "Scot parola…";
      try {
        const r = await fetch("/api/pdf/unlock", {
          method: "POST", body: file,
          headers: { "Content-Type": "application/pdf", "X-Pdf-Password": encodeURIComponent($("#d-pw").value) },
        });
        if (!r.ok) {
          const msg = (await r.json().catch(() => ({}))).detail || `eroare ${r.status}`;
          $("#d-note").textContent = r.status === 401 ? `${msg[0].toUpperCase()}${msg.slice(1)}. Scrie-o și apasă din nou.` : `Nu merge: ${msg}.`;
          if (r.status === 401) $("#d-pw").focus();
          return;
        }
        const was = r.headers.get("X-Was-Encrypted") === "1";
        download(await r.blob(), renamed(file.name, "-fara-parola", ".pdf"));
        $("#d-note").textContent = was ? "Gata, PDF-ul fără parolă s-a descărcat. Acum îl poți uni, semna sau micșora în celelalte unelte."
          : "PDF-ul nu avea parolă; l-am descărcat la fel.";
      } catch { $("#d-note").textContent = "Serverul nu răspunde (Cutia merge doar acasă sau prin VPN)."; }
    }
    $("#d-in").addEventListener("change", e => {
      file = e.target.files[0] || null; e.target.value = "";
      $("#d-go").hidden = !file;
      if (file) { $("#d-note").textContent = `${file.name}. Scrie parola (sau las-o goală) și apasă „Scoate parola”.`; go(); } // fără parolă poate merge direct
    });
    $("#d-go").addEventListener("click", go);
    $("#d-pw").addEventListener("keydown", e => { if (e.key === "Enter") go(); });
  },
};
