from io import BytesIO

import pikepdf
import pytest
from fastapi.testclient import TestClient

from cutia.app import app
from cutia.sources import pdfunlock


def make_pdf(user="", owner="stapan"):
    pdf = pikepdf.new()
    pdf.add_blank_page()
    out = BytesIO()
    pdf.save(out, encryption=pikepdf.Encryption(user=user, owner=owner, allow=pikepdf.Permissions(print_highres=False, extract=False)))
    return out.getvalue()


def test_unlocks_with_right_password():
    out, was = pdfunlock.unlock(make_pdf(user="1234"), "1234")
    assert was
    assert not pikepdf.open(BytesIO(out)).is_encrypted


def test_wrong_password():
    with pytest.raises(pdfunlock.WrongPassword):
        pdfunlock.unlock(make_pdf(user="1234"), "0000")


def test_removes_print_restrictions_without_password():
    out, was = pdfunlock.unlock(make_pdf(user=""))
    assert was and not pikepdf.open(BytesIO(out)).is_encrypted


def test_endpoint():
    c = TestClient(app)
    data = make_pdf(user="parolă")
    r = c.post("/api/pdf/unlock", content=data, headers={"X-Pdf-Password": "parol%C4%83"})
    assert r.status_code == 200 and r.headers["x-was-encrypted"] == "1"
    assert c.post("/api/pdf/unlock", content=data, headers={"X-Pdf-Password": "x"}).status_code == 401
    assert c.post("/api/pdf/unlock", content=data).json()["detail"] == "PDF-ul cere parolă"
    assert c.post("/api/pdf/unlock", content=b"nu e pdf").status_code == 400
