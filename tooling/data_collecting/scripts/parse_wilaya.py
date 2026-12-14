"""Download and parse the Bank of Algeria bank-branches-per-wilaya table.

The CSV is written only where you ask: pass an output path, or it goes to the
system temp directory. It never writes into the package by default.
"""

import argparse
import io
import ssl
import tempfile
import urllib.request
from pathlib import Path

import pandas as pd

HEADERS = {"User-Agent": "Mozilla/5.0"}
CTX = ssl.create_default_context()
CTX.check_hostname = False
CTX.verify_mode = ssl.CERT_NONE

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument(
    "output",
    nargs="?",
    help="CSV output path; defaults to boa_bank_branches_per_wilaya.csv in the system temp directory",
)
args = parser.parse_args()

url = "https://www.bank-of-algeria.dz/nombre-agences-wilaya"
req = urllib.request.Request(url, headers=HEADERS)
raw = urllib.request.urlopen(req, timeout=60, context=CTX).read()
tables = pd.read_html(io.BytesIO(raw))
print("tables found:", len(tables))
for i, t in enumerate(tables):
    print(i, t.shape, list(t.columns)[:6])
    print(t.head(3).to_string())
    print()

# save the largest table
best = max(tables, key=len)
out = Path(args.output) if args.output else Path(tempfile.gettempdir()) / "boa_bank_branches_per_wilaya.csv"
out.parent.mkdir(parents=True, exist_ok=True)
best.to_csv(out, index=False, encoding="utf-8-sig")
print("saved", out, best.shape)
