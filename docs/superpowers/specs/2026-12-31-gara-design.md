# Cutia în stil „Gara”: design (31 dec 2026)

Stare: așteaptă aprobarea lui Cristi. Schița aleasă: `.superpowers/brainstorm/14412-1798737175/content/directii-v3.html`, butonul 2.

## De ce

Cutia i se pare „din topor”. E un tab deschis permanent, pe la care trece de câteva ori pe zi: se uită la prima pagină, apoi merge des la notițe, marcaje, jocuri și Manyfold („important”). Calendarul și uneltele le folosește rar, dar le vrea acolo. Instrumente și karaoke, pe perioade.

A ales „Gara” dintre trei schițe: ca un panou de plecări, cu bandă galbenă, ceas cu plăcuțe și rânduri clare.

## Ce trebuie să iasă

- Prima pagină se citește dintr-o privire: ce cere atenție e sus și galben, ce e în regulă e jos și liniștit.
- De oriunde ajungi cu un clic la Notițe, Marcaje, Jocuri și Modele 3D, cu două la orice altceva (pe telefon, Modele 3D cere două, fiindcă bara de jos are loc de cinci).
- Toate paginile arată ca făcute împreună.

**Nu intră aici:** funcții noi (în afară de cele de mai jos), schimbarea uneltelor, a surselor de date sau a felului în care merg instrumentele și karaoke.

**Ar fi un eșec dacă:** dispare ceva ce există azi; se citește mai greu decât acum; mișcarea sau galbenul obosesc după o lună.

## Abordări

- **A. Doar haina** (culori și fonturi): cea mai rapidă, dar rămân aceleași cutii.
- **B. Pe etape:** se corectează din mers, dar cere verificări repetate de la Cristi.
- **C. Totul deodată: aleasă de Cristi**, fiindcă e Revelionul și nu vrea să tot verifice. Riscul (o greșeală repetată peste tot) se ține în frâu prin stil comun într-un singur loc, poze cu fiecare pagină și întoarcere rapidă la versiunea veche.

## Banda de sus (pe toate paginile)

```
[19:42]  Acasă  1 Notițe  2 Marcaje  3 Jocuri  4 Modele 3D  Toate     [Unde mergi?]
```

- Înlocuiește meniul din stânga. Pe Acasă e înaltă, cu ceasul mare, data și vremea; în rest e subțire.
- „4 Modele 3D” deschide Manyfold în tab nou.
- „Toate” e un panou care coboară din bandă: Calendar, Unelte, Instrumente, Karaoke, 3D Print, Media, Sport, Studio JcJ, Ieșim afară?, Colete. Se închide cu Esc sau cu clic în afară.
- **Pe telefon:** sus rămân ceasul și căutarea; jos, o bară cu Acasă, Notițe, Marcaje, Jocuri, Toate. Modele 3D e primul în Toate și are rândul lui pe Acasă.
- Playerul de radio rămâne jos și cântă când schimbi pagina, ca acum.

**Căutarea** e pe toate paginile. Cât scrii, apar potriviri din Cutia (pagini, unelte, jocuri), fără să conteze diacriticele. Enter caută pe Google, ca acum; `y ` = YouTube, `k ` = Karakeep. La o potrivire ajungi cu săgeata sau cu clic.

## Acasă

**Stânga, „Azi”.** Rânduri: etichetă, text mare, detaliu, stare. Fiecare lucru de azi are un loc:

| Rând | Conținut | Când urcă sus, cu galben |
|---|---|---|
| Calendar | azi și mâine | are ceva azi |
| Colete | loc, PIN, termen | gata de ridicat sau vine azi |
| Imprimanta | stare, procent, timp rămas, poza din cameră cât printează, avertizări de role | printează, e pe pauză sau rola nu ajunge |
| Vremea | în bandă; rând propriu doar la avertizare | avertizare |
| Studio JcJ | abonați la ambele canale | comentarii fără răspuns |
| Server | disc, backup, net | orice problemă |
| Otto, Pi-hole | merge / nu merge | nu merge |
| Poșta | necitite | niciodată (43 e normal la el) |
| Telefon | baterie | sub 15% și nu se încarcă |
| Modal | credit rămas | sub 0 $ |

Când tot ce ține de sisteme e bine, Server, Otto și Pi-hole se strâng într-un singur rând, „Totul merge”, care se deschide la clic. Datele vechi poartă eticheta „veche”, ca acum. O sursă care nu răspunde arată „nu răspunde”.

**Dreapta, „Plecări”.** Liniile 1–4, mari. La Notițe apare titlul ultimei notițe. La Modele 3D, pozele ultimelor patru modele, fiecare duce la modelul ei. Dedesubt, restul paginilor ca text.

**Jos:** notiță rapidă (se salvează cu buton sau Ctrl+Enter și apare în Notițe), scurtăturile din `shortcuts.yaml`, „Spune ceva pe boxă”.

## Înfățișarea

- **Culori de zi:** fundal `#f6f7f8`, cerneală `#101c3a`, galben `#ffcb05`, linii discrete `#c9cedb`, text secundar `#4b5672`. Verde și roșu doar pentru bine și rău, mereu însoțite de text.
- **Mersul de noapte:** fundal `#0c1428`, suprafețe `#16213d`, text `#eef1f7`; banda devine bleumarin, iar galbenul rămâne pe plăcuțe, linia activă și atenționări. Pornește singur între 19:00 și 7:00. În „Toate” e un comutator Automat / Zi / Noapte, ținut minte pe fiecare aparat.
- **Fonturi:** Barlow Condensed pentru titluri și cifre, Barlow pentru text. Fișierele stau în Cutia, nu se iau de pe net.
- **Forme:** linii în loc de cutii; colțuri de cel mult 5 px. Fără emoji în meniu și titluri; rămân la jocuri și unelte, unde ajută la recunoaștere.
- **Mișcare:** se întorc doar plăcuțele ceasului și ale rândului care tocmai s-a schimbat, sub o jumătate de secundă. Cine are mișcarea redusă din sistem nu vede nimic mișcându-se.

## Celelalte pagini

Titlu mare, linii în loc de cutii, aceleași butoane, file și câmpuri peste tot.

| Pagini | Ce se schimbă |
|---|---|
| Notițe, Marcaje, Calendar | listă pe rânduri; „Bookmarks” devine „Marcaje” |
| Jocuri, Unelte, 3D Print | tabel de destinații pe două-trei coloane; uneltele pe grupe: PDF, Poze, Sunet și video, Calcule, Diverse |
| Media, Sport, Studio JcJ, Colete, Ieșim afară?, Rolele mele | rânduri de orar, cu ora la stânga și starea la dreapta |
| Uneltele deschise | doar stilul comun; felul în care merg nu se atinge |
| Instrumente, Karaoke | bara și butoanele în stil nou; scena și desenele rămân întunecate, cum sunt |

Toate adresele (`#/tv`, `#/unelte?u=...`) rămân valabile.

## Tehnic

- Tot HTML/CSS/JS simplu, fără framework. Culorile rămân variabile în `style.css`, deci noaptea e un singur bloc.
- Sursă nouă `sources/manyfold.py`: citește `~/manyfold/config/manyfold.sqlite3` **doar în citire** (ultimele patru modele) și `00 poza.png` din folderul lor, micșorată; `GET /api/modele` și `GET /api/modele/{id}/poza`. Id-ul se caută în baza de date, nu devine cale de fișier. Fără Manyfold, rândul rămâne simplu link. Calea vine din `.env` (`MANYFOLD_DIR`).
- `/api/home` rămâne la fel.
- Lucrul se face pe o ramură separată. Versiunea veche primește eticheta `inainte-de-gara`.

## Verificare și publicare

1. Testele existente trec, plus teste pentru `manyfold.py` și pentru ordinea rândurilor de pe Acasă.
2. Fiecare pagină e văzută pe laptop (1440 px) și telefon (375 px), zi și noapte: fără text tăiat, fără derulare laterală, contrast minim 4,5:1.
3. Se compară cu lista de azi: nicio funcție pierdută. Nu se trimit comentarii, mesaje pe boxă sau alte lucruri reale în timpul probelor.
4. Dacă toate trec, se publică pe server2. Întoarcerea la versiunea veche ține o comandă și sub un minut.

## Hotărâte de mine, de corectat dacă nu-i plac

- Orele mersului de noapte, 19:00–7:00.
- Poșta nu devine niciodată galbenă.
- „Totul merge” strânge sistemele într-un rând.
- Enter caută mereu pe Google, chiar dacă există o potrivire în Cutia.
- Grupele de unelte.

La latitudinea constructorului: spațieri, mărimi de text, împărțirea fișierelor CSS/JS.
