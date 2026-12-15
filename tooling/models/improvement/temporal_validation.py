"""Validation-only temporal cross-check for candidate configs.

Uses ONLY rows from the dataset's train and val splits (test is dropped
immediately after loading).  Replays expanding-month folds inside Jan-Jul:

    fold_mar_apr: train Jan-Feb,  val Mar-Apr
    fold_apr_may: train Jan-Mar,  val Apr-May
    fold_jun_jul: train Jan-May,  val Jun-Jul  (official split)

Every fold recomputes all train-derived statistics (channel amount z,
entity frequency maps) on that fold's training window only.  Thresholds are
tuned on each fold's validation block only, and metrics are threshold-free
rank metrics plus fixed-capacity top-0.5% metrics, so folds remain comparable.

Usage:
    python -u temporal_validation.py --configs configs/top_candidates.json
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np
import pandas as pd
from catboost import Pool

from harness import (
    BASELINE_34, BASELINE_FREQ, CAT_COLS, ROOT,
    add_amount_grid_features, event_ids_by_split, fit_channel_amount_grids,
    full_metrics, load_experiment_frame, rank_metrics, capacity_metrics, score_val,
)
from run_experiments import resolve_columns

RESULTS = ROOT / "runs" / "temporal"
CSV_PATH = ROOT / "data" / "processed" / "qr_payments_algeria.parquet"


def build_fold_matrix(df: pd.DataFrame, base_X: pd.DataFrame, fold_train_mask: np.ndarray) -> pd.DataFrame:
    """Recompute every train-derived statistic from this fold's train rows."""
    X = base_X.copy()
    tr = df.loc[fold_train_mask]
    # channel amount stats from fold train
    ch = pd.DataFrame({
        "channel": tr["channel"].to_numpy(),
        "amount_log": np.log1p(tr["amount_dzd"].to_numpy(dtype=float)),
    }).groupby("channel")["amount_log"].agg(["mean", "std"])
    g_mean = float(np.log1p(tr["amount_dzd"].to_numpy(dtype=float)).mean())
    g_std = float(np.log1p(tr["amount_dzd"].to_numpy(dtype=float)).std()) or 1.0
    ch_mean = df["channel"].map(ch["mean"]).fillna(g_mean)
    ch_std = df["channel"].map(ch["std"]).fillna(g_std).replace(0.0, 1.0)
    X["amount_channel_z"] = ((X["amount_log"] - ch_mean) / ch_std).astype("float32")
    # refresh interactions derived from amount_channel_z so they also use the
    # fold's train-only channel statistics
    X["is_night_amount_z"] = (df["is_night"] * X["amount_channel_z"]).astype("float32")
    X["amount_channel_z_abs"] = X["amount_channel_z"].abs().astype("float32")
    for ent in ("payer_id", "device_id", "merchant_id"):
        counts = tr[ent].value_counts()
        X[f"{ent}_freq"] = df[ent].map(counts).fillna(0).astype("float32")
    fold_grids = fit_channel_amount_grids(df, train_mask=fold_train_mask)
    add_amount_grid_features(X, df, fold_grids)
    return X


def fit_fold(X: pd.DataFrame, cats: list[str], y: pd.Series,
             tr_mask: np.ndarray, va_mask: np.ndarray, params: dict, seed: int):
    from harness import CatBoostClassifier, Pool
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
        "verbose": 0,
    }
    cfg.update({k: v for k, v in params.items() if k != "thread_count"})
    cfg["random_seed"] = seed
    tr_pool = Pool(X.loc[tr_mask], y.loc[tr_mask], cat_features=cats)
    va_pool = Pool(X.loc[va_mask], y.loc[va_mask], cat_features=cats)
    t0 = time.time()
    model = CatBoostClassifier(**cfg)
    model.fit(tr_pool, eval_set=va_pool, use_best_model=True)
    sv = np.asarray(model.predict_proba(va_pool)[:, 1], dtype=float)
    return model, sv, time.time() - t0


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--configs", required=True)
    args = ap.parse_args()
    RESULTS.mkdir(parents=True, exist_ok=True)

    print("[temporal] loading train+val only (test dropped)", flush=True)
    df = load_experiment_frame()
    # harness.build_features computes train-only stats on the official train
    # split; we ignore those two stat columns and rebuild per fold.
    from harness import build_features
    X_base = build_features(df)
    y = df["is_fraud"].astype("int8")
    ts = pd.to_datetime(df["event_ts"])
    month = ts.dt.month.to_numpy()
    split = df["split"].to_numpy()

    folds = {
        "mar_apr": (
            (split == "train") & np.isin(month, [1, 2]),
            (split == "train") & np.isin(month, [3, 4]),
        ),
        "apr_may": (
            (split == "train") & np.isin(month, [1, 2, 3]),
            (split == "train") & np.isin(month, [4, 5]),
        ),
        "jun_jul": (split == "train", split == "val"),
    }
    for name, (tr, va) in folds.items():
        print(f"[fold] {name} train={int(tr.sum())} pos={int(y[tr].sum())} val={int(va.sum())} pos={int(y[va].sum())}", flush=True)

    configs = json.loads(Path(args.configs).read_text(encoding="utf-8"))
    for spec in configs:
        name = spec["name"]
        out_path = RESULTS / f"{name}.json"
        if out_path.exists():
            print(f"[skip] {name}", flush=True)
            continue
        cols, _ = resolve_columns(spec)
        cats = [c for c in cols if c in CAT_COLS]
        params = dict(spec.get("params", {}))
        seed = int(spec.get("seed", params.get("random_seed", 42)))
        rec = {"name": name, "spec": spec, "seed": seed, "folds": {}}
        for fname, (tr, va) in folds.items():
            Xf = build_fold_matrix(df, X_base, tr)
            X = Xf[cols]
            # cat columns already strings from build_features
            model, sv, secs = fit_fold(X, cats, y, tr, va, params, seed)
            yv = y.to_numpy()[va]
            fold_ev = event_ids_by_split(df, "val") if fname == "jun_jul" else None
            # for internal folds build event ids using a temporary copy of split
            if fname != "jun_jul":
                tmp = df.copy()
                tmp["split"] = np.where(va, "val", np.where(tr, "train", "other"))
                fold_ev = event_ids_by_split(tmp, "val")
            rm = rank_metrics(yv, sv)
            cm = capacity_metrics(yv, sv, fold_ev, 0.005)
            fm = full_metrics(yv, sv, fold_ev)
            rec["folds"][fname] = {
                "pr_auc": rm["pr_auc"], "roc_auc": rm["roc_auc"],
                "recall_at_fpr_0_005": rm.get("recall_at_fpr_0_005"),
                "capacity_precision": cm["precision"], "capacity_recall": cm["recall"],
                "best_f1": fm["at_best_f1"]["f1"],
                "best_f1_event_recall": fm["at_best_f1"].get("event_recall"),
                "fit_seconds": round(secs, 2),
                "best_iteration": int(model.get_best_iteration()),
            }
            print(f"[fold-done] {name} {fname} AP={rm['pr_auc']:.5f} ROC={rm['roc_auc']:.5f} "
                  f"capR={cm['recall']:.4f} fit={secs:.0f}s", flush=True)
        rec["mean_pr_auc"] = float(np.mean([v["pr_auc"] for v in rec["folds"].values()]))
        rec["mean_roc_auc"] = float(np.mean([v["roc_auc"] for v in rec["folds"].values()]))
        rec["mean_capacity_recall"] = float(np.mean([v["capacity_recall"] for v in rec["folds"].values()]))
        out_path.write_text(json.dumps(rec, indent=2), encoding="utf-8")
        print(f"[done] {name} meanAP={rec['mean_pr_auc']:.5f} meanROC={rec['mean_roc_auc']:.5f} "
              f"meanCapR={rec['mean_capacity_recall']:.4f}", flush=True)


if __name__ == "__main__":
    main()
