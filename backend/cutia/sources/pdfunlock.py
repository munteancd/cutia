"""Scoate parola dintr-un PDF (cu parola știută) sau restricțiile de print/copiere.

pikepdf (qpdf) decriptează și salvează fără criptare; textul și calitatea rămân aceleași.
"""
from io import BytesIO

import pikepdf


class WrongPassword(Exception):
    pass


def unlock(data: bytes, password: str = "") -> tuple[bytes, bool]:
    """Întoarce (PDF-ul fără parolă, dacă avea criptare)."""
    try:
        pdf = pikepdf.open(BytesIO(data), password=password)
    except pikepdf.PasswordError as e:
        raise WrongPassword from e
    with pdf:
        was = pdf.is_encrypted
        out = BytesIO()
        pdf.save(out)  # fără encryption= → se salvează necriptat
        return out.getvalue(), was
