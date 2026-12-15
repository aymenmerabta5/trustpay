"""Validation-only experiment harness for the TrustPay CatBoost fraud model.

Hard rule: nothing in this module reads the test split.  The experiment frame
is filtered to ``split in {"train", "val"}`` immediately after loading, so no
feature statistic, early-stopping decision, threshold, or selection can see
test labels or test rows.  A separate final-report script is used once a model
has been selected on validation.

Baseline feature construction matches ``tooling/models/catboost/train_catboost.py``
exactly so the published artifact can be re-scored and compared apples-to-apples.
"""
from __future__ import annotations

import json
import math
import time
from pathlib import Path

import numpy as np
import pandas as pd
from catboost import CatBoostClassifier, Pool
from sklearn.metrics import average_precision_score, brier_score_loss, log_loss, roc_auc_score

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data" / "processed" / "qr_payments_algeria.parquet"
BASELINE_MODEL = ROOT / "baseline" / "best_model.cbm"

LEAKY_DROP = [
    "txn_id", "source", "is_simulated", "label_source", "fraud_scenario",
    "hard_case", "split", "merchant_name", "merchant_sector_label",
    "merchant_id", "payer_id", "device_id", "event_ts", "is_fraud",
]
CAT_COLS = [
    "channel", "merchant_sector_naa", "merchant_wilaya", "scf_revenue_account",
    "payer_home_wilaya", "ip_wilaya", "device_os",
]

# Exact baseline feature order for core + engineered + scenario (34 columns).
BASELINE_CORE = [
    "channel", "amount_dzd", "merchant_sector_naa", "merchant_wilaya",
    "scf_revenue_account", "payer_home_wilaya", "ip_wilaya", "ip_mismatch",
    "geo_mismatch", "device_os", "device_age_days", "hour_of_day",
    "is_night", "failed_pins_1h", "dow", "day_of_month", "month_idx",
    "is_weekend", "hour_sin", "hour_cos",
]
BASELINE_SCENARIO = [
    "device_is_new", "payer_txn_count_1h", "payer_amount_sum_1h",
    "device_txn_count_1h", "merchant_txn_count_1h",
]
BASELINE_ENGINEERED = [
    "amount_log", "amount_channel_z", "is_round_100", "is_round_1000",
    "payer_amt_ratio", "velocity_max", "night_new_device",
    "small_amount", "pins_gt0",
]
BASELINE_FREQ = ["payer_id_freq", "device_id_freq", "merchant_id_freq"]
# Exact column order of the published best_model.cbm (drop-leaky then additions).
BASELINE_34 = [
    "channel", "amount_dzd", "merchant_sector_naa", "merchant_wilaya",
    "scf_revenue_account", "payer_home_wilaya", "ip_wilaya", "ip_mismatch",
    "geo_mismatch", "device_os", "device_age_days", "device_is_new",
    "hour_of_day", "is_night", "failed_pins_1h", "payer_txn_count_1h",
    "payer_amount_sum_1h", "device_txn_count_1h", "merchant_txn_count_1h",
    "dow", "day_of_month", "month_idx", "is_weekend", "hour_sin", "hour_cos",
    "amount_log", "amount_channel_z", "is_round_100", "is_round_1000",
    "payer_amt_ratio", "velocity_max", "night_new_device", "small_amount", "pins_gt0",
]
SCENARIO_DERIVED = ["payer_amt_ratio", "velocity_max", "night_new_device"]

# Extra candidate features (all derived from columns available at scoring time,
# no identifiers, no timestamps used directly, no label-derived metadata).
EXTRA_FEATURES = [
    # count ratios / velocity shape
    "payer_amt_per_txn_1h", "amt_vs_payer_avg_1h",
    "merchant_over_device_1h", "merchant_over_payer_1h",
    "payer_over_device_1h", "velocity_sum_excess", "velocity_nonpayer_max",
    "payer_device_count_diff", "merchant_device_count_diff",
    # device age shape
    "device_age_log", "device_age_lt2", "device_age_lt30",
    # night / amount / PIN interactions
    "is_night_amount_z", "is_night_amount_log", "is_night_payer_ratio",
    "newdev_amount_log", "newdev_small_amount", "newdev_failed_pins",
    "night_failed_pins", "failed_pins_ge2", "failed_pins_ge3",
    "pins_x_amount_log", "amount_channel_z_abs",
]
RAW_ONLY_EXTRA = [
    "device_age_log", "device_age_lt2", "device_age_lt30",
    "is_night_amount_z", "is_night_amount_log", "night_failed_pins",
    "failed_pins_ge2", "failed_pins_ge3", "pins_x_amount_log",
    "amount_channel_z_abs",
]


def load_experiment_frame(path: Path = DATA) -> pd.DataFrame:
    """Load data and immediately drop test rows.  Raises if any test row appears."""
    df = pd.read_parquet(path)
    df = df.loc[df["split"].isin(["train", "val"])].copy()
    assert set(df["split"].unique()) == {"train", "val"}, "test rows must not enter experiments"
    ts = pd.to_datetime(df["event_ts"])
    df["dow"] = ts.dt.day_of_week.astype("int8")
    df["day_of_month"] = ts.dt.day.astype("int8")
    df["month_idx"] = (ts.dt.year - 2026) * 12 + ts.dt.month.astype("int8")
    df["is_weekend"] = (df["dow"] >= 5).astype("int8")
    df["hour_sin"] = np.sin(2 * np.pi * df["hour_of_day"] / 24).astype("float32")
    df["hour_cos"] = np.cos(2 * np.pi * df["hour_of_day"] / 24).astype("float32")
    df["amount_log"] = np.log1p(df["amount_dzd"]).astype("float32")
    df["event_ts"] = ts
    return df


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    """Return feature frame with baseline columns + extras, train-only stats."""
    train = df["split"] == "train"
    X = df.drop(columns=[c for c in LEAKY_DROP if c in df.columns]).copy()

    # train-only channel amount stats
    ch_stats = df.loc[train].groupby("channel")["amount_log"].agg(["mean", "std"])
    ch_mean = df["channel"].map(ch_stats["mean"])
    ch_std = df["channel"].map(ch_stats["std"]).replace(0, 1.0)
    X["amount_channel_z"] = ((X["amount_log"] - ch_mean) / ch_std).astype("float32")
    X["is_round_100"] = (df["amount_dzd"] % 100 == 0).astype("int8")
    X["is_round_1000"] = (df["amount_dzd"] % 1000 == 0).astype("int8")
    # train-only entity frequency maps (no labels involved)
    for ent in ("payer_id", "device_id", "merchant_id"):
        counts = df.loc[train, ent].value_counts()
        X[f"{ent}_freq"] = df[ent].map(counts).fillna(0).astype("float32")

    X["payer_amt_ratio"] = (
        df["payer_amount_sum_1h"] / (df["amount_dzd"] + 1.0)
    ).astype("float32")
    X["velocity_max"] = df[
        ["payer_txn_count_1h", "device_txn_count_1h", "merchant_txn_count_1h"]
    ].max(axis=1).astype("float32")
    X["night_new_device"] = (df["is_night"] * df["device_is_new"]).astype("int8")
    X["small_amount"] = (df["amount_dzd"] < 5000).astype("int8")
    X["pins_gt0"] = (df["failed_pins_1h"] > 0).astype("int8")

    # ---- optional extra causal features ---------------------------------
    payer_cnt = df["payer_txn_count_1h"].astype("float32").clip(lower=1.0)
    dev_cnt = df["device_txn_count_1h"].astype("float32").clip(lower=1.0)
    mer_cnt = df["merchant_txn_count_1h"].astype("float32").clip(lower=1.0)
    payer_amt_per = (df["payer_amount_sum_1h"] / payer_cnt).astype("float32")
    X["payer_amt_per_txn_1h"] = payer_amt_per
    X["amt_vs_payer_avg_1h"] = (df["amount_dzd"] / (payer_amt_per + 1.0)).astype("float32")
    X["merchant_over_device_1h"] = (df["merchant_txn_count_1h"] / dev_cnt).astype("float32")
    X["merchant_over_payer_1h"] = (df["merchant_txn_count_1h"] / payer_cnt).astype("float32")
    X["payer_over_device_1h"] = (df["payer_txn_count_1h"] / dev_cnt).astype("float32")
    X["velocity_sum_excess"] = (
        df["payer_txn_count_1h"] + df["device_txn_count_1h"] + df["merchant_txn_count_1h"] - 3
    ).astype("float32")
    X["velocity_nonpayer_max"] = df[["device_txn_count_1h", "merchant_txn_count_1h"]].max(axis=1).astype("float32")
    X["payer_device_count_diff"] = (df["payer_txn_count_1h"] - df["device_txn_count_1h"]).astype("float32")
    X["merchant_device_count_diff"] = (df["merchant_txn_count_1h"] - df["device_txn_count_1h"]).astype("float32")

    X["device_age_log"] = np.log1p(df["device_age_days"]).astype("float32")
    X["device_age_lt2"] = (df["device_age_days"] < 2.0).astype("int8")
    X["device_age_lt30"] = (df["device_age_days"] < 30.0).astype("int8")

    X["is_night_amount_z"] = (df["is_night"] * X["amount_channel_z"]).astype("float32")
    X["is_night_amount_log"] = (df["is_night"] * X["amount_log"]).astype("float32")
    X["is_night_payer_ratio"] = (df["is_night"] * X["payer_amt_ratio"]).astype("float32")
    X["newdev_amount_log"] = (df["device_is_new"] * X["amount_log"]).astype("float32")
    X["newdev_small_amount"] = (df["device_is_new"] * X["small_amount"]).astype("int8")
    X["newdev_failed_pins"] = (df["device_is_new"] * df["failed_pins_1h"]).astype("float32")
    X["night_failed_pins"] = (df["is_night"] * df["failed_pins_1h"]).astype("float32")
    X["failed_pins_ge2"] = (df["failed_pins_1h"] >= 2).astype("int8")
    X["failed_pins_ge3"] = (df["failed_pins_1h"] >= 3).astype("int8")
    X["pins_x_amount_log"] = (df["failed_pins_1h"] * X["amount_log"]).astype("float32")
    X["amount_channel_z_abs"] = X["amount_channel_z"].abs().astype("float32")
    X["payer_merchant_mismatch"] = (
        df["payer_home_wilaya"].astype(str) != df["merchant_wilaya"].astype(str)
    ).astype("int8")
    X["geo_mismatch_count"] = (df["ip_mismatch"] + df["geo_mismatch"]).astype("int8")

    # clean categorical strings
    for c in CAT_COLS:
        X[c] = X[c].astype(str)
    return X


def select_columns(X: pd.DataFrame, include: list[str]) -> tuple[pd.DataFrame, list[str]]:
    missing = [c for c in include if c not in X.columns]
    if missing:
        raise KeyError(f"missing features: {missing}")
    cats = [c for c in include if c in CAT_COLS]
    return X[include], cats


# ---------------------------------------------------------------------------
# Metrics
# ---------------------------------------------------------------------------
def event_ids_by_split(df: pd.DataFrame, split: str) -> np.ndarray:
    """Per-row event id (NaN for legit rows) using documented burst grouping."""
    part = df.loc[df["split"] == split].copy()
    part = part.reset_index(drop=True)
    fraud_mask = part["is_fraud"].to_numpy() == 1
    out = np.full(len(part), np.nan, dtype=float)
    if not fraud_mask.any():
        return out
    fraud = part.loc[fraud_mask].copy()
    d = fraud.sort_values(["fraud_scenario", "payer_id", "device_id", "event_ts"]).copy()
    gap = d.groupby(["fraud_scenario", "payer_id", "device_id"])["event_ts"].diff()
    new_event = gap.isna() | (gap > pd.Timedelta(hours=2))
    d["event_id"] = new_event.cumsum()
    # unique row key for merge back (index within split after reset is unique)
    d_idx = d.index.to_numpy()
    out[d_idx] = d["event_id"].to_numpy()
    return out


def event_recall(y: np.ndarray, pred: np.ndarray, ev: np.ndarray) -> dict:
    mask = (~np.isnan(ev)) & (np.asarray(y) == 1)
    if not mask.any():
        return {"event_recall": None, "n_events": 0, "events_caught": 0}
    frame = pd.DataFrame({"event_id": ev[mask].astype(np.int64), "hit": pred[mask]})
    per = frame.groupby("event_id")["hit"].max()
    return {
        "event_recall": float(per.mean()),
        "n_events": int(len(per)),
        "events_caught": int(per.sum()),
    }


def rank_metrics(y: np.ndarray, s: np.ndarray) -> dict:
    y = np.asarray(y, dtype=int)
    s = np.asarray(s, dtype=float)
    n_pos = int(y.sum())
    n_neg = int(len(y) - n_pos)
    out = {
        "pr_auc": float(average_precision_score(y, s)),
        "roc_auc": float(roc_auc_score(y, s)),
    }
    # recall at fixed false-positive rates
    neg = np.sort(s[y == 0])
    for rate in (0.001, 0.005, 0.01, 0.02):
        # threshold = score at (1-rate) quantile of negatives
        idx = min(max(int(math.floor((1.0 - rate) * n_neg)), 0), n_neg - 1)
        thr = float(neg[idx])
        pred = s >= thr
        tp = int((pred & (y == 1)).sum())
        fp = int((pred & (y == 0)).sum())
        out[f"recall_at_fpr_{str(rate).replace('.', '_')}"] = tp / max(1, n_pos)
        out[f"fpr_at_operating_{str(rate).replace('.', '_')}"] = fp / max(1, n_neg)
    # probability metrics (raw Logloss scores)
    p = np.clip(s, 1e-15, 1.0 - 1e-15)
    out["log_loss"] = float(log_loss(y, p))
    out["brier"] = float(brier_score_loss(y, p))
    return out


def best_f1_threshold(y: np.ndarray, s: np.ndarray) -> tuple[float, float]:
    order = np.argsort(-s, kind="mergesort")
    ys = np.asarray(y)[order]
    tp = np.cumsum(ys).astype(float)
    fp = np.cumsum(1.0 - ys).astype(float)
    fn = float(ys.sum()) - tp
    f1 = 2.0 * tp / np.maximum(2.0 * tp + fp + fn, 1.0)
    i = int(np.argmax(f1))
    return float(s[order][i]), float(f1[i])


def best_f2_threshold(y: np.ndarray, s: np.ndarray) -> tuple[float, float]:
    order = np.argsort(-s, kind="mergesort")
    ys = np.asarray(y)[order]
    tp = np.cumsum(ys).astype(float)
    fp = np.cumsum(1.0 - ys).astype(float)
    fn = float(ys.sum()) - tp
    f2 = 5.0 * tp / np.maximum(5.0 * tp + 4.0 * fn + fp, 1.0)
    i = int(np.argmax(f2))
    return float(s[order][i]), float(f2[i])


def precision_threshold(y: np.ndarray, s: np.ndarray, target: float = 0.95) -> tuple[float, float]:
    order = np.argsort(-s, kind="mergesort")
    ys = np.asarray(y)[order]
    tp = np.cumsum(ys).astype(float)
    fp = np.cumsum(1.0 - ys).astype(float)
    prec = tp / np.maximum(tp + fp, 1.0)
    hits = np.flatnonzero(prec >= target)
    if hits.size == 0:
        return float(np.max(s)), 1.0
    k = int(hits.max())
    return float(s[order][k]), float(prec[k])


def point_metrics(y: np.ndarray, s: np.ndarray, ev: np.ndarray, thr: float) -> dict:
    y = np.asarray(y)
    pred = np.asarray(s) >= thr
    tp = int((pred & (y == 1)).sum())
    fp = int((pred & (y == 0)).sum())
    fn = int(((~pred) & (y == 1)).sum())
    out = {
        "thr": float(thr),
        "precision": tp / (tp + fp) if tp + fp else 0.0,
        "recall": tp / (tp + fn) if tp + fn else 0.0,
        "f1": 2 * tp / (2 * tp + fp + fn) if 2 * tp + fp + fn else 0.0,
        "tp": tp, "fp": fp, "fn": fn,
        "flagged": int(pred.sum()),
    }
    out.update(event_recall(y, pred, ev))
    return out


def capacity_metrics(y: np.ndarray, s: np.ndarray, ev: np.ndarray, capacity: float = 0.005) -> dict:
    y = np.asarray(y)
    k = max(1, int(len(s) * capacity))
    order = np.argsort(-s, kind="mergesort")
    top = order[:k]
    tp = int(y[top].sum())
    pred = np.zeros(len(y), dtype=bool)
    pred[top] = True
    out = {
        "capacity": capacity,
        "k": k,
        "precision": tp / k,
        "recall": tp / max(1, int(y.sum())),
        "tp": tp,
        "fp": k - tp,
    }
    out.update(event_recall(y, pred, ev))
    return out


def full_metrics(y: np.ndarray, s: np.ndarray, ev: np.ndarray,
                 meta: pd.DataFrame | None = None) -> dict:
    y = np.asarray(y, dtype=int)
    s = np.asarray(s, dtype=float)
    out = rank_metrics(y, s)
    thr_f1, val_f1 = best_f1_threshold(y, s)
    thr_f2, val_f2 = best_f2_threshold(y, s)
    thr_block, _ = precision_threshold(y, s, 0.95)
    out["thresholds"] = {
        "best_f1": {"thr": thr_f1, "val_f1": val_f1},
        "best_f2": {"thr": thr_f2, "val_f2": val_f2},
        "precision_95": {"thr": thr_block},
    }
    for name in ("best_f1", "best_f2", "precision_95"):
        out[f"at_{name}"] = point_metrics(y, s, ev, out["thresholds"][name]["thr"])
    out["at_capacity_0p5"] = capacity_metrics(y, s, ev, 0.005)
    if meta is not None:
        pred = s >= thr_f1
        scen = meta["fraud_scenario"].to_numpy()
        scen_recall = {}
        for sc in sorted(set(scen)):
            if sc == "none":
                continue
            m = (scen == sc) & (y == 1)
            if m.any():
                scen_recall[sc] = {
                    "fraud_rows": int(m.sum()),
                    "caught": int((pred[m] & (y[m] == 1)).sum()),
                    "recall": float(pred[m].mean()),
                    "mean_score": float(s[m].mean()),
                }
        out["scenario_recall_at_best_f1"] = scen_recall
    return out


def fit_catboost(X: pd.DataFrame, cats: list[str], y: pd.Series, df: pd.DataFrame,
                 params: dict, seed: int = 42, verbose: int = 0) -> tuple[CatBoostClassifier, dict]:
    tr = (df["split"] == "train").to_numpy()
    va = (df["split"] == "val").to_numpy()
    # Defaults mirror the published baseline config (Bayesian bootstrap and
    # scale_pos_weight=1.0 are explicit there; omitting bootstrap_type changes
    # CatBoost's CPU default and therefore changes the model).
    cfg = {
        "iterations": 1500,
        "learning_rate": 0.08,
        "depth": 6,
        "scale_pos_weight": 1.0,
        "bootstrap_type": "Bayesian",
        "od_type": "Iter",
        "od_wait": 150,
        "random_seed": seed,
        "thread_count": 4,
        "allow_writing_files": False,
        "verbose": verbose,
    }
    cfg.update(params)
    tr_pool = Pool(X.loc[tr], y.loc[tr], cat_features=cats)
    va_pool = Pool(X.loc[va], y.loc[va], cat_features=cats)
    t0 = time.time()
    model = CatBoostClassifier(**cfg)
    model.fit(tr_pool, eval_set=va_pool, use_best_model=True)
    fit_s = time.time() - t0
    return model, {"fit_seconds": round(fit_s, 2), "best_iteration": int(model.get_best_iteration())}


def score_val(model: CatBoostClassifier, X: pd.DataFrame, df: pd.DataFrame,
              cats: list[str]) -> np.ndarray:
    va = (df["split"] == "val").to_numpy()
    pool = Pool(X.loc[va], cat_features=cats)
    return np.asarray(model.predict_proba(pool)[:, 1], dtype=float)


def evaluate_model(model: CatBoostClassifier, X: pd.DataFrame, df: pd.DataFrame,
                   cats: list[str]) -> dict:
    s = score_val(model, X, df, cats)
    va_mask = (df["split"] == "val").to_numpy()
    yv = df.loc[va_mask, "is_fraud"].astype(int).to_numpy()
    ev = event_ids_by_split(df, "val")
    meta = df.loc[va_mask].reset_index(drop=True)
    return full_metrics(yv, s, ev, meta)


def load_baseline_model() -> CatBoostClassifier:
    m = CatBoostClassifier()
    m.load_model(str(BASELINE_MODEL))
    return m
