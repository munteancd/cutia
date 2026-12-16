# Rolele mele — design (16 dec 2026, aprobat de Cristi)

**De ce:** să știe cât filament are, fără să țină socoteala.

**Ce face** (filă în 3D Print, `#/role`)
- Cele 4 role din imprimantă cu gramele rămase, rolele de pe raft, ultimele printuri.
- La fiecare 15 secunde citește starea imprimantei; la sfârșitul printului scade gramele din rola folosită.
- „Corectează” (cântar, minus mosorul gol) și „Am pus altă rolă” (nouă sau de pe raft; cea veche poate merge pe raft).
- Pe Acasă, în căsuța imprimantei, doar când e cazul: rolă sub 100 g, sau print care cere mai mult decât e pe rolă.

**Abordări**
- *Scădere automată din gramele fișierului — aleasă:* imprimanta dă `total_filament_used` pe fișier și rola activă.
- *Scris de mână după fiecare print:* s-ar uita.
- *Cântar sub role:* exact, dar cere electronică.

**Limite**
- Print în mai multe culori: se știe doar totalul, împărțit după timpul tras din fiecare rolă.
- Print oprit: proporțional cu progresul.
- Altă culoare în același loc = rolă schimbată; gramele vechi nu se mai folosesc până nu le scrie iar.
- Aceeași culoare pusă fără să apese „Am pus altă rolă” nu se poate observa.
- Doar citire de la imprimantă. Datele stau în `data/role.json`.

**Pe server, în `.env`:** `OTTO_PYTHON`, `OTTO_WORKSPACE`.
