"""Studio JcJ: cifrele canalului „Județ cu Județ” și comentariile care așteaptă răspuns.

Cifrele vin din YouTube Data API, cu cheile pe care le are deja Otto (ca în youtube.py).
Vizionările episoadelor se notează din oră în oră în DATA_DIR/jcj.json, ca episoadele
să poată fi comparate la aceeași vârstă.

Comentariile și variantele de răspuns le scrie Otto în pending.json. Nu postăm noi:
chemăm unealta lui (judete_reply), care are lacătul, limita pe zi, paza contra
răspunsurilor duble și nota către Marty.
"""
import asyncio
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path

import httpx

from ..settings import ROOT, Settings, _read_env

API = "https://www.googleapis.com/youtube/v3/"
HOUR = 3600
DENSE = 15 * 24 * HOUR  # cât e nou, episodul se notează la oră; apoi o dată pe zi
GAP = 30 * HOUR         # peste o gaură mai mare între două notări nu ghicim
ROUGH = 3 * HOUR        # gaură mai mare de atât = cifră aproximativă
REPLY_TIMEOUT = 90


class Unknown(Exception):
    """Unealta n-a răspuns la timp: nu știm dacă răspunsul a ajuns pe YouTube."""


# ---- cifrele ----

def _ts(iso: str) -> float:
    return datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp()


def short_title(title: str) -> str:
    """„ALBA — cetatea-stea… | Județ cu Județ #1” → „Alba”."""
    head = title.split("—")[0].split("|")[0].replace("#shorts", "").strip()
    return head.title() if head.isupper() else head


def _seconds(duration: str) -> int:
    m = re.fullmatch(r"P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", duration or "")
    d, h, mi, s = (int(x or 0) for x in m.groups()) if m else (0, 0, 0, 0)
    return ((d * 24 + h) * 60 + mi) * 60 + s


def parse(items: list[dict]) -> list[dict]:
    """Clipurile publice, cele mai noi primele."""
    out = []
    for v in items:
        if v.get("status", {}).get("privacyStatus") != "public":
            continue
        sn, st = v["snippet"], v.get("statistics", {})
        out.append({
            "id": v["id"], "title": short_title(sn["title"]), "published": sn["publishedAt"],
            "short": "#shorts" in sn["title"].lower() or _seconds(v["contentDetails"].get("duration")) <= 60,
            "views": int(st.get("viewCount", 0)), "likes": int(st.get("likeCount", 0)),
            "comments": int(st.get("commentCount", 0))})
    return sorted(out, key=lambda v: v["published"], reverse=True)


def _history_file(s: Settings) -> Path:
    d = Path(s.get("DATA_DIR") or ROOT / "data")
    d.mkdir(parents=True, exist_ok=True)
    return d / "jcj.json"


def load_history(s: Settings) -> dict[str, list]:
    f = _history_file(s)
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}


def record(history: dict[str, list], videos: list[dict], now: float) -> bool:
    """Notează vizionările episoadelor; True dacă s-a adăugat ceva."""
    changed = False
    for v in videos:
        if v["short"]:
            continue
        pts = history.setdefault(v["id"], [])
        every = HOUR if now - _ts(v["published"]) < DENSE else 24 * HOUR
        if not pts or now - pts[-1][0] >= every - 600:
            pts.append([int(now), v["views"]])
            changed = True
    return changed


def at_age(points: list, published: float, age: float) -> dict | None:
    """Câte vizionări avea clipul la vârsta `age` (secunde); None dacă nu știm."""
    pts = [(published, 0)] + [(t, n) for t, n in points if t > published]
    when = published + age
    for (t0, n0), (t1, n1) in zip(pts, pts[1:]):
        if t0 <= when <= t1:
            if t1 - t0 > GAP:
                return None
            n = n0 + (n1 - n0) * (when - t0) / (t1 - t0)
            return {"views": round(n), "rough": t1 - t0 > ROUGH}
    return None


async def fetch(s: Settings) -> dict:
    henv = _read_env(Path(s.get("HERMES_ENV") or "~/.hermes/.env").expanduser())
    async with httpx.AsyncClient(timeout=10, base_url=API) as c:
        r = await c.post("https://oauth2.googleapis.com/token", data={
            "client_id": henv["YOUTUBE_CLIENT_ID_JCJ"], "client_secret": henv["YOUTUBE_CLIENT_SECRET_JCJ"],
            "refresh_token": henv["YOUTUBE_REFRESH_TOKEN_JCJ"], "grant_type": "refresh_token"})
        r.raise_for_status()
        c.headers["Authorization"] = f"Bearer {r.json()['access_token']}"

        async def get(what: str, **params) -> dict:
            r = await c.get(what, params=params)
            r.raise_for_status()
            return r.json()

        ch = (await get("channels", part="statistics,contentDetails", mine="true"))["items"][0]
        uploads, items, token = ch["contentDetails"]["relatedPlaylists"]["uploads"], [], {}
        while token is not None:
            page = await get("playlistItems", part="contentDetails", playlistId=uploads, maxResults=50, **token)
            ids = ",".join(i["contentDetails"]["videoId"] for i in page["items"])
            items += (await get("videos", part="snippet,statistics,status,contentDetails", id=ids))["items"]
            token = {"pageToken": page["nextPageToken"]} if page.get("nextPageToken") else None
    videos = parse(items)
    history = load_history(s)
    if record(history, videos, datetime.now(timezone.utc).timestamp()):
        f = _history_file(s)
        tmp = f.with_suffix(".tmp")
        tmp.write_text(json.dumps(history), encoding="utf-8")
        os.replace(tmp, f)
    return {"subs": int(ch["statistics"]["subscriberCount"]), "videos": videos, "history": history}


def view(raw: dict, now: datetime) -> dict:
    """Ce arată pagina: ultimul episod, comparat la aceeași vârstă, și toate clipurile."""
    episodes = [dict(v) for v in raw["videos"] if not v["short"]]
    for e in episodes:
        pts = raw["history"].get(e["id"], [])
        e["d2"], e["d7"] = (at_age(pts, _ts(e["published"]), d * 24 * HOUR) for d in (2, 7))
    same_age = []
    if episodes:
        age = now.timestamp() - _ts(episodes[0]["published"])
        for e in episodes[1:]:
            then = at_age(raw["history"].get(e["id"], []), _ts(e["published"]), age)
            if then:
                same_age.append({"title": e["title"], **then})
    return {"subs": raw["subs"], "episodes": episodes, "same_age": same_age[:3],
            "shorts": [v for v in raw["videos"] if v["short"]]}


# ---- comentariile ----

def waiting(s: Settings) -> list[dict] | None:
    """Comentariile fără răspuns, cele mai noi primele; None dacă lista nu se poate citi."""
    f = Path(s.get("JCJ_PENDING") or "~/.hermes/youtube/judete/pending.json").expanduser()
    try:
        items = json.loads(f.read_text(encoding="utf-8"))
    except (OSError, ValueError):  # lipsește sau Otto tocmai scrie în ea
        return None
    keys = ("code", "id", "video_id", "video_title", "author", "text", "parent_text", "options", "published")
    return [{k: e.get(k) for k in keys} for e in reversed(items) if e.get("status") == "awaiting"]


def can_reply(s: Settings) -> bool:
    return bool(s.get("JCJ_REPLY_DIR") and s.get("JCJ_REPLY_PYTHON") and s.get("JCJ_REPLY_WHO"))


_running: set[asyncio.Task] = set()


async def _run(s: Settings, command: str) -> str:
    p = await asyncio.create_subprocess_exec(
        s.get("JCJ_REPLY_PYTHON"), "-m", "youtube_comments.judete_reply",
        "--who", s.get("JCJ_REPLY_WHO"), command, cwd=s.get("JCJ_REPLY_DIR"),
        env={**os.environ, "PYTHONIOENCODING": "utf-8"},
        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
    out, _ = await p.communicate()
    return out.decode("utf-8", errors="replace").strip()


async def reply(s: Settings, code: int, text: str | None) -> dict:
    """Postează `text` la comentariul `code`; None = îl sărim. Întoarce ce spune unealta."""
    task = asyncio.create_task(_run(s, f"j{code} skip" if text is None else f"j{code}: {text}"))
    _running.add(task)  # dacă durează prea mult o lăsăm să termine, nu o tăiem la jumătate
    task.add_done_callback(_running.discard)
    try:
        message = await asyncio.wait_for(asyncio.shield(task), REPLY_TIMEOUT)
    except asyncio.TimeoutError:
        raise Unknown
    return {"ok": message.startswith(("✅", "↩️")), "message": message or "Unealta lui Otto n-a spus nimic."}
