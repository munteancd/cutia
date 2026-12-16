"""Clasamente și meciuri, din trei surse publice.

FotMob le avea pe toate, dar și-a închis API-ul (401, decembrie 2026). Acum:
- Liga 1: lpf.ro (site-ul oficial; ESPN e blocat pe sezonul trecut)
- Liga 2: liga2.prosport.ro (pagina arată doar etapa curentă, deci „etapa trecută"
  apare doar după ce se joacă meciuri din ea)
- ligile mari: ESPN, care nu dă numărul etapei, așa că o deducem din date
"""
import asyncio
import re
from datetime import datetime, timedelta, timezone
from html import unescape
from zoneinfo import ZoneInfo

import httpx

from ..settings import Settings
from . import voyo

RO = ZoneInfo("Europe/Bucharest")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36"
LPF = "https://www.lpf.ro"
PROSPORT = "https://liga2.prosport.ro/liga-2-clasament"
ESPN = "https://site.api.espn.com/apis"
PLAYING = timedelta(hours=2, minutes=15)  # cât socotim „LIVE" un meci cu scor, unde sursa nu spune

LUNI = {m: i for i, m in enumerate(
    ["ian", "feb", "mar", "apr", "mai", "iun", "iul", "aug", "sep", "oct", "noi", "dec"], 1)}

# lpf.ro scrie numele când cu majuscule, când fără diacritice; cheia e din linkul clubului
LPF_NAMES = {
    "universitatea-craiova": "Universitatea Craiova", "fc-rapid": "Rapid București",
    "fc-universitatea-cluj": "Universitatea Cluj", "fc-cfr-1907-cluj": "CFR Cluj",
    "fk-csikszereda-miercurea-ciuc": "Csikszereda", "fc-farul-constanta": "Farul Constanța",
    "corvinul-hunedoara": "Corvinul Hunedoara", "fc-botosani": "FC Botoșani", "fcsb": "FCSB",
    "dinamo-bucuresti": "Dinamo București", "uta-arad": "UTA Arad",
    "sepsi-osk": "Sepsi OSK", "fc-voluntari": "FC Voluntari",
    "fc-arges": "FC Argeș", "fc-petrolul": "Petrolul Ploiești", "sc-otelul-galati": "Oțelul Galați",
}


def _text(s: str) -> str:
    s = unescape(re.sub(r"<[^>]+>", " ", s))
    # sedilă -> virgulă, ca „Reșița" să se scrie la fel peste tot
    return re.sub(r"\s+", " ", s.translate(str.maketrans("şţŞŢ", "șțȘȚ"))).strip()


def _cells(row: str) -> list[str]:
    return [_text(c) for c in re.findall(r"<td.*?</td>", row, re.S)]


def _out(standings: list, last: list, nxt: list) -> dict:
    if not standings:
        raise ValueError("clasament gol (s-a schimbat pagina sursei?)")
    keep = ("date", "home", "away", "score", "live", "tbd")
    clean = lambda ms: [{k: m.get(k) for k in keep}  # noqa: E731
                        for m in sorted(ms, key=lambda m: m["date"])]
    return {"standings": standings, "last": clean(last), "next": clean(nxt),
            "live": any(m["live"] for m in nxt)}


def _page_match(home: str, away: str, when: datetime, score: str | None, now: datetime,
                tbd: bool = False, **extra) -> dict:
    live = score is not None and now - when < PLAYING
    return {"home": home, "away": away, "date": when.isoformat(), "score": score,
            "live": live, "done": score is not None and not live, "tbd": tbd} | extra


# ---- Liga 1: lpf.ro ----
def _lpf_name(slug: str, raw: str) -> str:
    return LPF_NAMES.get(slug, _text(raw))


def lpf_standings(page: str) -> list[dict]:
    out = []
    for row in re.split(r'<tr class="echipa_row', page)[1:]:
        team = re.search(r'class="echipa"><a href="cluburi/([^/"]+)[^>]*>(.*?)</a>', row, re.S)
        # coloana „Formă" are tabele întregi în atributul title: numerele se iau din jurul ei
        head = row.partition("forma_echipa_content")[0]
        played = re.findall(r"<td[^>]*>\s*(\d+)\s*</td>", head[team.end():])[0]
        gd = re.search(r'<td[^>]*>\s*([+-]?\d+)\s*</td>\s*<td[^>]*class="puncte"', row)
        out.append({"pos": int(re.search(r'class="poz">\s*(\d+)', row)[1]),
                    "team": _lpf_name(team[1], team[2]), "played": int(played),
                    "pts": int(re.search(r'class="puncte"[^>]*>\s*(\d+)', row)[1]),
                    "gd": int(gd[1])})
    return out


def lpf_matches(page: str, rnd: int, now: datetime) -> list[dict]:
    table = re.search(r'<table[^>]*etape_meciuri.*?</table>', page, re.S)
    out = []
    for row in re.split(r"<tr", table[0] if table else "")[1:]:
        teams = re.findall(r'<a href="cluburi/([^/"]+)[^>]*>\s*<div class="hiddenMobile">(.*?)</div>', row, re.S)
        when = re.search(r"(\d{1,2}) (\w{3})\w* (\d{4}),\s*(?:(\d{1,2}):(\d{2}))?", row)
        if len(teams) != 2 or not when:
            continue
        goals = re.findall(r'class="scor-goluri">\s*(\d+)\s*<', row)[:2]
        out.append(_page_match(
            _lpf_name(*teams[0]), _lpf_name(*teams[1]),
            datetime(int(when[3]), LUNI[when[2].lower()], int(when[1]),
                     int(when[4] or 0), int(when[5] or 0), tzinfo=RO),
            "-".join(goals) if len(goals) == 2 else None, now, tbd=when[4] is None, round=rnd))
    return out


def by_round(matches: list[dict]) -> tuple[list, list]:
    """(ultima etapă jucată, etapa următoare). Etapa următoare e a celui mai apropiat meci
    nejucat, nu cea cu numărul cel mai mic: un meci amânat pe la iarnă n-o ține pe loc."""
    done = [m for m in matches if m["done"]]
    todo = [m for m in matches if not m["done"]]
    last = max((m["round"] for m in done), default=None)
    nxt = min(todo, key=lambda m: m["date"])["round"] if todo else None
    return [m for m in done if m["round"] == last], [m for m in todo if m["round"] == nxt]


async def _lpf(c: httpx.AsyncClient, now: datetime) -> dict:
    r = await c.get(f"{LPF}/liga-1")
    r.raise_for_status()
    n = int(re.search(r'id="nr_etapa_clasament">\s*(\d+)', r.text)[1])

    async def other(k: int) -> list:
        x = await c.get(f"{LPF}/etape-liga-1/{k}")
        return lpf_matches(x.text, k, now) if x.is_success else []

    prev, after = await asyncio.gather(other(n - 1), other(n + 1))
    return _out(lpf_standings(r.text), *by_round(prev + lpf_matches(r.text, n, now) + after))


# ---- Liga 2: ProSport ----
def guess_year(month: int, day: int, now: datetime) -> int:
    """Pagina scrie doar „28.01": alegem anul care cade cel mai aproape de azi."""
    today = now.astimezone(RO).replace(tzinfo=None)
    return min((today.year - 1, today.year, today.year + 1),
               key=lambda y: abs(datetime(y, month, min(day, 28)) - today))


def prosport(page: str, now: datetime) -> dict:
    standings, last, nxt = [], [], []
    for kind, table in re.findall(r'data-ajax="(games|ranking)"[^>]*>(.*?)</table>', page, re.S):
        for row in re.findall(r"<tr.*?</tr>", table, re.S):
            if kind == "ranking":
                c = _cells(row)
                if len(c) >= 8:
                    standings.append({"pos": int(c[0]), "team": c[1], "played": int(c[2]),
                                      "pts": int(c[7]), "gd": int(re.search(r"\((-?\d+)\)", c[6])[1])})
                continue
            names = [_text(n) for n in re.findall(r'class="rankings__name">(.*?)</div>', row, re.S)]
            day = re.search(r'class="date-status">\s*(\d{1,2})\.(\d{1,2})', row)
            if len(names) != 2 or not day:
                continue
            d, mo = int(day[1]), int(day[2])
            hour = re.search(r'class="data-when">\s*(\d{1,2}):(\d{2})', row)
            goals = re.search(r'class="data-goals">\s*<span>(\d+)</span>\s*<span>(\d+)</span>', row)
            m = _page_match(names[0], names[1],
                            datetime(guess_year(mo, d, now), mo, d, int(hour[1]) if hour else 0,
                                     int(hour[2]) if hour else 0, tzinfo=RO),
                            f"{goals[1]}-{goals[2]}" if goals else None, now, tbd=hour is None)
            if "has-status-finished" in row:
                m |= {"live": False, "done": True}
            (last if m["done"] else nxt).append(m)
    return _out(standings, last, nxt)


async def _prosport(c: httpx.AsyncClient, now: datetime) -> dict:
    r = await c.get(PROSPORT)
    r.raise_for_status()
    return prosport(r.text, now)


# ---- ligile mari: ESPN ----
def _one_round(matches: list[dict]) -> list[dict]:
    """Meciurile din jurul primului, fiecare echipă o singură dată = o etapă."""
    out, seen = [], set()
    for m in matches:
        far = abs(datetime.fromisoformat(m["date"]) - datetime.fromisoformat(matches[0]["date"]))
        if far > timedelta(days=4):
            break
        if not {m["home"], m["away"]} & seen:
            out.append(m)
            seen |= {m["home"], m["away"]}
    return out


def _round_with_extras(matches: list[dict]) -> list[dict]:
    """Un meci restant jucat singur la mijlocul săptămânii ar scoate din fereastră o parte din
    etapa adevărată: căutăm etapa cea mai plină și păstrăm și restanțele de lângă ea."""
    i = max(range(min(4, len(matches))), key=lambda k: len(_one_round(matches[k:])), default=0)
    return matches[:i] + _one_round(matches[i:])


def espn_matches(events: list[dict]) -> tuple[list, list]:
    done, todo = [], []
    for e in events:
        st = e["status"]["type"]
        if st["name"] in ("STATUS_POSTPONED", "STATUS_CANCELED", "STATUS_ABANDONED"):
            continue
        side = {c["homeAway"]: c for c in e["competitions"][0]["competitors"]}
        home, away = side["home"], side["away"]
        m = {"home": home["team"]["displayName"], "away": away["team"]["displayName"],
             "date": datetime.fromisoformat(e["date"].replace("Z", "+00:00")).astimezone(RO).isoformat(),
             "score": None if st["state"] == "pre" else f"{home['score']}-{away['score']}",
             "live": st["state"] == "in", "tbd": False}
        (done if st["state"] == "post" else todo).append(m)
    done.sort(key=lambda m: m["date"], reverse=True)
    todo.sort(key=lambda m: m["date"])
    return _round_with_extras(done)[::-1], _round_with_extras(todo)


def espn_standings(d: dict) -> list[dict]:
    out = []
    for e in d["children"][0]["standings"]["entries"]:
        s = {x["name"]: x.get("value") for x in e["stats"]}
        out.append({"pos": int(s["rank"]), "team": e["team"]["displayName"], "played": int(s["gamesPlayed"]),
                    "pts": int(s["points"]), "gd": int(s["pointDifferential"])})
    return sorted(out, key=lambda r: r["pos"])


async def _espn(c: httpx.AsyncClient, now: datetime, code: str) -> dict:
    first = now.replace(day=1)
    # două luni înainte: cupele europene fac pauză din decembrie până spre februarie
    months = [first - timedelta(days=1), first]
    for _ in range(2):
        months.append((months[-1] + timedelta(days=32)).replace(day=1))

    async def get(url: str, **params) -> dict:
        r = await c.get(url, params=params)
        r.raise_for_status()
        return r.json()

    table, *boards = await asyncio.gather(
        get(f"{ESPN}/v2/sports/soccer/{code}/standings"),
        *(get(f"{ESPN}/site/v2/sports/soccer/{code}/scoreboard", dates=f"{m:%Y%m}") for m in months))
    return _out(espn_standings(table), *espn_matches([e for b in boards for e in b["events"]]))


async def fetch(s: Settings, league: dict) -> dict:
    now = datetime.now(timezone.utc)
    async with httpx.AsyncClient(timeout=httpx.Timeout(8, connect=2.5), headers={"User-Agent": UA},
                                 transport=httpx.AsyncHTTPTransport(retries=2), follow_redirects=True) as c:
        if league["source"] == "lpf":
            return await _lpf(c, now)
        if league["source"] == "prosport":
            return await _prosport(c, now)
        comp = league.get("voyo")
        if not comp:
            return await _espn(c, now, league["code"])
        out, known = await asyncio.gather(_espn(c, now, league["code"]), voyo.fetch(c, comp))
        for m in out["last"] + out["next"]:
            m["voyo"] = voyo.find(known, m["home"], m["away"])
        return out | {"voyo": voyo.page(comp)}
