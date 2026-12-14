import re
import urllib.request

BASE = "https://www.bank-of-algeria.dz"
HEADERS = {"User-Agent": "Mozilla/5.0"}


def fetch(url):
    req = urllib.request.Request(url, headers=HEADERS)
    return urllib.request.urlopen(req, timeout=30).read().decode("utf-8", "replace")


def links_from(html):
    out = []
    for m in re.finditer(r'href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', html, re.S | re.I):
        href = m.group(1)
        text = re.sub(r"<[^>]+>", " ", m.group(2))
        text = " ".join(text.split())
        out.append((href, text[:90]))
    return out


html = fetch(BASE + "/statistiques/")
print("=== statistics page links matching change/taux/xls ===")
for href, text in links_from(html):
    blob = (href + " " + text).lower()
    if any(k in blob for k in ("change", "taux", "cours", "xls", "devise")):
        print(repr(text), "->", href)

# follow the exchange-rate page(s)
seen = set()
queue = [h for h, t in links_from(html) if "change" in (h + " " + t).lower() and h.startswith(("http", "/"))][:1]
for page in queue:
    url = page if page.startswith("http") else BASE + page
    if url in seen:
        continue
    seen.add(url)
    print("\n=== page:", url)
    try:
        sub = fetch(url)
    except Exception as exc:  # noqa: BLE001
        print("ERR", exc)
        continue
    for href, text in links_from(sub):
        blob = (href + " " + text).lower()
        if any(k in blob for k in ("xls", "journalier", "historique", "cours", "taux")):
            print(repr(text), "->", href)
