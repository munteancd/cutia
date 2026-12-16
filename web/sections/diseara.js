import { api, esc } from "../app.js";

const hm = iso => new Date(iso).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Bucharest" });

function rows(list, now) {
  return `<ul class="epg">${list.map(r => `
    <li class="${r.minor ? "minor" : ""}">
      <span class="when">${hm(r.start)}</span>
      <span class="what">${esc(r.title)}${r.live ? ` <b class="live">LIVE</b>` : ""}${
        Date.parse(r.start) <= now ? ` <span class="sub">acum, până la ${hm(r.stop)}</span>` : ""}</span>
      <span class="sub">${r.channels.map(esc).join(", ")}</span>
    </li>`).join("")}</ul>`;
}

function group(title, list, empty, now) {
  const main = list.some(r => !r.minor);
  return `<h2>${title}</h2>${main ? "" : `<p class="sub epg-empty">${empty}</p>`}${rows(list, now)}`;
}

export async function renderDiseara(el) {
  el.innerHTML = `<p class="sub">Se încarcă programul…</p>`;
  const env = await api("/api/diseara").catch(() => null);
  if (!env || !env.ok) { el.innerHTML = `<p class="sub">Programul TV nu se poate încărca acum. Încearcă peste câteva minute.</p>`; return; }
  const { sport, general } = env.value, now = Date.now();
  if (!sport.length && !general.length) { el.innerHTML = `<p class="sub">Sursa nu are încă programul de azi.</p>`; return; }
  const hidden = [...sport, ...general].filter(r => r.minor).length;
  el.innerHTML = `<div class="epg-box">
    ${env.stale ? `<p class="warn-text">Program vechi: sursa nu răspunde acum.</p>` : ""}
    ${group("Sport", sport, "Niciun meci până la 01:00.", now)}
    ${group("Filme și emisiuni", general, "Nimic până la 01:00.", now)}
    ${hidden ? `<button type="button" class="epg-all" aria-pressed="false">Arată tot</button>` : ""}</div>`;
  el.querySelector(".epg-all")?.addEventListener("click", e => {
    const all = el.firstElementChild.classList.toggle("all");
    e.target.textContent = all ? "Arată mai puțin" : "Arată tot";
    e.target.setAttribute("aria-pressed", all);
  });
}
