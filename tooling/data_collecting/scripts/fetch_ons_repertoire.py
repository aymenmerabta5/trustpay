import ssl
import urllib.request
from pathlib import Path

import pdfplumber

HEADERS = {"User-Agent": "Mozilla/5.0"}
CTX = ssl.create_default_context()
CTX.check_hostname = False
CTX.verify_mode = ssl.CERT_NONE

url = "https://www.ons.dz/IMG/pdf/Prsphys_S2_2023.pdf"
dest = Path("data/raw/ons/Prsphys_S2_2023.pdf")
dest.parent.mkdir(parents=True, exist_ok=True)
if not dest.exists():
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=180, context=CTX) as r, open(dest, "wb") as f:
        f.write(r.read())
print("saved", dest, dest.stat().st_size)

with pdfplumber.open(dest) as doc:
    print("pages:", len(doc.pages))
    for i in range(min(3, len(doc.pages))):
        text = doc.pages[i].extract_text() or ""
        out = Path(f"data/processed/ons_repertoire_p{i + 1}.txt")
        out.write_text(text, encoding="utf-8")
        print("page", i + 1, "->", out, len(text), "chars")
