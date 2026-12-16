"""„Ieșim afară?”: ploaia din sfert în sfert, aerul, soarele, polenul și avertizările ANM.

`fetch` aduce datele brute (stau în cache), `view` le traduce la fiecare cerere,
ca orele să fie mereu față de acum. O sursă căzută rămâne None, nu „nimic”.
"""
import asyncio
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta
from html import unescape
from zoneinfo import ZoneInfo

import httpx

from ..settings import Settings
from .weather import LAT, LON

RO = ZoneInfo("Europe/Bucharest")
QUARTER = timedelta(minutes=15)
SOON = timedelta(hours=2)
SHOWN = 12             # sferturi de oră arătate pe pagină (3 ore)
WET = 0.1              # mm într-un sfert de oră
BAD_AIR, STRONG_UV, MUCH_POLLEN = 60, 6, 50
POLLEN = {"ragweed_pollen": "ambrozie", "grass_pollen": "graminee", "birch_pollen": "mesteacăn",
          "alder_pollen": "arin", "mugwort_pollen": "pelin"}
ANM = ("https://www.meteoromania.ro/avertizari-nowcasting-xml.php",
       "https://www.meteoromania.ro/avertizari-xml.php")
_LETTERS = str.maketrans("şţŞŢ ", "șțȘȚ ")
# ANM scrie zonele ca text; „nord-vestul țării” nu înseamnă Timiș
_HERE = re.compile(r"\btimiș|\bbanat|(?<![\w-])(sud-)?vestul (și \w+ )?țării|jumătatea (de vest|vestică)|"
                   r"(toată|întreaga|cea mai mare parte a) ț[aă]r", re.I)


def _clean(s: str | None) -> str:
    return " ".join(re.sub(r"<[^>]+>", " ", unescape(s or "")).translate(_LETTERS).split()).rstrip(" ;.")


def parse_anm(xml: str | bytes) -> list[dict]:
    out = []
    for a in ET.fromstring(xml).iter("avertizare"):
        zone = _clean(a.get("zona") or a.get("zonaAfectata"))
        where = zone if a.get("zona") else f"{zone} {_clean(a.get('mesaj'))}"
        until = a.get("dataSfarsit") or a.get("dataExpirarii")
        out.append({
            "here": bool(_HERE.search(where)),
            "what": _clean(a.get("semnalare") or a.get("fenomeneVizate")) or _clean(a.get("numeTipMesaj")),
            "zone": re.split(r":|, respectiv", zone)[0].strip(),
            "color": _clean(a.get("numeCuloare")),
            "until": datetime.fromisoformat(until).replace(tzinfo=RO).isoformat() if until else None,
        })
    return out


async def fetch(s: Settings) -> dict:
    where = {"latitude": LAT, "longitude": LON, "timezone": "Europe/Bucharest"}

    async def forecast(c):
        r = await c.get("https://api.open-meteo.com/v1/forecast", params={
            **where, "current": "apparent_temperature", "minutely_15": "precipitation,snowfall",
            "forecast_minutely_15": 24, "hourly": "uv_index", "forecast_hours": 6})
        r.raise_for_status()
        return r.json()

    async def air(c):
        r = await c.get("https://air-quality-api.open-meteo.com/v1/air-quality", params={
            **where, "current": ",".join(["european_aqi", *POLLEN])})
        r.raise_for_status()
        return r.json()["current"]

    async def anm(c):
        rs = await asyncio.gather(*(c.get(u) for u in ANM))
        for r in rs:
            r.raise_for_status()
        return [a for r in rs for a in parse_anm(r.content)]

    async with httpx.AsyncClient(timeout=3.5, follow_redirects=True) as c:
        f, a, w = await asyncio.gather(forecast(c), air(c), anm(c), return_exceptions=True)
    if isinstance(f, BaseException):
        raise f
    return {"forecast": f, "air": None if isinstance(a, BaseException) else a,
            "anm": None if isinstance(w, BaseException) else w}


def _hm(t: datetime) -> str:
    return t.strftime("%H:%M")


def _rain(m: dict, now: datetime) -> list[dict]:
    """Valoarea de la 14:15 e suma dintre 14:00 și 14:15, deci sfertul începe la 14:00."""
    out = []
    for t, mm, snow in zip(m["time"], m["precipitation"], m["snowfall"]):
        start = datetime.fromisoformat(t).replace(tzinfo=RO) - QUARTER
        if start + QUARTER > now:
            out.append({"start": start, "mm": mm or 0.0, "snow": (snow or 0) > 0})
    return out[:SHOWN]


def _air_word(i: float) -> str:
    for top, word in ((20, "bun"), (40, "acceptabil"), (60, "moderat"), (80, "prost"), (100, "foarte prost")):
        if i <= top:
            return word
    return "extrem de prost"


def _uv_word(i: float) -> str:
    return "slab" if i < 3 else "moderat" if i < 6 else "puternic" if i < 8 else "foarte puternic"


def view(raw: dict, now: datetime) -> dict:
    now = now.astimezone(RO)
    f = raw["forecast"]
    rain = _rain(f["minutely_15"], now)
    feels = f["current"]["apparent_temperature"]
    hour = now.strftime("%Y-%m-%dT%H:00")
    uv = next((u for t, u in zip(f["hourly"]["time"], f["hourly"]["uv_index"]) if t == hour), None)
    notices: list[str] = []

    wet = next((r for r in rain if r["mm"] >= WET), None)
    verdict = ""
    if wet and wet["start"] <= now:
        dry = next((r for r in rain if r["start"] > wet["start"] and r["mm"] < WET), None)
        text = ("Ninge" if wet["snow"] else "Plouă") + (f" până la {_hm(dry['start'])}" if dry else "")
        notices.append(text)
        verdict = f"Mai bine așteptați. {text}{'' if dry else ' în următoarele 3 ore'}."
    elif wet:
        if wet["start"] < now + SOON:
            notices.append(f"{'Ninsoare' if wet['snow'] else 'Ploaie'} de la {_hm(wet['start'])}")
        verdict = f"Da, dar {'ninge' if wet['snow'] else 'plouă'} de la {_hm(wet['start'])}."
    elif rain:
        verdict = f"Da, fără ploaie până la {_hm(rain[-1]['start'] + QUARTER)}."

    anm = raw["anm"]
    if anm is not None:
        anm = [a for a in anm if not a["until"] or datetime.fromisoformat(a["until"]) > now]
        for a in anm:
            if a["here"]:
                end = datetime.fromisoformat(a["until"]) if a["until"] else None
                day = "" if not end or end.date() == now.date() else f"{end.day}.{end.month:02d}, "
                notices.append(f"ANM: {a['what']}" + (f", până la {day}{_hm(end)}" if end else ""))
        if any(a["here"] for a in anm):
            verdict = "Atenție, e avertizare ANM pentru zona voastră. " + verdict

    air = pollen = None
    if raw["air"] is not None:
        aqi = raw["air"].get("european_aqi")
        if aqi is not None:
            air = {"index": aqi, "word": _air_word(aqi)}
            if aqi > BAD_AIR:
                notices.append(f"Aer prost ({aqi})")
                verdict += " Aerul e prost, nu stați mult."
    if uv is not None and uv >= STRONG_UV:
        notices.append(f"Soare puternic (UV {uv:.0f})")
        verdict += " Soarele e puternic: șapcă și cremă."
    if raw["air"] is not None:
        values = [(name, raw["air"].get(k)) for k, name in POLLEN.items()]
        if any(v is not None for _, v in values):
            pollen = [{"name": n, "value": v} for n, v in values if v and v >= 1]
            much = [n for n, v in values if v and v >= MUCH_POLLEN]
            if much:
                notices.append("Mult polen: " + ", ".join(much))

    if feels <= -10:
        verdict += " E ger, doar puțin."
    elif feels >= 35:
        verdict += " E caniculă, mai bine pe seară."
    return {"verdict": verdict.strip(), "feels": feels, "notices": notices,
            "rain": [{"at": _hm(r["start"]), "mm": r["mm"], "snow": r["snow"]} for r in rain],
            "air": air, "uv": None if uv is None else {"index": uv, "word": _uv_word(uv)},
            "pollen": pollen, "anm": anm}
