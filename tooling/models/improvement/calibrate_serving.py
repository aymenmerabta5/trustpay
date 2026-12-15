"""Fit the served validation-only calibrator and threshold artifact for a version.

This mirrors the baseline calibration methodology in
``tooling/models/evaluation/calibrate_thresholds.py`` for the improved model
version selected during the validation-only improvement round. Everything that
selects a parameter (Platt vs isotonic, review/block thresholds, capacity and
expected-cost references) is fit on the validation split only. Test rows are
never loaded: the harness raises if any test row is present.

Outputs the JSON schema consumed by
``packages/services/src/risk/fraud/calibration.ts``.

Run from the directory containing ``harness.py`` and ``versions/`` (or from the
repository with ``--version-dir``):

    python calibrate_serving.py \
      --version-dir versions/v3_grid \
      --out calibration_artifact.json
"""
from __future__ import annotations

import argparse
import hashlib
import json
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from catboost import CatBoostClassifier, Pool
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression

import harness

CAPACITY = 0.005
TARGET_PREVALENCE = 0.003
ECE_BINS = 10

# Documented DZD cost matrix (docs/trustpay/FRAUD-DETECTION.md).
COST = {
    "review_dzd": 250.0,
    "false_block_dzd": 500.0,
    "false_block_churn": 0.50,
    "challenge_dzd": 50.0,
    "challenge_abandonment": 0.05,
    "hold_dzd": 120.0,
    "hold_abandonment": 0.10,
    "hold_min_amount_dzd": 50_000.0,
    "margin": 0.02,
    "residual_after_challenge": 0.12,
    "residual_after_hold": 0.03,
    "residual_after_review": 0.02,
    "residual_after_block": 0.0,
}


def logit(p: np.ndarray, eps: float = 1e-6) -> np.ndarray:
    p = np.clip(np.asarray(p, dtype=float), eps, 1.0 - eps)
    return np.log(p / (1.0 - p))


def prior_odds_weight(source_prevalence: float, target_prevalence: float) -> float:
    for name, value in (("source", source_prevalence), ("target", target_prevalence)):
        if not (0.0 < float(value) < 1.0):
            raise ValueError(f"{name} prevalence must be strictly between 0 and 1")
    src = float(source_prevalence)
    tgt = float(target_prevalence)
    return (src / (1.0 - src)) / (tgt / (1.0 - tgt))


def reweight_to_prevalence(
    p: np.ndarray,
    source_prevalence: float,
    target_prevalence: float = TARGET_PREVALENCE,
) -> np.ndarray:
    p = np.clip(np.asarray(p, dtype=float), 0.0, 1.0)
    w = prior_odds_weight(source_prevalence, target_prevalence)
    return p / (p + w * (1.0 - p))


def reliability_table(y: np.ndarray, p: np.ndarray, n_bins: int = ECE_BINS) -> list[dict]:
    y = np.asarray(y, dtype=float)
    p = np.asarray(p, dtype=float)
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    bin_idx = np.clip(np.digitize(p, edges[1:-1]), 0, n_bins - 1)
    rows = []
    for b in range(n_bins):
        m = bin_idx == b
        n = int(m.sum())
        rows.append({
            "bin": b,
            "lower": float(edges[b]),
            "upper": float(edges[b + 1]),
            "count": n,
            "mean_predicted": float(p[m].mean()) if n else None,
            "observed_rate": float(y[m].mean()) if n else None,
            "abs_gap": float(abs(p[m].mean() - y[m].mean())) if n else None,
        })
    return rows


def probability_metrics(y: np.ndarray, p: np.ndarray) -> dict:
    y = np.asarray(y, dtype=float)
    p = np.asarray(p, dtype=float)
    pc = np.clip(p, 1e-15, 1.0 - 1e-15)
    brier = float(np.mean((p - y) ** 2))
    log_loss = float(-np.mean(y * np.log(pc) + (1.0 - y) * np.log(1.0 - pc)))
    rel = reliability_table(y, p)
    ece = float(sum(r["count"] * r["abs_gap"] for r in rel if r["count"]) / len(y))
    return {"brier": brier, "log_loss": log_loss, "ece": ece}


def fit_calibrators(s_val: np.ndarray, y_val: np.ndarray, split: str = "val"):
    if split != "val":
        raise ValueError("calibrators may only be fit on the validation split")
    z = logit(s_val)[:, None]
    try:  # scikit-learn >= 1.10: alpha = 1 / C
        platt = LogisticRegression(alpha=1e-6, max_iter=1000).fit(z, y_val)
        regularization = {"parameter": "alpha", "value": 1e-6}
    except TypeError:  # older scikit-learn
        platt = LogisticRegression(C=1e6, max_iter=1000).fit(z, y_val)
        regularization = {"parameter": "C", "value": 1e6}
    iso = IsotonicRegression(out_of_bounds="clip", y_min=0.0, y_max=1.0).fit(s_val, y_val)
    if float(platt.coef_[0, 0]) <= 0:
        raise RuntimeError("Platt slope is not positive; score/calibration direction is off")

    def apply_platt(s: np.ndarray) -> np.ndarray:
        return platt.predict_proba(logit(s)[:, None])[:, 1]

    def apply_iso(s: np.ndarray) -> np.ndarray:
        return iso.predict(np.asarray(s, dtype=float))

    params = {
        "platt": {
            "form": "sigmoid(a * logit(score) + b)",
            "coef": float(platt.coef_[0, 0]),
            "intercept": float(platt.intercept_[0]),
            "regularization": regularization,
        },
        "isotonic": {
            "n_knots": int(len(iso.X_thresholds_)),
            "x_thresholds": [float(v) for v in iso.X_thresholds_],
            "y_thresholds": [float(v) for v in iso.y_thresholds_],
        },
    }
    return {"platt": apply_platt, "isotonic": apply_iso}, params


def fit_inputs_digest(features: np.ndarray, labels: np.ndarray) -> str:
    digest = hashlib.sha256()
    frame = pd.DataFrame(features)
    for column in frame.columns:
        values = frame[column].to_numpy()
        digest.update(str(column).encode("utf-8"))
        if values.dtype.kind in "OUSb":
            for value in values:
                digest.update(str(value).encode("utf-8"))
                digest.update(b"\x1f")
        else:
            digest.update(np.ascontiguousarray(values, dtype=np.float64).tobytes())
        digest.update(b"\x1e")
    digest.update(np.ascontiguousarray(labels, dtype=np.int8).tobytes())
    return digest.hexdigest()


def f2_optimal_threshold(y: np.ndarray, s: np.ndarray) -> tuple[float, float]:
    order = np.argsort(-s, kind="mergesort")
    ys = np.asarray(y)[order]
    tp = np.cumsum(ys).astype(float)
    fp = np.cumsum(1.0 - ys).astype(float)
    fn = float(ys.sum()) - tp
    f2 = 5.0 * tp / np.maximum(5.0 * tp + 4.0 * fn + fp, 1.0)
    k = int(np.argmax(f2))
    return float(np.asarray(s)[order][k]), float(f2[k])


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
    return float(np.asarray(s)[order][k]), float(prec[k])


def capacity_threshold(s: np.ndarray, capacity: float = CAPACITY) -> tuple[float, int]:
    n = len(s)
    k = max(1, int(n * capacity))
    return float(np.sort(s)[::-1][k - 1]), k


def action_costs(p: np.ndarray, amount: np.ndarray) -> dict[str, np.ndarray]:
    p = np.asarray(p, dtype=float)
    amount = np.asarray(amount, dtype=float)
    margin = COST["margin"]
    challenge = p * amount * COST["residual_after_challenge"] + (1.0 - p) * (
        COST["challenge_dzd"] + COST["challenge_abandonment"] * amount * margin
    )
    hold = p * amount * COST["residual_after_hold"] + (1.0 - p) * (
        COST["hold_dzd"] + COST["hold_abandonment"] * amount * margin
    )
    hold = np.where(amount >= COST["hold_min_amount_dzd"], hold, np.inf)
    review = p * amount * COST["residual_after_review"] + COST["review_dzd"]
    block = p * amount * COST["residual_after_block"] + (1.0 - p) * (
        COST["false_block_dzd"] + COST["false_block_churn"] * amount * margin
    )
    approve = p * amount
    return {
        "approve": approve,
        "review_tier": np.minimum(np.minimum(review, challenge), hold),
        "block_tier": np.minimum(np.minimum(block, challenge), hold),
    }


def sweep_two_thresholds(
    s: np.ndarray,
    c_approve: np.ndarray,
    c_review: np.ndarray,
    c_block: np.ndarray,
) -> dict:
    order = np.argsort(s, kind="mergesort")
    ss = np.asarray(s, dtype=float)[order]
    starts = np.r_[0, np.flatnonzero(np.diff(ss) != 0) + 1]
    a = np.add.reduceat(np.asarray(c_approve)[order], starts)
    r = np.add.reduceat(np.asarray(c_review)[order], starts)
    b = np.add.reduceat(np.asarray(c_block)[order], starts)
    values = ss[starts]
    g = len(starts)
    pa = np.r_[0.0, np.cumsum(a)]
    pr = np.r_[0.0, np.cumsum(r)]
    pb = np.r_[0.0, np.cumsum(b)]
    tail = pr - pb
    suf_min = np.empty(g + 1)
    suf_arg = np.empty(g + 1, dtype=np.int64)
    best = np.inf
    arg = g
    for j in range(g, -1, -1):
        if tail[j] <= best:
            best = tail[j]
            arg = j
        suf_min[j] = best
        suf_arg[j] = arg
    totals = pa - pr + suf_min + pb[g]
    i = int(np.argmin(totals))
    j = int(suf_arg[i])
    n = len(s)
    return {
        "review_threshold": float(values[i]) if i < g else None,
        "block_threshold": float(values[j]) if j < g else None,
        "expected_cost_per_payment_dzd": float(totals[i] / n),
        "total_expected_cost_dzd": float(totals[i]),
        "n_rows": int(n),
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--version-dir", type=Path, default=Path("versions/v3_grid"))
    ap.add_argument("--out", type=Path, default=Path("calibration_artifact.json"))
    args = ap.parse_args()
    started = time.time()

    version_dir = args.version_dir
    config = json.loads((version_dir / "config.json").read_text(encoding="utf-8"))
    cols = [str(name) for name in config["features"]]
    cats = [name for name in cols if name in harness.CAT_COLS]
    model_path = version_dir / "model.cbm"

    # Validation-only loader: raises if any test row is present.
    df = harness.load_experiment_frame()
    X_all = harness.build_features(df)
    X = X_all[cols]
    y = df["is_fraud"].astype("int8")
    val_mask = (df["split"] == "val").to_numpy()
    X_val = X.loc[val_mask]
    y_val = y.loc[val_mask].to_numpy()
    amount_val = df.loc[val_mask, "amount_dzd"].to_numpy(dtype=float)

    model = CatBoostClassifier()
    model.load_model(str(model_path))
    if list(X_val.columns) != list(model.feature_names_):
        raise RuntimeError("feature layout does not match the served model")
    s_val = np.asarray(
        model.predict_proba(Pool(X_val, cat_features=cats))[:, 1], dtype=float
    )
    # Cross-check against the frozen evaluator's saved validation scores when
    # they are present (same rows, same model, same feature pipeline).
    saved = version_dir / "val_scores.npy"
    if saved.exists():
        saved_scores = np.asarray(np.load(saved), dtype=float)
        if saved_scores.shape != s_val.shape:
            raise RuntimeError(f"val_scores shape mismatch: {saved_scores.shape} vs {s_val.shape}")
        max_diff = float(np.max(np.abs(saved_scores - s_val)))
        if max_diff > 1e-9:
            raise RuntimeError(f"val_scores.npy disagrees with recomputed scores: {max_diff}")

    apply, params = fit_calibrators(s_val, y_val, split="val")
    metrics = {name: probability_metrics(y_val, apply[name](s_val)) for name in ("platt", "isotonic")}
    raw_metrics = probability_metrics(y_val, s_val)
    selected = min(("platt", "isotonic"),
                   key=lambda n: (metrics[n]["log_loss"], metrics[n]["brier"]))
    print(f"selected={selected} raw_logloss={raw_metrics['log_loss']:.6f} "
          f"platt={metrics['platt']['log_loss']:.6f} iso={metrics['isotonic']['log_loss']:.6f}",
          flush=True)

    f2_thr, f2_val = f2_optimal_threshold(y_val, s_val)
    p95_thr, p95_val = precision_threshold(y_val, s_val, 0.95)
    # Prefer the exact frozen thresholds stored in the version report when
    # present, and assert the recomputed values agree.
    report_path = version_dir / "report.json"
    if report_path.exists():
        report = json.loads(report_path.read_text(encoding="utf-8"))
        policies = report["primary"]["train_only"]["policies"]
        report_f2 = float(policies["best_f2"]["thr"])
        report_p95 = float(policies["precision_95"]["thr"])
        if abs(report_f2 - f2_thr) > 1e-12 or abs(report_p95 - p95_thr) > 1e-12:
            raise RuntimeError("recomputed validation thresholds differ from frozen report")
        f2_thr, p95_thr = report_f2, report_p95
    print(f"thresholds review(f2)={f2_thr:.12f} f2={f2_val:.6f} "
          f"block(precision95)={p95_thr:.12f} precision={p95_val:.6f}", flush=True)

    capacity_thr, capacity_k = capacity_threshold(s_val)
    source_prevalence = float(y_val.mean())
    p_val = apply[selected](s_val)
    p_val_prod = reweight_to_prevalence(p_val, source_prevalence, TARGET_PREVALENCE)
    costs_val_prod = action_costs(p_val_prod, amount_val)
    sweep_prod = sweep_two_thresholds(
        s_val,
        costs_val_prod["approve"],
        costs_val_prod["review_tier"],
        costs_val_prod["block_tier"],
    )
    fit_digest = fit_inputs_digest(X_val.to_numpy(), y_val)
    odds_weight = prior_odds_weight(source_prevalence, TARGET_PREVALENCE)

    why = [
        "Review: the capacity-0.005 threshold is a staffing ceiling (0.5% of payments "
        "at 10 analyst minutes per case), not a recall target. On validation it only "
        "keeps the top 0.5% of scores and would miss fraud the validation F2 threshold "
        "catches; a missed fraud costs the full amount and is hard to reverse, so the "
        "recall-leaning F2-optimal validation threshold is kept as review and the "
        "capacity threshold is reported for queue planning.",
        "Review (expected cost): the prevalence-reweighted sweep pushes review far "
        "below the validation F2 threshold because at 0.30% prevalence almost every "
        "payment is legitimate and a cheap challenge looks worthwhile. That is a "
        "cost/UX trade-off, not a calibrated risk statement, so it is reported rather "
        "than served.",
        "Block: the expected-cost sweep is a point estimate with a wide cost "
        "uncertainty (friction, churn and residual fraud are assumptions) and it "
        "ignores the per-band multipliers and block-confidence floors that the served "
        "policy applies. Its block threshold is reported for comparison; the served "
        "block threshold keeps the 95% validation-precision rule until the cost "
        "matrix is measured on production outcomes.",
        "Calibration is monotone, so keeping raw-score thresholds leaves every "
        "fixed-threshold decision unchanged; the calibrator only changes the "
        "probability used for expected loss and reporting.",
    ]

    artifact = {
        "metadata": {
            "name": "trustpay-fraud-calibration",
            "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "model": f"tooling/models/improvement/{version_dir.as_posix()}/model.cbm",
            "modelSha256": hashlib.sha256(model_path.read_bytes()).hexdigest(),
            "sourceReport": f"tooling/models/improvement/{version_dir.as_posix()}/report.json",
            "fitSplit": "val",
            "fitRows": int(len(y_val)),
            "fitInputsSha256": fit_digest,
            "testRowsUsedInFit": False,
            "selectionCriterion": "validation log loss (tie-break Brier)",
            "selected": selected,
            "note": (
                "Calibrators are fit on the validation split only using the selected "
                "improved feature pipeline. Thresholds stay on the raw model score "
                "because every calibrator is monotone; review is the validation best-F2 "
                "threshold and block is the validation precision>=95% threshold."
            ),
        },
        "calibrators": params,
        "validationMetrics": {
            "raw": raw_metrics,
            "platt": metrics["platt"],
            "isotonic": metrics["isotonic"],
        },
        "prevalence": {
            "source": source_prevalence,
            "target": TARGET_PREVALENCE,
            "oddsWeight": odds_weight,
            "formula": "p_target = p_source / (p_source + w * (1 - p_source))",
        },
        "thresholds": {
            "review": f2_thr,
            "block": p95_thr,
            "capacityReview": capacity_thr,
            "expectedCostReview": sweep_prod["review_threshold"],
            "expectedCostBlock": sweep_prod["block_threshold"],
        },
        "reconciliation": {
            "published": {"review": f2_thr, "block": p95_thr},
            "capacityReview": capacity_thr,
            "expectedCostBlockAtPrevalence": sweep_prod["block_threshold"],
            "expectedCostReviewAtPrevalence": sweep_prod["review_threshold"],
            "keptForServing": {"review": f2_thr, "block": p95_thr},
            "why": why,
        },
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(
        json.dumps(artifact, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(
        f"wrote {args.out} rows={len(y_val)} capacity_k={capacity_k} "
        f"review={f2_thr:.6f} block={p95_thr:.6f} secs={time.time() - started:.1f}",
        flush=True,
    )


if __name__ == "__main__":
    main()
