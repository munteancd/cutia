"""Ultimele modele din Manyfold (biblioteca 3D), doar în citire: baza lui SQLite + „00 poza.png” din folderul modelului."""
import io
import sqlite3
from contextlib import closing
from pathlib import Path

from PIL import Image

from ..settings import Settings

PHOTO = "00 poza.png"
URL = "http://192.168.0.106:3214"


def _db(s: Settings) -> sqlite3.Connection:
    path = Path(s.get("MANYFOLD_DIR") or "/nu-e-setat") / "config" / "manyfold.sqlite3"
    return sqlite3.connect(f"{path.as_uri() if path.is_absolute() else path.absolute().as_uri()}?mode=ro", uri=True, timeout=2)


def _photo_file(s: Settings, path: str) -> Path | None:
    lib = (Path(s.get("MANYFOLD_DIR")) / "biblioteca").resolve()
    f = (lib / path / PHOTO).resolve()
    return f if f.is_relative_to(lib) and f.is_file() else None


def latest(s: Settings, n: int = 4) -> dict:
    try:
        with closing(_db(s)) as db:
            total = db.execute("select count(*) from models").fetchone()[0]
            rows = db.execute("select id, public_id, name, path from models order by created_at desc limit ?", (n,)).fetchall()
    except sqlite3.Error:
        return {"total": 0, "models": []}
    base = s.get("MANYFOLD_URL", URL)
    return {"total": total, "models": [
        {"id": i, "name": name, "url": f"{base}/models/{pid}",
         "photo": f"/api/modele/{i}/poza" if _photo_file(s, path) else None} for i, pid, name, path in rows]}


def photo(s: Settings, model_id: int) -> bytes | None:
    try:
        with closing(_db(s)) as db:
            row = db.execute("select path from models where id = ?", (model_id,)).fetchone()
    except sqlite3.Error:
        return None
    f = row and _photo_file(s, row[0])
    if not f:
        return None
    with Image.open(f) as im:
        im = im.convert("RGBA")
        im.thumbnail((480, 480))
        flat = Image.new("RGB", im.size, "white")
        flat.paste(im, mask=im.getchannel("A"))
    out = io.BytesIO()
    flat.save(out, "JPEG", quality=82)
    return out.getvalue()
