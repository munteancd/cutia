from datetime import datetime
from zoneinfo import ZoneInfo

from cutia.sources import outside

RO = ZoneInfo("Europe/Bucharest")


def at(h, m=0):
    return datetime(2026, 12, 16, h, m, tzinfo=RO)


def raw(rain=(), snow=(), feels=12.0, uv=1.0, aqi=30, pollen=0.0, anm=None):
    times = [f"2026-12-16T{14 + i // 4:02d}:{i % 4 * 15:02d}" for i in range(1, 17)]
    val = lambda v: list(v) + [0.0] * (16 - len(v))
    return {
        "forecast": {"current": {"apparent_temperature": feels},
                     "minutely_15": {"time": times, "precipitation": val(rain), "snowfall": val(snow)},
                     "hourly": {"time": ["2026-12-16T14:00", "2026-12-16T15:00"], "uv_index": [uv, 0.5]}},
        "air": {"european_aqi": aqi, "grass_pollen": pollen, "ragweed_pollen": 0.0},
        "anm": anm if anm is not None else [],
    }


def test_quiet_day_has_no_notices():
    v = outside.view(raw(), at(14, 2))
    assert v["notices"] == []
    assert v["verdict"].startswith("Da, fără ploaie până la 17:00")
    assert len(v["rain"]) == 12
    assert v["rain"][0]["at"] == "14:00"


def test_rain_time_is_the_start_of_the_quarter():
    # valoarea de la 14:45 e suma dintre 14:30 și 14:45
    v = outside.view(raw(rain=[0, 0, 0.5, 0.5]), at(14, 2))
    assert v["notices"] == ["Ploaie de la 14:30"]
    assert v["verdict"].startswith("Da, dar plouă de la 14:30")


def test_raining_now_says_until_when():
    v = outside.view(raw(rain=[0.4, 0.4]), at(14, 2))
    assert v["notices"] == ["Plouă până la 14:30"]


def test_snow_and_rain_far_away():
    assert outside.view(raw(rain=[0, 0.2], snow=[0, 0.3]), at(14, 2))["notices"] == ["Ninsoare de la 14:15"]
    assert outside.view(raw(rain=[0] * 10 + [1]), at(14, 2))["notices"] == []


def test_bad_air_sun_and_pollen():
    v = outside.view(raw(aqi=75, uv=7, pollen=80), at(14, 2))
    assert v["notices"] == ["Aer prost (75)", "Soare puternic (UV 7)", "Mult polen: graminee"]


def test_frost_changes_the_verdict():
    assert "ger" in outside.view(raw(feels=-12), at(14, 2))["verdict"]


def test_missing_sources_are_not_reported_as_fine():
    r = raw()
    r["air"] = r["anm"] = None
    v = outside.view(r, at(14, 2))
    assert v["air"] is None and v["pollen"] is None and v["anm"] is None
    assert v["notices"] == []


NOW_XML = """<?xml version="1.0"?><avertizariNowcasting>
<avertizare numeTipMesaj="Atentionare nowcasting" dataInceput="2026-12-16T13:00" dataSfarsit="2026-12-16T16:00" zona="Județul Timiş: Timișoara, Moșnița Nouă" semnalare="Vânt puternic." numeCuloare="galben"/>
<avertizare numeTipMesaj="Atentionare nowcasting" dataInceput="2026-12-16T13:00" dataSfarsit="2026-12-16T16:00" zona="Județul Bacău: Onești" semnalare="Polei." numeCuloare="galben"/>
</avertizariNowcasting>"""


def general(zone):
    return f'<avertizari><avertizare numeTipMesaj="Informare meteorologică" dataExpirarii="2026-12-16T18:00" numeCuloare="" fenomeneVizate="depuneri de polei;" intervalul="16 decembrie, ora 06 – ora 18;" zonaAfectata="{zone}" mesaj="&lt;p&gt;x&lt;/p&gt;"/></avertizari>'


def test_anm_nowcasting_finds_timis():
    a = outside.parse_anm(NOW_XML)
    assert [(x["here"], x["zone"], x["what"]) for x in a] == [
        (True, "Județul Timiș", "Vânt puternic"), (False, "Județul Bacău", "Polei")]
    v = outside.view(raw(anm=a), at(14, 2))
    assert v["notices"] == ["ANM: Vânt puternic, până la 16:00"]
    assert outside.view(raw(anm=a), at(16, 30))["anm"] == []


def test_anm_general_zones():
    here = lambda z: outside.parse_anm(general(z))[0]["here"]
    assert here("Banat și Oltenia")
    assert here("vestul țării")
    assert here("toată țara")
    assert not here("nord-vestul țării")
    assert not here("Maramureș, nordul și estul Transilvaniei")
