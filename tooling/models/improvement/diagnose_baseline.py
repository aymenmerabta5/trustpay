"""Diagnostic: where does the published baseline make errors on validation?"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd
from catboost import CatBoostClassifier, Pool

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data" / "processed" / "qr_payments_algeria.parquet"
MODEL = ROOT / "baseline" / "best_model.cbm"

LEAKY_DROP = [
    "txn_id", "source", "is_simulated", "label_source", "fraud_scenario",
    "hard_case", "split", "merchant_name", "merchant_sector_label",
    "merchant_id", "payer_id", "device_id", "event_ts", "is_fraud",
]
CAT_COLS = [
    "channel", "merchant_sector_naa", "merchant_wilaya", "scf_revenue_account",
    "payer_home_wilaya", "ip_wilaya", "device_os",
]


def load_frame() -> pd.DataFrame:
    df = pd.read_parquet(DATA)
    ts = pd.to_datetime(df["event_ts"])
    df["dow"] = ts.dt.day_of_week.astype("int8")
    df["day_of_month"] = ts.dt.day.astype("int8")
    df["month_idx"] = (ts.dt.year - 2026) * 12 + ts.dt.month.astype("int8")
    df["is_weekend"] = (df["dow"] >= 5).astype("int8")
    df["hour_sin"] = np.sin(2 * np.pi * df["hour_of_day"] / 24).astype("float32")
    df["hour_cos"] = np.cos(2 * np.pi * df["hour_of_day"] / 24).astype("float32")
    df["amount_log"] = np.log1p(df["amount_dzd"]).astype("float32")
    return df


def build_features(df: pd.DataFrame) -> tuple[pd.DataFrame, dict[str, str]]:
    train = df["split"] == "train"
    X = df.drop(columns=[c for c in LEAKY_DROP if c in df.columns]).copy()
    ch_stats = df.loc[train].groupby("channel")["amount_log"].agg(["mean", "std"])
    ch_mean = df["channel"].map(ch_stats["mean"])
    ch_std = df["channel"].map(ch_stats["std"]).replace(0, 1.0)
    X["amount_channel_z"] = ((X["amount_log"] - ch_mean) / ch_std).astype("float32")
    X["is_round_100"] = (df["amount_dzd"] % 100 == 0).astype("int8")
    X["is_round_1000"] = (df["amount_dzd"] % 1000 == 0).astype("int8")
    for ent in ("payer_id", "device_id", "merchant_id"):
        counts = df.loc[train, ent].value_counts()
        X[f"{ent}_freq"] = df[ent].map(counts).fillna(0).astype("float32")
    X["payer_amt_ratio"] = (df["payer_amount_sum_1h"] / (df["amount_dzd"] + 1.0)).astype("float32")
    X["velocity_max"] = df[["payer_txn_count_1h", "device_txn_count_1h", "merchant_txn_count_1h"]].max(axis=1).astype("float32")
    X["night_new_device"] = (df["is_night"] * df["device_is_new"]).astype("int8")
    X["small_amount"] = (df["amount_dzd"] < 5000).astype("int8")
    X["pins_gt0"] = (df["failed_pins_1h"] > 0).astype("int8")
    groups: dict[str, str] = {}
    core = [
        "channel", "amount_dzd", "merchant_sector_naa", "merchant_wilaya",
        "scf_revenue_account", "payer_home_wilaya", "ip_wilaya", "ip_mismatch",
        "geo_mismatch", "device_os", "device_age_days", "hour_of_day",
        "is_night", "failed_pins_1h", "dow", "day_of_month", "month_idx",
        "is_weekend", "hour_sin", "hour_cos",
    ]
    scenario = [
        "device_is_new", "payer_txn_count_1h", "payer_amount_sum_1h",
        "device_txn_count_1h", "merchant_txn_count_1h",
    ]
    engineered = [
        "amount_log", "amount_channel_z", "is_round_100", "is_round_1000",
        "payer_amt_ratio", "velocity_max", "night_new_device",
        "small_amount", "pins_gt0",
    ]
    freq = ["payer_id_freq", "device_id_freq", "merchant_id_freq"]
    for c in core:
        groups[c] = "core"
    for c in scenario:
        groups[c] = "scenario"
    for c in engineered:
        groups[c] = "engineered"
    for c in freq:
        groups[c] = "freq"
    for c in CAT_COLS:
        X[c] = X[c].astype(str)
    return X, groups


def select(X, groups, enabled):
    cols = [c for c in X.columns if groups.get(c, "core") in enabled]
    cats = [c for c in cols if c in CAT_COLS]
    return X[cols], cats


def best_f1_threshold(y, s):
    order = np.argsort(-s)
    ys = y[order]
    tp = np.cumsum(ys)
    fp = np.cumsum(1 - ys)
    fn = ys.sum() - tp
    f1 = 2 * tp / np.maximum(2 * tp + fp + fn, 1)
    i = int(np.argmax(f1))
    return float(f1[i]), float(s[order][i])


def main():
    df = load_frame()
    X_all, groups = build_features(df)
    X, cats = select(X_all, groups, {"core", "engineered", "scenario"})
    model = CatBoostClassifier()
    model.load_model(str(MODEL))
    print("model features match:", list(X.columns) == list(model.feature_names_))
    idx = {s: np.flatnonzero((df["split"] == s).to_numpy()) for s in ("train", "val", "test")}
    val_idx = idx["val"]
    Xv = X.iloc[val_idx]
    yv = df["is_fraud"].iloc[val_idx].to_numpy()
    sv = model.predict_proba(Pool(Xv, cat_features=cats))[:, 1]
    f1, thr = best_f1_threshold(yv, sv)
    from sklearn.metrics import average_precision_score, roc_auc_score
    print(f"val AP={average_precision_score(yv, sv):.5f} ROC={roc_auc_score(yv, sv):.5f} F1={f1:.5f} thr={thr:.6f}")
    v = df.iloc[val_idx].copy()
    v["score"] = sv
    v["pred"] = (sv >= thr).astype(int)
    v["err"] = v["pred"] - v["is_fraud"]  # +1 FP, -1 FN
    print("\nError counts:", v["err"].value_counts().to_dict())
    print("\nBy scenario (errors, rate):")
    g = v.groupby("fraud_scenario", dropna=False).agg(
        rows=("is_fraud", "size"), fraud=("is_fraud", "sum"),
        pred=("pred", "sum"), fn=("err", lambda x: int((x == -1).sum())),
        fp=("err", lambda x: int((x == 1).sum())),
        mean_score=("score", "mean"),
    )
    print(g.to_string())
    print("\nBy hard_case:")
    print(v.groupby("hard_case").agg(rows=("is_fraud", "size"), fraud=("is_fraud", "sum"),
                                      pred=("pred", "sum"), mean_score=("score", "mean"),
                                      fn=("err", lambda x: int((x == -1).sum())),
                                      fp=("err", lambda x: int((x == 1).sum()))).to_string())
    print("\nTop FN rows (fraud missed):")
    cols = ["event_ts", "fraud_scenario", "channel", "amount_dzd", "device_age_days", "is_night",
            "ip_mismatch", "failed_pins_1h", "payer_txn_count_1h", "payer_amount_sum_1h",
            "device_txn_count_1h", "merchant_txn_count_1h", "score"]
    fn = v[v["err"] == -1].sort_values("score", ascending=False)
    print(fn[cols].head(25).to_string(index=False))
    print("\nTop FP rows (legit flagged):")
    fp = v[v["err"] == 1].sort_values("score", ascending=False)
    print(fp[cols].head(25).to_string(index=False))
    print("\nScore quantiles by scenario:")
    print(v.groupby("fraud_scenario")["score"].describe(percentiles=[.05, .25, .5, .75, .95]).round(4).to_string())
    print("\nMissed fraud by amount band:")
    v["band"] = pd.cut(v["amount_dzd"], [-np.inf, 1000, 10000, 50000, 200000, np.inf],
                       labels=["<1k", "1k-10k", "10k-50k", "50k-200k", ">=200k"], right=False)
    print(v.groupby("band", observed=True).agg(rows=("is_fraud", "size"), fraud=("is_fraud", "sum"),
                                                 fn=("err", lambda x: int((x == -1).sum())),
                                                 fp=("err", lambda x: int((x == 1).sum()))).to_string())
    out = ROOT / "runs" / "baseline_val_errors.csv"
    out.parent.mkdir(exist_ok=True)
    v[cols + ["err", "split"]].to_csv(out, index=False)


if __name__ == "__main__":
    main()
