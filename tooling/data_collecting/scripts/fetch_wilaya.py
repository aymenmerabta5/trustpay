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


for url in ["https://www.bank-of-algeria.dz/nombre-agences-wilaya",
            "https://www.ons.dz/spip.php?article14"]:
    print("\n=====", url)
    try:
        raw = fetch(url)
    except Exception as exc:  # noqa: BLE001
        print("ERR", exc)
        continue
    text = raw.decode("utf-8", "replace")
    # strip tags for a quick look at the page body
    body = re.sub(r"<script.*?</script>", " ", text, flags=re.S | re.I)
    body = re.sub(r"<style.*?</style>", " ", body, flags=re.S | re.I)
    body = re.sub(r"<[^>]+>", "\n", body)
    body = "\n".join(line.strip() for line in body.splitlines() if line.strip())
    print(body[:3000])
    print("--- links ---")
    for m in re.finditer(r'href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', text, re.S | re.I):
        href = m.group(1)
        label = " ".join(re.sub(r"<[^>]+>", " ", m.group(2)).split())
        if any(ext in href.lower() for ext in (".xls", ".xlsx", ".pdf", ".csv")):
            print(repr(label[:90]), "->", href)
