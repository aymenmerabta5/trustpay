import re
import ssl
import urllib.request

HEADERS = {"User-Agent": "Mozilla/5.0"}
CTX = ssl.create_default_context()
CTX.check_hostname = False
CTX.verify_mode = ssl.CERT_NONE


def fetch(url):
    req = urllib.request.Request(url, headers=HEADERS)
    return urllib.request.urlopen(req, timeout=60, context=CTX).read()


raw = fetch("https://www.ons.dz/")
print("homepage bytes:", len(raw))
text = raw.decode("utf-8", "replace")
for m in re.finditer(r'href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', text, re.S | re.I):
    href = m.group(1)
    label = " ".join(re.sub(r"<[^>]+>", " ", m.group(2)).split())
    blob = (href + " " + label).lower()
    if any(k in blob for k in ("wilaya", "population", "démograph", "demograph", "répartition", "repartition", "répertoire", "repertoire", "nomenclature", "naa")):
        print(repr(label[:90]), "->", href)
