"""Signal sanity checks on the Algerian QR-payment dataset.

Reads only files shipped in this package (data/processed/*.parquet).
"""

from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
QR_PATH = ROOT / "data" / "processed" / "qr_payments_algeria.parquet"
HARD_PATH = ROOT / "data" / "processed" / "hard_cases.parquet"

if not QR_PATH.exists():
    raise SystemExit(f"missing {QR_PATH}: run build_algeria_dataset.py first")

qr = pd.read_parquet(QR_PATH)
print("rows:", len(qr), "payers:", qr["payer_id"].nunique(), "devices:", qr["device_id"].nunique())
print("payers per device:", qr.groupby("device_id")["payer_id"].nunique().value_counts().to_dict())

print("\nfraud rate by device_age bucket:")
bins = pd.cut(qr["device_age_days"], [-1, 1, 7, 30, 180, 1e9])
print(qr.groupby(bins, observed=True)["is_fraud"].agg(["mean", "sum", "count"]).to_string())

print("\nfraud rate by amount quartile:")
print(qr.groupby(pd.qcut(qr["amount_dzd"], 4), observed=True)["is_fraud"].agg(["mean", "sum", "count"]).to_string())

print("\nfraud rate by channel:")
print(qr.groupby("channel")["is_fraud"].agg(["mean", "sum", "count"]).to_string())

# burst windows: >=5 transactions within 2h by the same payer
p = qr.sort_values(["payer_id", "event_ts"])
counts = []
for payer, g in p.groupby("payer_id", sort=False):
    ts = g["event_ts"].to_numpy()
    if len(g) < 5:
        continue
    j = 0
    while j < len(ts):
        end = np.searchsorted(ts, ts[j] + np.timedelta64(2, "h"), side="right")
        if end - j >= 5:
            counts.append((payer, ts[j], end - j, int(g.iloc[j:end]["is_fraud"].any())))
            j = end
        else:
            j += 1
burst = pd.DataFrame(counts, columns=["payer", "start", "n", "has_fraud"])
print("\nburst windows >=5 txns in 2h:", len(burst), "with fraud:", int(burst["has_fraud"].sum()) if len(burst) else 0)
if len(burst):
    print(burst.head(10).to_string())

if HARD_PATH.exists():
    h = pd.read_parquet(HARD_PATH)
    print("\nhard cases:", h.shape, h["hard_case"].value_counts().to_dict())
else:
    print("\nmissing", HARD_PATH, "- skipped hard-case summary")
