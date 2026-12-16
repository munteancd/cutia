import asyncio
import json
import sys
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from cutia import app as appmod
from cutia import cache
from cutia.settings import Settings
from cutia.sources import studio

DAY = 24 * 3600
PUB = "2026-12-14T15:00:00Z"
T0 = studio._ts(PUB)

# unealta lui Otto, jucată: scrie ce a primit și spune ce i se cere
FAKE = """import sys, pathlib
cmd = sys.argv[-1]
pathlib.Path("primit.txt").write_text(cmd, encoding="utf-8")
print("↩️ j7 sărit." if "skip" in cmd else "j7 e deja rezolvat: Marty a postat." if "târziu" in cmd else "✅ Postat la j7")
"""


def video(id, title, published, duration="PT11M", views="10", privacy="public"):
    return {"id": id, "snippet": {"title": title, "publishedAt": published}, "statistics": {"viewCount": views},
            "contentDetails": {"duration": duration}, "status": {"privacyStatus": privacy}}


def test_parse_public_only_newest_first():
    out = studio.parse([
        video("a", "ALBA — cetatea-stea | Județ cu Județ #1", "2026-09-29T14:00:00Z"),
        video("b", "Cine? #shorts", PUB, "PT37S"),
        video("c", "CLUJ — programat", "2026-12-15T10:00:00Z", privacy="private")])
    assert [(v["id"], v["title"], v["short"]) for v in out] == [("b", "Cine?", True), ("a", "Alba", False)]


def test_record_hourly_then_daily_without_shorts():
    h, new = {}, {"id": "a", "short": False, "published": PUB, "views": 5}
    short = {"id": "s", "short": True, "published": PUB, "views": 5}
    assert studio.record(h, [new, short], T0 + 3600)
    assert not studio.record(h, [new], T0 + 3600 + 600)   # prea devreme
    assert studio.record(h, [new], T0 + 2 * 3600)
    assert studio.record(h, [new], T0 + 20 * DAY)
    assert not studio.record(h, [new], T0 + 20 * DAY + 5 * 3600)
    assert list(h) == ["a"] and len(h["a"]) == 3


def test_at_age():
    hourly = [[T0 + 2 * DAY - 1800, 100], [T0 + 2 * DAY + 1800, 200]]
    assert studio.at_age([[T0 + DAY, 50], *hourly], T0, 2 * DAY) == {"views": 150, "rough": False}
    assert studio.at_age([[T0 + DAY, 50], [T0 + 2 * DAY, 90]], T0, 1.5 * DAY) == {"views": 70, "rough": True}
    assert studio.at_age([[T0 + 5 * DAY, 500]], T0, 2 * DAY) is None   # n-am notat atunci
    assert studio.at_age([[T0 + DAY, 50]], T0, 2 * DAY) is None        # încă n-are 2 zile
    assert studio.at_age([], T0, DAY) is None


def test_view_compares_at_same_age():
    old = "2026-12-07T15:00:00Z"
    o = studio._ts(old)
    raw = {"subs": 190, "videos": studio.parse([video("n", "NOU — x", PUB), video("v", "VECHI — y", old)]),
           "history": {"v": [[o + DAY, 100], [o + 2 * DAY, 300]]}}
    v = studio.view(raw, datetime.fromtimestamp(T0 + DAY, timezone.utc))
    assert v["same_age"] == [{"title": "Vechi", "views": 100, "rough": True}]
    assert v["episodes"][1]["d2"]["views"] == 300 and v["episodes"][0]["d2"] is None


@pytest.fixture
def client(tmp_path, monkeypatch):
    cache.clear()
    pkg = tmp_path / "youtube_comments"
    pkg.mkdir()
    (pkg / "__init__.py").write_text("")
    (pkg / "judete_reply.py").write_text(FAKE, encoding="utf-8")
    pending = tmp_path / "pending.json"
    pending.write_text(json.dumps([
        {"code": 1, "status": "posted", "text": "vechi"}, {"code": 2, "status": "awaiting", "text": "a"},
        {"code": 7, "status": "awaiting", "text": "b", "options": ["x"]}]), encoding="utf-8")
    monkeypatch.setattr(appmod, "settings", Settings(env={
        "JCJ_PENDING": str(pending), "JCJ_REPLY_DIR": str(tmp_path), "JCJ_REPLY_PYTHON": sys.executable,
        "JCJ_REPLY_WHO": "40700000000", "HERMES_ENV": str(tmp_path / "lipsă"), "DATA_DIR": str(tmp_path)}))
    c = TestClient(appmod.app)
    c.tmp = tmp_path
    return c


H = {"X-Cutia": "1"}


def test_studio_lists_waiting_even_without_stats(client):
    d = client.get("/api/studio").json()
    assert d["stats"]["ok"] is False
    assert [c["code"] for c in d["waiting"]] == [7, 2] and d["can_reply"] is True


def test_waiting_unreadable(client):
    (client.tmp / "pending.json").write_text('[{"cod')
    assert client.get("/api/studio").json()["waiting"] is None


def test_reply_posts_exact_text(client):
    r = client.post("/api/studio/raspuns/7", json={"text": " Mulțumim!\nDin ce județ? "}, headers=H).json()
    assert r["ok"] is True
    assert (client.tmp / "primit.txt").read_text(encoding="utf-8") == "j7: Mulțumim!\nDin ce județ?"


def test_skip_and_already_answered(client):
    assert client.post("/api/studio/raspuns/7", json={"text": None}, headers=H).json()["ok"] is True
    assert (client.tmp / "primit.txt").read_text(encoding="utf-8") == "j7 skip"
    r = client.post("/api/studio/raspuns/7", json={"text": "târziu"}, headers=H).json()
    assert r["ok"] is False and "Marty" in r["message"]


def test_reply_refused(client, monkeypatch):
    url = "/api/studio/raspuns/7"
    assert client.post(url, json={"text": "x"}).status_code == 403
    assert client.post(url, json={"text": "  "}, headers=H).status_code == 400

    async def slow(*_):
        await asyncio.sleep(0.5)
    with monkeypatch.context() as m:
        m.setattr(studio, "REPLY_TIMEOUT", 0.01)
        m.setattr(studio, "_run", slow)
        assert client.post(url, json={"text": "x"}, headers=H).status_code == 504
    appmod.settings.env.pop("JCJ_REPLY_DIR")
    assert client.post(url, json={"text": "x"}, headers=H).status_code == 503
