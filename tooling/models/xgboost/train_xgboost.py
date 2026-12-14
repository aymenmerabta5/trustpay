"""Train and evaluate an XGBoost QR-payment fraud detector (C1).

Examples:
    python train_xgboost.py --tag baseline
    python train_xgboost.py --params params/best_params.json --seeds 5 --refit-full --tag best

Evaluation is strictly temporal: train on Jan-May, early-stop/calibrate on
Jun-Jul, report on Aug-Oct. No label-derived column is used as a feature.
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.isotonic import IsotonicRegression
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    precision_recall_curve,
    roc_auc_score,
)

from features import (
    FEATURES,
    HARD_CASES_PATH,
    PROJECT_DIR,
    load_features,
    split_frames,
)

ARTIFACTS = PROJECT_DIR / "artifacts"

DEFAULT_PARAMS = {
    "objective": "binary:logistic",
    "eval_metric": "aucpr",
    "tree_method": "hist",
    "learning_rate": 0.03,
    "max_depth": 6,
    "min_child_weight": 5,
    "subsample": 0.8,
    "colsample_bytree": 0.8,
    "reg_alpha": 0.0,
    "reg_lambda": 1.0,
    "scale_pos_weight": 20.0,
    "max_bin": 256,
    "nthread": -1,
}
N_ROUNDS = 4000
EARLY_STOP = 200
# Assumed real prevalence (DATA_CARD section 7.2), used only for reweighted reporting.
P_REAL = 0.0029794950843778445


def pick_thresholds(
    y: np.ndarray,
    score: np.ndarray,
    block_precision: float = 0.95,
    review_beta: float = 2.0,
):
    """Pick (t_review, t_block) on validation data.

    t_block: smallest threshold whose precision is at least ``block_precision``
    (maximum recall among those). t_review: threshold maximising F-beta with
    ``review_beta`` > 1, which favours recall for the review band.
    """
    precision, recall, thresholds = precision_recall_curve(y, score)
    precision, recall = precision[:-1], recall[:-1]
    beta2 = review_beta**2
    fbeta = (1 + beta2) * precision * recall / np.maximum(beta2 * precision + recall, 1e-12)

    review_idx = int(np.argmax(fbeta))
    block_candidates = np.where(precision >= block_precision)[0]
    if len(block_candidates):
        block_idx = int(block_candidates[np.argmax(recall[block_candidates])])
    else:
        block_idx = int(np.argmax(precision))

    t_review = float(thresholds[review_idx])
    t_block = float(thresholds[block_idx])
    if t_block < t_review:
        t_block = t_review
    return t_review, t_block


def operating_points(y: np.ndarray, score: np.ndarray) -> dict:
    """Recall at 99% precision and precision at 90% recall."""
    precision, recall, _ = precision_recall_curve(y, score)
    precision, recall = precision[:-1], recall[:-1]
    at_p99 = recall[precision >= 0.99]
    at_r90 = precision[recall >= 0.90]
    return {
        "recall_at_precision_0.99": float(at_p99.max()) if len(at_p99) else None,
        "precision_at_recall_0.90": float(at_r90.max()) if len(at_r90) else None,
    }


def _contiguous_events(df: pd.DataFrame, gap: pd.Timedelta) -> pd.Series:
    """Event id per row: new event when the gap within payer+device exceeds ``gap``."""
    ordered = df.sort_values("event_ts")
    since_previous = ordered.groupby(["payer_id", "device_id"], sort=False)["event_ts"].diff()
    starts = since_previous.isna() | since_previous.gt(gap)
    return starts.cumsum().reindex(df.index)


def _slice_summary(y: np.ndarray, flagged: np.ndarray) -> dict:
    n = int(flagged.sum())
    tp = int((flagged & (y == 1)).sum())
    fp = int((flagged & (y == 0)).sum())
    return {
        "rows": int(len(y)),
        "flagged": n,
        "fraud_flagged": tp,
        "legit_flagged": fp,
        "flag_rate": float(n / len(y)) if len(y) else None,
        "precision": float(tp / n) if n else None,
        "recall": float(tp / y.sum()) if y.sum() else None,
    }


def summarize(
    df: pd.DataFrame,
    y: np.ndarray,
    score: np.ndarray,
    thresholds: tuple[float, float],
    hard_ids: set[str] | None = None,
) -> dict:
    t_review, t_block = thresholds
    block = score >= t_block
    review = (score >= t_review) & ~block
    flagged = block | review

    prevalence = float(y.mean())
    w_pos = P_REAL / prevalence
    w_neg = (1 - P_REAL) / (1 - prevalence)
    flag = _slice_summary(y, flagged)
    p = flag["precision"]
    reweighted = (
        p * w_pos / (p * w_pos + (1 - p) * w_neg) if p is not None else None
    )

    fraud = df[df["is_fraud"] == 1].copy()
    fraud["flagged"] = flagged[df["is_fraud"].to_numpy() == 1]
    events = fraud.assign(event=_contiguous_events(fraud, pd.Timedelta(hours=2)))
    event_stats = events.groupby("event").agg(flagged=("flagged", "any"), rows=("flagged", "size"))

    per_scenario = {}
    for scenario, group in fraud.groupby("fraud_scenario", observed=True):
        per_scenario[str(scenario)] = {
            "rows": int(len(group)),
            "recall": float(group["flagged"].mean()),
        }

    hard = {}
    if hard_ids is not None:
        mask = df["txn_id"].isin(hard_ids).to_numpy()
        hard = {"rows": int(mask.sum())}
        if mask.any():
            for label, name in ((1, "fraud"), (0, "legit")):
                sub = mask & (y == label)
                hard[name] = _slice_summary(y[sub], flagged[sub]) if sub.any() else None

    return {
        "rows": int(len(df)),
        "fraud_rows": int(y.sum()),
        "prevalence": prevalence,
        "ap": float(average_precision_score(y, score)),
        "roc_auc": float(roc_auc_score(y, score)),
        "operating_points": operating_points(y, score),
        "thresholds": {"t_review": t_review, "t_block": t_block},
        "block": _slice_summary(y, block),
        "review": _slice_summary(y, review),
        "flagged_review_or_block": flag,
        "approved": _slice_summary(y, ~flagged),
        "reweighted_precision_at_flag": reweighted,
        "event_level": {
            "fraud_events": int(len(event_stats)),
            "event_recall": float(event_stats["flagged"].mean()),
            "rows_per_event": float(event_stats["rows"].mean()),
        },
        "per_scenario": per_scenario,
        "hard_cases": hard,
    }


def load_params(path: str | None) -> dict:
    if not path or path == "default":
        return dict(DEFAULT_PARAMS)
    payload = json.loads(Path(path).read_text(encoding="utf-8"))
    learned = payload.get("params", payload) if isinstance(payload, dict) else {}
    return {**DEFAULT_PARAMS, **{k: v for k, v in learned.items() if k not in {"best_iteration", "val_ap", "score"}}}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--params", default="default", help="'default' or a JSON file from tune_xgboost.py")
    parser.add_argument("--tag", default="baseline")
    parser.add_argument("--seeds", type=int, default=1, help="Train this many seeds and average scores")
    parser.add_argument("--block-precision", type=float, default=0.95)
    parser.add_argument(
        "--refit-full",
        action="store_true",
        help="Refit on train+val with the early-stopped iteration count and also report test_refit_full",
    )
    args = parser.parse_args()

    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    params = load_params(args.params)

    df = load_features()
    train, val, test = split_frames(df)
    X_train, y_train = train[FEATURES], train["is_fraud"].to_numpy()
    X_val, y_val = val[FEATURES], val["is_fraud"].to_numpy()
    X_test, y_test = test[FEATURES], test["is_fraud"].to_numpy()

    hard_ids = None
    if HARD_CASES_PATH.exists():
        hard_ids = set(pd.read_parquet(HARD_CASES_PATH, columns=["txn_id"])["txn_id"])

    dtrain = xgb.DMatrix(X_train, label=y_train, enable_categorical=True)
    dval = xgb.DMatrix(X_val, label=y_val, enable_categorical=True)
    dtest = xgb.DMatrix(X_test, enable_categorical=True)

    started = time.time()
    val_scores, test_scores, iterations = [], [], []
    last_model = None
    for seed in range(args.seeds):
        seed_params = {**params, "seed": 42 + seed}
        model = xgb.train(
            seed_params,
            dtrain,
            num_boost_round=N_ROUNDS,
            evals=[(dval, "val")],
            early_stopping_rounds=EARLY_STOP,
            verbose_eval=False,
        )
        best_iter = int(model.best_iteration or N_ROUNDS)
        span = (0, best_iter + 1)
        iterations.append(best_iter)
        val_scores.append(model.predict(dval, iteration_range=span))
        test_scores.append(model.predict(dtest, iteration_range=span))
        last_model = model
        print(f"seed {seed}: best_iteration={best_iter} val_aucpr={model.best_score:.6f}", flush=True)

    val_raw = np.mean(val_scores, axis=0)
    test_raw = np.mean(test_scores, axis=0)

    calibrator = IsotonicRegression(out_of_bounds="clip")
    calibrator.fit(val_raw, y_val)
    val_cal = calibrator.predict(val_raw)
    test_cal = calibrator.predict(test_raw)

    thresholds = pick_thresholds(y_val, val_cal, block_precision=args.block_precision)
    val_summary = summarize(val, y_val, val_cal, thresholds)
    test_summary = summarize(test, y_test, test_cal, thresholds, hard_ids=hard_ids)

    refit_summary = None
    if args.refit_full:
        X_full = pd.concat([X_train, X_val], ignore_index=True)
        y_full = np.concatenate([y_train, y_val])
        dfull = xgb.DMatrix(X_full, label=y_full, enable_categorical=True)
        refit_test = []
        for seed, best_iter in enumerate(iterations):
            seed_params = {**params, "seed": 42 + seed}
            model_full = xgb.train(seed_params, dfull, num_boost_round=max(1, int(best_iter * 1.05)))
            refit_test.append(model_full.predict(dtest))
        refit_cal = calibrator.predict(np.mean(refit_test, axis=0))
        refit_summary = summarize(test, y_test, refit_cal, thresholds, hard_ids=hard_ids)

    gain = last_model.get_score(importance_type="total_gain")
    split_count = last_model.get_score(importance_type="weight")
    importance = pd.DataFrame(
        [
            {"feature": feature, "gain": gain.get(feature, 0.0), "split": split_count.get(feature, 0.0)}
            for feature in last_model.feature_names or FEATURES
        ]
    ).sort_values("gain", ascending=False)
    importance.to_csv(ARTIFACTS / f"feature_importance_{args.tag}.csv", index=False)

    last_model.save_model(str(ARTIFACTS / f"model_{args.tag}.json"))

    metrics = {
        "tag": args.tag,
        "params": params,
        "seeds": args.seeds,
        "best_iterations": iterations,
        "train_seconds": round(time.time() - started, 2),
        "calibration": {
            "brier_raw": float(brier_score_loss(y_test, test_raw)),
            "brier_calibrated": float(brier_score_loss(y_test, test_cal)),
        },
        "val": val_summary,
        "test": test_summary,
        "test_refit_full": refit_summary,
        "top_features": importance.head(15).to_dict(orient="records"),
    }
    (ARTIFACTS / f"metrics_{args.tag}.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print(json.dumps(metrics["test"], indent=2), flush=True)
    print(f"saved artifacts/metrics_{args.tag}.json", flush=True)


if __name__ == "__main__":
    main()
