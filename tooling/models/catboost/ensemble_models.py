"""Compare CatBoost, XGBoost, LightGBM and their ensembles on the fraud task.

Reuses the feature pipeline and metrics from train_catboost.py.
Run from this directory: python -u ensemble_models.py
"""
from __future__ import annotations

import json
import time

import numpy as np
import pandas as pd
from catboost import CatBoostClassifier, Pool
from lightgbm import LGBMClassifier, early_stopping, log_evaluation
from xgboost import XGBClassifier

from train_catboost import (OUT, best_f1_threshold, build_features, event_ids,
                            load_frame, metrics, select)

SEED = 42


def evaluate_scores(name: str, y: pd.Series, idx: dict, scores: dict[str, np.ndarray],
                    event_ids_test: np.ndarray | None) -> dict:
    rec: dict = {"name": name}
    val_y = y.iloc[idx["val"]].to_numpy()
    f1, thr = best_f1_threshold(val_y, scores["val"])
    for split in ("val", "test"):
        yi = y.iloc[idx[split]].to_numpy()
        s = scores[split]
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
            m["best_f1_on_val"] = round(f1, 5)
        if split == "test" and event_ids_test is not None:
            mask = pd.notna(event_ids_test)
            ev = pd.DataFrame({"event_id": event_ids_test[mask], "hit": pred[mask]})
            m["event_recall"] = round(float(ev.groupby("event_id")["hit"].max().mean()), 5)
            m["n_events"] = int(ev["event_id"].nunique())
        rec[split] = m
    return rec


def rank_avg(arrs: list[np.ndarray]) -> np.ndarray:
    return np.mean([pd.Series(a).rank(pct=True).to_numpy() for a in arrs], axis=0)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    t_start = time.time()
    df = load_frame()
    X_all, groups = build_features(df)
    y = df["is_fraud"].astype("int8")
    idx = {s: np.flatnonzero((df["split"] == s).to_numpy()) for s in ("train", "val", "test")}

    # event grouping for event-level recall (same documented rule as training)
    test_fraud = df.loc[df["split"] == "test"]
    test_fraud = test_fraud[test_fraud["is_fraud"] == 1]
    ev = event_ids(test_fraud)
    trip = test_fraud.reset_index(drop=True)[["event_ts", "fraud_scenario", "payer_id", "device_id"]].copy()
    trip["event_id"] = ev
    ev_map = trip.groupby(["event_ts", "fraud_scenario", "payer_id", "device_id"])["event_id"].first()
    test_keys = df.loc[df["split"] == "test", ["event_ts", "fraud_scenario", "payer_id", "device_id"]]
    event_ids_test = np.asarray(test_keys.set_index(
        ["event_ts", "fraud_scenario", "payer_id", "device_id"]).index.map(ev_map), dtype=float)

    enabled = {"core", "engineered", "scenario"}  # the base_default feature set
    X, cats = select(X_all, groups, enabled)
    Xc = X.copy()
    for c in cats:
        Xc[c] = Xc[c].astype("category")
    tr, va, te = idx["train"], idx["val"], idx["test"]

    scores: dict[str, dict[str, np.ndarray]] = {}
    times: dict[str, float] = {}

    t0 = time.time()
    cb = CatBoostClassifier(iterations=3000, learning_rate=0.08, depth=6, od_type="Iter",
                            od_wait=150, random_seed=SEED, thread_count=-1,
                            allow_writing_files=False, verbose=300)
    cb.fit(Pool(X.iloc[tr], y.iloc[tr], cat_features=cats),
           eval_set=Pool(X.iloc[va], y.iloc[va], cat_features=cats),
           use_best_model=True)
    scores["catboost"] = {"val": cb.predict_proba(X.iloc[va])[:, 1],
                          "test": cb.predict_proba(X.iloc[te])[:, 1]}
    times["catboost"] = time.time() - t0

    t0 = time.time()
    xgb = XGBClassifier(n_estimators=3000, learning_rate=0.08, max_depth=6,
                        tree_method="hist", enable_categorical=True,
                        early_stopping_rounds=150, eval_metric="aucpr",
                        n_jobs=-1, random_state=SEED)
    xgb.fit(Xc.iloc[tr], y.iloc[tr], eval_set=[(Xc.iloc[va], y.iloc[va])], verbose=300)
    scores["xgboost"] = {"val": xgb.predict_proba(Xc.iloc[va])[:, 1],
                         "test": xgb.predict_proba(Xc.iloc[te])[:, 1]}
    times["xgboost"] = time.time() - t0

    t0 = time.time()
    lgb = LGBMClassifier(n_estimators=3000, learning_rate=0.08, num_leaves=63,
                         subsample=0.8, subsample_freq=1, colsample_bytree=0.8,
                         random_state=SEED, n_jobs=-1, verbose=-1)
    lgb.fit(Xc.iloc[tr], y.iloc[tr], eval_set=[(Xc.iloc[va], y.iloc[va])],
            eval_metric="average_precision", categorical_feature=cats,
            callbacks=[early_stopping(150), log_evaluation(0)])
    scores["lightgbm"] = {"val": lgb.predict_proba(Xc.iloc[va])[:, 1],
                          "test": lgb.predict_proba(Xc.iloc[te])[:, 1]}
    times["lightgbm"] = time.time() - t0

    # ensembles
    for split in ("val", "test"):
        parts = [scores[m][split] for m in ("catboost", "xgboost", "lightgbm")]
        scores.setdefault("ens_mean", {})[split] = np.mean(parts, axis=0)
        scores.setdefault("ens_rank", {})[split] = rank_avg(parts)

    records = []
    for name, sc in scores.items():
        rec = evaluate_scores(name, y, idx, sc, event_ids_test)
        rec["fit_seconds"] = round(times.get(name, 0.0), 1)
        records.append(rec)
        print(f"{name:<10} val  acc={rec['val']['accuracy']} ap={rec['val']['ap']} auc={rec['val']['auc']} f1={rec['val']['f1_at_val_thr']}", flush=True)
        print(f"{'':<10} test acc={rec['test']['accuracy']} ap={rec['test']['ap']} auc={rec['test']['auc']} "
              f"prec={rec['test']['precision']} rec={rec['test']['recall']} ev_rec={rec['test'].get('event_recall')}", flush=True)

    with (OUT / "ensemble.jsonl").open("a", encoding="utf-8") as f:
        for rec in records:
            f.write(json.dumps(rec) + "\n")
    print(f"done in {time.time() - t_start:.0f}s", flush=True)


if __name__ == "__main__":
    main()
