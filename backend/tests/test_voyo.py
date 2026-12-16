import pytest

from cutia.sources import voyo

PL = "3973-premier-league"
HTML = r'''<a href="https://voyo.protv.ro/sport/football/competitie/3973-premier-league/meci/698738-chelsea-liverpool">
"https://voyo.protv.ro/sport/football/competitie/3973-premier-league/meci/640087-liverpool-brighton"
/competitie/4081-ligue-1/meci/698730-toulouse-psg /competitie/4081-ligue-1/meci/703093-rennes-brest
/competitie/4081-ligue-1/meci/703089-lens-le-havre'''


def test_links_only_for_that_league():
    assert set(voyo.links(HTML, PL)) == {"chelsea-liverpool", "liverpool-brighton"}


@pytest.mark.parametrize("home,away,nr", [
    ("Toulouse", "Paris Saint-Germain", 698730), ("Stade Rennais", "Brest", 703093),
    ("Lens", "Le Havre AC", 703089)])
def test_names_from_espn_match(home, away, nr):
    assert f"/meci/{nr}-" in voyo.find(voyo.links(HTML, "4081-ligue-1"), home, away)


def test_home_away_order_matters():
    known = voyo.links(HTML, PL)
    assert voyo.find(known, "Liverpool", "Brighton & Hove Albion").endswith("/meci/640087-liverpool-brighton")
    assert voyo.find(known, "Liverpool", "Chelsea") is None
