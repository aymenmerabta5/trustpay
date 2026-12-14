import re
import ssl
import urllib.request

HEADERS = {"User-Agent": "Mozilla/5.0"}
CTX = ssl.create_default_context()
CTX.check_hostname = False
CTX.verify_mode = ssl.CERT_NONE


def fetch(url):
    req = urllib.request.Request(url, headers=HEADERS)
    return urllib.request.urlopen(req, timeout=60, context=CTX).read().decode("utf-8", "replace")


for start in ["https://www.bank-of-algeria.dz/statistiques/",
              "https://www.ons.dz/spip.php?rubrique3",
              "https://www.ons.dz/spip.php?page=recherche&recherche=population+wilaya"]:
    print("\n=====", start)
    try:
        html = fetch(start)
    except Exception as exc:  # noqa: BLE001
        print("ERR", exc)
        continue
    for m in re.finditer(r'href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', html, re.S | re.I):
        href = m.group(1)
        label = " ".join(re.sub(r"<[^>]+>", " ", m.group(2)).split())
        blob = (href + " " + label).lower()
        if any(k in blob for k in ("inclusion", "wilaya", "population", "démograph", "demograph", "répartition", "repartition", "guichet", "agence")):
            print(repr(label[:100]), "->", href)
