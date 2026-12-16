# Media: Diseară, TV, Radio (aprobat de Cristi, 16 dec 2026)

**De ce:** Sport arată scorurile și TV arată canalele, dar nicăieri nu se vede ce e diseară și pe ce canal.

**Ce se face**
- Radio și TV devin o categorie, Media, cu trei file: Diseară, TV, Radio. Adresele vechi `#/tv` și `#/radio` merg mai departe, ca file.
- Diseară: ce e acum și ce urmează până la 01:00, întâi sportul, apoi filmele și emisiunile.
- Știrile sportive, rezumatele și magazinele stau sub „Arată tot”. Tot acolo stă ce se termină până la 19:00, dacă nu e chiar acum sau LIVE.
- LIVE apare doar unde scrie în program (Prima Sport nu scrie).
- Canalele stau în `config/epg.yaml`.

**Ce nu face:** nu pornește meciul, nu apare pe Acasă.

**Cum se iau datele:** `https://iptv-epg.org/files/epg-ro.xml` (~20 MB, ore UTC), citit pe server la 6 ore.
Păstrăm doar canalele din listă. Dacă sursa cade, rămâne ultimul program bun, marcat ca vechi.

**Variante:** citit direct de pagină (respins: 20 MB pe tabletă) sau pe server (ales).

**Pași:** 1. `sources/epg.py` + teste; 2. `/api/diseara`; 3. `media.js`, iar `tv.js` și `radio.js` devin file; 4. probă în browser, pe lat și pe îngust.
