// Media: trei file. Fiecare are adresa ei (#/media, #/tv, #/radio), ca linkurile
// vechi și butonul Înapoi să meargă.
import { registerSection } from "../app.js";
import { renderDiseara } from "./diseara.js";
import { renderTv } from "./tv.js";
import { renderRadio } from "./radio.js";

const TABS = [["media", "Diseară", renderDiseara], ["tv", "TV", renderTv], ["radio", "Radio", renderRadio]];

registerSection("media", "Media", "📺", async el => {
  const id = location.hash.replace(/^#\//, "").split("?")[0];
  const tab = TABS.find(t => t[0] === id) ?? TABS[0];
  el.innerHTML = `<h1>Media</h1><nav class="tabs" aria-label="Media">${TABS.map(t =>
    `<a href="#/${t[0]}" ${t === tab ? `class="on" aria-current="page"` : ""}>${t[1]}</a>`).join("")}</nav><div></div>`;
  await tab[2](el.lastElementChild);
});
