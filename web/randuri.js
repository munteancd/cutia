// Ce scrie pe rândurile din „Azi”: din răspunsul /api/home, fără DOM (testat în backend/tests/gara.mjs).
// Rând: {id, label, title, sub, state, alert, href?, pin?, stale?, cam?, more?}. Cele cu alert urcă primele.
const RO = { timeZone: "Europe/Bucharest" };
const day = d => new Date(d).toLocaleDateString("ro-RO", { ...RO, weekday: "long", day: "numeric", month: "short" });
const fmt = n => Number(n).toLocaleString("ro-RO");
const left = m => m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`;

export function until(iso) {
  if (!iso) return "";
  const d = day(iso), name = d === day(Date.now()) ? "azi" : d === day(Date.now() + 864e5) ? "mâine" : d;
  return `până ${name}, la ${new Date(iso).toLocaleTimeString("ro-RO", { ...RO, hour: "2-digit", minute: "2-digit" })}`;
}

// o sursă: lipsă sau căzută → rând „nu răspunde”
const source = (env, id, label, make, down = false) => {
  if (!env) return [];
  if (!env.ok || !env.value) return [{ id, label, title: "Nu răspunde", state: "", alert: down }];
  return [].concat(make(env.value)).map(r => ({ id, label, ...(env.stale ? { stale: true } : {}), ...r }));
};

function parcels(c) {
  const { ready = [], way = [] } = c ?? {}, today = way.filter(p => p.today), later = way.filter(p => !p.today);
  return [
    ...ready.map(p => ({ id: `colet-${p.id}`, label: "Colet", title: p.place ?? p.title, sub: until(p.until), state: "gata de ridicat", pin: p.pin, alert: true })),
    ...today.map(p => ({ id: `colet-${p.id}`, label: "Colet", title: p.title, sub: "", state: p.when ? `azi, ${p.when}` : "vine azi", pin: p.pin, alert: true })),
    ...(later.length ? [{ id: "colete", label: "Colete", title: later.length === 1 ? later[0].title : `${later.length} pe drum`, state: later.length === 1 ? later[0].when || "pe drum" : "" }] : []),
  ].map(r => ({ ...r, href: "#/colete" }));
}

const agenda = c => {
  const list = [
    ...c.today.map(e => ({ id: `cal-${e.id}`, label: e.time || "Azi", title: e.title, sub: e.place, state: "azi", alert: true })),
    ...c.tomorrow.map(e => ({ id: `cal-${e.id}`, label: "Mâine", title: e.title, sub: e.place, state: e.time || "" })),
  ];
  return (list.length ? list : [{ title: "Nimic azi și mâine" }]).map(r => ({ ...r, href: "#/calendar" }));
};

const printer = notices => p => {
  const busy = p.state === "printing" || p.state === "paused";
  const extra = notices.map((n, i) => ({ id: `rola-${i}`, label: "Role", title: n, alert: true, href: "#/role" }));
  return [busy
    ? { title: `${p.progress}%`, sub: p.state === "paused" ? "pe pauză" : p.remaining_min != null ? `mai are ${left(p.remaining_min)}` : "", state: p.state === "paused" ? "pe pauză" : "printează", alert: true, cam: true, href: "#/role" }
    : { title: p.state === "off" ? "Oprită" : "Liberă", href: "#/role" }, ...extra];
};

// Server, Otto, Pi-hole: ce merge se strânge într-un rând, ce nu merge are rândul lui
function systems(d) {
  const good = [], bad = [];
  const put = (env, id, label, check) => {
    if (!env) return;
    if (!env.ok || !env.value) return bad.push({ id, label, title: "Nu răspunde", alert: true });
    const { fine, wrong } = check(env.value), stale = env.stale ? { stale: true } : {};
    if (wrong.length) bad.push({ id, label, title: wrong.join(", "), sub: fine.join(", "), alert: true, ...stale });
    else good.push(`${label}: ${fine.join(", ")}${env.stale ? " (veche)" : ""}`);
  };
  put(d.server, "server", "Server", s => {
    const fine = [], wrong = [], say = (ok, t) => (ok ? fine : wrong).push(t), failed = s.backups.filter(b => !b.ok);
    say(s.disk.used_pct <= 90, `disc ${s.disk.used_pct}%, ${s.disk.free_gb} GB liberi`);
    say(!failed.length, failed.length ? `backup ${failed.map(b => b.name).join(", ")} a dat greș` : "backup făcut");
    if (s.net) say(s.net.up && !s.net.drops_today, !s.net.up ? "net căzut" : s.net.drops_today ? `${s.net.drops_today} ${s.net.drops_today === 1 ? "cădere" : "căderi"} de net azi` : "net fără căderi azi");
    return { fine, wrong };
  });
  put(d.otto, "otto", "Otto", o => o.up ? { fine: ["merge"], wrong: [] } : { fine: [], wrong: [o.detail || "nu merge"] });
  put(d.pihole, "pihole", "Pi-hole", p => p.up === false ? { fine: [], wrong: ["nu merge"] } : { fine: [`${p.blocked_pct}% blocat`], wrong: [] });
  return [...bad, ...(good.length ? [{ id: "sisteme", label: "Sisteme", title: bad.length ? "Restul merge" : "Totul merge", more: good }] : [])];
}

export function rows(d) {
  const waiting = d.jcj_waiting ?? 0;
  const list = [
    ...source(d.calendar, "calendar", "Calendar", agenda),
    ...parcels(d.colete),
    ...source(d.printer, "imprimanta", "Imprimanta", printer(d.role ?? [])),
    ...(d.outside ?? []).map((n, i) => ({ id: `vreme-${i}`, label: "Vremea", title: n, alert: true, href: "#/afara" })),
    ...systems(d),
    ...source(d.gmail, "posta", "Poșta", g => ({ title: `${fmt(g.unread)} necitite`, href: "https://mail.google.com/" })),
    ...source(d.youtube, "youtube", "YouTube", y => ({
      title: y.channels.map(c => `${fmt(c.subs)} ${c.name}`).join(", "), href: "#/studio", alert: waiting > 0,
      state: !waiting ? "" : waiting === 1 ? "1 comentariu așteaptă" : `${waiting} comentarii așteaptă` })),
    ...source(d.phone, "telefon", "Telefon", p => ({ title: `${p.battery}%`, state: p.charging ? "se încarcă" : "", alert: p.battery < 15 && !p.charging })),
    ...source(d.modal, "modal", "Modal", m => {
      const n = Math.abs(m.left).toFixed(2).replace(".", ",");
      return { title: m.left < 0 ? `${n} $ peste credit` : `${n} $ rămași`, sub: `din ${m.credit} $ pe lună`, alert: m.left < 0 };
    }),
  ].map(r => ({ sub: "", state: "", ...r, alert: !!r.alert }));
  return [...list.filter(r => r.alert), ...list.filter(r => !r.alert)];
}
