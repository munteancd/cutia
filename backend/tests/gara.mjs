// Rulat de test_gara.py: tema, căutarea și rândurile de pe Acasă.
import assert from "node:assert/strict";
const at = f => new URL(`../../web/${f}.js`, import.meta.url);
const { isNight } = await import(at("tema")), { matches, target } = await import(at("cauta")), { rows } = await import(at("randuri"));
import { readdirSync, readFileSync } from "node:fs";
const { GROUPS } = await import(at("tools/grupe"));
// uneltele ating DOM-ul la încărcare, deci id-urile se citesc din fișiere
const dir = new URL("../../web/tools/", import.meta.url);
const ids = readdirSync(dir).flatMap(f => [...readFileSync(new URL(f, dir), "utf8").matchAll(/\bid: "([a-z]+)"/g)].map(m => m[1]));

for (const [m, h, want] of [["auto", 19, true], ["auto", 6, true], ["auto", 7, false], ["auto", 18, false], ["zi", 23, false], ["noapte", 12, true]])
  assert.equal(isNight(m, h), want, `${m} ${h}`);

const items = [{ name: "Curăță pozele", more: "micșorează" }, { name: "Notițe" }, { name: "Micșorează un PDF" }, { name: "Un clip micșorat" }];
assert.deepEqual(matches(items, "micsor").map(i => i.name), ["Micșorează un PDF", "Un clip micșorat", "Curăță pozele"]);
assert.deepEqual(matches(items, "  "), []);
assert.deepEqual(matches(items, "<b>"), []);
assert.match(target("y abc d"), /youtube.*abc%20d/);
assert.match(target("k abc"), /3010.*q=abc$/);
assert.match(target("yala"), /google.*q=yala$/);

const ok = value => ({ ok: true, value, stale: false });
const good = () => ({
  calendar: ok({ today: [], tomorrow: [] }), printer: ok({ state: "off", progress: null }), gmail: ok({ unread: 43 }), otto: ok({ up: true, detail: "merge" }),
  pihole: ok({ up: true, blocked_pct: 3 }), phone: ok({ battery: 95, charging: false }), youtube: ok({ channels: [{ name: "JcJ", subs: 262 }] }),
  modal: ok({ left: 5, credit: 30 }), server: ok({ disk: { used_pct: 49, free_gb: 112 }, backups: [{ name: "local", ok: true }], net: { up: true, drops_today: 0 } }),
  colete: { ready: [], way: [] }, outside: [], role: [], jcj_waiting: 0,
});
const calm = rows(good());
assert.equal(calm.filter(r => r.alert).length, 0, "nimic de semnalat");
assert.equal(calm.filter(r => r.id === "sisteme").length, 1);
assert.equal(calm.find(r => r.id === "sisteme").more.length, 3);
assert.ok(!calm.some(r => ["server", "otto", "pihole"].includes(r.id)));

const first = (change, id, text) => {
  const d = good(); change(d);
  const r = rows(d)[0];
  assert.ok(r.alert && r.id.startsWith(id), `${id}: primul e ${r.id}`);
  if (text) assert.match(`${r.title} ${r.sub} ${r.state}`, text);
};
first(d => { d.calendar.value.today = [{ id: "a", title: "Dentist", time: "15:00", place: "" }]; }, "cal-a", /Dentist/);
first(d => { d.colete.ready = [{ id: "1", title: "Cablu", place: "easybox Moșnița", pin: "123" }]; }, "colet-1", /easybox/);
first(d => { d.colete.way = [{ id: "2", title: "Cablu", today: true, when: "10–12" }]; }, "colet-2", /azi, 10–12/);
first(d => { d.printer = ok({ state: "printing", progress: 40, remaining_min: 95 }); }, "imprimanta", /40% mai are 1h 35m/);
first(d => { d.role = ["rola 2 sub 100 g"]; }, "rola");
first(d => { d.outside = ["cod galben de vânt"]; }, "vreme");
first(d => { d.jcj_waiting = 1; }, "youtube", /1 comentariu așteaptă/);
first(d => { d.server.value.disk.used_pct = 95; }, "server", /disc 95%/);
first(d => { d.server.value.backups[0].ok = false; }, "server", /backup local a dat greș/);
first(d => { d.otto = ok({ up: false, detail: "căzut" }); }, "otto", /căzut/);
first(d => { d.pihole = { ok: false, value: null }; }, "pihole", /Nu răspunde/);
first(d => { d.phone.value.battery = 10; }, "telefon");
first(d => { d.modal.value.left = -9.13; }, "modal", /9,13 \$ peste credit/);
assert.ok(!rows({ ...good(), phone: ok({ battery: 10, charging: true }) })[0].alert);
assert.match(rows({ ...good(), gmail: { ok: false, value: null } }).find(r => r.id === "posta").title, /Nu răspunde/);
assert.ok(rows({ ...good(), gmail: { ...ok({ unread: 1 }), stale: true } }).find(r => r.id === "posta").stale);
assert.deepEqual(rows({}), []);

const grouped = GROUPS.flatMap(g => g[1]);
assert.equal(new Set(grouped).size, grouped.length, "o unealtă e în două grupe");
assert.deepEqual([...grouped].sort(), ids.sort());
