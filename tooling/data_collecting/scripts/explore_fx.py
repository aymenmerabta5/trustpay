import re
import urllib.request

BASE = "https://www.bank-of-algeria.dz"
HEADERS = {"User-Agent": "Mozilla/5.0"}


def fetch(url):
    req = urllib.request.Request(url, headers=HEADERS)
    return urllib.request.urlopen(req, timeout=30).read().decode("utf-8", "replace")


for page in ["/taux-de-change-3/", "/taux-de-change-journalier/", "/donnees-historiques/"]:
    url = BASE + page
    print("\n=== page:", url)
    try:
        html = fetch(url)
    except Exception as exc:  # noqa: BLE001
        print("ERR", exc)
        continue
    for m in re.finditer(r'href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', html, re.S | re.I):
        href = m.group(1)
        text = " ".join(re.sub(r"<[^>]+>", " ", m.group(2)).split())[:100]
        blob = (href + " " + text).lower()
        if any(k in blob for k in ("xls", "csv", "journalier", "historique", "archive", "taux", "cours")):
            print(repr(text), "->", href)
