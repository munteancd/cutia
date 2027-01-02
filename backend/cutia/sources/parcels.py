"""Colete: ce e pe drum și ce așteaptă la easybox, din mailurile curierilor și magazinelor.

Gmail se citește doar (folder deschis readonly, BODY.PEEK): mailurile rămân necitite.
Fiecare mail cunoscut devine un eveniment (comandat / pe drum / azi / te așteaptă / primit), iar
evenimentele cu același AWB sau aceeași comandă se lipesc într-un colet. PIN-urile stau
doar în memorie; pe disc ajunge doar lista de colete închise de mână („L-am luat”).
"""
import asyncio
import email
import html
import imaplib
import json
import os
import re
import threading
from datetime import datetime, timedelta
from email.header import decode_header, make_header
from email.utils import parseaddr, parsedate_to_datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from ..settings import ROOT, Settings

TZ = ZoneInfo("Europe/Bucharest")
DAYS = 45
RECENT = 30  # câte zile rămân în „Primite”
MONTHS = {m: i + 1 for i, m in enumerate(
    ["ian", "feb", "mar", "apr", "mai", "iun", "iul", "aug", "sep", "oct", "noi", "dec"])}
OTHERS = ("cargus.ro", "dpd.ro", "gls-romania.ro", "packeta.ro", "posta-romana.ro")
SENDERS = ("easybox@sameday.ro", "homedelivery@sameday.ro", "no-reply-t@emag.ro", "comenzi@emag.ro", "noreply@fancourier.ro",
           "temu@orders.temu.com", "notice@orders.temu.com", "romania@3djake.com",
           "transaction@notice.aliexpress.com", *OTHERS)


# ---- dintr-un mail, un eveniment ----

def _lines(source: str) -> list[str]:
    t = re.sub(r"(?s)<!--.*?-->", " ", source)
    t = re.sub(r"(?is)<(style|script|head|title)\b.*?</\1>", " ", t)
    t = html.unescape(re.sub(r"<[^>]+>", "\n", t))
    t = re.sub(r"[\u200b-\u200f\u2060\ufeff\u00ad\u034f]+", "", t)
    return [x for x in (re.sub(r"\s+", " ", ln).strip() for ln in t.split("\n")) if x]


def _find(rx: str, text: str) -> str | None:
    m = re.search(rx, text, re.I)
    return m.group(1).strip() if m else None


def _day(day: str, month: str, near: datetime) -> datetime | None:
    """„26”, „noiembrie” → data cea mai apropiată de mail (trece corect peste Anul Nou)."""
    n = MONTHS.get(month[:3].lower())
    try:
        return min((datetime(near.year + d, n, int(day), tzinfo=TZ) for d in (-1, 0, 1)),
                   key=lambda x: abs(x - near)) if n else None
    except ValueError:
        return None


def _shop(name: str | None) -> str | None:
    if name and name.lower().startswith("emag"):
        return "eMAG"
    return name


def _placed(lines: list[str], at: datetime) -> list[dict]:
    """Confirmarea eMAG: fiecare „Produse … livrate de” e un colet separat, cu data lui."""
    starts = [i for i, x in enumerate(lines) if re.match(r"Produse (vândute și )?livrate de", x)]
    parts = []
    for a, b in zip(starts, [*starts[1:], len(lines)]):
        block = lines[a:b]
        items = [x for x, y in zip(block, block[1:]) if re.match(r"\d+ buc", y)]
        if not items:
            continue
        # data stă înaintea primului produs: „4 - 5 ianuarie” sau „Luni,” și „4 ianuarie” pe rânduri separate
        text = " ".join(block[:block.index(items[0])])
        m = re.search(r"((?:(?:luni|marți|miercuri|joi|vineri|sâmbătă|duminică), )?(?:\d+ (?:[a-z]+ )?- )?(\d+) "
                      r"((?:ian|feb|mar|apr|mai|iun|iul|aug|sep|oct|noi|dec)[a-z]*))", text, re.I)
        parts.append({"items": items, "when": m[1].lower() if m else None, "eta": _day(m[2], m[3], at) if m else None,
                      "place": _find(r"Livrare în (easybox .+?)(?= (?:luni|marți|miercuri|joi|vineri|sâmbătă|duminică|mâine|azi|astăzi)\b| \d+ | Produse |$)", text)})
    return parts


def parse(sender: str, subject: str, lines: list[str], at: datetime) -> dict | None:
    """None = mail care nu spune nimic despre un colet (reclamă, recenzie, factură)."""
    s, text = subject.lower(), " ".join(lines)
    ev = {"at": at, "source": sender, "subject": subject, "refs": [], "shop": None, "place": None, "pin": None,
          "until": None, "when": None, "eta": None, "items": [], "count": 0}
    def out(kind, **kw): return {**ev, "kind": kind, **kw}

    if sender == "easybox@sameday.ro":
        if "ridicat" in s:
            return out("picked")
        if "au ajuns" not in s:
            return None
        pairs = re.findall(r"(\d+)/\d+ colete din comanda (\w+)", subject)
        m = re.search(r"pana (?:\w+, )?(\d+) (\w+)\.? ora (\d+):(\d+)", text)
        day = _day(m[1], m[2], at) if m else None
        return out("ready", orders=[(ref, int(n)) for n, ref in pairs], count=sum(int(n) for n, _ in pairs) or 1,
                   shop=_shop(_find(r"Comanda ta (.+?) numărul", text)),
                   place=_find(r"a ajuns în (easybox .+?)\. ", text) or "easybox",
                   until=day.replace(hour=int(m[3]), minute=int(m[4])) if day else None,
                   pin=(_find(r"codul: ((?:[A-Z0-9] ){4,12})", text + " ") or "").replace(" ", "") or None)

    if sender == "homedelivery@sameday.ro":
        ref = _find(r"colet(?:ul)? (\w*\d{6,}\w*)", text)
        base = {"refs": [ref] if ref else [], "shop": _shop(_find(r"de la (.+?)(?: este în livrare| a fost emis|$)", subject)
                                                            or _find(r"de la (.+?) a fost emis", text))}
        if "confirmare livrare" in s:
            return out("done", **base)
        if "în livrare" in s:
            return out("today", when=_find(r"în intervalul ([\d:]+ ?- ?[\d:]+)", text), **base)
        return out("way", **base) if "redirec" in s else None

    if sender == "no-reply-t@emag.ro":
        if not ("predată curierului" in s or "gata de livrare" in s or "confirmare expediere" in s):
            return None
        items = [a for a, b in zip(lines, lines[1:]) if re.match(r"\d+ buc", b)]
        when = _find(r"● (.{4,40}?) Produse", text)
        d = re.findall(r"(\d+) ([a-zăîâșț]+)", when or "")
        return out("way", shop="eMAG", order=_find(r"#?(\d{6,})", subject), items=items,
                   when=re.sub(r"^(mâine|azi|astăzi), ", "", when, flags=re.I).lower() if when else None,
                   eta=_day(*d[-1], at) if d else None, place=_find(r"livrare în (easybox .+?) Produsele", text))

    if sender == "comenzi@emag.ro":
        parts = _placed(lines, at) if "confirmare" in s and "comand" in s else []
        return out("placed", shop="eMAG", order=_find(r"#?(\d{6,})", subject), parts=parts) if parts else None

    if sender == "noreply@fancourier.ro" or (sender == "notice@orders.temu.com" and "Tastează codul" in text):
        temu = "temu" in sender
        ref = _find(r"AWB:? (\w+)", text) or _find(r"AWB (\w+)", subject)
        base = {"refs": [ref] if ref else [], "shop": "Temu" if temu else _find(r"de la (.+?) (?:cu AWB|a ajuns|a fost|\. )", text)}
        if "Tastează codul" in text:
            m = re.search(r"Data limită[^:]*: (\d\d)-(\d\d)-(\d{4}) (\d\d):(\d\d)", text)
            return out("ready", count=1, place=_find(r"la (FANbox .+?)\. ", text) or "FANbox", pin=_find(r"Tastează codul (\w+)", text),
                       until=datetime(int(m[3]), int(m[2]), int(m[1]), int(m[4]), int(m[5]), tzinfo=TZ) if m else None, **base)
        if not temu and s.startswith("azi"):
            return out("today", when=_find(r"în intervalul ([\d:]+ ?- ?[\d:]+)", text), pin=_find(r"PIN-ul: (\w+)", text), **base)
        if not temu and "în drum" in s:
            return out("way", eta=at + timedelta(days=5), **base)

    if sender.endswith("@orders.temu.com"):
        order = _find(r"(PO-[\d-]+\d)", subject)
        awb = _find(r"Vezi detalii (?:\D+?) (\w*\d{6,}\w*)", text) or _find(r"AWB-ul pentru .+? este (\w+)", text) or _find(r"AWB:? (\w+)", text)
        # „O parte din comandă”: e vorba doar de un pachet, nu de toată comanda
        refs = [r for r in ((awb,) if "o parte din" in s and awb else (order, awb)) if r]
        if not refs:
            return None
        if "livrat" in s or "a fost livrată" in text:
            return out("done", refs=refs, shop="Temu")
        if "pentru ridicare" in s or "fie ridicat" in s or "de preluare" in s:
            return out("ready", refs=refs, shop="Temu", count=1, until=at + timedelta(days=3), guess=True)
        if "notificarea de livrare" in s:
            return out("way", refs=refs, shop="Temu", eta=at + timedelta(days=2))
        if "transferată" in s or "expediată" in s:
            m = re.search(r"Livrare: .*?(\d+) ([A-Z][a-zăîâșț]{2,})", text) or re.search(r"livrat după (\d+) (\w+)", text)
            return out("way", refs=refs, shop="Temu", eta=_day(m[1], m[2], at) if m else at + timedelta(days=15),
                       when=f"până pe {m[1]} {m[2].lower()}" if m else None)
        return None

    if sender == "romania@3djake.com":
        ref = _find(r"#?(\d{8,})", subject)
        if ref and "livrată" in s:
            return out("done", refs=[ref], shop="3DJake")
        if ref and "expediată" in s:
            m = re.search(r"până la data de (?:\w+, )?(\d+)\. (\w+)", text)
            return out("way", refs=[ref], shop="3DJake", eta=_day(m[1], m[2], at) if m else None,
                       when=f"până pe {m[1].lstrip('0')} {m[2]}" if m else None)
        return None

    if sender == "transaction@notice.aliexpress.com":
        ref = _find(r"^Package (\w+)", subject)
        if not ref:
            return None
        cut = lines[lines.index("Package details") + 1:] if "Package details" in lines else []
        # produs, varianta, „x1”; uneori varianta și „x1” sunt pe același rând
        items = [cut[i - 2] if re.fullmatch(r"x\d+", x) else cut[i - 1] for i, x in enumerate(cut)
                 if i > 1 and re.search(r"(^|\s)x\d+$", x)]
        return out("done" if "delivered" in s else "way", refs=[ref], shop="AliExpress", items=items, eta=at + timedelta(days=15))

    if sender.endswith(OTHERS) and re.search(r"colet|expedi|livr", s):
        ref = _find(r"\b(\w*\d{8,}\w*)\b", subject + " " + text)
        done = re.search(r"a fost livrat|livrat cu succes|ai ridicat", s)
        return out("done" if done else "way", refs=[ref] if ref else [], eta=at + timedelta(days=4))
    return None


# ---- din evenimente, colete ----

RANK = {"placed": -1, "way": 0, "today": 1, "ready": 2, "done": 3}


def _same(a: list[str], b: list[str]) -> bool:
    return any(x == y or (min(len(x), len(y)) >= 10 and (x.startswith(y) or y.startswith(x))) for x in a for y in b)


def _expires(p: dict) -> datetime:
    """Când nu mai are rost să stea la vedere, dacă n-a venit niciun mail de primire."""
    if p["kind"] == "ready":
        return p["until"] or p["at"] + timedelta(days=3)
    if p["kind"] == "today":
        return p["at"].astimezone(TZ).replace(hour=23, minute=59)
    return (p["eta"] or p["at"] + timedelta(days=10)) + timedelta(days=5)


def build(events: list[dict]) -> list[dict]:
    """Lipește evenimentele (în ordinea mailurilor) în colete."""
    parcels: list[dict] = []
    # o confirmare de comandă = câte un colet de fiecare vânzător
    single = [x for e in events for x in ([{**e, **part, "uid": f"{e['uid']}-{i}"} for i, part in enumerate(e["parts"])]
                                          if e["kind"] == "placed" else [e])]
    for ev in sorted(single, key=lambda e: e["at"]):
        alive = [p for p in parcels if p["kind"] != "done" and _expires(p) > ev["at"]]
        if ev["kind"] == "picked":
            # mailul nu spune din ce comandă; la easybox se iau toate odată
            for p in alive:
                if p["kind"] == "ready" and p["source"] == ev["source"]:
                    p.update(kind="done", at=ev["at"], sure=True)
            continue
        new = {"items": [], "order": None, "orders": [], "guess": False, "sure": ev["kind"] == "done", **ev}
        if new["orders"]:
            # easybox: produsele vin din mailurile eMAG ale aceleiași comenzi, cele așteptate mai devreme întâi
            for ref, n in new["orders"]:
                mine = sorted((p for p in alive if p["order"] == ref and p["kind"] in ("way", "placed")),
                              key=lambda p: (p["kind"] == "placed", p["eta"] or p["at"]))
                for p in mine[:n]:
                    new["items"] = new["items"] + p["items"]
                    parcels.remove(p)
            if not new["items"]:
                # produs trimis din afara țării: curierul lui pune alt număr de comandă
                mine = [p for p in alive if p in parcels and p["kind"] == "way" and p["place"] == new["place"]
                        and p["eta"] and abs(p["eta"].date() - ev["at"].date()) <= timedelta(days=1)]
                if len(mine) == 1 and new["count"] == 1 and new["shop"] != "eMAG":
                    new["items"] = mine[0]["items"]
                    parcels.remove(mine[0])
            again = next((p for p in alive if p["kind"] == "ready" and p["pin"] and p["pin"] == new["pin"]), None)
            if again:  # același mail, trimis din nou
                again.update(until=new["until"] or again["until"], uid=new["uid"])
            else:
                parcels.append(new)
            continue
        if new["kind"] == "way" and new["order"]:
            # predat curierului: ia locul coletului doar comandat
            mine = [p for p in alive if p["kind"] == "placed" and p["order"] == new["order"]]
            was = next((p for p in mine if set(p["items"]) & set(new["items"])), mine[0] if len(mine) == 1 else None)
            if was:
                new.update({k: new[k] or was[k] for k in ("items", "when", "eta", "place")})
                parcels.remove(was)
        old = next((p for p in reversed(parcels) if _same(p["refs"], new["refs"])), None)
        if old and old["kind"] == "done" and new["kind"] != "done" and new["at"] - old["at"] > timedelta(days=3):
            old = None  # aceeași comandă, trimisă încă o dată (piesă în garanție)
        if old is None and new["shop"] == "AliExpress" and new["items"]:
            # același pachet își schimbă numărul pe drum
            old = next((p for p in reversed(alive) if p["shop"] == "AliExpress" and p["items"] == new["items"]), None)
        if old is None and new["shop"] and not new["order"]:
            # curierul spune doar magazinul: îl lipim de comanda de acolo, dacă vine acasă
            near = [p for p in alive if (p["shop"] or "").lower() == new["shop"].lower() and p["source"] != new["source"] and not p["place"]]
            if len(near) == 1 or (near and new["shop"] == "eMAG"):
                old = min(near, key=lambda p: (p["kind"] == "placed", p["eta"] or p["at"]))
        if old is None:
            parcels.append(new)
            continue
        if old["kind"] == "done" and new["kind"] != "done":
            continue  # un mail întârziat nu redeschide un colet primit
        items, refs = old["items"] or new["items"], [*old["refs"], *(r for r in new["refs"] if r not in old["refs"])]
        if RANK[new["kind"]] < RANK[old["kind"]] or (new["kind"] == "ready" == old["kind"] and new["guess"]):
            old.update(items=items, refs=refs)  # știm deja mai mult
            continue
        keep = {k: old[k] for k in ("shop", "when", "eta") if not new[k] and new["kind"] == "way"}
        old.update({**new, **keep, "shop": new["shop"] or old["shop"], "order": old["order"], "items": items, "refs": refs})
    return parcels


def title(p: dict) -> str:
    if p["items"]:
        more = len(p["items"]) - 1
        return p["items"][0].rstrip(". ") + (f" și încă {more}" if more else "")
    what = f"{p['count']} colete" if p["count"] > 1 else "Colet"
    return f"{what} de la {p['shop']}" if p["shop"] else p["subject"]


def view(events: list[dict], dismissed: dict, now: datetime) -> dict:
    out = {"ready": [], "way": [], "recent": []}
    for p in build(events):
        kind, gone = p["kind"], _expires(p) <= now
        closed = kind == "done" or str(p["uid"]) in dismissed
        item = {"id": str(p["uid"]), "title": title(p), "items": p["items"], "shop": p["shop"], "place": p["place"],
                "when": p["when"], "at": p["at"].isoformat(), "today": kind == "today", "sent": kind != "placed"}
        if closed or gone:
            if kind == "placed" and not closed:
                continue  # doar comandat, fără nicio veste: nu știm că a fost primit
            if now - p["at"] < timedelta(days=RECENT):
                out["recent"].append({**item, "sure": closed})
            continue
        item |= {"pin": p["pin"], "until": None if p["guess"] or not p["until"] else p["until"].isoformat()}
        out["ready" if kind == "ready" else "way"].append(item)
    out["ready"].sort(key=lambda p: p["until"] or "9")
    out["way"].sort(key=lambda p: (not p["today"], p["at"]))
    out["recent"].sort(key=lambda p: p["at"], reverse=True)
    return out


# ---- Gmail ----

_seen: dict[int, dict | None] = {}  # uid -> eveniment; mailurile deja citite nu se mai descarcă


def _decode(h: str | None) -> str:
    return re.sub(r"\s+", " ", str(make_header(decode_header(h or "")))).strip()


def _body(msg) -> str:
    parts = [p for p in msg.walk() if p.get_content_type() in ("text/html", "text/plain")]
    part = next((p for p in parts if p.get_content_type() == "text/html"), parts[0] if parts else None)
    if part is None:
        return ""
    raw = part.get_payload(decode=True) or b""
    try:
        return raw.decode(part.get_content_charset() or "utf-8", "replace")
    except LookupError:
        return raw.decode("utf-8", "replace")


def read(raw: bytes) -> dict | None:
    msg = email.message_from_bytes(raw)
    at = parsedate_to_datetime(msg["Date"])
    at = (at if at.tzinfo else at.replace(tzinfo=TZ)).astimezone(TZ)
    return parse(parseaddr(_decode(msg["From"]))[1].lower(), _decode(msg["Subject"]), _lines(_body(msg)), at)


def _collect(user: str, password: str, days: int = DAYS) -> list[dict]:
    m = imaplib.IMAP4_SSL("imap.gmail.com", timeout=20)
    try:
        m.login(user, password)
        box = next(b.decode() for b in m.list()[1] if b"\\All" in b).split(' "/" ')[1]
        m.select(box, readonly=True)
        _, data = m.uid("SEARCH", "X-GM-RAW", f'"newer_than:{days}d from:{{{" ".join(SENDERS)}}}"')
        uids = [int(u) for u in (data[0] or b"").split()]
        for uid in uids:
            if uid in _seen:
                continue
            _, got = m.uid("FETCH", str(uid), "(BODY.PEEK[])")
            raw = next((x[1] for x in got if isinstance(x, tuple)), None)
            try:
                ev = read(raw) if raw else None
            except Exception as e:  # noqa: BLE001 — un mail ciudat nu le ascunde pe celelalte
                print(f"[colete] mailul {uid}: {type(e).__name__}", flush=True)
                ev = None
            _seen[uid] = ev and {**ev, "uid": uid}
        for uid in set(_seen) - set(uids):
            del _seen[uid]
        return [e for e in _seen.values() if e]
    finally:
        try:
            m.logout()
        except Exception:  # noqa: BLE001
            pass


async def fetch(s: Settings) -> list[dict]:
    pw = s.get("GMAIL_APP_PASSWORD")
    if not pw:
        raise RuntimeError("lipsește GMAIL_APP_PASSWORD")
    return await asyncio.to_thread(_collect, s.get("GMAIL_USER") or "", pw)


# ---- „L-am luat” ----

_lock = threading.Lock()


def _file(s: Settings) -> Path:
    d = Path(s.get("DATA_DIR") or ROOT / "data")
    d.mkdir(parents=True, exist_ok=True)
    return d / "colete.json"


def dismissed(s: Settings) -> dict:
    f = _file(s)
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}


def dismiss(s: Settings, uid: str, undo: bool, now: datetime) -> None:
    if not re.fullmatch(r"\d+(-\d+)?", uid):
        raise ValueError("colet necunoscut")
    with _lock:
        data = {k: v for k, v in dismissed(s).items() if now.timestamp() - v < 3 * DAYS * 86400}
        if undo:
            data.pop(uid, None)
        else:
            data[uid] = int(now.timestamp())
        f = _file(s)
        tmp = f.with_suffix(".tmp")
        tmp.write_text(json.dumps(data), encoding="utf-8")
        os.replace(tmp, f)
