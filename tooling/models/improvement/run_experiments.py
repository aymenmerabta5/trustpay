"""Run validation-only CatBoost experiments from a JSON config list.

Example:
    python -u run_experiments.py --configs configs/stage1_features.json
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np
import pandas as pd
from catboost import CatBoostClassifier

from harness import (
    BASELINE_34, BASELINE_CORE, BASELINE_ENGINEERED, BASELINE_FREQ,
    BASELINE_SCENARIO, CAT_COLS, EXTRA_FEATURES, ROOT, build_features,
    evaluate_model, fit_catboost, load_baseline_model, load_experiment_frame,
    score_val, select_columns,
)

RUNS = ROOT / "runs"
RESULTS = RUNS / "results"
SCORES = RUNS / "scores"
MODELS = ROOT / "versions"


def resolve_columns(spec: dict) -> tuple[list[str], list[str]]:
    include = spec.get("include")
    if include is None:
        include = list(BASELINE_34)
    exclude = set(spec.get("exclude", []))
    extra = list(spec.get("extra", []))
    if spec.get("include_extra_group") == "all":
        extra = list(EXTRA_FEATURES) + extra
    if spec.get("include_extra_group") == "raw":
        extra = list(spec.get("raw_extra", [])) + extra
    if spec.get("include_freq"):
        include = include + list(BASELINE_FREQ)
    cols = []
    for c in include + extra:
        if c in exclude:
            continue
        if c not in cols:
            cols.append(c)
    return cols, exclude


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--configs", required=True)
    ap.add_argument("--threads", type=int, default=4)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--verify-baseline", action="store_true")
    args = ap.parse_args()

    RESULTS.mkdir(parents=True, exist_ok=True)
    SCORES.mkdir(parents=True, exist_ok=True)
    (RUNS / "models").mkdir(parents=True, exist_ok=True)

    print("[harness] loading train+val only (test rows dropped)", flush=True)
    df = load_experiment_frame()
    print(f"[harness] rows={len(df)} splits={df['split'].value_counts().to_dict()}", flush=True)
    X_all = build_features(df)
    y = df["is_fraud"].astype("int8")
    ev = None
    if args.verify_baseline:
        from harness import event_ids_by_split, full_metrics
        Xb, cats_b = select_columns(X_all, BASELINE_34)
        m = load_baseline_model()
        assert list(Xb.columns) == list(m.feature_names_), "baseline feature order mismatch"
        va_mask = (df["split"] == "val").to_numpy()
        sv = score_val(m, Xb, df, cats_b)
        ev_arr = event_ids_by_split(df, "val")
        mets = full_metrics(df.loc[va_mask, "is_fraud"].to_numpy(), sv, ev_arr,
                            df.loc[va_mask].reset_index(drop=True))
        print("[baseline-loaded] " + json.dumps({
            "pr_auc": mets["pr_auc"], "roc_auc": mets["roc_auc"],
            "f1": mets["at_best_f1"], "best_f1_thr": mets["thresholds"]["best_f1"],
            "f2": mets["at_best_f2"], "cap": mets["at_capacity_0p5"],
        }), flush=True)

    configs = json.loads(Path(args.configs).read_text(encoding="utf-8"))
    for spec in configs:
        name = spec["name"]
        res_path = RESULTS / f"{name}.json"
        score_path = SCORES / f"{name}.npy"
        if res_path.exists() and not args.force:
            print(f"[skip] {name} (result exists)", flush=True)
            continue
        cols, _ = resolve_columns(spec)
        X, cats = select_columns(X_all, cols)
        params = dict(spec.get("params", {}))
        params.setdefault("thread_count", args.threads)
        seed = int(spec.get("seed", params.get("random_seed", 42)))
        params["random_seed"] = seed
        print(f"[fit] {name} features={len(cols)} cats={len(cats)} params={json.dumps(params)}", flush=True)
        t0 = time.time()
        model, fit_info = fit_catboost(X, cats, y, df, params, seed=seed, verbose=0)
        metrics = evaluate_model(model, X, df, cats)
        sv = score_val(model, X, df, cats)
        np.save(score_path, sv)
        rec = {
            "name": name,
            "spec": spec,
            "n_features": len(cols),
            "features": cols,
            "cat_features": cats,
            "params": params,
            "seed": seed,
            "fit": fit_info,
            "val": metrics,
            "elapsed_seconds": round(time.time() - t0, 2),
        }
        res_path.write_text(json.dumps(rec, indent=2), encoding="utf-8")
        save_path = spec.get("save_model")
        if save_path:
            p = ROOT / save_path
            p.parent.mkdir(parents=True, exist_ok=True)
            model.save_model(str(p))
            imp = pd.Series(model.get_feature_importance(), index=cols).sort_values(ascending=False)
            imp.to_csv(p.with_suffix(".importance.csv"))
            rec["saved_model"] = str(save_path)
        with (RUNS / "experiments.jsonl").open("a", encoding="utf-8") as f:
            f.write(json.dumps({
                "name": name, "val": metrics, "fit": fit_info,
                "params": params, "seed": seed, "features": len(cols),
            }) + "\n")
        print(
            f"[done] {name} AP={metrics['pr_auc']:.5f} ROC={metrics['roc_auc']:.5f} "
            f"F1={metrics['at_best_f1']['f1']:.5f} "
            f"P={metrics['at_best_f1']['precision']:.4f} R={metrics['at_best_f1']['recall']:.4f} "
            f"evR={metrics['at_best_f1'].get('event_recall')} "
            f"F2R={metrics['at_best_f2']['recall']:.4f} "
            f"capP={metrics['at_capacity_0p5']['precision']:.4f} "
            f"capR={metrics['at_capacity_0p5']['recall']:.4f} "
            f"fit={fit_info['fit_seconds']:.1f}s iter={fit_info['best_iteration']}",
            flush=True,
        )


if __name__ == "__main__":
    main()
