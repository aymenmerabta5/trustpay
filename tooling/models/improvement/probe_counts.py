"""Quick train/val-only diagnostic on velocity counts for fraud scenarios."""
from __future__ import annotations

import pandas as pd

from harness import load_experiment_frame

df = load_experiment_frame()
print("split/scenario counts")
print(pd.crosstab(df["fraud_scenario"], df["split"]))
f = df[df["is_fraud"] == 1].copy()
f["single"] = (f["payer_txn_count_1h"] == 1) & (f["device_txn_count_1h"] == 1) & (f["merchant_txn_count_1h"] == 1)
print("\nsingle-count fraud by scenario and split")
print(pd.crosstab(f["fraud_scenario"], [f["split"], f["single"]]))
print("\nval account_takeover rows with single counts:")
cols = ["event_ts", "payer_id", "device_id", "merchant_id", "channel", "amount_dzd",
        "hour_of_day", "is_night", "device_is_new", "payer_txn_count_1h",
        "device_txn_count_1h", "merchant_txn_count_1h", "fraud_scenario"]
print(f[(f["split"] == "val") & (f["fraud_scenario"] == "account_takeover") & f["single"]][cols].head(15).to_string(index=False))
# For one such row, look up same payer in dataset around that time
if len(f[(f["split"] == "val") & (f["fraud_scenario"] == "account_takeover") & f["single"]]) > 0:
    ex = f[(f["split"] == "val") & (f["fraud_scenario"] == "account_takeover") & f["single"]].iloc[0]
    payer = ex["payer_id"]
    ts = ex["event_ts"]
    allp = df[(df["payer_id"] == payer)].copy()
    print("\nall rows for sample payer", payer, "ts", ts)
    print(allp[cols].to_string(index=False))
    print("\nrows within 3h")
    near = allp[(allp["event_ts"] >= ts - pd.Timedelta(hours=3)) & (allp["event_ts"] <= ts + pd.Timedelta(hours=3))]
    print(near[cols].to_string(index=False))
