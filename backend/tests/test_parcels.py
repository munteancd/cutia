import itertools
import json
from datetime import datetime, timedelta
from email.message import EmailMessage

import pytest
from fastapi.testclient import TestClient

from cutia import app as appmod
from cutia import cache
from cutia.settings import Settings
from cutia.sources import parcels as P

BOX = "easybox@sameday.ro"
uids = itertools.count(1)


def at(text):
    return datetime.fromisoformat(text).replace(tzinfo=P.TZ)


def mail(sender, subject, body, when):
    m = EmailMessage()
    m["From"], m["Subject"], m["Date"] = f"Curier <{sender}>", subject, at(when)
    m.set_content(body, subtype="html")
    ev = P.read(m.as_bytes())
    return ev and {**ev, "uid": next(uids)}


def easybox(order, when, pin="AB12CD3", until="Sambata, 28 Noi. ora 2:40", n=1, shop="eMAG"):
    # ca în mailurile lor, fiecare cifră apare și într-un comentariu pentru Outlook
    digits = "".join(f"<td><!--[if mso]><b>{c}</b><![endif]--><span>{c}</span></td>" for c in pin)
    return mail(BOX, f"Au ajuns la easybox {n}/{n} colete din comanda {order}",
                f"<style>x</style><p>Hei, Comanda ta {shop} numărul <b>{order}</b> a ajuns în <b>easybox Florilor Sat</b>. "
                f"Folosește QR-ul sau PIN-ul de mai jos pentru a prelua coletul pana {until}.</p>"
                f"click aici dacă nu vezi codul<p>Sau tastează pe ecranul easybox codul:</p><table>{digits}</table><p>Nu ajungi la timp?</p>", when)


def emag(order, item, eta, when, place="easybox Florilor Sat"):
    return mail("no-reply-t@emag.ro", f"Comanda ta #{order} a fost predată curierului",
                f"<p>Comanda ta #{order}</p><p>●</p><p>{eta}</p><p>Produsele tale au fost predate curierului pentru livrare în {place}</p>"
                f"<p>Produsele au fost preluate de curier.</p><p>Produse vândute și livrate de</p><b>Magazin</b><p>{item}</p><p>1 buc</p><p>10 LEI</p>", when)


def placed(order, when, *parts):
    body = "".join(f"<p>{head}</p><b>Magazin</b><p>Livrare în easybox Florilor Sat</p>" + "".join(f"<p>{d}</p>" for d in days)
                   + f"<p>Produse vândute de</p><p>ALT SRL</p><p>{item}</p><p>1 buc</p><p>10 LEI</p>" for head, days, item in parts)
    return mail("comenzi@emag.ro", f"Confirmare înregistrare comandă #{order} ✍", f"<p>Comanda ta</p>{body}<p>Detalii comandă:</p><p>Data:</p><p>31 decembrie 2026</p>", when)


SOLD, SENT = "Produse vândute și livrate de", "Produse livrate de"


def test_placed_order_shows_every_parcel_until_the_courier_has_it():
    ev = [placed("500000001", "2026-12-31T13:39", (SENT, ("Luni,", "4 ianuarie"), "Rack HDD"), (SOLD, ("4 - 5 ianuarie",), "Filament PLA+"))]
    w = show(ev, "2027-01-02T10:00")["way"]
    assert [(p["title"], p["when"], p["place"], p["sent"]) for p in w] == [
        ("Rack HDD", "luni, 4 ianuarie", "easybox Florilor Sat", False), ("Filament PLA+", "4 - 5 ianuarie", "easybox Florilor Sat", False)]
    assert len({p["id"] for p in w}) == 2
    assert [p["title"] for p in show(ev, "2027-01-02T10:00", {w[0]["id"]: 1})["way"]] == ["Filament PLA+"]
    ev.append(emag("500000001", "Filament PLA+", "4 - 5 ianuarie", "2027-01-03T10:00"))
    assert sorted((p["title"], p["sent"]) for p in show(ev, "2027-01-03T12:00")["way"]) == [("Filament PLA+", True), ("Rack HDD", False)]
    ev.append(easybox("500000001", "2027-01-04T12:00", until="Miercuri, 6 Ian. ora 2:40"))
    v = show(ev, "2027-01-04T13:00")
    assert [p["title"] for p in v["ready"]] == ["Filament PLA+"] and [p["title"] for p in v["way"]] == ["Rack HDD"]


def test_placed_order_without_news_is_not_called_received():
    v = show([placed("500000001", "2026-12-31T13:39", (SOLD, ("4 - 5 ianuarie",), "Filament"))], "2027-01-12T10:00")
    assert v == {"ready": [], "way": [], "recent": []}


def show(events, now, dismissed=None):
    return P.view([e for e in events if e], dismissed or {}, at(now))


def test_easybox_ready_with_products():
    ev = [emag("500000001", "Filament PLA", "24 - 25 noiembrie", "2026-11-23T15:00"),
          emag("500000001", "Amplificator", "Joi, 26 noiembrie", "2026-11-23T16:00"),
          easybox("500000001", "2026-11-24T17:00", until="Joi, 26 Noi. ora 5:10")]
    v = show(ev, "2026-11-24T18:00")
    r = v["ready"][0]
    assert (r["title"], r["place"], r["pin"]) == ("Filament PLA", "easybox Florilor Sat", "AB12CD3")
    assert r["until"] == at("2026-11-26T05:10").isoformat()
    assert [(w["title"], w["when"]) for w in v["way"]] == [("Amplificator", "joi, 26 noiembrie")]


def test_foreign_seller_is_matched_by_place_and_day():
    ev = [emag("500000001", "Amplificator", "Joi, 26 noiembrie", "2026-11-23T16:00"),
          easybox("5200000162", "2026-11-26T14:58", shop="Firma PL")]
    v = show(ev, "2026-11-26T15:00")
    assert v["ready"][0]["title"] == "Amplificator" and v["way"] == []


def test_ready_leaves_when_picked_dismissed_or_expired():
    e = easybox("500000001", "2026-11-26T14:58")
    assert len(show([e], "2026-11-27T10:00")["ready"]) == 1
    late = show([e], "2026-11-28T03:00")
    assert late["ready"] == [] and late["recent"][0]["sure"] is False
    picked = mail(BOX, "Ai ridicat cu succes coletul 4X", "<p>ok</p>", "2026-11-27T09:00")
    assert show([e, picked], "2026-11-27T10:00")["recent"][0]["sure"] is True
    assert show([e], "2026-11-27T10:00", {str(e["uid"]): 1})["ready"] == []


def test_reminder_with_same_pin_is_one_parcel():
    a, b = easybox("500000001", "2026-11-26T14:58"), easybox("500000001", "2026-11-27T14:58", until="Duminica, 29 Noi. ora 2:40")
    r = show([a, b], "2026-11-27T15:00")["ready"]
    assert len(r) == 1 and r[0]["until"] == at("2026-11-29T02:40").isoformat()


def test_deadline_over_new_year():
    e = easybox("500000001", "2026-12-30T14:00", until="Vineri, 1 Ian. ora 3:00")
    assert show([e], "2026-12-31T10:00")["ready"][0]["until"] == at("2027-01-01T03:00").isoformat()


def test_fan_and_shop_are_one_parcel():
    ev = [mail("romania@3djake.com", "Comanda ta 264900000001 a fost expediată astăzi", "<p>să ajungă la tine până la data de joi, 05. noiembrie !</p>", "2026-10-30T22:00"),
          mail("noreply@fancourier.ro", "Coletul tău cu AWB 7430000000001 este în drum spre tine!", "<p>Am preluat coletul tău cu AWB 7430000000001 de la 3DJake . Livrarea</p>", "2026-11-03T22:00"),
          mail("noreply@fancourier.ro", "Azi îți livrăm coletul cu AWB 7430000000001!", "<p>Coletul tău de la 3DJake cu AWB 7430000000001 se va livra azi, în intervalul 17:30 - 19:00 ! prezintă PIN-ul: X1234 sau</p>", "2026-11-04T08:44")]
    assert [w["when"] for w in show(ev[:1], "2026-11-01T10:00")["way"]] == ["până pe 5 noiembrie"]
    w = show(ev, "2026-11-04T10:00")["way"]
    assert len(w) == 1 and w[0]["today"] and w[0]["when"] == "17:30 - 19:00"
    ev.append(mail("romania@3djake.com", "Comanda ta 264900000001 a fost livrată.", "<p>gata</p>", "2026-11-05T00:00"))
    v = show(ev, "2026-11-05T10:00")
    assert v["way"] == [] and len(v["recent"]) == 1


def test_fanbox():
    e = mail("notice@orders.temu.com", "Coletul tău Temu a ajuns la locația de preluare",
             "<p>Coletul tău cu AWB 70000000000001 de la YC - Log a fost redirecționat de către expeditor la FANbox Florilor 34 TM. AWB: 70000000000001 "
             "Data limită de ridicare a coletului: 01-02-2026 12:25 Tastează codul 46F990D5 direct pe ecranul FANbox.</p>", "2026-01-30T12:25")
    r = show([e], "2026-01-31T10:00")["ready"][0]
    assert (r["title"], r["place"], r["pin"]) == ("Colet de la Temu", "FANbox Florilor 34 TM", "46F990D5")
    assert r["until"] == at("2026-02-01T12:25").isoformat()


def test_temu_until_delivered():
    way = mail("temu@orders.temu.com", "Comanda ta Temu a fost transferată la Romanian Post pentru livrare (#PO-167-0001)",
               "<p>Vezi detalii Romanian Post KC09000000001 Memento Livrare: 17-29 Sept Obțineți</p>", "2026-09-21T03:00")
    assert show([way], "2026-09-21T10:00")["way"][0]["when"] == "până pe 29 sept"
    done = mail("temu@orders.temu.com", "Notificarea de livrare a comenzii tale Temu (#PO-167-0001)",
                "<p>Comanda ta a fost livrată pe 21 septembrie</p>", "2026-09-21T19:20")
    assert show([way, done], "2026-09-21T20:00")["way"] == []


def test_home_delivery_joins_emag_order():
    ev = [emag("500000009", "Mașină de spălat", "9 februarie", "2026-02-07T10:00", place="Strada X"),
          mail("homedelivery@sameday.ro", "Coletul de la eMAG este în livrare la curier", "<p>curierul urmează să livreze azi, 09.02.2026 , în intervalul 17:30-19:00 , coletul 4EMG000000001 de la eMAG .</p>", "2026-02-09T09:00")]
    w = show(ev, "2026-02-09T10:00")["way"]
    assert len(w) == 1 and w[0]["title"] == "Mașină de spălat" and w[0]["when"] == "17:30-19:00"
    ev.append(mail("homedelivery@sameday.ro", "Confirmare livrare colet de la eMAG", "<p>ai primit coletul 4EMG000000001 de la eMAG .</p>", "2026-02-09T17:41"))
    assert show(ev, "2026-02-09T18:00")["way"] == []


def test_ads_are_ignored_and_unknown_courier_shows_subject():
    assert mail("no-reply-t@emag.ro", "📦 Le-ai scos din cutie? Scrie un review!", "<p>x</p>", "2026-12-03T10:00") is None
    assert mail("oferte@e2.emag.ro", "Comanda o faci azi", "<p>colet</p>", "2026-12-03T10:00") is None
    e = mail("info@dpd.ro", "Expedierea ta este pe drum", "<p>nr 123456789012</p>", "2026-12-03T10:00")
    assert show([e], "2026-12-03T12:00")["way"][0]["title"] == "Expedierea ta este pe drum"


def test_collect_reads_only_and_once(monkeypatch):
    raw = EmailMessage()
    raw["From"], raw["Subject"], raw["Date"] = BOX, "Ai ridicat cu succes coletele", at("2026-11-27T09:00")
    raw.set_content("<p>ok</p>", subtype="html")
    calls = []

    class Imap:
        def __init__(self, *a, **k): pass
        def login(self, *a): pass
        def logout(self): pass
        def list(self): return "OK", [b'(\\HasNoChildren) "/" "INBOX"', b'(\\All \\HasNoChildren) "/" "[Gmail]/Toate"']
        def select(self, box, readonly=False):
            assert box == '"[Gmail]/Toate"' and readonly
        def uid(self, cmd, *a):
            if cmd == "SEARCH":
                return "OK", [b"11"]
            assert a[1] == "(BODY.PEEK[])"
            calls.append(a[0])
            return "OK", [(b"11", raw.as_bytes()), b")"]
    monkeypatch.setattr(P.imaplib, "IMAP4_SSL", Imap)
    monkeypatch.setattr(P, "_seen", {})
    assert P._collect("u", "p")[0]["kind"] == "picked"
    P._collect("u", "p")
    assert calls == ["11"]


@pytest.fixture
def client(tmp_path, monkeypatch):
    cache.clear()
    now = datetime.now(P.TZ)
    e = easybox("500000001", now.isoformat()[:16])
    e["until"] = now + timedelta(days=1)

    async def fetch(s):
        return [e]
    monkeypatch.setattr(P, "fetch", fetch)
    monkeypatch.setattr(appmod, "settings", Settings(env={"DATA_DIR": str(tmp_path)}))
    c = TestClient(appmod.app)
    c.uid, c.tmp = e["uid"], tmp_path
    return c


def test_took_and_back(client):
    assert len(client.get("/api/colete").json()["value"]["ready"]) == 1
    assert client.put(f"/api/colete/{client.uid}/luat").json()["value"]["ready"] == []
    assert list(json.loads((client.tmp / "colete.json").read_text())) == [str(client.uid)]  # fără PIN pe disc
    assert len(client.delete(f"/api/colete/{client.uid}/luat").json()["value"]["ready"]) == 1
    assert client.put("/api/colete/x/luat").status_code == 400
    assert client.put("/api/colete/123-1/luat").status_code == 200
