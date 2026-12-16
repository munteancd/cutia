from datetime import datetime, timezone
from pathlib import Path

import pytest
import respx

from cutia.settings import Settings
from cutia.sources import football

FIX = Path(__file__).parent / "fixtures"
html = lambda n: (FIX / f"{n}.html").read_text(encoding="utf-8")  # noqa: E731
NOW = datetime(2026, 12, 10, 12, tzinfo=timezone.utc)
KEYS = {"pos", "team", "played", "pts", "gd"}


def event(home, away, date, state="pre", score=("0", "0"), name="STATUS_X"):
    return {"date": date, "status": {"type": {"state": state, "name": name}},
            "competitions": [{"competitors": [
                {"homeAway": "home", "score": score[0], "team": {"displayName": home}},
                {"homeAway": "away", "score": score[1], "team": {"displayName": away}}]}]}


# ---- LPF (Liga 1) ----
def test_lpf_standings():
    st = football.lpf_standings(html("lpf_liga1"))
    assert [r["pos"] for r in st] == list(range(1, 17))
    assert st[0] == {"pos": 1, "team": "Universitatea Craiova", "played": 18, "pts": 42, "gd": 31}


def test_lpf_round_finished_and_upcoming():
    done = football.lpf_matches(html("lpf_etapa18"), 18, NOW)
    assert len(done) == 8 and all(m["done"] for m in done)
    assert (done[0]["home"], done[0]["score"], done[0]["away"]) == ("Farul Constanța", "0-2", "FCSB")
    todo = football.lpf_matches(html("lpf_liga1"), 19, NOW)
    assert len(todo) == 8 and not any(m["done"] for m in todo)
    assert todo[0]["date"] == "2026-12-11T20:00:00+02:00" and todo[0]["score"] is None
    assert todo[-1]["tbd"] is True  # amânat pe 28 ianuarie, fără oră


def test_rounds_ignore_postponed_match():
    ms = [{"round": 19, "home": "A", "away": "B", "date": "2027-01-28T00:00:00+02:00", "done": False, "live": False},
          {"round": 20, "home": "C", "away": "D", "date": "2026-12-18T20:00:00+02:00", "done": False, "live": False},
          {"round": 19, "home": "E", "away": "F", "date": "2026-12-12T20:00:00+02:00", "done": True, "live": False}]
    last, nxt = football.by_round(ms)
    assert [m["home"] for m in last] == ["E"] and [m["home"] for m in nxt] == ["C"]


# ---- ProSport (Liga 2) ----
def test_prosport_liga2():
    out = football.prosport(html("prosport_liga2"), NOW)
    assert [r["pos"] for r in out["standings"]] == list(range(1, 23))
    assert out["standings"][5] == {"pos": 6, "team": "ACSM Reșița", "played": 16, "pts": 29, "gd": 4}
    assert len(out["next"]) == 11 and out["last"] == []
    assert out["next"][0]["date"] == "2026-12-11T17:00:00+02:00"


def test_prosport_finished_scores():
    out = football.prosport(html("prosport_finished"), datetime(2026, 5, 25, tzinfo=timezone.utc))
    assert len(out["last"]) == 7 and out["next"] == []
    assert any((m["home"], m["score"], m["away"]) == ("Steaua București", "2-4", "FC Voluntari")
               for m in out["last"])


def test_prosport_year_wraps():
    assert football.guess_year(1, 28, NOW) == 2027
    assert football.guess_year(12, 28, datetime(2027, 1, 5, tzinfo=timezone.utc)) == 2026


# ---- ESPN (ligile mari) ----
def test_espn_last_and_next_round():
    ev = [event("A", "B", "2026-11-28T15:00Z", "post", ("1", "1")),
          event("A", "C", "2026-12-05T15:00Z", "post", ("2", "0")),
          event("B", "D", "2026-12-06T15:00Z", "post", ("0", "3")),
          event("E", "F", "2026-12-06T15:00Z", "post", name="STATUS_POSTPONED"),
          event("B", "A", "2026-12-12T17:30Z"),
          event("C", "D", "2026-12-13T17:30Z"),
          event("A", "D", "2026-12-16T17:30Z")]
    last, nxt = football.espn_matches(ev)
    assert [(m["home"], m["score"]) for m in last] == [("A", "2-0"), ("B", "0-3")]
    assert [(m["home"], m["away"], m["score"]) for m in nxt] == [("B", "A", None), ("C", "D", None)]
    assert nxt[0]["date"] == "2026-12-12T19:30:00+02:00"


def test_espn_makeup_match_keeps_full_round():
    ev = [event("A", "B", "2026-12-04T20:00Z", "post", ("1", "0")),
          event("C", "D", "2026-12-06T20:00Z", "post", ("1", "0")),
          event("E", "F", "2026-12-07T20:00Z", "post", ("1", "0")),
          event("A", "C", "2026-12-09T19:00Z", "post", ("5", "0"))]
    last, _ = football.espn_matches(ev)
    assert [(m["home"], m["away"]) for m in last] == [("A", "B"), ("C", "D"), ("E", "F"), ("A", "C")]


def test_espn_live():
    _, nxt = football.espn_matches([event("A", "B", "2026-12-12T17:30Z", "in", ("1", "0"))])
    assert nxt[0]["live"] is True and nxt[0]["score"] == "1-0"


@respx.mock
async def test_fetch_espn():
    respx.get(url__regex=r".*/ita\.1/standings").respond(json={"children": [{"standings": {"entries": [
        {"team": {"displayName": "Internazionale"}, "stats": [
            {"name": "rank", "value": 1.0}, {"name": "gamesPlayed", "value": 14.0},
            {"name": "points", "value": 33.0}, {"name": "pointDifferential", "value": -2.0}]}]}}]})
    sb = respx.get(url__regex=r".*/ita\.1/scoreboard.*").respond(json={"events": []})
    out = await football.fetch(Settings(env={}), {"id": 55, "source": "espn", "code": "ita.1"})
    assert out["standings"] == [{"pos": 1, "team": "Internazionale", "played": 14, "pts": 33, "gd": -2}]
    assert sb.call_count == 4  # luna trecută, asta și următoarele două
    assert "voyo" not in out


@respx.mock
async def test_voyo_down_does_not_break_the_league():
    respx.get(url__regex=r".*/standings").respond(json={"children": [{"standings": {"entries": [
        {"team": {"displayName": "Arsenal"}, "stats": [
            {"name": n, "value": 1.0} for n in ("rank", "gamesPlayed", "points", "pointDifferential")]}]}}]})
    respx.get(url__regex=r".*/scoreboard.*").respond(json={"events": []})
    respx.get("https://voyo.protv.ro/sport/football").respond(503)
    out = await football.fetch(Settings(env={}), {"source": "espn", "code": "eng.1", "voyo": "3973-premier-league"})
    assert out["voyo"].endswith("/competitie/3973-premier-league") and len(out["standings"]) == 1


@respx.mock
async def test_fetch_lpf():
    respx.get("https://www.lpf.ro/liga-1").respond(text=html("lpf_liga1"))
    respx.get("https://www.lpf.ro/etape-liga-1/18").respond(text=html("lpf_etapa18"))
    respx.get("https://www.lpf.ro/etape-liga-1/20").respond(404)
    out = await football.fetch(Settings(env={}), {"id": 189, "source": "lpf"})
    assert len(out["standings"]) == 16 and len(out["last"]) == 8 and len(out["next"]) == 8


@respx.mock
async def test_empty_page_is_an_error():
    """Dacă site-ul își schimbă forma, vrem eroare (și păstrăm valoarea veche), nu un tabel gol."""
    respx.get("https://liga2.prosport.ro/liga-2-clasament").respond(text="<html></html>")
    with pytest.raises(ValueError):
        await football.fetch(Settings(env={}), {"id": 9113, "source": "prosport"})
