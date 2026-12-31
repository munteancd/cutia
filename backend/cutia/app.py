import asyncio
from contextlib import asynccontextmanager
from datetime import datetime, timezone

import httpx
from urllib.parse import unquote

from fastapi import Body, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles

from .cache import cached, peek
from .settings import ROOT, Settings
from .sources import calendar, camera, diacritics, epg, football, notes, server, gmail, iptv, karakeep, karaoke, manyfold, modal_credit, otto, outside, parcels, pdfunlock, phone, pihole, printer, spools, studio, weather, youtube

settings = Settings.load()


async def _studio() -> dict:
    return await cached("studio", 10 * 60, lambda: studio.fetch(settings), timeout=30)


async def _colete() -> dict:
    return await cached("colete", 9 * 60, lambda: parcels.fetch(settings), timeout=120)


def _colete_view(events: list) -> dict:
    return parcels.view(events, parcels.dismissed(settings), datetime.now(timezone.utc))


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Ce merge și când nu e nimeni pe pagină: cifrele JcJ (la oră), coletele (la 10 minute), rolele (mereu)."""
    async def hourly():
        while True:
            await _studio()
            await asyncio.sleep(60 * 60)

    async def mails():
        while True:
            await _colete()
            await asyncio.sleep(10 * 60)
    tasks = [asyncio.create_task(hourly()), asyncio.create_task(mails()), asyncio.create_task(spools.watch(settings))]
    yield
    for t in tasks:
        t.cancel()


app = FastAPI(title="Cutia", lifespan=lifespan)

# căsuța de pe Acasă -> (fetch, cât timp e proaspătă valoarea, în secunde)
HOME_SOURCES = {
    "weather": (weather.fetch, 15 * 60),
    "outside": (outside.fetch, 10 * 60),
    "gmail": (gmail.fetch, 2 * 60),
    "otto": (otto.fetch, 30),
    "pihole": (pihole.fetch, 30),
    "printer": (printer.fetch, 30),
    "phone": (phone.fetch, 5 * 60),
    "youtube": (youtube.fetch, 60 * 60),
    "modal": (modal_credit.fetch, 60 * 60),
    "server": (server.fetch, 60),
    "calendar": (calendar.fetch, 15),
}
SPEAK = "/home/cristi/casa/anunta.sh"  # puntea Vocii casei spre boxa Nest


@app.get("/api/health")
async def health() -> dict:
    return {"ok": True}


@app.get("/api/home")
async def home() -> dict:
    names = list(HOME_SOURCES)
    envs = await asyncio.gather(*(
        cached(f"home:{n}", HOME_SOURCES[n][1],
               lambda f=HOME_SOURCES[n][0]: f(settings)) for n in names))
    out = dict(zip(names, envs))
    # din „Ieșim afară?”, pe Acasă ajung doar lucrurile de știut
    env = out.pop("outside")
    out["outside"] = outside.view(env["value"], datetime.now(timezone.utc))["notices"] if env["ok"] else []
    out["jcj_waiting"] = len(studio.waiting(settings) or [])
    v = _colete_view(peek("colete") or [])  # prima citire a mailurilor durează; pagina nu o așteaptă
    out["colete"] = {"ready": v["ready"], "way": v["way"]}
    out["role"] = spools.current(settings)["notices"]
    out["shortcuts"] = settings.config("shortcuts")
    return out


@app.get("/api/afara")
async def afara() -> dict:
    fetch, ttl = HOME_SOURCES["outside"]
    env = await cached("home:outside", ttl, lambda: fetch(settings))
    if env["ok"]:
        env["value"] = outside.view(env["value"], datetime.now(timezone.utc))
    return env


@app.get("/api/studio")
async def studio_view() -> dict:
    env = await _studio()
    if env["ok"]:
        env["value"] = studio.view(env["value"], datetime.now(timezone.utc))
    return {"stats": env, "waiting": studio.waiting(settings), "can_reply": studio.can_reply(settings)}


@app.post("/api/studio/raspuns/{code}")
async def studio_reply(code: int, request: Request, text: str | None = Body(None, embed=True, max_length=2000)) -> dict:
    """Postează public, ca „Județ cu Județ”; fără text = sare peste comentariu."""
    # antetul nu poate fi trimis de pe alt site, deci o pagină străină nu poate posta prin Cutia
    if request.headers.get("x-cutia") != "1":
        raise HTTPException(403, "doar din Cutia")
    if not studio.can_reply(settings):
        raise HTTPException(503, "de aici nu se poate posta, doar de pe server")
    if text is not None and not text.strip():
        raise HTTPException(400, "răspunsul e gol")
    try:
        return await studio.reply(settings, code, text and text.strip())
    except studio.Unknown:
        raise HTTPException(504, "Nu știu dacă s-a postat. Verifică pe YouTube înainte să încerci iar.")
    except OSError:
        raise HTTPException(502, "Unealta lui Otto nu pornește.")


@app.get("/api/bookmarks")
async def bookmarks() -> dict:
    return await cached("bookmarks", 10 * 60, lambda: karakeep.fetch(settings), timeout=15)


@app.get("/api/football")
async def leagues() -> list:
    return settings.config("leagues")


_live: set[int] = set()  # ligi cu un meci în desfășurare -> cache mai scurt


@app.get("/api/football/{league_id}")
async def league(league_id: int) -> dict:
    lg = next((x for x in settings.config("leagues") if x["id"] == league_id), None)
    if lg is None:
        raise HTTPException(404, "ligă necunoscută")
    ttl = 2 * 60 if league_id in _live else 10 * 60
    env = await cached(f"football:{league_id}", ttl,
                       lambda: football.fetch(settings, lg), timeout=10)
    if env["ok"]:
        (_live.add if env["value"]["live"] else _live.discard)(league_id)
    return env


@app.get("/api/radio")
async def radio() -> list:
    return [st | {"play": st["url"] if st["url"].startswith("https://")
                  else f"/api/radio/{i}/stream"}
            for i, st in enumerate(settings.config("radio"))]


@app.get("/api/radio/{idx}/stream")
async def radio_stream(idx: int):
    """Stream-urile http:// trec prin server, ca pagina https să le poată reda."""
    stations = settings.config("radio")
    if not 0 <= idx < len(stations) or not stations[idx]["url"].startswith("http://"):
        raise HTTPException(404, "stație necunoscută")
    client = httpx.AsyncClient(timeout=httpx.Timeout(10, read=None), follow_redirects=True)
    upstream = await client.send(client.build_request("GET", stations[idx]["url"]), stream=True)

    async def body():
        try:
            async for chunk in upstream.aiter_raw():
                yield chunk
        finally:
            await upstream.aclose()
            await client.aclose()

    media = upstream.headers.get("content-type", "audio/mpeg")
    return StreamingResponse(body(), media_type=media, headers={"Cache-Control": "no-store"})


@app.get("/api/print3d")
async def print3d() -> list:
    return settings.config("print3d")


@app.get("/api/colete")
async def colete() -> dict:
    env = await _colete()
    if env["ok"]:
        env["value"] = _colete_view(env["value"])
    return env


async def _took(uid: str, undo: bool) -> dict:
    try:
        parcels.dismiss(settings, uid, undo, datetime.now(timezone.utc))
    except ValueError as e:
        raise HTTPException(400, str(e))
    return await colete()


@app.put("/api/colete/{uid}/luat")
async def colete_took(uid: str) -> dict:
    return await _took(uid, False)


@app.delete("/api/colete/{uid}/luat")
async def colete_back(uid: str) -> dict:
    return await _took(uid, True)


@app.get("/api/role")
async def role_list() -> dict:
    return spools.current(settings)


def _role(change, *args) -> dict:
    try:
        change(settings, *args)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return spools.current(settings)


@app.put("/api/role/{n}")
async def role_set(n: str, grams: float = Body(..., embed=True)) -> dict:
    return _role(spools.set_slot, n, grams)


@app.post("/api/role/{n}/schimba")
async def role_change(n: str, grams: float | None = Body(None), shelf_id: str | None = Body(None),
                      keep_old: str | None = Body(None)) -> dict:
    return _role(spools.change_slot, n, grams, shelf_id, keep_old)


@app.put("/api/raft/{roll_id}")
async def shelf_save(roll_id: str, name: str = Body(..., max_length=100), grams: float = Body(...),
                     color: str = Body("", max_length=7)) -> dict:
    return _role(spools.save_shelf, roll_id, name, grams, color)


@app.delete("/api/raft/{roll_id}")
async def shelf_delete(roll_id: str) -> dict:
    return _role(spools.delete_shelf, roll_id)


@app.get("/api/jocuri")
async def jocuri() -> list:
    return settings.config("jocuri")


@app.get("/api/modele")
def modele() -> dict:
    return manyfold.latest(settings)


@app.get("/api/modele/{model_id}/poza")
def model_photo(model_id: int) -> Response:
    jpg = manyfold.photo(settings, model_id)
    if not jpg:
        raise HTTPException(404, "fără poză")
    return Response(jpg, media_type="image/jpeg", headers={"Cache-Control": "max-age=3600"})


@app.get("/api/tv")
async def tv() -> dict:
    return await cached("tv", 24 * 60 * 60, lambda: iptv.fetch(settings), timeout=30)


@app.get("/api/diseara")
async def diseara() -> dict:
    env = await cached("epg", 6 * 60 * 60, lambda: epg.fetch(settings), timeout=120)
    if env["ok"]:
        env["value"] = epg.tonight(env["value"], datetime.now(timezone.utc))
    return env



@app.post("/api/diacritice")
async def diacritice(text: str = Body(..., embed=True, max_length=20000)) -> dict:
    try:
        return {"text": await diacritics.restore(settings, text)}
    except (httpx.HTTPError, KeyError, IndexError, ValueError) as e:
        raise HTTPException(502, f"Gemini n-a putut pune diacriticele ({type(e).__name__})")



@app.get("/api/notes")
async def notes_list() -> list:
    return notes.all_notes(settings)


@app.put("/api/notes/{note_id}")
async def note_save(note_id: str, title: str = Body("", max_length=200),
                    body: str = Body("", max_length=200_000)) -> dict:
    try:
        return notes.save(settings, note_id, title, body)
    except ValueError:
        raise HTTPException(400, "id greșit")


@app.delete("/api/notes/{note_id}")
async def note_delete(note_id: str) -> dict:
    notes.delete(settings, note_id)
    return {"ok": True}


@app.get("/api/clip")
async def clip_get() -> dict:
    return notes.get_clip(settings)


@app.put("/api/clip")
async def clip_set(text: str = Body("", embed=True, max_length=200_000)) -> dict:
    return notes.set_clip(settings, text)


@app.get("/api/calendar")
async def calendar_list() -> list:
    return calendar.all_events(settings)


@app.put("/api/calendar/{event_id}")
async def calendar_save(event_id: str, date: str = Body(..., max_length=10), title: str = Body(..., max_length=300),
                        time: str = Body("", max_length=5), place: str = Body("", max_length=300)) -> dict:
    try:
        return calendar.save(settings, event_id, date, title, time, place)
    except ValueError:
        raise HTTPException(400, "eveniment greșit")


@app.delete("/api/calendar/{event_id}")
async def calendar_delete(event_id: str) -> dict:
    calendar.delete(settings, event_id)
    return {"ok": True}


@app.get("/api/printer/snapshot")
async def printer_snapshot() -> Response:
    try:
        jpg = await camera.snapshot(settings)
    except httpx.HTTPError:
        jpg = None
    if not jpg:
        raise HTTPException(502, "camera nu răspunde")
    return Response(jpg, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


async def _speak(text: str) -> str:
    p = await asyncio.create_subprocess_exec(settings.get("SPEAK_SCRIPT") or SPEAK, text,
                                             stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
    out, _ = await asyncio.wait_for(p.communicate(), 90)
    return out.decode(errors="replace").strip().splitlines()[-1] if out.strip() else "Gata."


@app.post("/api/speak")
async def speak(text: str = Body(..., embed=True, min_length=1, max_length=500)) -> dict:
    try:
        return {"message": await _speak(text)}
    except (OSError, asyncio.TimeoutError):
        raise HTTPException(502, "boxa nu răspunde")


PDF_MAX = 150 * 1024 * 1024


@app.post("/api/pdf/unlock")
async def pdf_unlock(request: Request) -> Response:
    """Corpul = PDF-ul; parola în antetul X-Pdf-Password (encodeURIComponent), nu în adresă."""
    data = await request.body()
    if len(data) > PDF_MAX:
        raise HTTPException(413, "PDF-ul e prea mare (peste 150 MB)")
    if not data.startswith(b"%PDF"):
        raise HTTPException(400, "fișierul nu e PDF")
    password = unquote(request.headers.get("x-pdf-password", ""))
    try:
        out, was = await asyncio.to_thread(pdfunlock.unlock, data, password)
    except pdfunlock.WrongPassword:
        raise HTTPException(401, "parola nu e bună" if password else "PDF-ul cere parolă")
    except Exception as e:
        raise HTTPException(400, f"PDF-ul nu se poate deschide ({type(e).__name__})")
    return Response(out, media_type="application/pdf", headers={"X-Was-Encrypted": "1" if was else "0"})


@app.get("/api/karaoke")
def karaoke_songs() -> list[dict]:
    return karaoke.songs()


@app.get("/api/karaoke/{song}/{name}")
def karaoke_file(song: str, name: str) -> FileResponse:
    path = karaoke.file(song, name)
    if not path:
        raise HTTPException(404, "nu există")
    return FileResponse(path, media_type="audio/mp4" if name.endswith(".m4a") else None, headers={"Cache-Control": "no-cache"})


class FreshStatic(StaticFiles):
    """Browserul întreabă de fiecare dată dacă fișierul s-a schimbat (304 dacă nu).

    Altfel, după un update, ține pagina veche și o amestecă cu fișiere noi."""

    async def get_response(self, path, scope):
        r = await super().get_response(path, scope)
        r.headers["Cache-Control"] = "no-cache"
        return r


app.mount("/", FreshStatic(directory=ROOT / "web", html=True), name="web")
