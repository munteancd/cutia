// Căutarea din bandă: potriviri din Cutia cât scrii; Enter caută pe net.
export const fold = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// „y ceva" = YouTube, „k ceva" = Karakeep, altfel Google
const NET = {
  y: q => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
  k: q => `http://192.168.0.106:3010/dashboard/search?q=${encodeURIComponent(q)}`,
};
export function target(text) {
  const v = text.trim(), m = v.match(/^([yk]) (.+)/);
  return m ? NET[m[1]](m[2]) : `https://www.google.com/search?q=${encodeURIComponent(v)}`;
}

// items: {name, kind, href, more?}; întâi numele care încep așa, apoi cuvintele, apoi restul
export function matches(items, text, max = 7) {
  const q = fold(text.trim());
  if (!q) return [];
  const rank = i => {
    const n = fold(i.name);
    return n.startsWith(q) ? 0 : n.includes(` ${q}`) ? 1 : n.includes(q) ? 2 : q.length > 2 && fold(i.more ?? "").includes(q) ? 3 : 9;
  };
  return items.map((i, k) => [rank(i), k, i]).filter(r => r[0] < 9).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, max).map(r => r[2]);
}
