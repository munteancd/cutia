"""Piesele pregătite pe laptop cu karaoke/karaoke.py: data/karaoke/<piesă>/{piesa.json, negativ_N.m4a, voce_N.m4a}."""
import json
import re
from pathlib import Path

from ..settings import ROOT

DIR = ROOT / "data" / "karaoke"


def songs() -> list[dict]:
    out = []
    for p in DIR.glob("*/piesa.json"):
        try:
            s = json.loads(p.read_text(encoding="utf-8"))
            out.append({"id": p.parent.name, "title": s["title"], "artist": s.get("artist", "")})
        except (OSError, ValueError, KeyError):
            continue  # se urcă chiar acum
    return sorted(out, key=lambda s: (s["title"].lower(), s["id"]))


def file(song: str, name: str) -> Path | None:
    if not re.fullmatch(r"[a-z0-9-]+", song) or not re.fullmatch(r"piesa\.json|(negativ|voce)_-?\d+\.m4a", name):
        return None
    p = DIR / song / name
    return p if p.is_file() else None
