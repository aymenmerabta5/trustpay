"""Inspect the Bank of Algeria exchange-rate reference files in data/reference."""

from pathlib import Path

import pandas as pd

REF = Path(__file__).resolve().parent.parent / "data" / "reference"

for name, nrows in [
    ("Cotation-DZD-2000-2026-journalier.xlsx", 12),
    ("Cours-moyens-annuels-1994-2025.xlsx", 8),
]:
    path = REF / name
    if not path.exists():
        print("missing", path)
        continue
    sheets = pd.read_excel(path, sheet_name=None, nrows=nrows)
    for sheet, df in sheets.items():
        print("=== sheet:", sheet, df.shape)
        print(df.head(8).to_string())
        print()

daily = REF / "boa_fx_usd_dzd_daily.parquet"
if daily.exists():
    df = pd.read_parquet(daily)
    print("=== boa_fx_usd_dzd_daily.parquet:", df.shape)
    print(df.head(5).to_string())
    print("...")
    print(df.tail(5).to_string())
else:
    print("missing", daily)
