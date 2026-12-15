"""Train/val-only diagnosis of base-row signatures, especially amount clustering."""
from __future__ import annotations

import numpy as np
import pandas as pd

from harness import load_experiment_frame

df = load_experiment_frame()
tr = df[df["split"] == "train"]
va = df[df["split"] == "val"]

# raw exact amount frequency from train only (no labels / test rows)
amt_counts = tr["amount_dzd"].value_counts()
print("train rows", len(tr), "unique amounts", len(amt_counts), "amounts with count>=2", int((amt_counts >= 2).sum()))

f = df[df["is_fraud"] == 1]
base = f[(f["payer_txn_count_1h"] == 1) & (f["device_txn_count_1h"] == 1) & (f["merchant_txn_count_1h"] == 1)]
print("\nbase/single fraud rows by scenario/split")
print(pd.crosstab(base["fraud_scenario"], base["split"]))

for sc in ["merchant_collusion", "account_takeover", "phishing", "stolen_device", "sim_swap", "small_burst"]:
    part = base[base["fraud_scenario"] == sc]
    print(f"\n== {sc} base rows: n={len(part)} ==")
    for split in ["train", "val"]:
        sub = part[part["split"] == split]
        ac = sub["amount_dzd"].map(amt_counts).fillna(0).astype(int)
        print(split, "n", len(sub), "train_amt_count>=2:", int((ac >= 2).sum()), "min/med/max freq",
              int(ac.min()) if len(ac) else 0, int(ac.median()) if len(ac) else 0, int(ac.max()) if len(ac) else 0)
        if sc == "merchant_collusion":
            print(sub.groupby("channel")["amount_dzd"].agg(["count", "nunique", "min", "max"]).to_string())
            print("top amounts:", sub["amount_dzd"].value_counts().head(15).to_dict())
            print("train-count of each:", sub[["channel", "amount_dzd", "event_ts"]].assign(freq=ac)[
                ["channel", "amount_dzd", "freq"]].head(20).to_string(index=False))

# exact-amount frequency distribution for legit rows in val
legit_va = va[va["is_fraud"] == 0].copy()
legit_va["freq"] = legit_va["amount_dzd"].map(amt_counts).fillna(0).astype(int)
print("\nval legit train-amount freq counts:", legit_va["freq"].value_counts().head(12).to_dict())
print("val legit freq>=2:", int((legit_va["freq"] >= 2).sum()), "of", len(legit_va))
print(legit_va[legit_va["freq"] >= 2][["channel", "amount_dzd", "freq"]].head(20).to_string(index=False))

# Check repeated-amount collision pattern among train collusion base
col_tr = base[(base["split"] == "train") & (base["fraud_scenario"] == "merchant_collusion")]
print("\ntrain collusion base repeated amounts:")
print(col_tr.groupby("amount_dzd").agg(n=("amount_dzd", "size"), channels=("channel", lambda s: sorted(set(s)))).sort_values("n", ascending=False).head(20).to_string())
# infer candidate scale factors: amount for k=1000 should be factor*1000. Check small repeated amounts
for ch, g in col_tr.groupby("channel"):
    vals = np.sort(g["amount_dzd"].unique())
    ratios = vals / np.round(vals / vals.min())
    print(ch, "unique n", len(vals), "min amount", vals.min() if len(vals) else None,
          "small vals", np.round(vals[:10], 2).tolist())

# Check feature patterns for base rows vs val legit
cols = ["is_night", "device_is_new", "ip_mismatch", "failed_pins_1h", "amount_channel_z", "small_amount", "is_round_100"]
# need derived features
from harness import build_features
X = build_features(df)
for c in cols:
    if c in X.columns:
        df[c] = X[c].to_numpy()
print("\nval base fraud vs legit medians:")
v = df[df["split"] == "val"].copy()
v["kind"] = np.where(v["is_fraud"] == 1, v["fraud_scenario"], "legit")
print(v.groupby("kind")[["amount_dzd", "amount_channel_z", "device_age_days", "hour_of_day", "failed_pins_1h", "is_night", "device_is_new", "ip_mismatch"]].median().round(3).to_string())
