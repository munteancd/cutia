// Studio JcJ: ultimul episod, comentariile fără răspuns și toate episoadele.
import { api, esc, isShown, registerSection } from "../app.js";

const fmt = n => Number(n).toLocaleString("ro-RO");
// 1 aprecieri → „1 apreciere”, 23 → „23 de aprecieri”
const count = (n, one, many) => n === 1 ? `1 ${one}` : `${fmt(n)} ${n % 100 >= 1 && n % 100 <= 19 || n === 0 ? "" : "de "}${many}`;
const yt = id => `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;

function age(iso) {
  const h = Math.floor((Date.now() - new Date(iso)) / 36e5);
  return h < 1 ? "de câteva minute" : h < 48 ? `de ${count(h, "oră", "ore")}` : `de ${count(Math.floor(h / 24), "zi", "zile")}`;
}
const then = p => p ? `${p.rough ? "≈" : ""}${fmt(p.views)}` : `<span class="sub">–</span>`;

function latest(v) {
  const e = v.episodes[0];
  if (!e) return "";
  return `<section class="jcj-last"><h2>Ultimul episod</h2>
    <p class="verdict"><a href="${yt(e.id)}" target="_blank" rel="noopener">${esc(e.title)}</a></p>
    <p>${count(e.views, "vizionare", "vizionări")} · ${count(e.likes, "apreciere", "aprecieri")} · ${count(e.comments, "comentariu", "comentarii")}</p>
    <p class="sub">Publicat ${age(e.published)}.${v.same_age.length ? ` La aceeași vârstă: ${v.same_age.map(x => `${esc(x.title)} ${then(x)}`).join(", ")}.` : ""}</p></section>`;
}

function table(v) {
  const top = Math.max(1, ...v.episodes.map(e => e.views));
  return `<h2>Episoade</h2><table class="jcj-eps"><thead><tr><th></th><th>2 zile</th><th>7 zile</th><th>acum</th></tr></thead><tbody>${
    v.episodes.map(e => `<tr><td><a href="${yt(e.id)}" target="_blank" rel="noopener">${esc(e.title)}</a><i style="width:${e.views / top * 100}%"></i></td>
      <td>${then(e.d2)}</td><td>${then(e.d7)}</td><td><b>${fmt(e.views)}</b></td></tr>`).join("")}</tbody></table>
    <p class="sub">Vizionări la 2 și la 7 zile de la publicare. „–” = nu era notat atunci.</p>
    <details class="anm"><summary>Shorturi: ${v.shorts.length}</summary><table class="jcj-eps"><tbody>${
      v.shorts.map(e => `<tr><td><a href="${yt(e.id)}" target="_blank" rel="noopener">${esc(e.title)}</a></td><td><b>${fmt(e.views)}</b></td></tr>`).join("")}</tbody></table></details>`;
}

function card(c, canReply) {
  const box = document.createElement("article");
  box.className = "jcj-com";
  const opts = [...(c.options ?? []), null];
  box.innerHTML = `<div class="head"><span class="sub"><b>${esc(c.author)}</b> la ${esc(c.video_title)}</span>
      <a class="sub" href="${yt(c.video_id)}&lc=${encodeURIComponent(c.id)}" target="_blank" rel="noopener">pe YouTube</a></div>
    ${c.parent_text ? `<p class="sub">răspuns la: ${esc(c.parent_text.slice(0, 120))}</p>` : ""}
    <p class="said">${esc(c.text)}</p>
    ${canReply ? `${opts.map((o, i) => `<label><input type="radio" name="j${c.code}" value="${i}"><span>${o === null ? "scriu eu" : esc(o)}</span></label>`).join("")}
    <textarea hidden maxlength="2000" aria-label="Răspunsul care se postează"></textarea>
    <div class="row-btns"><button type="button" class="player-btn" disabled>Postează</button><button type="button" class="quiet">Sari peste</button><span class="sub" role="status"></span></div>` : ""}`;
  if (!canReply) return box;
  const area = box.querySelector("textarea"), [post, skip] = box.querySelectorAll("button"), note = box.querySelector("[role=status]");
  const ready = () => { post.disabled = !area.value.trim(); };
  box.querySelectorAll("input").forEach(r => r.addEventListener("change", () => {
    area.hidden = false;
    area.value = opts[r.value] ?? "";
    ready();
    if (opts[r.value] === null) area.focus();
  }));
  area.addEventListener("input", ready);
  async function send(text) {
    post.disabled = skip.disabled = area.disabled = true;
    note.textContent = text === null ? "Îl sar…" : "Se postează…";
    let done = false, msg;
    try {
      const r = await fetch(`/api/studio/raspuns/${c.code}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Cutia": "1" }, body: JSON.stringify({ text }) });
      const d = await r.json();
      done = r.ok && d.ok;
      msg = r.ok ? d.message : d.detail;
    } catch { msg = "Serverul n-a răspuns. Verifică pe YouTube înainte să încerci iar."; }
    if (done) {
      box.innerHTML = `<p class="sub">${text === null ? `Sărit: ${esc(c.author)}` : `Postat la ${esc(c.author)}: ${esc(text)}`}</p>`;
      title(-1);
      return;
    }
    note.textContent = typeof msg === "string" ? msg : "Nu s-a putut.";
    skip.disabled = area.disabled = false;
    ready();
  }
  post.addEventListener("click", () => send(area.value.trim()));
  skip.addEventListener("click", () => send(null));
  return box;
}

let left = 0;
function title(change) {
  left += change;
  const h = document.getElementById("jcj-left");
  if (h) h.textContent = left ? `Așteaptă răspuns (${left})` : "Niciun comentariu nu așteaptă răspuns";
}

registerSection("studio", "Studio JcJ", "🎬", async el => {
  el.innerHTML = `<h1>Studio JcJ</h1><p class="sub">Se încarcă…</p>`;
  const d = await api("/api/studio").catch(() => null);
  if (!isShown("studio")) return;
  if (!d) { el.innerHTML = `<h1>Studio JcJ</h1><p class="sub">Serverul nu răspunde acum.</p>`; return; }
  const v = d.stats.ok ? d.stats.value : null;
  el.innerHTML = `<h1>Studio JcJ${v ? ` <span class="sub">· ${count(v.subs, "abonat", "abonați")}</span>` : ""}</h1>
    ${v && d.stats.stale ? `<p class="warn-text">Cifre vechi: YouTube nu răspunde acum.</p>` : ""}
    ${v ? latest(v) : `<p class="sub">YouTube nu răspunde acum, deci lipsesc cifrele.</p>`}
    <div class="jcj"><section><h2 id="jcj-left"></h2><div id="jcj-list"></div></section><section>${v ? table(v) : ""}</section></div>`;
  if (!d.waiting) { el.querySelector("#jcj-left").textContent = "Comentarii"; el.querySelector("#jcj-list").innerHTML = `<p class="sub">Nu pot citi lista lui Otto acum.</p>`; return; }
  left = 0;
  title(d.waiting.length);
  el.querySelector("#jcj-list").append(...d.waiting.map(c => card(c, d.can_reply)));
});
