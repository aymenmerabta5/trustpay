"""Validation-only error probe for a scored experiment (never touches test)."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd

from harness import ROOT, load_experiment_frame, build_features, event_ids_by_split

SCORE_COLS = [
    "event_ts", "fraud_scenario", "hard_case", "channel", "amount_dzd",
    "merchant_sector_naa", "merchant_wilaya", "payer_home_wilaya", "ip_wilaya",
    "ip_mismatch", "geo_mismatch", "device_os", "device_age_days", "device_is_new",
    "hour_of_day", "is_night", "failed_pins_1h", "payer_txn_count_1h",
    "payer_amount_sum_1h", "device_txn_count_1h", "merchant_txn_count_1h",
]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--name", required=True)
    args = ap.parse_args()
    df = load_experiment_frame()
    X = build_features(df)
    score_path = ROOT / "runs" / "scores" / f"{args.name}.npy"
    s = np.load(score_path)
    va = (df["split"] == "val").to_numpy()
    v = df.loc[va, SCORE_COLS].reset_index(drop=True).copy()
    yv = v["is_fraud"].to_numpy() if "is_fraud" in v else df.loc[va, "is_fraud"].to_numpy()
    # include derived extras for inspection
    for col in [
        "payer_amt_ratio", "velocity_max", "merchant_over_device_1h",
        "merchant_over_payer_1h", "payer_over_device_1h", "payer_amt_per_txn_1h",
        "amt_vs_payer_avg_1h", "velocity_sum_excess",
        "amount_channel_z", "amount_log",
    ]:
        v[col] = X.loc[va, col].to_numpy()
    v["is_fraud"] = yv
    v["score"] = s
    thr = 0.3118504285474501
    # use score quantile: best threshold from saved result if available
    res_path = ROOT / "runs" / "results" / f"{args.name}.json"
    if res_path.exists():
        res = json.loads(res_path.read_text())
        thr = res["val"]["thresholds"]["best_f1"]["thr"]
    v["pred"] = (v["score"] >= thr).astype(int)
    v["err"] = v["pred"] - v["is_fraud"]
    print(f"name={args.name} thr={thr:.6f} AP={json.loads(res_path.read_text())['val']['pr_auc']:.5f}")
    print("errors:", v["err"].value_counts().to_dict())

    # score quantiles by scenario/legit
    print("\nscore quantiles by scenario")
    rows = []
    for sc in sorted(v["fraud_scenario"].unique()):
        part = v[v["fraud_scenario"] == sc]
        q = part["score"].quantile([0.01, 0.05, 0.1, 0.25, 0.5, 0.75, 0.9]).round(3).to_dict()
        rows.append({
            "scenario": sc, "n": len(part), "fraud": int(part["is_fraud"].sum()),
            "thr_hit": int(((part["score"] >= thr) & (part["is_fraud"] == 1)).sum()),
            "fraud_rate": round(float(part["is_fraud"].mean()), 5),
            **{f"q{int(k*100):02d}": val for k, val in q.items()},
        })
    print(pd.DataFrame(rows).to_string(index=False))

    # missed fraud feature medians vs caught fraud, per weakened scenario
    for sc in ["account_takeover", "merchant_collusion", "phishing", "stolen_device"]:
        part = v[(v["fraud_scenario"] == sc) & (v["is_fraud"] == 1)].copy()
        if part.empty:
            continue
        part["hit"] = (part["score"] >= thr).astype(int)
        print(f"\n== {sc}: n={len(part)} caught={int(part['hit'].sum())} ==")
        cols = [
            "channel", "amount_dzd", "device_age_days", "device_is_new", "hour_of_day",
            "is_night", "ip_mismatch", "geo_mismatch", "failed_pins_1h",
            "payer_txn_count_1h", "device_txn_count_1h", "merchant_txn_count_1h",
            "payer_amount_sum_1h", "score",
        ]
        num_cols = [c for c in cols if c != "channel"]
        print(part.groupby("hit")[num_cols].median().round(2).T.to_string())
        print(part.groupby("hit")["channel"].value_counts().unstack(fill_value=0).to_string())
        if (part["hit"] == 0).any():
            print("missed sample:")
            print(part[part["hit"] == 0].sort_values("score", ascending=False)[
                ["event_ts", "channel", "amount_dzd", "device_age_days", "device_is_new",
                 "hour_of_day", "is_night", "ip_mismatch", "geo_mismatch", "failed_pins_1h",
                 "payer_txn_count_1h", "device_txn_count_1h", "merchant_txn_count_1h",
                 "payer_amount_sum_1h", "score"]
            ].head(12).to_string(index=False))

    # low-score frauds overall vs false positives/high-score negatives
    missed = v[(v["is_fraud"] == 1) & (v["pred"] == 0)]
    flagged_legit = v[(v["is_fraud"] == 0) & (v["pred"] == 1)]
    print("\nmissed fraud counts by scenario:", missed["fraud_scenario"].value_counts().to_dict())
    print("missed fraud counts by hard_case:", missed["hard_case"].value_counts().to_dict())
    print("missed fraud by channel:", missed["channel"].value_counts().to_dict())
    print("missed fraud by is_night:", missed["is_night"].value_counts().to_dict())
    print("missed fraud by device_is_new:", missed["device_is_new"].value_counts().to_dict())
    print("missed fraud count==1 all:", int(((missed["payer_txn_count_1h"] == 1) & (missed["device_txn_count_1h"] == 1) & (missed["merchant_txn_count_1h"] == 1)).sum()), "of", len(missed))
    print("flagged legit count==1 all:", int(((flagged_legit["payer_txn_count_1h"] == 1) & (flagged_legit["device_txn_count_1h"] == 1) & (flagged_legit["merchant_txn_count_1h"] == 1)).sum()), "of", len(flagged_legit))
    print("\nTop 40 missed fraud by score:")
    cols = ["event_ts", "fraud_scenario", "hard_case", "channel", "amount_dzd",
            "device_age_days", "device_is_new", "hour_of_day", "is_night",
            "ip_mismatch", "geo_mismatch", "failed_pins_1h", "payer_txn_count_1h",
            "device_txn_count_1h", "merchant_txn_count_1h", "payer_amount_sum_1h", "score"]
    print(missed.sort_values("score", ascending=False)[cols].head(40).to_string(index=False))
    print("\nTop 30 flagged false positives by score:")
    print(flagged_legit.sort_values("score", ascending=False)[cols].head(30).to_string(index=False))


if __name__ == "__main__":
    main()
