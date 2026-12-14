import re
import urllib.parse
import urllib.request
from pathlib import Path

BASE = "https://giemonetique.dz"
HEADERS = {"User-Agent": "Mozilla/5.0"}
OUT = Path("data/raw/gie")
OUT.mkdir(parents=True, exist_ok=True)

pages = [
    "/qui-sommes-nous/chiffres",
    "/cartes/",
    "/activite-retrait-sur-atm/",
    "/activite-paiement-sur-tpe/",
    "/activite-paiement-sur-internet/",
    "/activite-paiement-par-mobile/",
]


def repair(name: str) -> str:
    """HTML is double-encoded: UTF-8 bytes read as latin-1. Repair when possible."""
    try:
        return name.encode("latin-1").decode("utf-8")
    except (UnicodeEncodeError, UnicodeDecodeError):
        return name


pdf_links: set[str] = set()
for page in pages:
    url = BASE + page
    try:
        req = urllib.request.Request(url, headers=HEADERS)
        raw = urllib.request.urlopen(req, timeout=60).read()
    except Exception as exc:  # noqa: BLE001
        print("ERR page", url, exc)
        continue
    found = re.findall(rb'href=["\']([^"\']+\.pdf)["\']', raw, re.I)
    print(page, "->", len(found), "pdf links")
    for href in found:
        href_s = repair(href.decode("latin-1"))
        full = href_s if href_s.startswith("http") else BASE + href_s
        pdf_links.add(urllib.parse.quote(full, safe=":/?&=%"))

print("\ndownloading", len(pdf_links), "PDFs")
for url in sorted(pdf_links):
    name = urllib.parse.unquote(url.split("/")[-1])
    dest = OUT / name
    if dest.exists() and dest.stat().st_size > 1000:
        print("exists", dest.name)
        continue
    try:
        req = urllib.request.Request(url, headers=HEADERS)
        with urllib.request.urlopen(req, timeout=180) as r, open(dest, "wb") as f:
            f.write(r.read())
        print("saved", dest.name, dest.stat().st_size)
    except Exception as exc:  # noqa: BLE001
        print("ERR", url, exc)
