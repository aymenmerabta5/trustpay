"""Leakage-free rolling-origin walk-forward evaluation of the fraud detector.

Why this script exists
----------------------
``train_catboost.py`` / ``eval_catboost.py`` use the dataset's fixed temporal
split (train Jan-May, val Jun-Jul, test Aug-Oct) once. This script instead
replays the model over rolling origins so every reported test month was
unseen by that fold's model, features, early stopping and thresholds.

Fold scheme (documented, printed at runtime)
--------------------------------------------
The data spans 10 calendar months (Jan-Oct 2026). Months are the blocks.
With 4 folds, fold ``k`` (k = 1..4) uses::

    train = every row with event_ts <   start(val month)
    val   = month 5 + k   (Jun, Jul, Aug, Sep)
    test  = month 6 + k   (Jul, Aug, Sep, Oct)

so the four test blocks are disjoint future months and each fold is an
expanding window. A fold's test block is never read before its metrics are
computed; it only becomes past data for a later fold, which is the point of a
rolling origin. The dataset's ``split`` column is ignored entirely.

Fold-aware features
-------------------
No statistic from ``build_features`` is reused. Row-local features (calendar
encodings, amount transforms, mismatch flags, ...) are recomputed here, and
every data-derived statistic is fitted on that fold's TRAIN window only:

* ``amount_channel_z``  - per-channel mean/std of ``amount_log`` from train
  (global-train fallback for unseen channels, std 0 -> 1).
* ``payer_id_freq`` / ``device_id_freq`` / ``merchant_id_freq`` - entity
  counts from train, 0 for entities unseen in train.

No label-derived encoding is used. Identifiers, raw timestamps, ``split``,
``fraud_scenario``, ``hard_case`` and ``is_fraud`` are never features;
``month_idx`` is dropped as a raw-time proxy (calendar fields remain).

Variants
--------
* ``with_scenario``: full feature set including ``device_is_new`` and the 1h
  velocity aggregates (plus their derived ratios).
* ``no_scenario``: the same set minus ``device_is_new``,
  ``payer_txn_count_1h``, ``payer_amount_sum_1h``, ``device_txn_count_1h``,
  ``merchant_txn_count_1h`` and every feature derived from them
  (``payer_amt_ratio``, ``velocity_max``, ``night_new_device``). This is the
  honest production expectation when those signals do not exist.

Model config is fixed and bounded per the task: 600 iterations, depth 6,
learning_rate 0.08, od_wait 80, thread_count 4, seed 42. Early stopping uses
the fold's val block only. Thresholds (F2-optimal review, 95%-precision block)
are tuned on the fold's val block only and applied unchanged to its test block.

Bootstrap
---------
1000 resamples, seed 42:
* PR-AUC: within each fold, resample calendar DAYS of the test block with
  replacement (day-cluster bootstrap, preserving burst/day correlation),
  recompute AP, then average the four fold APs. CI = percentile 2.5/97.5.
* Event recall: within each fold, resample fraud EVENTS with replacement
  (not rows), pool caught/total events across folds. CI = percentile.

Prevalence reweighting
----------------------
Same algebra as ``train_catboost.metrics``: with observed precision ``p`` at
the review threshold and simulated prevalence ``P_SIM`` (measured on the pooled
out-of-fold test rows), an assumed real prevalence ``P_REAL`` gives
``p_real = p*w_pos / (p*w_pos + (1-p)*w_neg)`` with ``w_pos = P_REAL/P_SIM``
and ``w_neg = (1-P_REAL)/(1-P_SIM)``.

Run::

    python -u walkforward_eval.py          # full protocol, writes runs/walkforward-report.json
    python -u walkforward_eval.py --smoke  # 1 fold, 60 iterations, nothing written
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np
import pandas as pd
from catboost import CatBoostClassifier, Pool
from sklearn.metrics import average_precision_score, roc_auc_score

# Reuse the documented burst grouping so event recall matches the published
# pipeline exactly. Importing also locates the shared dataset path.
from train_catboost import DATA as DATA_PATH, event_ids

ROOT = Path(__file__).resolve().parent
OUT_PATH = ROOT / "runs" / "walkforward-report.json"

N_FOLDS = 4
CAPACITY = 0.005
SEED = 42
N_BOOTSTRAP = 1000
PREVALENCES = (0.001, 0.003, 0.010)
MIN_SEGMENT_POSITIVES = 20
MIN_SEGMENT_ROWS = 50

CONFIG = {
    "iterations": 600,
    "depth": 6,
    "learning_rate": 0.08,
    "od_type": "Iter",
    "od_wait": 80,
    "random_seed": SEED,
    "thread_count": 4,
    "allow_writing_files": False,
    "verbose": 0,
}

CAT_COLS = [
    "channel", "merchant_sector_naa", "merchant_wilaya", "scf_revenue_account",
    "payer_home_wilaya", "ip_wilaya", "device_os",
]

# Row-local numeric features (no cross-row statistics).
BASE_NUM = [
    "amount_dzd", "ip_mismatch", "geo_mismatch", "device_age_days",
    "hour_of_day", "is_night", "failed_pins_1h",
]

SCENARIO_COLS = [
    "device_is_new", "payer_txn_count_1h", "payer_amount_sum_1h",
    "device_txn_count_1h", "merchant_txn_count_1h",
]
# Features that are pure functions of the scenario columns: they must leave
# too, otherwise the "no-scenario" ablation still sees the scenario signal.
SCENARIO_DERIVED = ["payer_amt_ratio", "velocity_max", "night_new_device"]

# Never features (identifiers, timestamps, labels, split metadata, and the
# raw month index which is a monotone time proxy).
NEVER_FEATURES = [
    "txn_id", "source", "is_simulated", "label_source", "fraud_scenario",
    "hard_case", "split", "merchant_name", "merchant_sector_label",
    "merchant_id", "payer_id", "device_id", "event_ts", "is_fraud", "month_idx",
]


# --------------------------------------------------------------------------
# data + features
# --------------------------------------------------------------------------
def load_frame() -> pd.DataFrame:
    df = pd.read_parquet(DATA_PATH)
    df["event_ts"] = pd.to_datetime(df["event_ts"])
    df = df.sort_values("event_ts", kind="mergesort").reset_index(drop=True)
    return df


def row_features(df: pd.DataFrame) -> pd.DataFrame:
    """Row-local features only: no statistic crosses a row boundary."""
    X = pd.DataFrame(index=df.index)
    for c in CAT_COLS:
        X[c] = df[c].astype(str)
    for c in BASE_NUM:
        X[c] = df[c]
    ts = pd.to_datetime(df["event_ts"])
    X["dow"] = ts.dt.day_of_week.astype("int8")
    X["day_of_month"] = ts.dt.day.astype("int8")
    X["is_weekend"] = (X["dow"] >= 5).astype("int8")
    X["hour_sin"] = np.sin(2 * np.pi * df["hour_of_day"] / 24).astype("float32")
    X["hour_cos"] = np.cos(2 * np.pi * df["hour_of_day"] / 24).astype("float32")
    X["amount_log"] = np.log1p(df["amount_dzd"]).astype("float32")
    X["is_round_100"] = (df["amount_dzd"] % 100 == 0).astype("int8")
    X["is_round_1000"] = (df["amount_dzd"] % 1000 == 0).astype("int8")
    X["small_amount"] = (df["amount_dzd"] < 5000).astype("int8")
    X["pins_gt0"] = (df["failed_pins_1h"] > 0).astype("int8")

    # scenario columns + derived (kept in X, selected per variant)
    for c in SCENARIO_COLS:
        X[c] = df[c]
    X["payer_amt_ratio"] = (
        df["payer_amount_sum_1h"] / (df["amount_dzd"] + 1.0)
    ).astype("float32")
    X["velocity_max"] = df[
        ["payer_txn_count_1h", "device_txn_count_1h", "merchant_txn_count_1h"]
    ].max(axis=1).astype("float32")
    X["night_new_device"] = (df["is_night"] * df["device_is_new"]).astype("int8")
    return X


def add_fold_stats(X: pd.DataFrame, df: pd.DataFrame, train_idx: np.ndarray) -> None:
    """Data-derived statistics, fitted on this fold's TRAIN window only."""
    tr = df.iloc[train_idx]
    tr_log = np.log1p(tr["amount_dzd"].to_numpy(dtype=float))
    g_mean = float(tr_log.mean())
    g_std = float(tr_log.std()) or 1.0
    ch = pd.Series(tr_log, index=tr.index).groupby(tr["channel"]).agg(["mean", "std"])
    ch_mean = df["channel"].map(ch["mean"]).fillna(g_mean)
    ch_std = df["channel"].map(ch["std"]).fillna(g_std).replace(0.0, 1.0)
    X["amount_channel_z"] = ((X["amount_log"] - ch_mean) / ch_std).astype("float32")
    for ent in ("payer_id", "device_id", "merchant_id"):
        counts = tr[ent].value_counts()
        X[f"{ent}_freq"] = df[ent].map(counts).fillna(0).astype("float32")


def variant_columns(with_scenario: bool) -> tuple[list[str], dict[str, str]]:
    groups: dict[str, str] = {}
    cols: list[str] = []
    for c in CAT_COLS:
        groups[c] = "categorical"
        cols.append(c)
    for c in BASE_NUM:
        groups[c] = "core_numeric"
        cols.append(c)
    for c in ("dow", "day_of_month", "is_weekend", "hour_sin", "hour_cos"):
        groups[c] = "calendar"
        cols.append(c)
    for c in ("amount_log", "is_round_100", "is_round_1000", "small_amount", "pins_gt0"):
        groups[c] = "engineered"
        cols.append(c)
    for c in ("amount_channel_z", "payer_id_freq", "device_id_freq", "merchant_id_freq"):
        groups[c] = "fold_stats"
        cols.append(c)
    if with_scenario:
        for c in SCENARIO_COLS:
            groups[c] = "scenario"
            cols.append(c)
        for c in SCENARIO_DERIVED:
            groups[c] = "scenario_derived"
            cols.append(c)
    return cols, groups


def build_matrix(df: pd.DataFrame, base: pd.DataFrame, train_idx: np.ndarray,
                 with_scenario: bool) -> tuple[pd.DataFrame, list[str], dict[str, str]]:
    X = base.copy()
    add_fold_stats(X, df, train_idx)
    cols, groups = variant_columns(with_scenario)
    cats = [c for c in cols if c in CAT_COLS]
    return X[cols], cats, groups


# --------------------------------------------------------------------------
# metrics
# --------------------------------------------------------------------------
def threshold_policies(y_val: np.ndarray, s_val: np.ndarray) -> dict:
    """Review = F2-optimal on val; block = smallest val threshold with P>=95%."""
    order = np.argsort(-s_val, kind="mergesort")
    ys, ss = y_val[order], s_val[order]
    tp = np.cumsum(ys).astype(float)
    fp = np.cumsum(1 - ys).astype(float)
    fn = float(ys.sum()) - tp
    prec = tp / np.maximum(tp + fp, 1.0)
    f2 = 5 * tp / np.maximum(5 * tp + 4 * fn + fp, 1.0)
    k_review = int(np.argmax(f2))
    if (prec >= 0.95).any():
        k_block = int(np.flatnonzero(prec >= 0.95).max())
    else:  # no cut reaches 95% precision: flag only the top row
        k_block = 0
        ss = ss.copy()
        ss[0] = ss[0] + 1e-9
    return {
        "review": {
            "thr": float(ss[k_review]),
            "val_f2": round(float(f2[k_review]), 5),
            "val_precision": round(float(prec[k_review]), 5),
            "val_recall": round(float(tp[k_review] / max(1.0, ys.sum())), 5),
        },
        "block": {
            "thr": float(ss[k_block]),
            "val_precision": round(float(prec[k_block]), 5),
            "val_recall": round(float(tp[k_block] / max(1.0, ys.sum())), 5),
        },
    }


def rank_metrics(y: np.ndarray, s: np.ndarray) -> dict:
    has_both = 0 < int(y.sum()) < len(y)
    return {
        "ap": round(float(average_precision_score(y, s)), 5) if has_both else None,
        "roc_auc": round(float(roc_auc_score(y, s)), 5) if has_both else None,
    }


def _flatten_scores(d: dict, prefix: str = "") -> dict:
    out = {}
    for k, v in d.items():
        key = f"{prefix}{k}"
        if isinstance(v, dict):
            out.update(_flatten_scores(v, prefix=f"{key}."))
        else:
            out[key] = round(float(v), 6)
    return out


def event_flags(block: pd.DataFrame) -> np.ndarray:
    """Event id per test row (NaN for non-fraud), reusing train_catboost.event_ids."""
    fraud_pos = np.flatnonzero(block["is_fraud"].to_numpy() == 1)
    ids = np.full(len(block), np.nan)
    if len(fraud_pos):
        ids[fraud_pos] = event_ids(block.iloc[fraud_pos])
    return ids


def event_recall(event_ids_col: np.ndarray, pred: np.ndarray) -> tuple[float | None, int]:
    mask = ~np.isnan(event_ids_col)
    if not mask.any():
        return None, 0
    ev = pd.DataFrame({"event_id": event_ids_col[mask], "hit": pred[mask]})
    grouped = ev.groupby("event_id")["hit"].max()
    return round(float(grouped.mean()), 5), int(grouped.size)


def point_metrics(y: np.ndarray, pred: np.ndarray) -> dict:
    tp = int((pred & (y == 1)).sum())
    fp = int((pred & (y == 0)).sum())
    fn = int((~pred & (y == 1)).sum())
    tn = int((~pred & (y == 0)).sum())
    return {
        "precision": round(tp / max(1, tp + fp), 5),
        "recall": round(tp / max(1, tp + fn), 5),
        "f1": round(2 * tp / max(1, 2 * tp + fp + fn), 5),
        "fraud_caught": tp,
        "legit_flagged": fp,
        "fraud_missed": fn,
        "legit_approved": tn,
    }


def capacity_metrics(y: np.ndarray, s: np.ndarray, ids: np.ndarray) -> dict:
    k = max(1, int(len(s) * CAPACITY))
    top = np.argsort(-s, kind="mergesort")[:k]
    pred = np.zeros(len(s), dtype=bool)
    pred[top] = True
    tp = float(y[top].sum())
    ev, n_ev = event_recall(ids, pred)
    return {
        "capacity": CAPACITY,
        "k": int(k),
        "precision": round(tp / k, 5),
        "recall": round(tp / max(1.0, float(y.sum())), 5),
        "event_recall": ev,
        "n_events": n_ev,
    }


def amount_weighted(y: np.ndarray, s: np.ndarray, amount: np.ndarray,
                    thr_review: float, thr_block: float) -> dict:
    pred_r = s >= thr_review
    pred_b = s >= thr_block
    fraud = y == 1
    legit = ~fraud
    caught_r = float(amount[fraud & pred_r].sum())
    total = float(amount[fraud].sum())
    return {
        "fraud_dzd_total": round(total, 2),
        "fraud_dzd_caught_review": round(caught_r, 2),
        "fraud_dzd_missed_review": round(total - caught_r, 2),
        "fraud_dzd_caught_fraction_review": round(caught_r / max(1.0, total), 5),
        "fraud_dzd_caught_block": round(float(amount[fraud & pred_b].sum()), 2),
        "legit_dzd_flagged_review": round(float(amount[legit & pred_r].sum()), 2),
        "legit_dzd_blocked_block": round(float(amount[legit & pred_b].sum()), 2),
    }


# --------------------------------------------------------------------------
# one fold x one variant
# --------------------------------------------------------------------------
def run_variant(df: pd.DataFrame, base: pd.DataFrame, train_idx: np.ndarray,
                val_idx: np.ndarray, test_idx: np.ndarray, ids_test: np.ndarray,
                with_scenario: bool, name: str) -> tuple[dict, pd.DataFrame]:
    X, cats, groups = build_matrix(df, base, train_idx, with_scenario)
    y = df["is_fraud"].astype("int8")

    train_pool = Pool(X.iloc[train_idx], y.iloc[train_idx], cat_features=cats)
    val_pool = Pool(X.iloc[val_idx], y.iloc[val_idx], cat_features=cats)
    test_pool = Pool(X.iloc[test_idx], y.iloc[test_idx], cat_features=cats)

    t0 = time.time()
    model = CatBoostClassifier(**CONFIG)
    model.fit(train_pool, eval_set=val_pool, use_best_model=True)
    fit_s = time.time() - t0

    y_val = y.iloc[val_idx].to_numpy()
    y_test = y.iloc[test_idx].to_numpy()
    s_val = model.predict_proba(val_pool)[:, 1]
    s_test = model.predict_proba(test_pool)[:, 1]
    policies = threshold_policies(y_val, s_val)
    thr_r = policies["review"]["thr"]
    thr_b = policies["block"]["thr"]

    pred_r = s_test >= thr_r
    pred_b = s_test >= thr_b
    ev_r, n_ev = event_recall(ids_test, pred_r)
    ev_b, _ = event_recall(ids_test, pred_b)
    test_block = df.iloc[test_idx]

    rec = {
        "variant": name,
        "features": {
            "n_features": int(X.shape[1]),
            "cat_features": cats,
            "groups": sorted(set(groups.values())),
            "columns": list(X.columns),
        },
        "config": CONFIG,
        "best_iteration": int(model.get_best_iteration()),
        "best_score": _flatten_scores(model.get_best_score()),
        "fit_seconds": round(fit_s, 1),
        "val": {
            "rows": int(len(val_idx)),
            "fraud": int(y_val.sum()),
            "ap": rank_metrics(y_val, s_val)["ap"],
            "roc_auc": rank_metrics(y_val, s_val)["roc_auc"],
            "thresholds": policies,
        },
        "test": {
            "rows": int(len(test_idx)),
            "fraud": int(y_test.sum()),
            "fraud_rate": round(float(y_test.mean()), 6),
            "ap": rank_metrics(y_test, s_test)["ap"],
            "roc_auc": rank_metrics(y_test, s_test)["roc_auc"],
            "review": {"thr": round(thr_r, 6), **point_metrics(y_test, pred_r),
                       "event_recall": ev_r, "n_events": n_ev},
            "block": {"thr": round(thr_b, 6), **point_metrics(y_test, pred_b),
                      "event_recall": ev_b},
            "capacity": capacity_metrics(y_test, s_test, ids_test),
            "amount_weighted": amount_weighted(
                y_test, s_test, test_block["amount_dzd"].to_numpy(), thr_r, thr_b),
        },
    }

    oof = pd.DataFrame({
        "fold": np.nan,
        "y": y_test,
        "score": s_test,
        "amount": test_block["amount_dzd"].to_numpy(),
        "event_id": ids_test,
        "day": test_block["event_ts"].dt.strftime("%Y-%m-%d").to_numpy(),
        "review_thr": thr_r,
        "block_thr": thr_b,
        "amount_band": pd.cut(
            test_block["amount_dzd"],
            bins=[-np.inf, 1000, 10000, 50000, 200000, np.inf],
            labels=["<1k", "1k-10k", "10k-50k", "50k-200k", ">=200k"],
            right=False,
        ).astype(str).to_numpy(),
        "device_new": np.where(
            test_block["device_is_new"].to_numpy() == 1, "new_device", "returning_device"),
        "wilaya": test_block["merchant_wilaya"].to_numpy(),
        "merchant_sector": test_block["merchant_sector_naa"].to_numpy(),
        "channel": test_block["channel"].to_numpy(),
    })
    return rec, oof


# --------------------------------------------------------------------------
# aggregation
# --------------------------------------------------------------------------
def aggregate(records: list[dict]) -> dict:
    def vals(path: list[str]) -> np.ndarray:
        out = []
        for r in records:
            v = r
            for p in path:
                v = v[p]
            out.append(float(v))
        return np.asarray(out)

    def summary(path: list[str]) -> dict:
        a = vals(path)
        return {"mean": round(float(a.mean()), 5), "std": round(float(a.std(ddof=1)), 5),
                "min": round(float(a.min()), 5), "max": round(float(a.max()), 5),
                "per_fold": [round(float(v), 5) for v in a]}

    aw = [r["test"]["amount_weighted"] for r in records]
    keys = aw[0].keys()
    amount_sum = {k: round(float(sum(a[k] for a in aw)), 2) for k in keys}
    total = amount_sum["fraud_dzd_total"]
    amount_sum["fraud_dzd_caught_fraction_review"] = round(
        amount_sum["fraud_dzd_caught_review"] / max(1.0, total), 5)

    return {
        "pr_auc": summary(["test", "ap"]),
        "roc_auc": summary(["test", "roc_auc"]),
        "review_recall": summary(["test", "review", "recall"]),
        "review_precision": summary(["test", "review", "precision"]),
        "event_recall_review": summary(["test", "review", "event_recall"]),
        "event_recall_block": summary(["test", "block", "event_recall"]),
        "capacity_precision": summary(["test", "capacity", "precision"]),
        "capacity_recall": summary(["test", "capacity", "recall"]),
        "capacity_event_recall": summary(["test", "capacity", "event_recall"]),
        "amount_weighted": amount_sum,
    }


def prevalence_table(oof: pd.DataFrame) -> dict:
    y = oof["y"].to_numpy()
    pred = oof["score"].to_numpy() >= oof["review_thr"].to_numpy()
    tp = int((pred & (y == 1)).sum())
    fp = int((pred & (y == 0)).sum())
    p_obs = tp / max(1, tp + fp)
    p_sim = float(y.mean())
    rows = []
    for p_real in PREVALENCES:
        w_pos = p_real / p_sim
        w_neg = (1.0 - p_real) / (1.0 - p_sim)
        denom = p_obs * w_pos + (1.0 - p_obs) * w_neg
        rows.append({
            "assumed_prevalence": p_real,
            "precision_reweighted": round(float(p_obs * w_pos / denom), 5) if denom else None,
        })
    return {
        "p_sim_observed": round(p_sim, 6),
        "precision_observed": round(p_obs, 5),
        "fraud_caught": tp,
        "legit_flagged": fp,
        "assumed": rows,
    }


def segment_table(oof: pd.DataFrame) -> dict:
    families = {
        "amount_band": "amount_band",
        "device": "device_new",
        "wilaya": "wilaya",
        "merchant_sector": "merchant_sector",
        "channel": "channel",
    }
    out: dict[str, list[dict]] = {}
    for family, col in families.items():
        rows = []
        for value, g in oof.groupby(col, observed=True):
            y = g["y"].to_numpy()
            s = g["score"].to_numpy()
            n = int(len(g))
            npos = int(y.sum())
            defined = 0 < npos < n
            pred = s >= g["review_thr"].to_numpy()
            recall = (
                round(float((pred & (y == 1)).sum() / npos), 5) if npos else None
            )
            rows.append({
                "value": str(value),
                "rows": n,
                "fraud": npos,
                "ap": round(float(average_precision_score(y, s)), 5) if defined else None,
                "recall_review": recall,
                "status": "ok" if npos >= MIN_SEGMENT_POSITIVES and n >= MIN_SEGMENT_ROWS
                          else "insufficient",
            })
        rows.sort(key=lambda r: (r["status"] != "ok", -r["fraud"], r["value"]))
        out[family] = rows
    return out


def worst_groups(segments: dict, limit: int = 10) -> list[dict]:
    pooled = []
    for family, rows in segments.items():
        for r in rows:
            if r["status"] == "ok" and r["recall_review"] is not None:
                pooled.append({"segment": family, **r})
    pooled.sort(key=lambda r: (r["recall_review"], r["ap"] if r["ap"] is not None else 1.0))
    return pooled[:limit]


def bootstrap_ci(oof: pd.DataFrame, n_boot: int) -> dict:
    rng = np.random.default_rng(SEED)
    folds = []
    for _, g in oof.groupby("fold"):
        g = g.reset_index(drop=True)
        day_groups = [np.flatnonzero((g["day"] == d).to_numpy()) for d in g["day"].unique()]
        ev = g.loc[~g["event_id"].isna(), ["event_id", "score"]].copy()
        ev["hit"] = ev["score"].to_numpy() >= g["review_thr"].iloc[0]
        folds.append({
            "y": g["y"].to_numpy(),
            "score": g["score"].to_numpy(),
            "day_groups": day_groups,
            "event_hits": ev.groupby("event_id")["hit"].max().to_numpy(),
        })

    ap_boot = np.empty(n_boot)
    ev_boot = np.empty(n_boot)
    for b in range(n_boot):
        aps = []
        caught = total = 0
        for f in folds:
            pick = rng.integers(0, len(f["day_groups"]), len(f["day_groups"]))
            idx = np.concatenate([f["day_groups"][j] for j in pick])
            y, s = f["y"][idx], f["score"][idx]
            if 0 < y.sum() < len(y):
                aps.append(float(average_precision_score(y, s)))
            hits = f["event_hits"]
            epick = rng.integers(0, len(hits), len(hits))
            caught += int(hits[epick].sum())
            total += len(hits)
        ap_boot[b] = float(np.mean(aps))
        ev_boot[b] = caught / max(1, total)

    return {
        "resamples": n_boot,
        "seed": SEED,
        "pr_auc": {
            "ci95": [round(float(v), 5) for v in np.percentile(ap_boot, [2.5, 97.5])],
            "bootstrap_mean": round(float(ap_boot.mean()), 5),
        },
        "event_recall_review": {
            "ci95": [round(float(v), 5) for v in np.percentile(ev_boot, [2.5, 97.5])],
            "bootstrap_mean": round(float(ev_boot.mean()), 5),
        },
    }


# --------------------------------------------------------------------------
# main
# --------------------------------------------------------------------------
def fold_indices(df: pd.DataFrame) -> list[dict]:
    month = df["event_ts"].dt.to_period("M")
    months = sorted(month.unique())
    if len(months) < N_FOLDS + 2:
        raise RuntimeError(f"need {N_FOLDS + 2} month blocks, found {len(months)}")
    folds = []
    for k in range(N_FOLDS):
        val_month = months[len(months) - N_FOLDS - 1 + k]
        test_month = months[len(months) - N_FOLDS + k]
        train_idx = np.flatnonzero((month < val_month).to_numpy())
        val_idx = np.flatnonzero((month == val_month).to_numpy())
        test_idx = np.flatnonzero((month == test_month).to_numpy())
        folds.append({"fold": k + 1, "val_month": str(val_month),
                      "test_month": str(test_month),
                      "train_idx": train_idx, "val_idx": val_idx, "test_idx": test_idx})
    return folds


def block_info(df: pd.DataFrame, idx: np.ndarray, month: str | None = None) -> dict:
    sub = df.iloc[idx]
    return {
        "month": month,
        "rows": int(len(idx)),
        "fraud": int(sub["is_fraud"].sum()),
        "fraud_rate": round(float(sub["is_fraud"].mean()), 6),
        "start": str(sub["event_ts"].min()),
        "end": str(sub["event_ts"].max()),
    }


def fmt_pct(v: float | None) -> str:
    return "n/a" if v is None else f"{100 * v:.2f}%"


def markdown_summary(report: dict) -> str:
    lines = ["", "## Walk-forward summary", ""]
    lines.append(
        f"- {report['meta']['n_folds']} expanding-window folds, calendar-month blocks; "
        "test blocks are disjoint future months (see fold table in JSON).")
    lines.append(
        f"- Fixed CatBoost config: {json.dumps(report['meta']['model_config'])}")
    lines.append(
        "- Fold-aware statistics (channel amount z, entity frequencies) are fitted on "
        "each fold's train window only.")
    lines += ["", "### PR-AUC per fold (test block)", "",
              "| fold | test month | with scenario | no scenario | best iter (with/no) |",
              "| ---- | ---------- | ------------- | ----------- | ------------------- |"]
    for f in report["folds"]:
        w = f["variants"]["with_scenario"]
        n = f["variants"]["no_scenario"]
        lines.append(
            f"| {f['fold']} | {f['test']['month']} | {w['test']['ap']:.4f} | "
            f"{n['test']['ap']:.4f} | {w['best_iteration']}/{n['best_iteration']} |")
    agg_w = report["aggregate"]["with_scenario"]
    agg_n = report["aggregate"]["no_scenario"]
    lines.append(
        f"| **mean** | | **{agg_w['pr_auc']['mean']:.4f} ± {agg_w['pr_auc']['std']:.4f}** | "
        f"**{agg_n['pr_auc']['mean']:.4f} ± {agg_n['pr_auc']['std']:.4f}** | |")
    lines += ["", "### Headline test metrics (mean over folds)", "",
              "| metric | with scenario | no scenario |", "| ------ | ------------- | ----------- |"]
    for key, label in [
        ("pr_auc", "PR-AUC"), ("roc_auc", "ROC-AUC"),
        ("event_recall_review", "event recall @ review"),
        ("review_recall", "row recall @ review"),
        ("review_precision", "row precision @ review"),
        ("capacity_precision", f"precision @ cap {CAPACITY}"),
        ("capacity_recall", f"recall @ cap {CAPACITY}"),
    ]:
        lines.append(f"| {label} | {agg_w[key]['mean']:.4f} | {agg_n[key]['mean']:.4f} |")
    aw, an = agg_w["amount_weighted"], agg_n["amount_weighted"]
    lines += ["", "### Amount-weighted (test blocks pooled, DZD)", "",
              "| metric | with scenario | no scenario |", "| ------ | ------------- | ----------- |",
              f"| fraud DZD caught @ review | {aw['fraud_dzd_caught_review']:,.0f} "
              f"({100 * aw['fraud_dzd_caught_fraction_review']:.1f}%) | "
              f"{an['fraud_dzd_caught_review']:,.0f} "
              f"({100 * an['fraud_dzd_caught_fraction_review']:.1f}%) |",
              f"| fraud DZD missed @ review | {aw['fraud_dzd_missed_review']:,.0f} | "
              f"{an['fraud_dzd_missed_review']:,.0f} |",
              f"| legit DZD blocked @ block | {aw['legit_dzd_blocked_block']:,.0f} | "
              f"{an['legit_dzd_blocked_block']:,.0f} |"]
    boot_w = report["bootstrap"]["with_scenario"]
    boot_n = report["bootstrap"]["no_scenario"]
    lines += ["", "### Bootstrap 95% CI (1000 day/event resamples)", "",
              "| metric | with scenario | no scenario |", "| ------ | ------------- | ----------- |",
              f"| PR-AUC | {agg_w['pr_auc']['mean']:.4f} "
              f"[{boot_w['pr_auc']['ci95'][0]:.4f}, {boot_w['pr_auc']['ci95'][1]:.4f}] | "
              f"{agg_n['pr_auc']['mean']:.4f} "
              f"[{boot_n['pr_auc']['ci95'][0]:.4f}, {boot_n['pr_auc']['ci95'][1]:.4f}] |",
              f"| event recall @ review | {agg_w['event_recall_review']['mean']:.4f} "
              f"[{boot_w['event_recall_review']['ci95'][0]:.4f}, "
              f"{boot_w['event_recall_review']['ci95'][1]:.4f}] | "
              f"{agg_n['event_recall_review']['mean']:.4f} "
              f"[{boot_n['event_recall_review']['ci95'][0]:.4f}, "
              f"{boot_n['event_recall_review']['ci95'][1]:.4f}] |"]
    lines += ["", "### Prevalence sensitivity (reweighted precision @ review)", "",
              "| assumed prevalence | with scenario | no scenario |",
              "| ------------------ | ------------- | ----------- |"]
    pw = report["prevalence"]["with_scenario"]
    pn = report["prevalence"]["no_scenario"]
    lines.append(f"| observed (P_SIM={pw['p_sim_observed']:.4f}) | "
                 f"{pw['precision_observed']:.4f} | {pn['precision_observed']:.4f} |")
    for a, b in zip(pw["assumed"], pn["assumed"]):
        lines.append(f"| {100 * a['assumed_prevalence']:.1f}% | "
                     f"{a['precision_reweighted']:.4f} | {b['precision_reweighted']:.4f} |")
    lines += ["", "### Worst sufficient segments by recall @ review (with scenario)", "",
              "| segment | value | rows | fraud | PR-AUC | recall |",
              "| ------- | ----- | ---- | ----- | ------ | ------ |"]
    for r in report["worst_groups"]["with_scenario"]:
        ap = "n/a" if r["ap"] is None else f"{r['ap']:.4f}"
        lines.append(f"| {r['segment']} | {r['value']} | {r['rows']} | {r['fraud']} | "
                     f"{ap} | {fmt_pct(r['recall_review'])} |")
    lines += ["", "### Worst sufficient segments by recall @ review (no scenario)", "",
              "| segment | value | rows | fraud | PR-AUC | recall |",
              "| ------- | ----- | ---- | ----- | ------ | ------ |"]
    for r in report["worst_groups"]["no_scenario"]:
        ap = "n/a" if r["ap"] is None else f"{r['ap']:.4f}"
        lines.append(f"| {r['segment']} | {r['value']} | {r['rows']} | {r['fraud']} | "
                     f"{ap} | {fmt_pct(r['recall_review'])} |")
    lines += ["", "### Caveats", ""]
    for c in report["meta"]["caveats"]:
        lines.append(f"- {c}")
    lines.append("")
    return "\n".join(lines)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--smoke", action="store_true",
                    help="one fold, 60 iterations, no bootstrap, nothing written")
    args = ap.parse_args()
    global CONFIG
    if args.smoke:
        CONFIG = dict(CONFIG, iterations=60, od_wait=20)

    started = time.time()
    print(f"loading {DATA_PATH}", flush=True)
    df = load_frame()
    base = row_features(df)
    y = df["is_fraud"].astype("int8")
    folds = fold_indices(df)
    n_folds = 1 if args.smoke else N_FOLDS

    print(f"rows={len(df)} months={df['event_ts'].dt.to_period('M').nunique()} "
          f"fraud={int(y.sum())}", flush=True)
    for f in folds[:n_folds]:
        tr = block_info(df, f["train_idx"])
        va = block_info(df, f["val_idx"], f["val_month"])
        te = block_info(df, f["test_idx"], f["test_month"])
        f["boundaries"] = {"train": tr, "val": va, "test": te}
        print(f"FOLD {f['fold']}: train {tr['start'][:10]}..{tr['end'][:10]} "
              f"({tr['rows']} rows, {tr['fraud']} fraud) | val {va['month']} "
              f"({va['rows']}, {va['fraud']}) | test {te['month']} ({te['rows']}, {te['fraud']})",
              flush=True)

    records = {True: [], False: []}
    oofs = {True: [], False: []}
    for f in folds[:n_folds]:
        ids_test = event_flags(df.iloc[f["test_idx"]].reset_index(drop=True))
        for with_scenario, name in ((True, "with_scenario"), (False, "no_scenario")):
            rec, oof = run_variant(
                df, base, f["train_idx"], f["val_idx"], f["test_idx"], ids_test,
                with_scenario, name)
            rec["fold"] = f["fold"]
            records[with_scenario].append(rec)
            oof["fold"] = f["fold"]
            oofs[with_scenario].append(oof)
            print(f"  [{name}] fold {f['fold']} iter={rec['best_iteration']} "
                  f"valAP={rec['val']['ap']} testAP={rec['test']['ap']} "
                  f"AUC={rec['test']['roc_auc']} evR={rec['test']['review']['event_recall']} "
                  f"({rec['fit_seconds']}s)", flush=True)
            if rec["test"]["ap"] is None or not np.isfinite(rec["test"]["ap"]):
                raise RuntimeError(f"non-finite AP in fold {f['fold']} ({name})")

    if args.smoke:
        print(f"smoke done in {time.time() - started:.0f}s (no report written)", flush=True)
        return

    oof_frames = {k: pd.concat(v, ignore_index=True) for k, v in oofs.items()}
    aggregate_all = {name: aggregate(records[k]) for k, name in ((True, "with_scenario"), (False, "no_scenario"))}
    bootstrap = {name: bootstrap_ci(oof_frames[k], N_BOOTSTRAP)
                 for k, name in ((True, "with_scenario"), (False, "no_scenario"))}
    for k, name in ((True, "with_scenario"), (False, "no_scenario")):
        bootstrap[name]["pr_auc"]["point"] = aggregate_all[name]["pr_auc"]["mean"]
        bootstrap[name]["event_recall_review"]["point"] = (
            aggregate_all[name]["event_recall_review"]["mean"])
    prevalence = {name: prevalence_table(oof_frames[k])
                  for k, name in ((True, "with_scenario"), (False, "no_scenario"))}
    segments = {name: segment_table(oof_frames[k])
                for k, name in ((True, "with_scenario"), (False, "no_scenario"))}
    worst = {name: worst_groups(segments[name]) for name in segments}

    caveats = [
        "Simulated data: rows, labels and scenarios are not observed payments.",
        "The no-scenario variant is the honest production expectation; the "
        "with-scenario number is a ceiling that assumes device-newness and 1h "
        "velocity signals exist at inference time.",
        "The no-scenario ablation also drops payer_amt_ratio, velocity_max and "
        "night_new_device because they are pure functions of the scenario columns "
        "(eval_catboost.py keeps them in its engineered group, so its 0.799 is not "
        "directly comparable).",
        "Events are grouped within each test block with train_catboost.event_ids "
        "(scenario+payer+device, gap <= 2h); a burst crossing a month boundary "
        "would be split.",
        "Segment PR-AUC pools scores from four different fold models, so it is a "
        "diagnostic ranking view, not a calibrated probability comparison.",
        "Bootstrap PR-AUC resamples calendar days (clusters), event recall resamples "
        "fraud events; percentile CIs are approximate.",
        "Thresholds are tuned on each fold's val month only and applied unchanged "
        "to its test month; the review band can be narrow, as documented in "
        "docs/trustpay/FRAUD-DETECTION.md.",
        "Prevalence reweighting uses the pooled out-of-fold test fraud rate as "
        "P_SIM; production prevalence is an assumption, not a measurement.",
    ]

    report = {
        "meta": {
            "script": "tooling/models/evaluation/walkforward_eval.py",
            "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
            "data": str(DATA_PATH),
            "rows": int(len(df)),
            "fraud": int(y.sum()),
            "n_folds": N_FOLDS,
            "fold_scheme": (
                "Calendar-month blocks over 10 months (Jan-Oct 2026). Fold k "
                "(1..4): train = all rows before the val month, val = months[5+k], "
                "test = months[6+k] (val Jun-Sep, test Jul-Oct). Expanding window; "
                "a fold's test block is never read before its metrics and only "
                "becomes past data for later folds. The dataset 'split' column is "
                "ignored."
            ),
            "model_config": CONFIG,
            "capacity": CAPACITY,
            "bootstrap": (
                "1000 resamples, seed 42. PR-AUC: per fold, resample calendar days "
                "of the test block with replacement (day-cluster bootstrap), "
                "recompute AP, average the 4 fold APs, percentile 2.5/97.5 CI. "
                "Event recall: per fold, resample fraud events (not rows) with "
                "replacement, pool caught/total events across folds."
            ),
            "prevalence": (
                "P_SIM = pooled out-of-fold test fraud rate; w_pos = P_REAL/P_SIM, "
                "w_neg = (1-P_REAL)/(1-P_SIM); p_real = p*w_pos / "
                "(p*w_pos + (1-p)*w_neg) at the review threshold."
            ),
            "feature_policy": {
                "never_features": NEVER_FEATURES,
                "fold_fitted_statistics": [
                    "amount_channel_z (channel mean/std of amount_log, train window)",
                    "payer_id_freq", "device_id_freq", "merchant_id_freq",
                ],
                "note": (
                    "No statistic from build_features is reused; month_idx is "
                    "dropped as a raw-time proxy. Identifiers are used only to "
                    "build train-window frequency maps."
                ),
            },
            "python": {"pandas": pd.__version__, "numpy": np.__version__},
            "caveats": caveats,
        },
        "folds": [],
        "aggregate": aggregate_all,
        "bootstrap": bootstrap,
        "prevalence": prevalence,
        "segments": segments,
        "worst_groups": worst,
        "runtime_seconds": None,
    }
    for f in folds:
        report["folds"].append({
            "fold": f["fold"],
            "train": f["boundaries"]["train"],
            "val": f["boundaries"]["val"],
            "test": f["boundaries"]["test"],
            "variants": {
                rec["variant"]: rec for rec in
                (r for r in records[True] + records[False] if r["fold"] == f["fold"])
            },
        })

    report["runtime_seconds"] = round(time.time() - started, 1)
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(report, indent=2, default=_json_default),
                        encoding="utf-8")
    print(markdown_summary(report), flush=True)
    print(f"wrote {OUT_PATH} in {report['runtime_seconds']:.0f}s", flush=True)


def _json_default(o):
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, (np.floating,)):
        return float(o)
    if isinstance(o, (np.bool_,)):
        return bool(o)
    if isinstance(o, pd.Timestamp):
        return str(o)
    raise TypeError(f"not JSON serializable: {type(o)}")


if __name__ == "__main__":
    main()
