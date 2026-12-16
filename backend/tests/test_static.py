from fastapi.testclient import TestClient

from cutia import app as appmod


def test_pages_are_revalidated_after_an_update():
    c = TestClient(appmod.app)
    for path in ("/", "/app.js", "/style.css"):
        r = c.get(path)
        assert r.status_code == 200
        assert r.headers["cache-control"] == "no-cache"
    assert c.get("/app.js", headers={"if-none-match": c.get("/app.js").headers["etag"]}).status_code == 304
