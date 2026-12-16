# Studio JcJ — design (16 dec 2026, aprobat de Cristi)

**De ce:** cifrele canalului și comentariile fără răspuns într-un loc, fără coduri scrise pe WhatsApp.

**Ce face**
- Ultimul episod: vizionări, aprecieri, comentarii, comparat cu episoadele vechi la aceeași vârstă.
- Comentariile `awaiting` din `pending.json`-ul lui Otto, cu cele 3 variante; alegi, modifici, „Postează”, sau „Sari peste”.
- Toate episoadele, cu vizionările la 2 și la 7 zile. Shorturile, într-o listă care se desface.
- Pe Acasă, în căsuța YouTube: „N comentarii JcJ așteaptă”, doar când e cazul.

**Abordări**
- *Postare prin unealta lui Otto (`judete_reply`) — aleasă:* păstrează lacătul, limita pe zi, paza contra dublurilor și nota către Marty.
- *Postare directă din Cutia:* ar dubla pazele și s-ar călca pe picioare cu WhatsApp-ul.
- *Doar citire:* mai simplu, dar rămâneau codurile.

**Limite**
- Timpul de vizionare și CTR-ul lipsesc: cheia are doar `youtube.force-ssl`, nu și Analytics.
- Vizionările se notează la oră (15 zile), apoi zilnic, în `data/jcj.json`. „≈” = calculat între două notări aflate la peste 3 ore.
- Cutia n-are parolă în casă; postarea cere antetul `X-Cutia`, ca o pagină străină să nu poată posta.

**Pe server, în `.env`:** `JCJ_REPLY_DIR`, `JCJ_REPLY_PYTHON`, `JCJ_REPLY_WHO`. Fără ele pagina doar arată comentariile.
