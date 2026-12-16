"""Linkuri către meciurile de pe Voyo (contul lui Cristi, deschis în browserul lui).

Playerul nu poate fi pus în pagină: Voyo interzice încadrarea (X-Frame-Options), iar clipurile
sunt protejate. Dar fiecare meci are pagina lui, /competitie/<comp>/meci/<nr>-<gazde>-<oaspeți>,
care apare când îl publică Voyo; adresa nu se poate ghici dinainte, deci o luăm din lista lor.
"""
import re
import unicodedata

import httpx

SITE = "https://voyo.protv.ro/sport/football"

# numele de la ESPN -> și alte feluri în care le scrie Voyo în adresă
ALT = {
    "paris-saint-germain": ["psg"], "stade-rennais": ["rennes"],
    "brighton-hove-albion": ["brighton"], "afc-bournemouth": ["bournemouth"],
    "leeds-united": ["leeds"], "newcastle-united": ["newcastle"],
    "tottenham-hotspur": ["tottenham"], "marseille": ["olympique-marseille"],
    "lyon": ["olympique-lyonnais"], "nottingham-forest": ["nottingham"],
    "ipswich-town": ["ipswich"], "coventry-city": ["coventry"], "hull-city": ["hull"],
}


def page(comp: str) -> str:
    return f"{SITE}/competitie/{comp}"


def slug(name: str) -> str:
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def _forms(team: str) -> list[str]:
    s = slug(team)
    return [s, re.sub(r"^(as|aj|afc|fc|rc|losc|ogc)-|-(fc|ac|afc)$", "", s), *ALT.get(s, [])]


def links(html: str, comp: str) -> dict[str, str]:
    """{„chelsea-liverpool": adresa}; la dubluri câștigă numărul mai mare (meciul mai nou)."""
    found = re.findall(rf"/competitie/{re.escape(comp)}/meci/(\d+)-([a-z0-9-]+)",
                       html.replace("\\u002F", "/"))
    return {name: f"{page(comp)}/meci/{n}-{name}" for n, name in sorted(found, key=lambda x: int(x[0]))}


def find(known: dict[str, str], home: str, away: str) -> str | None:
    return next((known[k] for h in _forms(home) for a in _forms(away)
                 if (k := f"{h}-{a}") in known), None)


async def fetch(c: httpx.AsyncClient, comp: str) -> dict[str, str]:
    """Lista de pe Voyo; dacă nu răspunde, rămânem fără linkuri, nu fără clasament."""
    try:
        r = await c.get(SITE, timeout=6)
        r.raise_for_status()
        return links(r.text, comp)
    except httpx.HTTPError:
        return {}
