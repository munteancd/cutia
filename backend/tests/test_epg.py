import io
from datetime import datetime
from zoneinfo import ZoneInfo

from cutia.sources import epg

RO = ZoneInfo("Europe/Bucharest")
CHANNELS = [
    {"id": "S1", "name": "Sport 1", "kind": "sport"},
    {"id": "S2", "name": "Sport 2", "kind": "sport"},
    {"id": "G1", "name": "General 1", "kind": "general"},
]


def p(ch, start, stop, title):
    return f'<programme start="{start}00 +0000" stop="{stop}00 +0000" channel="{ch}"><title>{title}</title></programme>'


def build(*rows):
    return epg.parse(io.BytesIO(f"<tv>{''.join(rows)}</tv>".encode()), CHANNELS)


def at(h, m=0, day=16):
    return datetime(2026, 12, day, h, m, tzinfo=RO)


def test_times_are_converted_and_unknown_channels_dropped():
    rows = build(p("S1", "202612161800", "202612162000", "A – B"), p("X", "202612161800", "202612162000", "C"),
                 p("S1", "202612162000", "202612162100", "No Data"))
    assert len(rows) == 1
    out = epg.tonight(rows, at(19))
    assert out["sport"][0]["start"] == "2026-12-16T20:00:00+02:00"
    assert out["sport"][0]["channels"] == ["Sport 1"]


def test_live_label_and_romanian_letters():
    rows = build(p("S1", "202612161800", "202612162000", "LIVE Ştiinţa - Steaua"))
    r = epg.tonight(rows, at(19))["sport"][0]
    assert (r["title"], r["live"]) == ("Știința - Steaua", True)


def test_window_is_now_until_one_at_night():
    rows = build(p("S1", "202612161400", "202612161500", "Trecut"), p("S1", "202612161600", "202612161800", "Acum"),
                 p("S1", "202612162230", "202612162330", "Târziu"), p("S1", "202612162300", "202612170100", "După unu"))
    assert [r["title"] for r in epg.tonight(rows, at(19))["sport"]] == ["Acum", "Târziu"]
    # la 00:40 suntem încă în aceeași seară
    assert [r["title"] for r in epg.tonight(rows, at(0, 40, 17))["sport"]] == ["Târziu"]


def test_halves_of_a_match_are_joined():
    rows = build(p("S1", "202612162000", "202612162045", "LIVE A-B"), p("S1", "202612162045", "202612162100", "Stirile Sport"),
                 p("S1", "202612162100", "202612162200", "LIVE A-B"))
    out = epg.tonight(rows, at(19))["sport"]
    match = [r for r in out if r["title"] == "A-B"]
    assert len(match) == 1
    assert match[0]["stop"] == "2026-12-17T00:00:00+02:00"


def test_same_match_on_two_channels_is_one_row():
    rows = build(p("S1", "202612161700", "202612161900", "U Cluj – X"), p("S2", "202612161700", "202612161900", "U Cluj – X"))
    out = epg.tonight(rows, at(18))["sport"]
    assert len(out) == 1 and out[0]["channels"] == ["Sport 1", "Sport 2"]


def test_fillers_and_daytime_shows_are_minor():
    rows = build(p("S1", "202612161800", "202612161900", "Ştirile Prima Sport"), p("S1", "202612161900", "202612162000", "A – B"),
                 p("G1", "202612161200", "202612161300", "Serial de zi"), p("G1", "202612161830", "202612162000", "Film"))
    out = epg.tonight(rows, at(10))
    assert [(r["title"], r["minor"]) for r in out["sport"]] == [("Știrile Prima Sport", True), ("A – B", False)]
    assert [(r["title"], r["minor"]) for r in out["general"]] == [("Serial de zi", True), ("Film", False)]


def test_afternoon_sport_is_minor_unless_live_or_on_now():
    rows = build(p("S1", "202612161000", "202612161200", "Acum"), p("S1", "202612161300", "202612161500", "Reluare"),
                 p("S2", "202612161300", "202612161500", "LIVE Direct"), p("S2", "202612161500", "202612161600", "LIVE Digi Sport Special"))
    out = epg.tonight(rows, at(13))["sport"]
    assert [(r["title"], r["minor"]) for r in out] == [
        ("Acum", False), ("Reluare", True), ("Direct", False), ("Digi Sport Special", True)]


def test_all_day_tennis_is_not_one_long_row():
    rows = build(p("S1", "202612161500", "202612161700", "Tenis Atp"), p("S1", "202612161700", "202612161900", "Tenis Atp"),
                 p("S1", "202612161900", "202612162100", "Tenis Atp"))
    assert [r["start"][11:16] for r in epg.tonight(rows, at(19, 30))["sport"]] == ["19:00", "21:00"]
