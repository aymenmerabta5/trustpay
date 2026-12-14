"""CatBoost fraud classifier with a continuous self-improvement loop.

Loads data/processed/qr_payments_algeria.parquet, trains CatBoost on the
temporal train split, evaluates on val/test, then keeps searching
hyper-parameters and feature groups, logging every round to runs/metrics.jsonl
and keeping the best model by validation average precision.

Run: python -u train_catboost.py --rounds 8
"""
from __future__ import annotations

import argparse
import json
import math
import time
from pathlib import Path

import numpy as np
import pandas as pd
from catboost import CatBoostClassifier, Pool
from sklearn.metrics import average_precision_score, roc_auc_score

ROOT = Path(__file__).resolve().parent


def _find_data() -> Path:
    name = "qr_payments_algeria.parquet"
    for anc in (ROOT, *ROOT.parents):
        for cand in (anc / "data" / "processed" / name,
                     anc / "tooling" / "data_collecting" / "data" / "processed" / name):
            if cand.exists():
                return cand
    raise FileNotFoundError(f"{name} not found near {ROOT}")


DATA = _find_data()
OUT = ROOT / "runs"

# Columns that are identifiers, metadata, or label-derived -> never features.
LEAKY_DROP = [
    "txn_id", "source", "is_simulated", "label_source", "fraud_scenario",
    "hard_case", "split", "merchant_name", "merchant_sector_label",
    "merchant_id", "payer_id", "device_id", "event_ts", "is_fraud",
]
CAT_COLS = [
    "channel", "merchant_sector_naa", "merchant_wilaya", "scf_revenue_account",
    "payer_home_wilaya", "ip_wilaya", "device_os",
]

# Real-world prevalence documented in DATA_CARD.md section 7 item 2.
P_SIM = 3685 / 400_000
P_REAL = 0.0029794950843778445
W_POS = P_REAL / P_SIM
W_NEG = (1.0 - P_REAL) / (1.0 - P_SIM)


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
    """One frame with every candidate feature; group map decides per-config use."""
    train = df["split"] == "train"

    X = df.drop(columns=[c for c in LEAKY_DROP if c in df.columns]).copy()

    # train-only statistics (no future leakage into val/test)
    ch_stats = df.loc[train].groupby("channel")["amount_log"].agg(["mean", "std"])
    ch_mean = df["channel"].map(ch_stats["mean"])
    ch_std = df["channel"].map(ch_stats["std"]).replace(0, 1.0)
    X["amount_channel_z"] = ((X["amount_log"] - ch_mean) / ch_std).astype("float32")
    X["is_round_100"] = (df["amount_dzd"] % 100 == 0).astype("int8")
    X["is_round_1000"] = (df["amount_dzd"] % 1000 == 0).astype("int8")
    for ent in ("payer_id", "device_id", "merchant_id"):
        counts = df.loc[train, ent].value_counts()
        df[f"{ent}_freq"] = df[ent].map(counts).fillna(0).astype("float32")
        X[f"{ent}_freq"] = df[f"{ent}_freq"]
    X["payer_amt_ratio"] = (
        df["payer_amount_sum_1h"] / (df["amount_dzd"] + 1.0)
    ).astype("float32")
    X["velocity_max"] = df[
        ["payer_txn_count_1h", "device_txn_count_1h", "merchant_txn_count_1h"]
    ].max(axis=1).astype("float32")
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

    # every categorical must be clean strings
    for c in CAT_COLS:
        X[c] = X[c].astype(str)
    return X, groups


def select(X: pd.DataFrame, groups: dict[str, str], enabled: set[str]) -> tuple[pd.DataFrame, list[str]]:
    cols = [c for c in X.columns if groups.get(c, "core") in enabled]
    cats = [c for c in cols if c in CAT_COLS]
    return X[cols], cats


def event_ids(df_fraud: pd.DataFrame) -> np.ndarray:
    """Documented burst grouping: scenario+payer+device, gap <= 2h -> one event."""
    base = df_fraud.reset_index(drop=True)
    d = base.sort_values(["fraud_scenario", "payer_id", "device_id", "event_ts"]).copy()
    gap = d.groupby(["fraud_scenario", "payer_id", "device_id"])["event_ts"].diff()
    new_event = gap.isna() | (gap > pd.Timedelta(hours=2))
    d["event_id"] = new_event.cumsum()
    ids = np.empty(len(base), dtype=np.int64)
    ids[d.index.to_numpy()] = d["event_id"].to_numpy()
    return ids


def metrics(y_true: np.ndarray, score: np.ndarray, thr: float | None, capacity: float) -> dict:
    auc = roc_auc_score(y_true, score)
    ap = average_precision_score(y_true, score)
    k = max(1, int(len(score) * capacity))
    order = np.argsort(-score)
    top = order[:k]
    tp = float(y_true[top].sum())
    p_at = tp / k
    r_at = tp / max(1.0, float(y_true.sum()))
    # reweighted precision at the sample-rate operating point
    p_real = (p_at * W_POS) / (p_at * W_POS + (1 - p_at) * W_NEG) if p_at > 0 else 0.0
    return {
        "auc": round(float(auc), 5),
        "ap": round(float(ap), 5),
        "p_at_cap": round(p_at, 5),
        "r_at_cap": round(r_at, 5),
        "p_at_cap_real_prevalence": round(float(p_real), 5),
    }


def best_f1_threshold(y_true: np.ndarray, score: np.ndarray) -> tuple[float, float]:
    order = np.argsort(-score)
    y = y_true[order]
    tp = np.cumsum(y)
    fp = np.cumsum(1 - y)
    fn = y.sum() - tp
    f1 = 2 * tp / np.maximum(2 * tp + fp + fn, 1)
    i = int(np.argmax(f1))
    thr = float(score[order][i])
    return float(f1[i]), thr


def evaluate(name: str, params: dict, groups_used: list[str], model: CatBoostClassifier,
             X: pd.DataFrame, y: pd.Series, idx: dict[str, np.ndarray],
             event_ids_test: np.ndarray | None) -> dict:
    rec: dict = {"name": name, "params": params, "features": groups_used,
                 "n_features": int(X.shape[1]), "ts": time.strftime("%Y-%m-%dT%H:%M:%S")}
    # operating threshold tuned once on val, then applied unchanged to test
    val_s = model.predict_proba(X.iloc[idx["val"]])[:, 1]
    val_y = y.iloc[idx["val"]].to_numpy()
    val_f1, thr = best_f1_threshold(val_y, val_s)
    for split in ("val", "test"):
        yi = y.iloc[idx[split]].to_numpy()
        s = val_s if split == "val" else model.predict_proba(X.iloc[idx[split]])[:, 1]
        m = metrics(yi, s, thr, 0.005)
        pred = s >= thr
        tp = float((pred & (yi == 1)).sum())
        fp = float((pred & (yi == 0)).sum())
        fn = float(((~pred) & (yi == 1)).sum())
        tn = float(((~pred) & (yi == 0)).sum())
        m.update({"f1_at_val_thr": round(2 * tp / max(1.0, 2 * tp + fp + fn), 5),
                  "accuracy": round((tp + tn) / max(1.0, tp + tn + fp + fn), 5),
                  "thr": round(thr, 6),
                  "precision": round(tp / max(1.0, tp + fp), 5),
                  "recall": round(tp / max(1.0, tp + fn), 5)})
        if split == "val":
            m["best_f1_on_val"] = round(val_f1, 5)
        if split == "test" and event_ids_test is not None:
            ev = pd.DataFrame({"event_id": event_ids_test[pd.notna(event_ids_test)],
                               "hit": pred[pd.notna(event_ids_test)]})
            m["event_recall"] = round(float(ev.groupby("event_id")["hit"].max().mean()), 5)
            m["n_events"] = int(ev["event_id"].nunique())
        rec[split] = m
    return rec


def sample_config(rng: np.random.Generator, round_no: int) -> tuple[str, dict, set[str]]:
    enabled = {"core", "engineered"}
    if rng.random() < 0.75:
        enabled.add("scenario")
    if rng.random() < 0.35:
        enabled.add("freq")
    params = {
        "iterations": 3000,
        "learning_rate": float(np.round(np.exp(rng.uniform(np.log(0.03), np.log(0.16))), 4)),
        "depth": int(rng.integers(4, 9)),
        "l2_leaf_reg": float(np.round(np.exp(rng.uniform(np.log(1.0), np.log(30.0))), 3)),
        "random_strength": float(np.round(rng.uniform(0, 3), 3)),
        "bagging_temperature": float(np.round(rng.uniform(0, 1.5), 3)),
        "grow_policy": str(rng.choice(["Depthwise", "Lossguide"])),
        "scale_pos_weight": float(rng.choice([1.0, 10.0, 50.0, 108.0])),
        "bootstrap_type": "Bayesian",
        "od_type": "Iter",
        "od_wait": 150,
        "random_seed": 42,
        "thread_count": -1,
        "allow_writing_files": False,
        "verbose": 300,
    }
    name = f"rs{round_no:02d}_d{params['depth']}_lr{params['learning_rate']:.3f}_spw{int(params['scale_pos_weight'])}"
    return name, params, enabled


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--rounds", type=int, default=8)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--tag", type=str, default="batch")
    args = ap.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    started = time.time()
    rng = np.random.default_rng(args.seed)

    print(f"[{args.tag}] loading {DATA}", flush=True)
    df = load_frame()
    X_all, groups = build_features(df)
    y = df["is_fraud"].astype("int8")

    idx = {s: np.flatnonzero((df["split"] == s).to_numpy()) for s in ("train", "val", "test")}
    test_fraud = df.loc[df["split"] == "test"].copy()
    test_fraud = test_fraud[test_fraud["is_fraud"] == 1]
    ev = event_ids(test_fraud)
    trip = test_fraud.reset_index(drop=True)[["event_ts", "fraud_scenario", "payer_id", "device_id"]].copy()
    trip["event_id"] = ev
    ev_map = trip.groupby(["event_ts", "fraud_scenario", "payer_id", "device_id"])["event_id"].first()
    test_keys = df.loc[df["split"] == "test", ["event_ts", "fraud_scenario", "payer_id", "device_id"]]
    event_ids_test = np.asarray(test_keys.set_index(
        ["event_ts", "fraud_scenario", "payer_id", "device_id"]).index.map(ev_map), dtype=float)

    # planned configs, then random search continues
    planned = [
        ("base_default", {"depth": 6, "learning_rate": 0.08, "scale_pos_weight": 1.0}, {"core", "engineered", "scenario"}),
        ("base_no_scenario", {"depth": 6, "learning_rate": 0.08, "scale_pos_weight": 1.0}, {"core", "engineered"}),
        ("base_balanced", {"depth": 6, "learning_rate": 0.08, "scale_pos_weight": 108.0}, {"core", "engineered", "scenario"}),
        ("deeper_d8", {"depth": 8, "learning_rate": 0.06, "scale_pos_weight": 10.0}, {"core", "engineered", "scenario", "freq"}),
    ]

    results: list[dict] = []
    best = {"ap": -1.0, "rec": None, "model_path": None}
    metrics_path = OUT / "metrics.jsonl"
    rounds = args.rounds
    for k in range(rounds):
        if k < len(planned):
            name, params, enabled = planned[k]
        else:
            name, params, enabled = sample_config(rng, k)
        cfg = {
            "iterations": 3000, "od_type": "Iter", "od_wait": 150,
            "random_seed": 42, "thread_count": -1, "allow_writing_files": False,
            "verbose": 300, "bootstrap_type": "Bayesian",
        }
        cfg.update(params)
        if cfg.get("grow_policy") == "Lossguide":
            cfg["bootstrap_type"] = "Bernoulli"
            cfg["subsample"] = 0.8
            cfg.pop("bagging_temperature", None)
        elif cfg.get("bootstrap_type") == "Bernoulli":
            cfg.setdefault("subsample", 0.8)

        X, cats = select(X_all, groups, enabled)
        pools = {s: Pool(X.iloc[idx[s]], y.iloc[idx[s]], cat_features=cats) for s in ("train", "val")}
        t0 = time.time()
        model = CatBoostClassifier(**cfg)
        model.fit(pools["train"], eval_set=pools["val"], use_best_model=True)
        fit_s = time.time() - t0
        rec = evaluate(name, cfg, sorted(enabled), model, X, y, idx, event_ids_test)
        rec["fit_seconds"] = round(fit_s, 1)
        rec["best_iteration"] = int(model.get_best_iteration())
        results.append(rec)
        with metrics_path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(rec) + "\n")
        print(f"ROUND {k + 1}/{rounds} {name} fit={fit_s:.0f}s best_iter={rec['best_iteration']}", flush=True)
        print("  val : " + json.dumps(rec["val"]), flush=True)
        print("  test: " + json.dumps(rec["test"]), flush=True)

        if rec["val"]["ap"] > best["ap"]:
            best = {"ap": rec["val"]["ap"], "rec": rec, "model_path": str(OUT / "best_model.cbm")}
            model.save_model(OUT / "best_model.cbm")
            imp = pd.Series(model.get_feature_importance(), index=X.columns).sort_values(ascending=False)
            imp.to_csv(OUT / "best_feature_importance.csv")
            (OUT / "best_report.json").write_text(json.dumps(rec, indent=2), encoding="utf-8")
            print(f"  -> new best (val AP {best['ap']:.5f}) saved", flush=True)

    leaderboard = sorted(results, key=lambda r: r["val"]["ap"], reverse=True)
    summary = {
        "tag": args.tag, "rounds": rounds, "elapsed_seconds": round(time.time() - started, 1),
        "best": best["rec"], "leaderboard": [
            {"name": r["name"], "val_ap": r["val"]["ap"], "val_auc": r["val"]["auc"],
             "test_ap": r["test"]["ap"], "test_event_recall": r["test"].get("event_recall")}
            for r in leaderboard
        ],
    }
    (OUT / f"summary_{args.tag}.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print("BEST:", json.dumps({k: best["rec"][k] for k in ("name",)} |
                              {"val": best["rec"]["val"], "test": best["rec"]["test"]}, indent=2), flush=True)
    print(f"done in {time.time() - started:.0f}s", flush=True)


if __name__ == "__main__":
    main()
