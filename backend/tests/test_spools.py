import asyncio
import json
import sys

import pytest
from fastapi.testclient import TestClient

from cutia import app as appmod
from cutia.settings import Settings
from cutia.sources import spools

COLORS = ["#FFFFFF", "#000000", "#F72221", "#2850DF"]
FILE = "ECC2_0.4_capac_lumanare37.5_v2_Generic PLA _0.2_57m54s.gcode"


def snap(state="printing", progress=0, tray=-1, file=FILE, uuid="u1", colors=COLORS):
    return {"machine_status": {"progress": progress},
            "print_status": {"state": state, "filename": file, "uuid": uuid},
            "canvas_info": {"active_tray_id": tray, "canvas_list": [{"tray_list": [
                {"tray_id": i, "filament_color": c, "filament_type": "PLA", "status": 1} for i, c in enumerate(colors)]}]}}


# așa arată imprimanta după un print terminat: fără nume și fără uuid
END = snap("complete", 100, file="", uuid="")


def data(**grams):
    return {"slots": {n[1]: {"grams": g, "full": 1000, "color": COLORS[int(n[1]) - 1]} for n, g in grams.items()},
            "shelf": {}, "job": None, "log": []}


def run(d, *snaps, grams=32.0, colors=1):
    t = 1000.0
    for s in snaps:
        t += 15
        spools.step(d, s, t)
        if d["job"]:
            d["job"].update(grams=grams, colors=colors)
    return d


def test_names():
    assert spools.clean_name(FILE) == "capac lumanare37.5 v2"
    assert spools.clean_name("ECC2_0.4_Fulg Gloria_Generic PLA _0.2_20m47s.gcode") == "Fulg Gloria"
    assert spools.clean_name("orice.gcode") == "orice"
    assert [spools.color_name(c) for c in COLORS] == ["alb", "negru", "roșu", "albastru"]


def test_finished_print_is_subtracted_once():
    d = run(data(s4=720), snap(progress=1, tray=3), snap(progress=60, tray=3), END, END)
    assert d["slots"]["4"]["grams"] == 688 and d["job"] is None
    assert d["log"][0]["name"] == "capac lumanare37.5 v2" and d["log"][0]["parts"][0]["name"] == "albastru"
    assert len(d["log"]) == 1


def test_stopped_print_is_proportional():
    d = run(data(s4=720), snap(progress=10, tray=3), snap(progress=50, tray=3), snap("cancelled", 0, file="", uuid=""))
    assert d["slots"]["4"]["grams"] == 704 and d["log"][0]["stopped"] is True


def test_old_progress_100_at_start_is_ignored():
    d = run(data(s4=720), snap(progress=100, tray=3), snap(progress=0, tray=3), snap(progress=10, tray=3), snap("cancelled", 0))
    assert d["slots"]["4"]["grams"] == pytest.approx(716.8)


def test_single_color_ignores_previous_roll():
    # la început încă mai apare rola de dinainte
    d = run(data(s1=500, s4=720), snap(progress=1, tray=0), *[snap(progress=p, tray=3) for p in (2, 30, 60)], END)
    assert d["slots"]["1"]["grams"] == 500 and d["slots"]["4"]["grams"] == 688


def test_two_colors_split_by_time():
    d = run(data(s1=500, s3=300), *[snap(progress=p, tray=0) for p in (1, 20, 40)], snap(progress=60, tray=2), END,
            grams=8, colors=2)
    # prima citire se socotește 1 s: 31 s alb, 15 s roșu
    assert d["slots"]["1"]["grams"] + d["slots"]["3"]["grams"] == pytest.approx(792, abs=.2)
    assert d["slots"]["1"]["grams"] < 495 and d["slots"]["3"]["grams"] < 298


def test_missed_end_concludes_at_next_print():
    d = run(data(s4=720), snap(progress=98, tray=3), snap(progress=0, tray=3, uuid="u2"))
    assert d["slots"]["4"]["grams"] == 688 and d["job"]["key"] == "u2"


def test_unknown_grams_and_changed_color_leave_roll_alone():
    d = run(data(s4=720), snap(progress=50, tray=3), END, grams=None)
    assert d["slots"]["4"]["grams"] == 720 and d["log"][0]["grams"] is None
    other = COLORS[:3] + ["#00FF00"]
    d = run(data(s4=720), snap(progress=50, tray=3, colors=other), snap("complete", 100, colors=other))
    assert d["slots"]["4"]["grams"] == 720
    v = spools.view(d, snap("complete", 100, colors=other))["slots"][3]
    assert v["changed"] and v["grams"] is None


def test_view_notices():
    d = run(data(s3=85, s4=120), snap(progress=1, tray=3), snap(progress=10, tray=3), grams=189)
    v = spools.view(d, snap(progress=10, tray=3))
    assert v["notices"] == ["printul mai cere 170 g, pe albastru sunt ≈101 g", "roșu: mai sunt ≈85 g"]
    assert v["slots"][3]["active"] and v["slots"][0]["grams"] is None


@pytest.fixture
def client(tmp_path, monkeypatch):
    state = tmp_path / "state.json"
    state.write_text(json.dumps(END), encoding="utf-8")
    monkeypatch.setattr(appmod, "settings", Settings(env={"DATA_DIR": str(tmp_path), "PRINTER_STATE": str(state)}))
    c = TestClient(appmod.app)
    c.tmp, c.state = tmp_path, state
    return c


def test_change_roll_and_shelf(client):
    assert client.put("/api/role/4", json={"grams": 300}).json()["slots"][3]["grams"] == 300
    d = client.put("/api/raft/r1", json={"name": "albastru nou", "grams": 1000, "color": "#2850df"}).json()
    assert d["shelf"][0]["grams"] == 1000
    d = client.post("/api/role/4/schimba", json={"shelf_id": "r1", "keep_old": "r2"}).json()
    assert d["slots"][3]["grams"] == 1000
    assert [(r["id"], r["grams"], r["name"]) for r in d["shelf"]] == [("r2", 300, "albastru începută")]
    assert client.delete("/api/raft/r2").json()["shelf"] == []


def test_bad_input(client):
    assert client.put("/api/role/9", json={"grams": 300}).status_code == 400
    assert client.put("/api/role/1", json={"grams": -5}).status_code == 400
    assert client.post("/api/role/1/schimba", json={}).status_code == 400
    assert client.post("/api/role/1/schimba", json={"shelf_id": "nu"}).status_code == 400
    assert client.put("/api/raft/r1", json={"name": " ", "grams": 5}).status_code == 400


def test_weighing_during_print_counts_only_the_rest(client):
    s = appmod.settings
    d = run(data(), snap(progress=1, tray=3), snap(progress=50, tray=3))
    spools._save(s, d)
    client.state.write_text(json.dumps(snap(progress=50, tray=3)), encoding="utf-8")
    assert client.put("/api/role/4", json={"grams": 400}).json()["slots"][3]["grams"] == 400
    d = spools.load(s)
    spools.step(d, END, 2000)
    assert d["slots"]["4"]["grams"] == 384


def test_tick_asks_printer_tool(client):
    pkg = client.tmp / "printer"
    pkg.mkdir()
    (pkg / "__init__.py").write_text("")
    (pkg / "mqtt_client.py").write_text(
        f"def list_files(offset=0):\n    return [{{'filename': {FILE!r}, 'total_filament_used': 32.16, 'color_map': [1]}}]\n")
    s = appmod.settings
    s.env.update(OTTO_PYTHON=sys.executable, OTTO_WORKSPACE=str(client.tmp))
    client.put("/api/role/4", json={"grams": 100})

    async def go():
        for t, sn in ((1000, snap(progress=5, tray=3)), (1015, snap(progress=50, tray=3)), (1030, END)):
            client.state.write_text(json.dumps(sn), encoding="utf-8")
            await spools.tick(s, t)
    asyncio.run(go())
    assert spools.load(s)["slots"]["4"]["grams"] == pytest.approx(67.8)
