"""Programul TV de diseară, din lista publică iptv-epg.org (XMLTV, ~20 MB, ore UTC).

`fetch` ține doar canalele din config/epg.yaml. `tonight` alege la fiecare cerere
ce e acum și ce urmează până la 01:00, deci cache-ul poate fi vechi de câteva ore.
"""
import asyncio
import re
import tempfile
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta
from typing import IO
from zoneinfo import ZoneInfo

import httpx

from ..settings import Settings

URL = "https://iptv-epg.org/files/epg-ro.xml"
RO = ZoneInfo("Europe/Bucharest")
END_HOUR = 1                         # seara se termină la 01:00
EVENING = timedelta(hours=6)         # și începe cu 6 ore mai devreme, la 19:00
HALFTIME = timedelta(minutes=30)     # pauza dintre două bucăți ale aceluiași program
LONGEST = timedelta(hours=3)         # peste atât sunt transmisii diferite (tenis toată ziua)
_LETTERS = str.maketrans("şţŞŢ ", "șțȘȚ ")
# la canalele de sport: știri, rezumate și emisiuni de studio, nu transmisii
_MINOR = re.compile(
    r"\b(știri|stiri|rezumat|magazin|filler|teleshopping|interviu|jurnal sport|fotbal show|top goluri|"
    r"retrosport|sport expres)|^(inside|digi show|digi sport special|liga digi sport|ora de sport|arena$|"
    r"totul despre|eroii terenului|campion la microfon)", re.I)


def parse(src: IO[bytes], channels: list[dict]) -> list[dict]:
    known = {c["id"]: c for c in channels}
    out = []
    for _, el in ET.iterparse(src):
        if el.tag != "programme":
            continue
        ch = known.get(el.get("channel"))
        title = " ".join((el.findtext("title") or "").translate(_LETTERS).split())
        if ch and title and title != "No Data":
            live = title.startswith("LIVE ")
            out.append({"title": title.removeprefix("LIVE ").strip(), "live": live,
                        "channel": ch["name"], "kind": ch["kind"],
                        "start": _time(el.get("start")), "stop": _time(el.get("stop"))})
        el.clear()
    return out


def _time(raw: str) -> datetime:
    return datetime.strptime(raw, "%Y%m%d%H%M%S %z").astimezone(RO)


def _join_parts(rows: list[dict]) -> list[dict]:
    """O transmisie tăiată în două (știri la pauză) devine un singur rând."""
    last: dict[tuple, dict] = {}
    out = []
    for r in sorted(rows, key=lambda r: r["start"]):
        key = (r["channel"], r["title"])
        prev = last.get(key)
        if prev and r["start"] - prev["stop"] <= HALFTIME and r["stop"] - prev["start"] <= LONGEST:
            prev["stop"] = max(prev["stop"], r["stop"])
            prev["live"] = prev["live"] or r["live"]
            continue
        last[key] = r = dict(r)
        out.append(r)
    return out


def tonight(rows: list[dict], now: datetime) -> dict:
    now = now.astimezone(RO)
    until = now.replace(hour=END_HOUR, minute=0, second=0, microsecond=0)
    if now >= until:
        until += timedelta(days=1)
    evening = until - EVENING
    out: dict[str, list] = {"sport": [], "general": []}
    same: dict[tuple, dict] = {}
    for r in _join_parts(rows):
        if r["stop"] <= now or r["start"] >= until:
            continue
        key = (r["kind"], r["title"], r["start"])
        if key in same:
            same[key]["channels"].append(r["channel"])
            same[key]["live"] = same[key]["live"] or r["live"]
            continue
        minor = r["start"] > now and r["stop"] <= evening and not r["live"]
        if r["kind"] == "sport" and _MINOR.search(r["title"]):
            minor = True
        same[key] = {"title": r["title"], "live": r["live"], "minor": minor, "channels": [r["channel"]],
                     "start": r["start"].isoformat(), "stop": r["stop"].isoformat()}
        out[r["kind"]].append(same[key])
    return out


async def fetch(s: Settings) -> list[dict]:
    with tempfile.TemporaryFile() as f:
        async with httpx.AsyncClient(timeout=30, follow_redirects=True) as c:
            async with c.stream("GET", URL) as r:
                r.raise_for_status()
                async for part in r.aiter_bytes():
                    f.write(part)
        f.seek(0)
        # citirea durează câteva secunde; pe alt fir, ca pagina să răspundă între timp
        rows = await asyncio.to_thread(parse, f, s.config("epg"))
    if not rows:
        raise ValueError("programul nu conține canalele din config/epg.yaml")
    return rows
