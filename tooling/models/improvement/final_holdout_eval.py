"""Final holdout evaluation and versioning for validation-selected CatBoost models.

Run this ONLY after final candidates have been selected using train/validation
data (validation + temporal folds).  It scores the test split once for those
frozen candidates, with no test-driven selection or tuning.

For each version entry in the selection JSON:
  * fit train-only models with every listed seed (early stopping on validation)
  * tune thresholds on validation only (best-F1, F2-optimal, precision>=95%)
  * apply those validation thresholds unchanged to test
  * optionally refit on train+val at (seed's best_iteration + 1) and score test
  * save model files, feature importances, validation/test reports and scores
  * compute seed aggregates and stratified bootstrap CIs (event x day)

Usage:
    python -u final_holdout_eval.py --selection configs/final_selection.json
"""
from __future__ import annotations

import argparse
import hashlib
import json
import time
from pathlib import Path

import numpy as np
import pandas as pd
from catboost import CatBoostClassifier, Pool
from sklearn.metrics import average_precision_score, roc_auc_score

from harness import (
    BASELINE_34, CAT_COLS, DATA, ROOT,
    best_f1_threshold, best_f2_threshold, build_features,
    event_ids_by_split, fit_channel_amount_grids, full_metrics,
    precision_threshold, capacity_metrics, point_metrics, load_baseline_model,
)
from run_experiments import resolve_columns

VERSIONS = ROOT / "versions"
BOOTSTRAP_SEED = 20261214
BOOTSTRAP_RESAMPLES = 1000
CAPACITY = 0.005
P_SIM = 3685 / 400_000
P_REAL = 0.0029794950843778445

BASE_CONFIG = {
    "iterations": 1500,
    "learning_rate": 0.08,
    "depth": 6,
    "scale_pos_weight": 1.0,
    "bootstrap_type": "Bayesian",
    "od_type": "Iter",
    "od_wait": 150,
    "thread_count": 4,
    "allow_writing_files": False,
    "verbose": 0,
}


# ---------------------------------------------------------------------------
# feature building on the full frame (train-derived stats only)
# ---------------------------------------------------------------------------
def load_full_frame() -> pd.DataFrame:
    df = pd.read_parquet(DATA)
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


def mask_by_split(df: pd.DataFrame, split: str) -> np.ndarray:
    return (df["split"] == split).to_numpy()


# ---------------------------------------------------------------------------
# metrics / calibration
# ---------------------------------------------------------------------------
def probability_metrics(y: np.ndarray, p: np.ndarray, n_bins: int = 10) -> dict:
    y = np.asarray(y, dtype=float)
    p = np.asarray(p, dtype=float)
    pc = np.clip(p, 1e-15, 1.0 - 1e-15)
    brier = float(np.mean((p - y) ** 2))
    log_loss = float(-np.mean(y * np.log(pc) + (1.0 - y) * np.log(1.0 - pc)))
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    bin_idx = np.clip(np.digitize(p, edges[1:-1]), 0, n_bins - 1)
    rel = []
    for b in range(n_bins):
        m = bin_idx == b
        n = int(m.sum())
        if n:
            rel.append({
                "bin": b,
                "lower": float(edges[b]),
                "upper": float(edges[b + 1]),
                "count": n,
                "mean_predicted": float(p[m].mean()),
                "observed_rate": float(y[m].mean()),
                "abs_gap": float(abs(p[m].mean() - y[m].mean())),
            })
    ece = float(sum(r["count"] * r["abs_gap"] for r in rel) / len(y))
    return {"brier": brier, "log_loss": log_loss, "ece": ece, "reliability": rel}


def reweighted_precision(precision: float) -> float:
    if precision <= 0:
        return 0.0
    w_pos = P_REAL / P_SIM
    w_neg = (1.0 - P_REAL) / (1.0 - P_SIM)
    num = precision * w_pos
    return float(num / (num + (1.0 - precision) * w_neg))


def rank_summary(y: np.ndarray, s: np.ndarray) -> dict:
    n_pos = int(np.sum(y))
    n_neg = int(len(y) - n_pos)
    neg_sorted = np.sort(np.asarray(s)[np.asarray(y) == 0])
    out = {
        "pr_auc": float(average_precision_score(y, s)),
        "roc_auc": float(roc_auc_score(y, s)),
    }
    for rate in (0.001, 0.005, 0.01, 0.02):
        idx = min(max(int(np.floor((1.0 - rate) * n_neg)), 0), n_neg - 1)
        pred = np.asarray(s) >= neg_sorted[idx]
        tp = int((pred & (np.asarray(y) == 1)).sum())
        fp = int((pred & (np.asarray(y) == 0)).sum())
        key = str(rate).replace(".", "_")
        out[f"recall_at_fpr_{key}"] = tp / max(1, n_pos)
        out[f"precision_at_fpr_{key}"] = tp / max(1, tp + fp)
    return out


def scenario_recall(meta: pd.DataFrame, y: np.ndarray, s: np.ndarray, thr: float) -> dict:
    pred = np.asarray(s) >= thr
    scen = meta["fraud_scenario"].astype(str).to_numpy()
    out = {}
    for sc in sorted(set(scen)):
        if sc == "none":
            continue
        m = (scen == sc) & (np.asarray(y) == 1)
        if m.any():
            out[sc] = {
                "fraud_rows": int(m.sum()),
                "caught": int(pred[m].sum()),
                "recall": float(pred[m].mean()),
                "mean_score": float(np.asarray(s)[m].mean()),
            }
    return out


def hard_case_summary(meta: pd.DataFrame, y: np.ndarray, s: np.ndarray, thr: float) -> dict:
    if "hard_case" not in meta.columns:
        return {}
    pred = np.asarray(s) >= thr
    y = np.asarray(y)
    out = {}
    for case in sorted(set(meta["hard_case"].astype(str))):
        if case == "none":
            continue
        m = meta["hard_case"].astype(str).to_numpy() == case
        if not m.any():
            continue
        out[case] = {
            "rows": int(m.sum()),
            "fraud_rows": int(y[m].sum()),
            "flagged_rate": float(pred[m].mean()),
            "fraud_caught": int((pred[m] & (y[m] == 1)).sum()),
            "legit_flagged_rate": (
                float(pred[m & (y == 0)].mean()) if (m & (y == 0)).any() else None
            ),
        }
    return out


def threshold_policies_val(y_val: np.ndarray, s_val: np.ndarray, ev_val: np.ndarray) -> dict:
    thr_f1, val_f1 = best_f1_threshold(y_val, s_val)
    thr_f2, val_f2 = best_f2_threshold(y_val, s_val)
    thr_block, _ = precision_threshold(y_val, s_val, 0.95)
    policies = {
        "best_f1": {"thr": float(thr_f1), "val_best_f1": float(val_f1)},
        "best_f2": {"thr": float(thr_f2), "val_best_f2": float(val_f2)},
        "precision_95": {"thr": float(thr_block)},
    }
    for name, pol in policies.items():
        pt = point_metrics(y_val, s_val, ev_val, pol["thr"])
        pol["val_point"] = pt
        pol["val_point"]["precision_reweighted"] = reweighted_precision(pt["precision"])
    return policies


def score_split(y: np.ndarray, s: np.ndarray, ev: np.ndarray,
                meta: pd.DataFrame, policies: dict) -> dict:
    out = rank_summary(y, s)
    out.update({k: v for k, v in probability_metrics(y, s).items() if k != "reliability"})
    out["capacity_0p5"] = capacity_metrics(y, s, ev, CAPACITY)
    for name, pol in policies.items():
        pt = point_metrics(y, s, ev, pol["thr"])
        pt["precision_reweighted"] = reweighted_precision(pt["precision"])
        out[f"at_{name}"] = pt
    out["scenario_recall_at_best_f1"] = scenario_recall(meta, y, s, policies["best_f1"]["thr"])
    out["scenario_recall_at_precision_95"] = scenario_recall(
        meta, y, s, policies["precision_95"]["thr"]
    )
    out["hard_case_at_best_f1"] = hard_case_summary(meta, y, s, policies["best_f1"]["thr"])
    return out


def fit_calibrators(s_val: np.ndarray, y_val: np.ndarray) -> dict:
    from sklearn.isotonic import IsotonicRegression
    from sklearn.linear_model import LogisticRegression
    logit = lambda p: np.log(np.clip(p, 1e-15, 1.0 - 1e-15) /
                             (1.0 - np.clip(p, 1e-15, 1.0 - 1e-15)))
    z = logit(s_val)[:, None]
    try:
        platt = LogisticRegression(alpha=1e-6, max_iter=1000).fit(z, y_val)
        reg = {"parameter": "alpha", "value": 1e-6}
    except TypeError:
        platt = LogisticRegression(C=1e6, max_iter=1000).fit(z, y_val)
        reg = {"parameter": "C", "value": 1e6}
    iso = IsotonicRegression(out_of_bounds="clip", y_min=0.0, y_max=1.0).fit(s_val, y_val)
    return {
        "params": {
            "platt": {
                "form": "sigmoid(a * logit(score) + b)",
                "coef": float(platt.coef_[0, 0]),
                "intercept": float(platt.intercept_[0]),
                "regularization": reg,
            },
            "isotonic": {
                "n_knots": int(len(iso.X_thresholds_)),
            },
        },
        "apply": {
            "platt": lambda s: platt.predict_proba(logit(s)[:, None])[:, 1],
            "isotonic": lambda s: iso.predict(np.asarray(s, dtype=float)),
        },
    }


def bootstrap_stratified(y: np.ndarray, s: np.ndarray,
                         thresholds: dict[str, float], ev: np.ndarray,
                         days: np.ndarray, seed: int = BOOTSTRAP_SEED,
                         n_resamples: int = BOOTSTRAP_RESAMPLES) -> dict:
    """Fraud by event, legitimate by calendar day, independent strata."""
    rng = np.random.default_rng(seed)
    pos = np.flatnonzero(y == 1)
    neg = np.flatnonzero(y == 0)
    ev_pos = ev[pos]
    if np.isnan(ev_pos).any():
        ev_pos = np.where(np.isnan(ev_pos), np.arange(len(pos)) + 1e9, ev_pos)
    pos_codes = pd.factorize(ev_pos)[0]
    pos_groups = [pos[pos_codes == c] for c in range(pos_codes.max() + 1)]
    neg_codes = pd.factorize(days[neg])[0]
    neg_groups = [neg[neg_codes == c] for c in range(neg_codes.max() + 1)]
    aps, rocs = [], []
    rec = {name: {"precision": [], "recall": []} for name in thresholds}
    for _ in range(n_resamples):
        take_pos = rng.integers(0, len(pos_groups), len(pos_groups))
        take_neg = rng.integers(0, len(neg_groups), len(neg_groups))
        idx = np.concatenate(
            [pos_groups[i] for i in take_pos] + [neg_groups[i] for i in take_neg]
        )
        yb, sb = y[idx], s[idx]
        if yb.sum() == 0 or yb.sum() == len(yb):
            continue
        aps.append(float(average_precision_score(yb, sb)))
        rocs.append(float(roc_auc_score(yb, sb)))
        for name, thr in thresholds.items():
            pred = sb >= thr
            tp = float((pred & (yb == 1)).sum())
            fp = float((pred & (yb == 0)).sum())
            fn = float(((~pred) & (yb == 1)).sum())
            rec[name]["precision"].append(tp / (tp + fp) if tp + fp else 0.0)
            rec[name]["recall"].append(tp / (tp + fn) if tp + fn else 0.0)

    def summarize(vals, point):
        arr = np.asarray(vals, dtype=float)
        return {
            "point": float(point),
            "mean": float(arr.mean()),
            "ci_low": float(np.percentile(arr, 2.5)),
            "ci_high": float(np.percentile(arr, 97.5)),
            "n": int(arr.size),
        }

    point = point_metrics(y, s, ev, thresholds["best_f2"])
    out = {
        "scheme": "fraud rows resampled by event; legitimate rows by calendar day; stratified",
        "n_resamples": n_resamples, "seed": seed,
        "n_positive_events": int(len(pos_groups)),
        "n_negative_days": int(len(neg_groups)),
        "pr_auc": summarize(aps, float(average_precision_score(y, s))),
        "roc_auc": summarize(rocs, float(roc_auc_score(y, s))),
        "operating_points": {},
    }
    for name, thr in thresholds.items():
        pt = point_metrics(y, s, ev, thr)
        out["operating_points"][name] = {
            "thr": float(thr),
            "precision": summarize(rec[name]["precision"], float(pt["precision"])),
            "recall": summarize(rec[name]["recall"], float(pt["recall"])),
        }
    return out


# ---------------------------------------------------------------------------
# model fitting
# ---------------------------------------------------------------------------
def resolve_params(spec_params: dict, seed: int) -> dict:
    cfg = dict(BASE_CONFIG)
    cfg.update(spec_params)
    cfg["random_seed"] = seed
    return cfg


def fit_train_only(X: pd.DataFrame, y: pd.Series, cats: list[str],
                   tr_mask: np.ndarray, va_mask: np.ndarray,
                   cfg: dict) -> tuple[CatBoostClassifier, float]:
    tr_pool = Pool(X.loc[tr_mask], y.loc[tr_mask], cat_features=cats)
    va_pool = Pool(X.loc[va_mask], y.loc[va_mask], cat_features=cats)
    t0 = time.time()
    model = CatBoostClassifier(**cfg)
    model.fit(tr_pool, eval_set=va_pool, use_best_model=True)
    return model, time.time() - t0


def fit_refit(X: pd.DataFrame, y: pd.Series, cats: list[str],
              trainval_mask: np.ndarray, cfg: dict, iterations: int) -> tuple[CatBoostClassifier, float]:
    c = dict(cfg)
    c["iterations"] = int(iterations)
    c.pop("od_type", None)
    c.pop("od_wait", None)
    pool = Pool(X.loc[trainval_mask], y.loc[trainval_mask], cat_features=cats)
    t0 = time.time()
    model = CatBoostClassifier(**c)
    model.fit(pool)
    return model, time.time() - t0


def save_importance(model: CatBoostClassifier, cols: list[str], path: Path) -> None:
    imp = pd.Series(model.get_feature_importance(), index=cols).sort_values(ascending=False)
    imp.to_csv(path)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def run_version(version: dict, df: pd.DataFrame, X_all: pd.DataFrame,
                y: pd.Series, idx: dict[str, np.ndarray],
                ev: dict[str, np.ndarray], metadata: dict[str, pd.DataFrame],
                grids: dict[str, dict[str, float]]) -> dict:
    version_id = version["version_id"]
    out_dir = VERSIONS / version_id
    out_dir.mkdir(parents=True, exist_ok=True)
    feature_spec = version.get("feature_spec", {})
    cols, _ = resolve_columns(feature_spec)
    X = X_all[cols]
    cats = [c for c in cols if c in CAT_COLS]
    seeds = [int(s) for s in version.get("seeds", [42, 7, 13, 21, 2024])]
    primary_seed = int(version.get("primary_seed", seeds[0]))
    do_refit = bool(version.get("refit", True))
    spec_params = dict(version.get("params", {}))

    print(f"[version] {version_id} features={len(cols)} seeds={seeds} "
          f"primary={primary_seed} refit={do_refit} params={json.dumps(spec_params)}", flush=True)

    rec = {
        "version_id": version_id,
        "label": version.get("label"),
        "notes": version.get("notes"),
        "selection_source": version.get("selection_source"),
        "feature_spec": feature_spec,
        "features": cols,
        "cat_features": cats,
        "n_features": len(cols),
        "collusion_grid_constants": grids,
        "params_base": spec_params,
        "base_config": BASE_CONFIG,
        "seeds": seeds,
        "primary_seed": primary_seed,
        "refit": do_refit,
        "data": {
            "rows": {k: int(len(v)) for k, v in idx.items()},
            "fraud_rows": {k: int(y.iloc[v].sum()) for k, v in idx.items()},
        },
        "seed_runs": [],
        "refit_runs": [],
        "primary": {},
        "aggregate": {},
    }

    for seed in seeds:
        cfg = resolve_params(spec_params, seed)
        print(f"[fit] {version_id} seed={seed} train-only ...", flush=True)
        model, fit_s = fit_train_only(X, y, cats, idx["train"], idx["val"], cfg)
        best_iter = int(model.get_best_iteration())
        sv = np.asarray(model.predict_proba(Pool(X.iloc[idx["val"]], cat_features=cats))[:, 1], dtype=float)
        st = np.asarray(model.predict_proba(Pool(X.iloc[idx["test"]], cat_features=cats))[:, 1], dtype=float)
        policies = threshold_policies_val(y.iloc[idx["val"]].to_numpy(), sv, ev["val"])
        test_report = score_split(y.iloc[idx["test"]].to_numpy(), st, ev["test"], metadata["test"], policies)
        seed_rec = {
            "seed": seed,
            "best_iteration": best_iter,
            "fit_seconds": round(fit_s, 2),
            "config": cfg,
            "policies": policies,
            "test": test_report,
        }
        if seed == primary_seed:
            # Detailed primary report (validation + test + calibration)
            val_report = full_metrics(
                y.iloc[idx["val"]].to_numpy(), sv, ev["val"], metadata["val"]
            )
            val_report["probability"] = {k: v for k, v in probability_metrics(
                y.iloc[idx["val"]].to_numpy(), sv).items() if k != "reliability"}
            val_report["capacity_0p5"] = capacity_metrics(
                y.iloc[idx["val"]].to_numpy(), sv, ev["val"], CAPACITY
            )
            cal = fit_calibrators(sv, y.iloc[idx["val"]].to_numpy())
            cal_mets = {}
            for split_name, ys, ss in (
                ("val", y.iloc[idx["val"]].to_numpy(), sv),
                ("test", y.iloc[idx["test"]].to_numpy(), st),
            ):
                cal_mets[split_name] = {"raw": probability_metrics(ys, ss)}
                for cname, fn in cal["apply"].items():
                    cal_mets[split_name][cname] = probability_metrics(ys, fn(ss))
            boot = bootstrap_stratified(
                y.iloc[idx["test"]].to_numpy(), st,
                {"best_f1": policies["best_f1"]["thr"],
                 "best_f2": policies["best_f2"]["thr"],
                 "precision_95": policies["precision_95"]["thr"]},
                ev["test"], metadata["test"]["_day"].to_numpy(),
            )
            rec["primary"]["train_only"] = {
                "seed": seed,
                "best_iteration": best_iter,
                "fit_seconds": round(fit_s, 2),
                "config": cfg,
                "policies": policies,
                "val": val_report,
                "test": test_report,
                "calibration": {"fitted_on": "val", "params": cal["params"], "metrics": cal_mets},
                "bootstrap_test": boot,
            }
            model.save_model(str(out_dir / "model.cbm"))
            model.save_model(
                str(out_dir / "model_export.py"), format="python",
                pool=Pool(X.loc[idx["train"]], y.loc[idx["train"]], cat_features=cats),
            )
            rec["primary"]["model_sha256"] = sha256_file(out_dir / "model.cbm")
            save_importance(model, cols, out_dir / "feature_importance.csv")
            np.save(out_dir / "val_scores.npy", sv)
            np.save(out_dir / "test_scores.npy", st)
            print(f"[primary] {version_id} AP={test_report['pr_auc']:.5f} "
                  f"ROC={test_report['roc_auc']:.5f} F1={test_report['at_best_f1']['f1']:.5f} "
                  f"F2R={test_report['at_best_f2']['recall']:.5f} "
                  f"evF1={test_report['at_best_f1'].get('event_recall')} iter={best_iter}", flush=True)

        if do_refit:
            print(f"[fit] {version_id} seed={seed} refit train+val iters={best_iter + 1} ...", flush=True)
            model_full, fit_full_s = fit_refit(
                X, y, cats, np.concatenate([idx["train"], idx["val"]]), cfg, best_iter + 1
            )
            st_full = np.asarray(model_full.predict_proba(
                Pool(X.iloc[idx["test"]], cat_features=cats))[:, 1], dtype=float)
            test_full = score_split(
                y.iloc[idx["test"]].to_numpy(), st_full, ev["test"], metadata["test"], policies
            )
            refit_rec = {
                "seed": seed,
                "iterations": best_iter + 1,
                "fit_seconds": round(fit_full_s, 2),
                "test": test_full,
            }
            if seed == primary_seed:
                rec["primary"]["refit"] = {
                    "seed": seed,
                    "iterations": best_iter + 1,
                    "fit_seconds": round(fit_full_s, 2),
                    "test": test_full,
                    "thresholds_from": "primary train-only validation scores",
                    "bootstrap_test": bootstrap_stratified(
                        y.iloc[idx["test"]].to_numpy(), st_full,
                        {"best_f1": policies["best_f1"]["thr"],
                         "best_f2": policies["best_f2"]["thr"],
                         "precision_95": policies["precision_95"]["thr"]},
                        ev["test"], metadata["test"]["_day"].to_numpy(),
                    ),
                }
                model_full.save_model(str(out_dir / "refit_model.cbm"))
                model_full.save_model(
                    str(out_dir / "refit_model_export.py"), format="python",
                    pool=Pool(
                        X.loc[np.concatenate([idx["train"], idx["val"]])],
                        y.loc[np.concatenate([idx["train"], idx["val"]])],
                        cat_features=cats,
                    ),
                )
                rec["primary"]["refit"]["model_sha256"] = sha256_file(
                    out_dir / "refit_model.cbm"
                )
                save_importance(model_full, cols, out_dir / "refit_feature_importance.csv")
                np.save(out_dir / "refit_test_scores.npy", st_full)
                print(f"[refit-primary] {version_id} AP={test_full['pr_auc']:.5f} "
                      f"ROC={test_full['roc_auc']:.5f} F1={test_full['at_best_f1']['f1']:.5f} "
                      f"F2R={test_full['at_best_f2']['recall']:.5f} "
                      f"evF1={test_full['at_best_f1'].get('event_recall')}", flush=True)
            seed_rec["refit"] = refit_rec

        rec["seed_runs"].append(seed_rec)
        if do_refit:
            rec["refit_runs"].append(seed_rec["refit"])

    def agg_runs(runs, path):
        vals = []
        for r in runs:
            v = r
            for p in path:
                v = v[p]
            vals.append(float(v))
        arr = np.asarray(vals)
        return {
            "mean": float(arr.mean()), "std": float(arr.std(ddof=1)) if arr.size > 1 else 0.0,
            "min": float(arr.min()), "max": float(arr.max()), "n": int(arr.size),
        }

    metric_paths = {
        "test_pr_auc": ["test", "pr_auc"],
        "test_roc_auc": ["test", "roc_auc"],
        "test_brier": ["test", "brier"],
        "test_log_loss": ["test", "log_loss"],
        "test_recall_fpr_0_005": ["test", "recall_at_fpr_0_005"],
        "test_capacity_precision": ["test", "capacity_0p5", "precision"],
        "test_capacity_recall": ["test", "capacity_0p5", "recall"],
        "test_best_f1_f1": ["test", "at_best_f1", "f1"],
        "test_best_f1_event_recall": ["test", "at_best_f1", "event_recall"],
        "test_best_f2_recall": ["test", "at_best_f2", "recall"],
        "test_precision_95_recall": ["test", "at_precision_95", "recall"],
        "test_precision_95_precision": ["test", "at_precision_95", "precision"],
    }
    rec["aggregate"]["train_only"] = {k: agg_runs(rec["seed_runs"], v) for k, v in metric_paths.items()}
    if do_refit:
        rec["aggregate"]["refit"] = {k: agg_runs(rec["refit_runs"], v) for k, v in metric_paths.items()}

    (out_dir / "config.json").write_text(json.dumps({
        "version_id": version_id,
        "label": version.get("label"),
        "feature_spec": feature_spec,
        "params": spec_params,
        "base_config": BASE_CONFIG,
        "features": cols,
        "cat_features": cats,
        "collusion_grid_constants": grids,
        "seeds": seeds,
        "primary_seed": primary_seed,
        "refit": do_refit,
    }, indent=2), encoding="utf-8")
    (out_dir / "report.json").write_text(json.dumps(rec, indent=2), encoding="utf-8")
    return rec


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--selection", required=True)
    ap.add_argument("--threads", type=int, default=4)
    args = ap.parse_args()
    selection = json.loads(Path(args.selection).read_text(encoding="utf-8"))
    VERSIONS.mkdir(parents=True, exist_ok=True)

    print("[final] loading full frame (train+val+test) for frozen finalists", flush=True)
    df = load_full_frame()
    X_all = build_features(df)
    y = df["is_fraud"].astype("int8")
    idx = {s: np.flatnonzero(mask_by_split(df, s)) for s in ("train", "val", "test")}
    ev = {s: event_ids_by_split(df, s) for s in ("val", "test")}
    metadata = {}
    for s in ("val", "test"):
        m = df.loc[idx[s]].reset_index(drop=True).copy()
        m["_day"] = pd.to_datetime(m["event_ts"]).dt.date
        metadata[s] = m
    grids = fit_channel_amount_grids(df)
    (VERSIONS / "collusion_grids.json").write_text(json.dumps(grids, indent=2), encoding="utf-8")
    print(f"[final] collusion grid constants (train-only): {json.dumps(grids)}", flush=True)

    all_reports = {}
    for version in selection["versions"]:
        version["params"] = dict(version.get("params", {}), thread_count=args.threads)
        rec = run_version(version, df, X_all, y, idx, ev, metadata, grids)
        all_reports[version["version_id"]] = {
            "aggregate": rec["aggregate"],
            "primary_seed": rec["primary_seed"],
        }
    (VERSIONS / "summary.json").write_text(json.dumps({
        "selection_file": str(args.selection),
        "versions": all_reports,
        "collusion_grid_constants": grids,
    }, indent=2), encoding="utf-8")
    print("[final] done", flush=True)


if __name__ == "__main__":
    main()
