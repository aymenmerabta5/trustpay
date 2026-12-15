from __future__ import annotations
import numpy as np
from harness import load_experiment_frame

df = load_experiment_frame()
tr = df[df["split"] == "train"]
sub = tr[tr["channel"] == "tpe"]
for label, g in [("bad", 0.9882599222222221), ("guess", 0.9984067)]:
    a = sub["amount_dzd"].to_numpy(dtype=float)
    k = np.rint(a / (1000.0 * g))
    res = np.abs(a - np.round(1000.0 * k * g, 2))
    m = (res <= 0.02) & (k >= 1)
    print("\n", label, g, "matches", int(m.sum()))
    print(sub.loc[m, ["split", "amount_dzd", "is_fraud", "fraud_scenario", "hard_case",
                      "payer_txn_count_1h", "device_txn_count_1h", "merchant_txn_count_1h",
                      "event_ts"]].assign(k=k[m]).to_string(index=False))
    # row counts by scenario for matches
print("\nall train collusion tpe rows:")
c = sub[(sub["fraud_scenario"] == "merchant_collusion")]
print(c[["amount_dzd", "payer_txn_count_1h", "device_txn_count_1h", "merchant_txn_count_1h"]].head(30).to_string(index=False))
# check broader exact multiples under both scales for all fraud scenarios tpe
for label, g in [("bad", 0.9882599222222221), ("guess", 0.9984067)]:
    a = sub["amount_dzd"].to_numpy(dtype=float)
    k = np.rint(a / (1000.0 * g))
    res = np.abs(a - np.round(1000.0 * k * g, 2))
    m = (res <= 0.02) & (k >= 1)
    print(label, "by scenario/fraud", sub.loc[m].groupby(["is_fraud", "fraud_scenario"]).size().to_dict())
