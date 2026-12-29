import importlib.util
import json
import sys
from pathlib import Path

from fastapi.testclient import TestClient

from cutia import app as appmod
from cutia.sources import karaoke

spec = importlib.util.spec_from_file_location("unealta_karaoke", Path(__file__).parents[2] / "karaoke" / "karaoke.py")
tool = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tool)


def test_songs_and_files(tmp_path, monkeypatch):
    monkeypatch.setattr(karaoke, "DIR", tmp_path)
    c = TestClient(appmod.app)
    assert c.get("/api/karaoke").json() == []
    (tmp_path / "piesa-mea").mkdir()
    (tmp_path / "piesa-mea" / "piesa.json").write_text(json.dumps({"title": "Piesa mea", "artist": "Eu", "lines": []}), encoding="utf-8")
    (tmp_path / "piesa-mea" / "negativ_-2.m4a").write_bytes(b"abc")
    (tmp_path / "neterminata").mkdir()
    assert c.get("/api/karaoke").json() == [{"id": "piesa-mea", "title": "Piesa mea", "artist": "Eu"}]
    assert c.get("/api/karaoke/piesa-mea/negativ_-2.m4a").content == b"abc"
    (tmp_path / "secret.txt").write_text("x")
    for bad in ("piesa-mea/negativ_3.m4a", "piesa-mea/altceva.txt", "..%2Fpiesa-mea/piesa.json", "piesa-mea/..%2F..%2Fsecret.txt"):
        assert c.get(f"/api/karaoke/{bad}").status_code == 404


def words(lines):
    return [w for line in lines for w in line["words"]]


def test_plain_lyrics_get_times_from_the_voice():
    heard = [("Hai", 10.0, 10.3), ("cu", 10.4, 10.5), ("mine", 10.6, 11.0), ("lumea", 14.0, 14.4), ("frumoasă", 15.0, 15.6)]
    lines, off, share = tool.align([(None, "Hai cu mine,"), (None, "Lumea e frumoasa!")], heard)
    assert [w[1] for w in words(lines)] == [10.0, 10.4, 10.6, 14.0, 14.5, 15.0]
    assert lines[0]["end"] == 11.0 and lines[1]["end"] == 15.6 and off == 0 and share == 5 / 6


def test_synced_lyrics_are_shifted_and_choruses_stay_in_place():
    # fișierul e cu 2 s mai devreme decât piesa, iar refrenul se repetă; prima strofă nu s-a auzit deloc
    lrc = [(5.0, "strofa intai tare"), (10.0, "hai sus pe munte"), (30.0, "strofa doi incet"), (40.0, "hai sus pe munte")]
    heard = [(w, t + i * 0.5, t + i * 0.5 + 0.3) for t, row in ((12.0, "hai sus pe munte"), (32.0, "strofa doi incet"), (42.0, "hai sus pe munte")) for i, w in enumerate(row.split())]
    lines, off, share = tool.align(lrc, heard)
    assert off == 2.0 and [line["t"] for line in lines] == [7.0, 12.0, 32.0, 42.0]
    times = [w[1] for w in words(lines)]
    assert times == sorted(times) and share == 11 / 14


def test_a_word_does_not_swallow_the_pause_before_it():
    loud = [1.0] * 50 + [0.02] * 75 + [1.0] * 50  # voce, 1,5 s de tăcere, voce de la 2,5
    assert tool.onsets([("hai", 1.0, 2.9), ("cu", 2.9, 3.1), ("laaa", 2.5, 3.4)], loud) == [("hai", 2.5, 2.9), ("cu", 2.9, 3.1), ("laaa", 2.5, 3.4)]


def test_no_lyrics_and_helpers():
    assert tool.align([], [("a", 1, 2)]) == ([], 0.0, 0.0)
    heard = [("Unu", 1.0, 1.2), ("doi", 1.3, 1.6), ("trei", 4.0, 4.4)]
    assert [line["t"] for line in tool.lines_from_ear(heard)] == [1.0, 4.0]
    assert tool.parse_lrc("[ar:X]\n[00:12.50]Hai\n[01:02.00][00:20.00]Refren\n[00:30.00]") == [(12.5, "Hai"), (20.0, "Refren"), (62.0, "Refren")]
    assert tool.clean_title("Formația - Piesa (Official Video) [HD]") == "Formația - Piesa"
    assert tool.slug("Ștefan Țopa – Mâine!") == "stefan-topa-maine"
