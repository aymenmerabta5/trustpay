import urllib.request

BASE = "https://giemonetique.dz"
HEADERS = {"User-Agent": "Mozilla/5.0"}

# "É" variants and no-accent fallback, for one annual ATM file and one monthly TPE file
candidates = {
    "latin1": "/uploads/2024/Annuel/ACTIVIT%E9_RETRAIT_SUR_ATM_AN.pdf",
    "utf8": "/uploads/2024/Annuel/ACTIVIT%C3%89_RETRAIT_SUR_ATM_AN.pdf",
    "double": "/uploads/2024/Annuel/ACTIVIT%C3%83%C2%89_RETRAIT_SUR_ATM_AN.pdf",
    "none": "/uploads/2024/Annuel/ACTIVITE_RETRAIT_SUR_ATM_AN.pdf",
    "tpe_utf8": "/uploads/2024/Annuel/ACTIVIT%C3%89_PAIEMENT_SUR_TPE_AN.pdf",
    "tpe_latin1": "/uploads/2024/Annuel/ACTIVIT%E9_PAIEMENT_SUR_TPE_AN.pdf",
    "tpe_none": "/uploads/2024/Annuel/ACTIVITE_PAIEMENT_SUR_TPE_AN.pdf",
}

for name, path in candidates.items():
    url = BASE + path
    try:
        req = urllib.request.Request(url, method="HEAD", headers=HEADERS)
        with urllib.request.urlopen(req, timeout=30) as r:
            print(name, r.status, r.headers.get("Content-Type"), r.headers.get("Content-Length"))
    except Exception as exc:  # noqa: BLE001
        print(name, "ERR", exc)
