import sqlite3

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from cutia import app as appmod
from cutia.settings import Settings
from cutia.sources import manyfold


@pytest.fixture
def s(tmp_path):
    (tmp_path / "config").mkdir()
    db = sqlite3.connect(tmp_path / "config" / "manyfold.sqlite3")
    db.execute("create table models (id integer, public_id text, name text, path text, created_at text)")
    for i in range(1, 7):
        db.execute("insert into models values (?,?,?,?,?)", (i, f"p{i}", f"Model {i}", f"Diverse/M{i}", f"2026-12-0{i}"))
        d = tmp_path / "biblioteca" / "Diverse" / f"M{i}"
        d.mkdir(parents=True)
        if i != 5:
            Image.new("RGBA", (1200, 900), "red").save(d / "00 poza.png")
    db.execute("insert into models values (9,'p9','Rău','../../afara','2026-01-01')")
    db.commit()
    db.close()
    (tmp_path.parent / "afara").mkdir(exist_ok=True)
    Image.new("RGB", (9, 9)).save(tmp_path.parent / "afara" / "00 poza.png")
    return Settings(env={"MANYFOLD_DIR": str(tmp_path), "MANYFOLD_URL": "http://m:3214"})


def test_latest_four_newest_first(s):
    v = manyfold.latest(s)
    assert v["total"] == 7
    assert [m["name"] for m in v["models"]] == ["Model 6", "Model 5", "Model 4", "Model 3"]
    assert v["models"][0]["url"] == "http://m:3214/models/p6"
    assert v["models"][0]["photo"] == "/api/modele/6/poza"
    assert v["models"][1]["photo"] is None


def test_photo_is_a_small_jpeg(s):
    data = manyfold.photo(s, 6)
    assert data[:2] == b"\xff\xd8" and len(data) < 60_000


def test_no_photo_unknown_model_or_path_outside_the_library(s):
    assert manyfold.photo(s, 5) is None
    assert manyfold.photo(s, 404) is None
    assert manyfold.photo(s, 9) is None


def test_without_manyfold(tmp_path):
    for env in ({}, {"MANYFOLD_DIR": str(tmp_path / "nu")}):
        assert manyfold.latest(Settings(env=env)) == {"total": 0, "models": []}
        assert manyfold.photo(Settings(env=env), 1) is None


def test_the_database_is_only_read(s, tmp_path):
    f = tmp_path / "config" / "manyfold.sqlite3"
    before = f.read_bytes()
    manyfold.latest(s)
    with pytest.raises(sqlite3.OperationalError):
        manyfold._db(s).execute("delete from models")
    assert f.read_bytes() == before


def test_routes(s, monkeypatch):
    monkeypatch.setattr(appmod, "settings", s)
    c = TestClient(appmod.app)
    assert c.get("/api/modele").json()["total"] == 7
    assert c.get("/api/modele/6/poza").headers["content-type"] == "image/jpeg"
    assert c.get("/api/modele/5/poza").status_code == 404
