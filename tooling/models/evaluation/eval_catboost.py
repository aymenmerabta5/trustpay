"""Independent CPU evaluation of the CatBoost fraud detector.

Reuses the exact feature engineering from train_catboost.py (same file,
imported) so the evaluation cannot drift from the published pipeline.

What it measures
  1. published   - the local/HF best_model.cbm scored on val and test
  2. seeds       - the winning config retrained with 5 seeds (early stop on val)
  3. refit       - the same seeds refit on train+val at their best iteration
  4. no-scenario - 5 seeds without any column descending from a scenario
                   mutation (honest lower bound): the scenario columns AND
                   every derived, proxy or mutated-source column listed in
                   scenario_provenance.NO_SCENARIO_DROP

Every model is scored under the same operating policies so the numbers are
directly comparable with the XGBoost/LightGBM reports:
  f1     - best F1 on validation (CatBoost's published policy)
  block  - smallest validation threshold with precision >= 95%
  review - F2-optimal validation threshold
  cap    - fixed top 0.5% capacity (threshold-free ranking view)

Usage
  python -u eval_catboost.py --smoke   # data + model sanity, no retraining
  python -u eval_catboost.py           # full protocol
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import catboost
import numpy as np
import pandas as pd
import sklearn
from catboost import CatBoostClassifier, Pool
from sklearn.metrics import average_precision_score, roc_auc_score

from scenario_provenance import NO_SCENARIO_DROP
from train_catboost import (  # noqa: E402
    best_f1_threshold,
    build_features,
    event_ids,
    load_frame,
    select,
)

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "runs"
MODEL = ROOT / "models" / "best_model.cbm"

SEEDS = [42, 7, 13, 21, 2024]
CAPACITY = 0.005
CONFIG = {
    "iterations": 3000,
    "learning_rate": 0.08,
    "depth": 6,
    "scale_pos_weight": 1.0,
    "bootstrap_type": "Bayesian",
    "od_type": "Iter",
    "od_wait": 150,
    "thread_count": -1,
    "allow_writing_files": False,
    "verbose": 200,
}
SCENARIO_FEATURES = {"core", "engineered", "scenario"}
NO_SCENARIO_FEATURES = {"core", "engineered"}


def threshold_policies(y_val: np.ndarray, s_val: np.ndarray) -> dict:
    """Three validation-tuned thresholds, matching the XGBoost/LightGBM policy."""
    f1, thr_f1 = best_f1_threshold(y_val, s_val)
    order = np.argsort(-s_val)
    ys, ss = y_val[order], s_val[order]
    tp = np.cumsum(ys).astype(float)
    fp = np.cumsum(1 - ys).astype(float)
    fn = float(ys.sum()) - tp
    prec = tp / np.maximum(tp + fp, 1.0)
    f2 = 5 * tp / np.maximum(5 * tp + 4 * fn + fp, 1.0)

    if (prec >= 0.95).any():
        k_block = int(np.flatnonzero(prec >= 0.95).max())
        thr_block = float(ss[k_block])
        val_precision_block = float(prec[k_block])
    else:  # no cut reaches 95% precision: flag only the top row
        k_block = 0
        thr_block = float(ss[0]) + 1e-9
        val_precision_block = float(prec[0])
    k_review = int(np.argmax(f2))
    return {
        "f1": {"thr": float(thr_f1), "val_f1": round(float(f1), 5)},
        "block": {"thr": thr_block, "val_precision": round(val_precision_block, 5),
                  "val_precision_95_reached": bool((prec >= 0.95).any())},
        "review": {"thr": float(ss[k_review]), "val_f2": round(float(f2[k_review]), 5)},
    }


def rank_metrics(y_true: np.ndarray, s: np.ndarray) -> dict:
    ap = float(average_precision_score(y_true, s))
    auc = float(roc_auc_score(y_true, s))
    k = max(1, int(len(s) * CAPACITY))
    top = np.argsort(-s)[:k]
    tp = float(y_true[top].sum())
    return {
        "ap": round(ap, 5),
        "auc": round(auc, 5),
        "p_at_cap": round(tp / k, 5),
        "r_at_cap": round(tp / max(1.0, float(y_true.sum())), 5),
    }


def point_metrics(y_true: np.ndarray, s: np.ndarray, thr: float,
                  event_ids_test: np.ndarray | None) -> dict:
    pred = s >= thr
    tp = float((pred & (y_true == 1)).sum())
    fp = float((pred & (y_true == 0)).sum())
    fn = float(((~pred) & (y_true == 1)).sum())
    out = {
        "thr": round(float(thr), 6),
        "precision": round(tp / max(1.0, tp + fp), 5),
        "recall": round(tp / max(1.0, tp + fn), 5),
        "f1": round(2 * tp / max(1.0, 2 * tp + fp + fn), 5),
        "fraud_caught": int(tp),
        "legit_flagged": int(fp),
    }
    if event_ids_test is not None:
        mask = pd.notna(event_ids_test)
        ev = pd.DataFrame({"event_id": event_ids_test[mask], "hit": pred[mask]})
        out["event_recall"] = round(float(ev.groupby("event_id")["hit"].max().mean()), 5)
        out["n_events"] = int(ev["event_id"].nunique())
    return out


def score_split(y_true: np.ndarray, s: np.ndarray, policies: dict,
                event_ids_test: np.ndarray | None) -> dict:
    out = rank_metrics(y_true, s)
    for name, pol in policies.items():
        out[name] = point_metrics(y_true, s, pol["thr"], event_ids_test)
    return out


def fit(train_pool: Pool, val_pool: Pool | None, seed: int,
        iterations: int | None = None) -> CatBoostClassifier:
    params = dict(CONFIG)
    params["random_seed"] = seed
    if val_pool is None:  # refit: fixed iteration budget, no early stopping
        params["iterations"] = int(iterations)
        params.pop("od_type", None)
        params.pop("od_wait", None)
        model = CatBoostClassifier(**params)
        model.fit(train_pool)
    else:
        model = CatBoostClassifier(**params)
        model.fit(train_pool, eval_set=val_pool, use_best_model=True)
    return model


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--smoke", action="store_true", help="load data and the published model only")
    args = ap.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    t_start = time.time()
    print("loading data + features", flush=True)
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

    print(f"rows={len(df)} train={len(idx['train'])} val={len(idx['val'])} "
          f"test={len(idx['test'])} events={int(np.nanmax(event_ids_test))}", flush=True)

    result: dict = {"command": "python -u tooling/models/evaluation/eval_catboost.py",
                    "python_versions": {
                        "python": sys.version.split()[0],
                        "pandas": pd.__version__, "numpy": np.__version__,
                        "catboost": catboost.__version__,
                        "scikit-learn": sklearn.__version__,
                    },
                    "data": {"rows": int(len(df)),
                             "splits": {k: int(len(v)) for k, v in idx.items()}},
                    "seeds": SEEDS, "config": CONFIG, "capacity": CAPACITY,
                    "published": {}, "seed_runs": [], "refit_runs": [], "no_scenario_runs": []}

    X, cats = select(X_all, groups, SCENARIO_FEATURES)

    # 1. published model ---------------------------------------------------
    model = CatBoostClassifier()
    model.load_model(str(MODEL))
    val_s = model.predict_proba(Pool(X.iloc[idx["val"]], cat_features=cats))[:, 1]
    test_s = model.predict_proba(Pool(X.iloc[idx["test"]], cat_features=cats))[:, 1]
    policies = threshold_policies(y.iloc[idx["val"]].to_numpy(), val_s)
    result["published"] = {
        "features": int(X.shape[1]),
        "policies": policies,
        "val": score_split(y.iloc[idx["val"]].to_numpy(), val_s, policies, None),
        "test": score_split(y.iloc[idx["test"]].to_numpy(), test_s, policies, event_ids_test),
    }
    print("published done", json.dumps(result["published"]["test"]), flush=True)

    if args.smoke:
        (OUT / "eval_smoke.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
        print(f"smoke done in {time.time() - t_start:.0f}s", flush=True)
        return

    tr_pool = Pool(X.iloc[idx["train"]], y.iloc[idx["train"]], cat_features=cats)
    va_pool = Pool(X.iloc[idx["val"]], y.iloc[idx["val"]], cat_features=cats)
    te_pool = Pool(X.iloc[idx["test"]], y.iloc[idx["test"]], cat_features=cats)
    tv_idx = np.concatenate([idx["train"], idx["val"]])
    tv_pool = Pool(X.iloc[tv_idx], y.iloc[tv_idx], cat_features=cats)

    # 2-3. seed variance + refit on train+val ------------------------------
    for seed in SEEDS:
        t0 = time.time()
        m = fit(tr_pool, va_pool, seed)
        best_iter = int(m.get_best_iteration())
        val_s = m.predict_proba(va_pool)[:, 1]
        test_s = m.predict_proba(te_pool)[:, 1]
        pol = threshold_policies(y.iloc[idx["val"]].to_numpy(), val_s)
        rec = {"seed": seed, "best_iteration": best_iter,
               "test": score_split(y.iloc[idx["test"]].to_numpy(), test_s, pol, event_ids_test)}
        result["seed_runs"].append(rec)
        print(f"seed {seed} iter={best_iter} ap={rec['test']['ap']} "
              f"auc={rec['test']['auc']} ev={rec['test']['f1'].get('event_recall')}", flush=True)

        m_full = fit(tv_pool, None, seed, iterations=best_iter + 1)
        test_s = m_full.predict_proba(te_pool)[:, 1]
        rec = {"seed": seed, "iterations": best_iter + 1,
               "test": score_split(y.iloc[idx["test"]].to_numpy(), test_s, pol, event_ids_test)}
        result["refit_runs"].append(rec)
        print(f"refit {seed} ap={rec['test']['ap']} auc={rec['test']['auc']} "
              f"ev={rec['test']['f1'].get('event_recall')} ({time.time() - t0:.0f}s)", flush=True)

    # 4. no-scenario ablation ---------------------------------------------
    # Strict: every column descending from a scenario mutation is dropped
    # (scenario_provenance.NO_SCENARIO_DROP), not only the columns named
    # after a scenario.
    Xn, cats_n = select(X_all, groups, NO_SCENARIO_FEATURES)
    dropped = [c for c in NO_SCENARIO_DROP if c in Xn.columns]
    Xn = Xn.drop(columns=dropped)
    cats_n = [c for c in cats_n if c in Xn.columns]
    result["no_scenario_ablation"] = {
        "features": int(Xn.shape[1]),
        "dropped_columns": dropped,
        "retained_columns": list(Xn.columns),
        "note": ("Genuinely scenario-free: every column descending from a "
                 "scenario mutation is dropped (scenario_provenance.py). A "
                 "conservative lower bound, not a deployable model."),
    }
    print(f"no-scenario ablation: {Xn.shape[1]} features, dropped {dropped}", flush=True)
    tr_n = Pool(Xn.iloc[idx["train"]], y.iloc[idx["train"]], cat_features=cats_n)
    va_n = Pool(Xn.iloc[idx["val"]], y.iloc[idx["val"]], cat_features=cats_n)
    te_n = Pool(Xn.iloc[idx["test"]], y.iloc[idx["test"]], cat_features=cats_n)
    for seed in SEEDS:
        m = fit(tr_n, va_n, seed)
        val_s = m.predict_proba(va_n)[:, 1]
        test_s = m.predict_proba(te_n)[:, 1]
        pol = threshold_policies(y.iloc[idx["val"]].to_numpy(), val_s)
        rec = {"seed": seed, "best_iteration": int(m.get_best_iteration()),
               "test": score_split(y.iloc[idx["test"]].to_numpy(), test_s, pol, event_ids_test)}
        result["no_scenario_runs"].append(rec)
        print(f"no-scenario {seed} ap={rec['test']['ap']} "
              f"ev={rec['test']['f1'].get('event_recall')}", flush=True)

    # aggregate ------------------------------------------------------------
    def agg(runs: list[dict], path: list[str]) -> dict:
        vals = []
        for r in runs:
            v = r
            for p in path:
                v = v[p]
            vals.append(float(v))
        a = np.asarray(vals)
        return {"mean": round(float(a.mean()), 5), "std": round(float(a.std(ddof=1)), 5),
                "min": round(float(a.min()), 5), "max": round(float(a.max()), 5), "n": int(a.size)}

    paths = {
        "test_ap": ["test", "ap"],
        "test_auc": ["test", "auc"],
        "test_event_recall_f1": ["test", "f1", "event_recall"],
        "test_precision_block": ["test", "block", "precision"],
        "test_recall_block": ["test", "block", "recall"],
        "test_event_recall_block": ["test", "block", "event_recall"],
        "test_p_at_cap": ["test", "p_at_cap"],
        "test_r_at_cap": ["test", "r_at_cap"],
    }
    result["summary"] = {
        "seeds": {k: agg(result["seed_runs"], v) for k, v in paths.items()},
        "refit": {k: agg(result["refit_runs"], v) for k, v in paths.items()},
        "no_scenario": {k: agg(result["no_scenario_runs"], v) for k, v in paths.items()},
    }
    result["elapsed_seconds"] = round(time.time() - t_start, 1)
    (OUT / "eval_catboost.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    print("SUMMARY", json.dumps(result["summary"], indent=2), flush=True)
    print(f"done in {time.time() - t_start:.0f}s", flush=True)


if __name__ == "__main__":
    main()
