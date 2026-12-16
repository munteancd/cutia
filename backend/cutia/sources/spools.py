"""Rolele mele: câte grame mai sunt pe fiecare rolă.

Imprimanta nu știe cât a rămas, dar spune câte grame cere fiecare fișier (lista ei de
fișiere, citită cu unealta lui Otto) și din ce rolă trage (PRINTER_STATE). `watch` se uită
la fiecare 15 secunde și, când un print se termină, scade gramele din rolele folosite.
Doar citim: nu pornim și nu oprim nimic.

La un print în mai multe culori știm doar totalul; îl împărțim după cât timp a tras din
fiecare rolă. La unul oprit, scădem proporțional cu cât s-a făcut.
"""
import asyncio
import json
import os
import re
import threading
import time
from pathlib import Path

from ..settings import ROOT, Settings

TICK = 15
LOW = 100            # sub atâtea grame, rola apare pe Acasă
LOG = 12
RETRY = 120          # dacă imprimanta n-a dat gramele, mai întrebăm după atâtea secunde
ACTIVE = ("printing", "paused")
DONE = ("complete", "completed", "done", "finish", "finished")
STOPPED = ("cancelled", "canceled", "cancel", "stopped", "stop", "error", "failed", "failure", "standby")
ID = re.compile(r"[A-Za-z0-9_-]{1,40}")
PALETTE = {
    "negru": (0, 0, 0), "alb": (255, 255, 255), "gri": (128, 128, 128), "roșu": (255, 0, 0),
    "roz": (255, 105, 180), "portocaliu": (255, 165, 0), "galben": (255, 255, 0), "verde": (0, 128, 0),
    "albastru": (0, 0, 255), "bleu": (135, 206, 235), "mov": (128, 0, 128), "maro": (139, 69, 19),
    "auriu": (255, 215, 0), "argintiu": (192, 192, 192)}

_lock = threading.Lock()

# rulat cu Python-ul lui Otto, din folderul lui; doar citește lista de fișiere a imprimantei
_LOOKUP = """
import json, sys
from printer import mqtt_client
for off in range(0, 1000, 20):
    files = mqtt_client.list_files(offset=off)
    hit = next((f for f in files if f.get("filename") == sys.argv[1]), None)
    if hit or len(files) < 20:
        break
print("GRAME" + json.dumps(hit and {"grams": hit.get("total_filament_used"), "colors": len(hit.get("color_map") or [])}))
"""


# ---- fișierul cu role ----

def _file(s: Settings) -> Path:
    d = Path(s.get("DATA_DIR") or ROOT / "data")
    d.mkdir(parents=True, exist_ok=True)
    return d / "role.json"


def load(s: Settings) -> dict:
    f = _file(s)
    data = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    return {"slots": {}, "shelf": {}, "job": None, "log": [], **data}


def _save(s: Settings, data: dict) -> None:
    f = _file(s)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, f)


def snapshot(s: Settings) -> dict:
    try:
        return json.loads(Path(s.get("PRINTER_STATE") or "/nonexistent").expanduser().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


# ---- ce spune imprimanta ----

def color_name(hex_color: str | None) -> str:
    m = re.fullmatch(r"#?([0-9a-fA-F]{6})", (hex_color or "").strip())
    if not m:
        return "?"
    rgb = bytes.fromhex(m.group(1))
    return min(PALETTE, key=lambda n: sum((a - b) ** 2 for a, b in zip(PALETTE[n], rgb)))


def trays(snap: dict) -> list[dict]:
    canvases = (snap.get("canvas_info") or {}).get("canvas_list") or []
    return [{"n": str(t.get("tray_id", i) + 1), "color": (t.get("filament_color") or "").upper(),
             "type": t.get("filament_type") or "?", "present": bool(t.get("status"))}
            for i, t in enumerate((canvases[0].get("tray_list") if canvases else None) or [])]


def _active(snap: dict) -> str | None:
    tid = (snap.get("canvas_info") or {}).get("active_tray_id", -1)
    return str(tid + 1) if isinstance(tid, int) and tid >= 0 else None


def clean_name(filename: str) -> str:
    """„ECC2_0.4_capac_v2_Generic PLA _0.2_57m54s.gcode” → „capac v2”."""
    name = re.sub(r"\.gcode(\.3mf)?$", "", filename)
    name = re.sub(r"^ECC2?_[\d.]+_", "", name)
    name = re.sub(r"_[^_]+_[\d.]+_(?:\d+[dhms])+$", "", name)
    return name.replace("_", " ").strip() or filename


# ---- socoteala ----

def shares(job: dict) -> dict[str, float]:
    """Ce parte din grame revine fiecărei role, după cât a tras din ea."""
    top = sorted(job["secs"].items(), key=lambda kv: -kv[1])[:max(1, job.get("colors") or 1)]
    total = sum(v for _, v in top)
    return {n: v / total for n, v in top} if total else {}


def _used(job: dict, n: str, progress: float) -> float:
    """Grame consumate din rola n; ce s-a tras înainte de o cântărire nu se mai scade."""
    part = max(0.0, progress - job["since"].get(n, 0)) / 100
    return (job.get("grams") or 0) * shares(job).get(n, 0) * part


def _finish(data: dict, snap: dict, complete: bool, now: float) -> None:
    job, data["job"] = data["job"], None
    progress = 100 if complete else job["progress"]
    if not complete and not progress:
        return  # oprit înainte să înceapă
    parts = {n: round((job.get("grams") or 0) * sh * progress / 100, 1) for n, sh in shares(job).items()}
    colors = {t["n"]: t["color"] for t in trays(snap)}
    for n in parts:
        slot = data["slots"].get(n)
        if slot and slot["color"] == colors.get(n, slot["color"]):
            slot["grams"] = max(0, round(slot["grams"] - _used(job, n, progress), 1))
    data["log"] = [{"name": clean_name(job["file"]), "at": int(now), "stopped": not complete,
                    "grams": round(job["grams"] * progress / 100, 1) if job.get("grams") else None,
                    "parts": [{"color": colors.get(n, ""), "name": color_name(colors.get(n)), "grams": g}
                              for n, g in parts.items()]}, *data["log"]][:LOG]


def step(data: dict, snap: dict, now: float) -> bool:
    """Un pas al urmăririi; modifică `data`. True dacă e ceva de salvat."""
    ps = snap.get("print_status") or {}
    state, progress = str(ps.get("state") or "").lower(), (snap.get("machine_status") or {}).get("progress")
    job = data["job"]
    if state in ACTIVE and ps.get("filename"):
        key = ps.get("uuid") or f"{ps['filename']}:{ps.get('file_create_time')}"
        if job and job["key"] != key:  # am pierdut sfârșitul celui dinainte
            _finish(data, snap, job["progress"] >= 95, now)
            job = None
        if not job:
            job = data["job"] = {"key": key, "file": ps["filename"], "grams": None, "colors": 1,
                                 "progress": 0, "fresh": False, "secs": {}, "since": {}, "seen": now, "asked": 0}
        # la pornire mai stă o clipă progresul 100 de la printul trecut
        if progress is not None and (job["fresh"] or progress < 99):
            job["fresh"] = True
            job["progress"] = max(job["progress"], progress)
        n = _active(snap)
        if n and state == "printing" and job["progress"] > 0:
            job["secs"][n] = job["secs"].get(n, 0) + min(max(now - job["seen"], 1), 4 * TICK)
        job["seen"] = now
        return True
    if job and state in DONE + STOPPED:
        _finish(data, snap, state in DONE, now)
        return True
    return False


async def lookup(s: Settings, filename: str) -> dict | None:
    """Gramele și numărul de culori ale unui fișier de pe imprimantă; None dacă nu răspunde."""
    py, cwd = s.get("OTTO_PYTHON"), s.get("OTTO_WORKSPACE")
    if not py or not cwd:
        return None
    p = await asyncio.create_subprocess_exec(py, "-c", _LOOKUP, filename, cwd=cwd,
                                             env={**os.environ, "PYTHONPATH": cwd, "PYTHONIOENCODING": "utf-8"},
                                             stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
    try:
        out, _ = await asyncio.wait_for(p.communicate(), 90)
    except asyncio.TimeoutError:
        p.kill()
        return None
    line = next((x for x in out.decode("utf-8", "replace").splitlines() if x.startswith("GRAME")), None)
    hit = json.loads(line[5:]) if line else None
    return hit if hit and hit.get("grams") else None


async def tick(s: Settings, now: float) -> None:
    with _lock:
        data = load(s)
        job = data["job"]
        ask = job and not job.get("grams") and now - job["asked"] >= RETRY
        if ask:
            job["asked"] = now
        key, name = (job["key"], job["file"]) if job else (None, None)
    info = await lookup(s, name) if ask else None  # înainte de pas, ca un print abia terminat să aibă grame
    with _lock:
        data = load(s)
        if ask and data["job"] and data["job"]["key"] == key:
            data["job"]["asked"] = now
            if info:
                data["job"].update(grams=info["grams"], colors=max(1, info["colors"]))
        if step(data, snapshot(s), now) or ask:
            _save(s, data)


async def watch(s: Settings) -> None:
    while True:
        try:
            await tick(s, time.time())
        except Exception as e:  # noqa: BLE001 — o citire ratată nu oprește urmărirea
            print(f"[role] {type(e).__name__}: {e}", flush=True)
        await asyncio.sleep(TICK)


# ---- ce schimbă Cristi ----

def _grams(g: float) -> float:
    if not 0 <= g <= 10000:
        raise ValueError("grame greșite")
    return round(float(g), 1)


def _put(data: dict, snap: dict, n: str, grams: float, full: float) -> None:
    tray = next((t for t in trays(snap) if t["n"] == n), None)
    if tray is None:
        raise ValueError("nu există rola asta")
    data["slots"][n] = {"grams": grams, "full": full, "color": tray["color"]}
    if data["job"]:
        data["job"]["since"][n] = data["job"]["progress"]


def set_slot(s: Settings, n: str, grams: float) -> None:
    """Corectează: câte grame sunt acum pe rola n."""
    with _lock:
        data, grams = load(s), _grams(grams)
        old = data["slots"].get(n) or {}
        _put(data, snapshot(s), n, grams, max(grams, old.get("full", 1000)))
        _save(s, data)


def change_slot(s: Settings, n: str, grams: float | None, shelf_id: str | None, keep_old: str | None) -> None:
    """Rolă nouă în locul n: de pe raft sau cu `grams`; `keep_old` = id-ul sub care cea veche merge pe raft."""
    with _lock:
        data, snap, now = load(s), snapshot(s), time.time()
        old = data["slots"].get(n)
        if shelf_id is not None:
            if shelf_id not in data["shelf"]:
                raise ValueError("rola nu mai e pe raft")
            grams = data["shelf"].pop(shelf_id)["grams"]
        grams = _grams(grams if grams is not None else -1)
        if keep_old is not None and old:
            if not ID.fullmatch(keep_old):
                raise ValueError("id greșit")
            left = live(data, n)
            data["shelf"][keep_old] = {"name": f"{color_name(old['color'])} începută", "color": old["color"],
                                       "grams": left, "updated": now}
        _put(data, snap, n, grams, max(grams, 1000))
        _save(s, data)


def save_shelf(s: Settings, roll_id: str, name: str, grams: float, color: str = "") -> None:
    if not ID.fullmatch(roll_id) or not name.strip() or (color and not re.fullmatch(r"#[0-9a-fA-F]{6}", color)):
        raise ValueError("rolă greșită")
    with _lock:
        data = load(s)
        data["shelf"][roll_id] = {"name": name.strip(), "color": color.upper(), "grams": _grams(grams), "updated": time.time()}
        _save(s, data)


def delete_shelf(s: Settings, roll_id: str) -> None:
    with _lock:
        data = load(s)
        data["shelf"].pop(roll_id, None)
        _save(s, data)


# ---- ce arată pagina ----

def live(data: dict, n: str) -> float:
    """Grame pe rola n chiar acum, cu tot cu ce s-a tras la printul în curs."""
    used = _used(data["job"], n, data["job"]["progress"]) if data["job"] else 0
    return max(0, round(data["slots"][n]["grams"] - used, 1))


def view(data: dict, snap: dict) -> dict:
    job, active, slots = data["job"], _active(snap), []
    for t in trays(snap):
        rec = data["slots"].get(t["n"])
        # altă culoare decât la ultima notare = s-a pus altă rolă, deci gramele vechi nu mai sunt bune
        changed = bool(rec) and rec["color"] != t["color"]
        known = bool(rec) and not changed and t["present"]
        grams = live(data, t["n"]) if known else None
        slots.append({**t, "name": color_name(t["color"]), "grams": grams, "full": rec["full"] if known else None,
                      "changed": changed, "active": t["n"] == active, "low": known and grams < LOW})
    notices = [f"{x['name']}: mai sunt ≈{round(x['grams'])} g" for x in slots if x["low"]]
    if job and job.get("grams") and (job.get("colors") or 1) == 1:
        for n in shares(job):
            x = next((x for x in slots if x["n"] == n and x["grams"] is not None), None)
            need = job["grams"] * (100 - job["progress"]) / 100
            if x and need > x["grams"]:
                notices = [f"printul mai cere {round(need)} g, pe {x['name']} sunt ≈{round(x['grams'])} g",
                           *(m for m in notices if not m.startswith(x["name"] + ":"))]
    shelf = sorted(({"id": k, **v} for k, v in data["shelf"].items()), key=lambda r: r["name"])
    return {"slots": slots, "shelf": shelf, "log": data["log"], "notices": notices,
            "job": job and {"name": clean_name(job["file"]), "grams": job["grams"], "progress": round(job["progress"])}}


def current(s: Settings) -> dict:
    with _lock:
        data = load(s)
    return view(data, snapshot(s))
