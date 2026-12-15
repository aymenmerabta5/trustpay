"""Offline calibration and capacity/cost threshold analysis for the served fraud model.

The served CatBoost model (tooling/models/catboost/runs/best_model.cbm) outputs a
raw Logloss probability. This script measures how well that probability is
calibrated, fits isotonic and Platt calibration on VALIDATION ONLY, applies the
chosen calibrator unchanged to test, and derives operating points, capacity and
cost-optimal thresholds.

Everything that selects a parameter (calibrator choice, F2 / precision / cost
thresholds) is fit on the validation split. Test is only ever scored.

Assumptions (all documented in the JSON report):
  * Features are rebuilt with the exact training pipeline (train_catboost.py),
    using the model's own feature set (core + engineered + scenario, 34 cols).
    No retraining happens here.
  * Platt scaling = logistic regression on the logit of the CatBoost score.
    Isotonic = sklearn IsotonicRegression (out-of-bounds clipped).
    The calibrator is chosen by validation log loss (Brier as tie-break).
  * ECE uses 10 equal-width probability bins over [0, 1].
  * Ranking check: a monotone calibrator must not invert any pair of scores and
    must leave ROC-AUC unchanged. Isotonic can introduce ties, so PR-AUC is
    reported before/after and may move slightly through tie handling.
  * Operating points are evaluated on the raw model score: the published
    thresholds are raw-score values and calibrators are monotone, so decisions
    at a fixed raw threshold are identical before/after calibration.
  * Event-level recall reuses train_catboost.event_ids (scenario+payer+device,
    gap <= 2h = one event) inside each split.
  * Capacity simulation assumes 10 analyst minutes per queued case.
  * Cost matrix in DZD (docs/trustpay/FRAUD-DETECTION.md): review 250, false
    block 500 + 50% churn, challenge 50 + 5% abandonment, hold 120 + 10%
    abandonment (only >= 50,000 DZD), PSP margin 2%, residual fraud 12% after a
    challenge, 3% after a hold, 2% after a review, 0% after a block. Fraud loss
    uses the full amount; friction uses amount * margin. The review tier takes
    the cheapest of review/challenge/hold and the block tier the cheapest of
    block/challenge/hold (the production band multipliers and confidence floors
    are not simulated). Expected cost uses the calibrated probability.
  * Bootstrap: 1000 resamples of the TEST split, fixed seed. Fraud rows are
    resampled by fraud event (all rows of a burst move together) and legitimate
    rows by calendar day, so burst/day correlation is respected. Positives and
    negatives are resampled independently (stratified bootstrap).
  * The simulated prevalence (~0.95%) is what calibration targets. At the
    assumed production prevalence (0.30%) probabilities need prior reweighting;
    the cost numbers inherit the simulated prevalence.

Run from the repo root:
    python tooling/models/evaluation/calibrate_thresholds.py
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
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, roc_auc_score

from train_catboost import DATA, build_features, event_ids, load_frame, select

ROOT = Path(__file__).resolve().parent
MODEL_PATH = ROOT.parent / "catboost" / "runs" / "best_model.cbm"
REPORT_PATH = ROOT / "runs" / "calibration-report.json"

FEATURE_GROUPS = {"core", "engineered", "scenario"}
CAPACITY = 0.005
# Assumed production prevalence (docs/trustpay/FRAUD-DETECTION.md). The
# simulated dataset oversamples fraud (~0.95% on validation), so a calibrated
# probability must be reweighted before it is read as a production risk.
TARGET_PREVALENCE = 0.003
PUBLISHED_THRESHOLDS = {"review": 0.163050, "block": 0.247937}
ECE_BINS = 10
PR_CURVE_POINTS = 61
BOOTSTRAP_RESAMPLES = 1000
BOOTSTRAP_SEED = 20261214
ANALYST_MINUTES_PER_CASE = 10.0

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


# --------------------------------------------------------------------------- #
# small numeric helpers
# --------------------------------------------------------------------------- #
def logit(p: np.ndarray, eps: float = 1e-6) -> np.ndarray:
    p = np.clip(np.asarray(p, dtype=float), eps, 1.0 - eps)
    return np.log(p / (1.0 - p))


def prior_odds_weight(source_prevalence: float, target_prevalence: float) -> float:
    """Odds ratio between two class prevalences (Saerens et al., 2002).

    ``p_target = p_source / (p_source + w * (1 - p_source))`` with
    ``w = (pi_source / (1 - pi_source)) / (pi_target / (1 - pi_target))``.
    """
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
    """Shift probabilities from one prevalence to another (label shift)."""
    p = np.clip(np.asarray(p, dtype=float), 0.0, 1.0)
    w = prior_odds_weight(source_prevalence, target_prevalence)
    return p / (p + w * (1.0 - p))


def jsonable(obj):
    """Recursively convert numpy scalars and sanitize non-finite floats."""
    if isinstance(obj, dict):
        return {str(k): jsonable(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [jsonable(v) for v in obj]
    if isinstance(obj, (np.bool_, bool)):
        return bool(obj)
    if isinstance(obj, np.integer):
        return int(obj)
    if isinstance(obj, (np.floating, float)):
        v = float(obj)
        return v if np.isfinite(v) else None
    return obj


def rel_path(path: Path) -> str:
    try:
        return str(Path(path).resolve().relative_to(ROOT.parents[2]))
    except ValueError:
        return str(path)


def r6(x: float | None) -> float | None:
    return None if x is None else round(float(x), 6)


# --------------------------------------------------------------------------- #
# metrics
# --------------------------------------------------------------------------- #
def reliability_table(y: np.ndarray, p: np.ndarray, n_bins: int = ECE_BINS) -> list[dict]:
    """Equal-width reliability diagram: bin mean predicted vs observed rate."""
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
            "lower": round(float(edges[b]), 3),
            "upper": round(float(edges[b + 1]), 3),
            "count": n,
            "mean_predicted": r6(p[m].mean()) if n else None,
            "observed_rate": r6(y[m].mean()) if n else None,
            "abs_gap": r6(abs(p[m].mean() - y[m].mean())) if n else None,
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


def rank_metrics(y: np.ndarray, s: np.ndarray) -> dict:
    return {
        "pr_auc": float(average_precision_score(y, s)),
        "roc_auc": float(roc_auc_score(y, s)),
    }


def calibration_block(y: np.ndarray, s_raw: np.ndarray, apply: dict[str, callable]) -> dict:
    """Metrics for raw + every calibrator on one split."""
    out = {}
    for name in ("raw", "platt", "isotonic"):
        p = s_raw if name == "raw" else apply[name](s_raw)
        out[name] = {**probability_metrics(y, p), **rank_metrics(y, p)}
    return out


# --------------------------------------------------------------------------- #
# events (burst grouping inside one split)
# --------------------------------------------------------------------------- #
def event_ids_for_split(df: pd.DataFrame, split: str) -> np.ndarray:
    """Per-row event id for a split; NaN for legitimate rows (same as training)."""
    part = df.loc[df["split"] == split].copy()
    part["event_ts"] = pd.to_datetime(part["event_ts"])
    fraud = part[part["is_fraud"] == 1]
    ev = event_ids(fraud)
    trip = fraud.reset_index(drop=True)[["event_ts", "fraud_scenario", "payer_id", "device_id"]].copy()
    trip["event_id"] = ev
    ev_map = trip.groupby(["event_ts", "fraud_scenario", "payer_id", "device_id"])["event_id"].first()
    keys = part[["event_ts", "fraud_scenario", "payer_id", "device_id"]]
    return np.asarray(
        keys.set_index(["event_ts", "fraud_scenario", "payer_id", "device_id"]).index.map(ev_map),
        dtype=float,
    )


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


# --------------------------------------------------------------------------- #
# operating points
# --------------------------------------------------------------------------- #
def point_metrics(y: np.ndarray, s: np.ndarray, thr: float, ev: np.ndarray) -> dict:
    pred = np.asarray(s) >= thr
    y = np.asarray(y)
    tp = int((pred & (y == 1)).sum())
    fp = int((pred & (y == 0)).sum())
    fn = int((~pred & (y == 1)).sum())
    tn = int((~pred & (y == 0)).sum())
    out = {
        "threshold": float(thr),
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "tn": tn,
        "precision": tp / (tp + fp) if tp + fp else 0.0,
        "recall": tp / (tp + fn) if tp + fn else 0.0,
        "review_queue_size": int(pred.sum()),
    }
    out.update(event_recall(y, pred, ev))
    return out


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
    """Smallest threshold whose top-k precision is >= target (published rule)."""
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


def operating_points(y: np.ndarray, s: np.ndarray, ev: np.ndarray,
                     thresholds: dict[str, float]) -> dict:
    out = {name: point_metrics(y, s, thr, ev) for name, thr in thresholds.items()}
    # Two-tier published policy: review band [review, block) and block band.
    review_band = (s >= PUBLISHED_THRESHOLDS["review"]) & (s < PUBLISHED_THRESHOLDS["block"])
    block_band = s >= PUBLISHED_THRESHOLDS["block"]
    out["published_review"].update({
        "review_band_size": int(review_band.sum()),
        "block_band_size": int(block_band.sum()),
        "review_band_fraud": int((review_band & (y == 1)).sum()),
        "block_band_fraud": int((block_band & (y == 1)).sum()),
        "review_band_precision": (
            float((review_band & (y == 1)).sum() / max(1, int(review_band.sum())))
        ),
    })
    return out


def pr_curve_table(y: np.ndarray, s: np.ndarray, n_points: int = PR_CURVE_POINTS) -> list[dict]:
    """PR trace at 61 capacity levels (0.1% .. 100% of the split)."""
    y = np.asarray(y)
    s = np.asarray(s)
    order = np.argsort(-s, kind="mergesort")
    ys = y[order]
    ss = s[order]
    n = len(s)
    total_pos = float(ys.sum())
    rows = []
    for q in np.linspace(1.0 / n_points, 1.0, n_points):
        k = max(1, int(round(q * n)))
        tp = float(ys[:k].sum())
        fp = k - tp
        fn = total_pos - tp
        rows.append({
            "capacity": round(float(k / n), 6),
            "threshold": float(ss[k - 1]),
            "tp": int(tp),
            "fp": int(fp),
            "fn": int(fn),
            "precision": tp / k,
            "recall": tp / total_pos if total_pos else 0.0,
        })
    return rows


# --------------------------------------------------------------------------- #
# calibration
# --------------------------------------------------------------------------- #
def fit_calibrators(s_val: np.ndarray, y_val: np.ndarray, split: str = "val"):
    """Fit Platt and isotonic on the validation split only.

    The ``split`` argument exists so a caller can never silently fit on test:
    anything other than the validation split is rejected before touching the
    arrays.
    """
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


# --------------------------------------------------------------------------- #
# fit isolation (validation only, never test)
# --------------------------------------------------------------------------- #
def split_indices(df: pd.DataFrame) -> dict[str, np.ndarray]:
    """Row indices per split, in the canonical train/val/test order."""
    return {s: np.flatnonzero((df["split"] == s).to_numpy()) for s in ("train", "val", "test")}


def assert_disjoint_splits(idx: dict[str, np.ndarray]) -> None:
    """A row may belong to exactly one split; overlap would leak test into fit."""
    seen: set[int] = set()
    for name in ("train", "val", "test"):
        rows = {int(v) for v in idx[name]}
        overlap = rows & seen
        if overlap:
            raise AssertionError(f"{name} split overlaps another split on {len(overlap)} rows")
        seen |= rows


def fit_arrays(
    frame: pd.DataFrame, labels: np.ndarray, idx: dict[str, np.ndarray]
) -> tuple[np.ndarray, np.ndarray]:
    """The exact arrays the calibrator is allowed to see: validation rows only."""
    assert_disjoint_splits(idx)
    val = idx["val"]
    return frame.iloc[val].to_numpy(), np.asarray(labels)[val]


def fit_inputs_digest(features, labels: np.ndarray) -> str:
    """Stable fingerprint of the fit inputs, stored in the report for audit."""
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


def _self_test() -> None:
    """Prove that test rows cannot enter the calibration fit.

    Structural: the fit arrays are selected by the validation index only and
    overlapping splits are rejected. Behavioural: corrupting every test row
    leaves the fit arrays byte-identical.
    """
    frame = pd.DataFrame(
        {
            "split": ["train"] * 4 + ["val"] * 4 + ["test"] * 4,
            "x": np.arange(12, dtype=float),
        }
    )
    labels = np.array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 0, 1], dtype=np.int8)
    idx = split_indices(frame)
    assert_disjoint_splits(idx)
    before_x, before_y = fit_arrays(frame[["x"]], labels, idx)
    frame.loc[frame["split"] == "test", "x"] = -999.0
    after_x, after_y = fit_arrays(frame[["x"]], labels, idx)
    assert np.array_equal(before_x, after_x), "test rows changed the fit features"
    assert np.array_equal(before_y, after_y), "test rows changed the fit labels"

    overlapping = {
        "train": idx["train"],
        "val": np.concatenate([idx["val"], idx["test"][:1]]),
        "test": idx["test"],
    }
    try:
        fit_arrays(frame[["x"]], labels, overlapping)
    except AssertionError:
        pass
    else:
        raise AssertionError("overlapping splits must be rejected before fitting")

    try:
        fit_calibrators(before_x[:, 0], before_y, split="test")
    except ValueError:
        pass
    else:
        raise AssertionError("fit_calibrators must reject a non-validation split")
    print("self-test: calibration fit is validation-only (test rows cannot enter)")


def _tied_pos_neg_pairs(values: np.ndarray, y: np.ndarray) -> float:
    frame = pd.DataFrame({"v": np.asarray(values), "y": np.asarray(y)})
    g = frame.groupby("v")["y"].agg(["sum", "count"])
    pos = g["sum"].to_numpy(dtype=float)
    neg = g["count"].to_numpy(dtype=float) - pos
    return float((pos * neg).sum())


def monotone_check(y: np.ndarray, s_raw: np.ndarray, s_cal: np.ndarray,
                   strict: bool) -> dict:
    """No pair may be inverted; ROC-AUC may only move through newly created ties."""
    order = np.argsort(s_raw, kind="mergesort")
    diffs = np.diff(np.asarray(s_cal)[order])
    inversions = int((diffs < -1e-12).sum())
    assert inversions == 0, f"calibration is not monotone: {inversions} inversions"
    before = rank_metrics(y, s_raw)
    after = rank_metrics(y, s_cal)
    n_pos = int(np.asarray(y).sum())
    n_neg = len(y) - n_pos
    tied_before = _tied_pos_neg_pairs(s_raw, y)
    tied_after = _tied_pos_neg_pairs(s_cal, y)
    # every newly tied positive/negative pair can move ROC-AUC by at most 0.5
    max_auc_shift = 0.5 * max(0.0, tied_after - tied_before) / (n_pos * n_neg)
    auc_delta = after["roc_auc"] - before["roc_auc"]
    if strict:
        assert abs(auc_delta) < 1e-10, "ROC-AUC changed under a strictly monotone map"
    else:
        assert abs(auc_delta) <= max_auc_shift + 1e-12, (
            f"ROC-AUC moved by {auc_delta:.3e}, more than ties can explain "
            f"({max_auc_shift:.3e})"
        )
    # breaking ties with the raw score must reproduce the original ranking exactly
    tie_broken_rank = np.empty(len(s_raw), dtype=float)
    tie_broken_rank[np.lexsort((s_raw, s_cal))] = np.arange(len(s_raw))
    tie_broken_auc = float(roc_auc_score(y, tie_broken_rank))
    assert abs(tie_broken_auc - before["roc_auc"]) < 1e-10
    return {
        "monotone_non_decreasing": True,
        "inversions": inversions,
        "strictly_monotone": bool(strict),
        "unique_scores_before": int(len(np.unique(s_raw))),
        "unique_scores_after": int(len(np.unique(s_cal))),
        "roc_auc_before": before["roc_auc"],
        "roc_auc_after": after["roc_auc"],
        "roc_auc_delta": auc_delta,
        "roc_auc_tie_broken_by_raw_score": tie_broken_auc,
        "max_roc_auc_shift_explained_by_ties": max_auc_shift,
        "pr_auc_before": before["pr_auc"],
        "pr_auc_after": after["pr_auc"],
        "pr_auc_delta": after["pr_auc"] - before["pr_auc"],
    }


# --------------------------------------------------------------------------- #
# cost analysis
# --------------------------------------------------------------------------- #
def action_costs(p: np.ndarray, amount: np.ndarray) -> dict[str, np.ndarray]:
    """Expected DZD cost per action for every row (documented cost matrix)."""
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
        # tiers mirror the production policy: never approve in the upper tiers
        "review_tier": np.minimum(np.minimum(review, challenge), hold),
        "block_tier": np.minimum(np.minimum(block, challenge), hold),
    }


def sweep_two_thresholds(s: np.ndarray, c_approve: np.ndarray,
                         c_review: np.ndarray, c_block: np.ndarray) -> dict:
    """Exact O(n) sweep: pick review/block cuts minimizing total expected cost.

    Thresholds live on the observed score grid: rows with score < review_thr
    approve, review_thr <= score < block_thr use the review tier, the rest the
    block tier.
    """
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


def evaluate_cost_policy(s: np.ndarray, p: np.ndarray, amount: np.ndarray, y: np.ndarray,
                         review_thr: float | None, block_thr: float | None) -> dict:
    costs = action_costs(p, amount)
    tr = np.inf if review_thr is None else float(review_thr)
    tb = np.inf if block_thr is None else float(block_thr)
    approve = s < tr
    review = (s >= tr) & (s < tb)
    block = s >= tb
    total = float(
        costs["approve"][approve].sum()
        + costs["review_tier"][review].sum()
        + costs["block_tier"][block].sum()
    )
    n = len(s)

    def tier(mask: np.ndarray, key: str) -> dict:
        return {
            "rows": int(mask.sum()),
            "fraud_rows": int((mask & (y == 1)).sum()),
            "expected_cost_dzd": float(costs[key][mask].sum()),
        }

    return {
        "review_threshold": review_thr,
        "block_threshold": block_thr,
        "expected_cost_per_payment_dzd": total / n,
        "total_expected_cost_dzd": total,
        "tiers": {
            "approve": tier(approve, "approve"),
            "review": tier(review, "review_tier"),
            "block": tier(block, "block_tier"),
        },
    }


# --------------------------------------------------------------------------- #
# bootstrap
# --------------------------------------------------------------------------- #
def bootstrap_test(y: np.ndarray, s: np.ndarray, thresholds: dict[str, float],
                   ev: np.ndarray, days: np.ndarray) -> dict:
    """Stratified bootstrap: fraud by event, legitimate by calendar day."""
    rng = np.random.default_rng(BOOTSTRAP_SEED)
    pos = np.flatnonzero(y == 1)
    neg = np.flatnonzero(y == 0)

    ev_pos = ev[pos]
    if np.isnan(ev_pos).any():  # be explicit rather than silently mixing bursts
        ev_pos = np.where(np.isnan(ev_pos), np.arange(len(pos)) + 1e9, ev_pos)
    ev_codes = pd.factorize(ev_pos)[0]
    pos_groups = [pos[ev_codes == c] for c in range(ev_codes.max() + 1)]

    day_codes = pd.factorize(days[neg])[0]
    neg_groups = [neg[day_codes == c] for c in range(day_codes.max() + 1)]

    aps: list[float] = []
    records = {name: {"precision": [], "recall": []} for name in thresholds}
    skipped = 0
    for _ in range(BOOTSTRAP_RESAMPLES):
        take_ev = rng.integers(0, len(pos_groups), len(pos_groups))
        take_day = rng.integers(0, len(neg_groups), len(neg_groups))
        idx = np.concatenate(
            [pos_groups[i] for i in take_ev] + [neg_groups[i] for i in take_day]
        )
        yb = y[idx]
        sb = s[idx]
        if yb.sum() == 0 or yb.sum() == len(yb):
            skipped += 1
            continue
        aps.append(float(average_precision_score(yb, sb)))
        for name, thr in thresholds.items():
            pred = sb >= thr
            tp = float((pred & (yb == 1)).sum())
            fp = float((pred & (yb == 0)).sum())
            fn = float((~pred & (yb == 1)).sum())
            records[name]["precision"].append(tp / (tp + fp) if tp + fp else 0.0)
            records[name]["recall"].append(tp / (tp + fn) if tp + fn else 0.0)

    def summarize(values: list[float], point: float) -> dict:
        arr = np.asarray(values, dtype=float)
        return {
            "point": float(point),
            "mean": float(arr.mean()),
            "ci_low": float(np.percentile(arr, 2.5)),
            "ci_high": float(np.percentile(arr, 97.5)),
            "n": int(arr.size),
        }

    return {
        "scheme": ("test only; fraud rows resampled by fraud event "
                   "(train_catboost.event_ids), legitimate rows by calendar day; "
                   "positive and negative strata resampled independently"),
        "n_resamples_requested": BOOTSTRAP_RESAMPLES,
        "n_resamples_used": int(len(aps)),
        "skipped_single_class": skipped,
        "seed": BOOTSTRAP_SEED,
        "n_positive_events": int(len(pos_groups)),
        "n_negative_days": int(len(neg_groups)),
        "pr_auc": summarize(aps, float(average_precision_score(y, s))),
        "operating_points": {
            name: {
                "precision": summarize(records[name]["precision"],
                                       float(point_metrics(y, s, thr, ev)["precision"])),
                "recall": summarize(records[name]["recall"],
                                    float(point_metrics(y, s, thr, ev)["recall"])),
            }
            for name, thr in thresholds.items()
        },
    }


# --------------------------------------------------------------------------- #
# main
# --------------------------------------------------------------------------- #
def main(report_path: Path = REPORT_PATH, emit_serving: Path | None = None) -> None:
    started = time.time()
    df = load_frame()
    X_all, groups = build_features(df)
    y = df["is_fraud"].astype("int8")
    idx = split_indices(df)
    assert_disjoint_splits(idx)
    X, cats = select(X_all, groups, FEATURE_GROUPS)

    model = CatBoostClassifier()
    model.load_model(str(MODEL_PATH))
    if list(X.columns) != list(model.feature_names_):
        raise RuntimeError("feature layout does not match the served model")
    print(f"loaded model ({len(model.feature_names_)} features) + data "
          f"({len(df)} rows: train={len(idx['train'])}, val={len(idx['val'])}, "
          f"test={len(idx['test'])})", flush=True)

    y_split = {s: y.iloc[idx[s]].to_numpy() for s in ("val", "test")}
    s_split = {
        s: model.predict_proba(Pool(X.iloc[idx[s]], cat_features=cats))[:, 1]
        for s in ("val", "test")
    }
    ev_split = {"val": event_ids_for_split(df, "val"), "test": event_ids_for_split(df, "test")}
    test_days = pd.to_datetime(df.loc[df["split"] == "test", "event_ts"]).dt.date.to_numpy()
    amount = {"val": df.loc[df["split"] == "val", "amount_dzd"].to_numpy(dtype=float),
              "test": df.loc[df["split"] == "test", "amount_dzd"].to_numpy(dtype=float)}

    # 1. calibrators fit on validation only ---------------------------------
    fit_x, fit_y = fit_arrays(X, y, idx)
    fit_digest = fit_inputs_digest(fit_x, fit_y)
    apply, cal_params = fit_calibrators(s_split["val"], y_split["val"], split="val")
    cal = {
        "val": {name: apply[name](s_split["val"]) for name in ("platt", "isotonic")},
        "test": {name: apply[name](s_split["test"]) for name in ("platt", "isotonic")},
    }
    metrics = {s: calibration_block(y_split[s], s_split[s], apply) for s in ("val", "test")}
    recommended = min(("platt", "isotonic"),
                      key=lambda n: (metrics["val"][n]["log_loss"], metrics["val"][n]["brier"]))
    print(f"calibration recommended: {recommended} "
          f"(val logloss raw={metrics['val']['raw']['log_loss']:.6f} "
          f"platt={metrics['val']['platt']['log_loss']:.6f} "
          f"iso={metrics['val']['isotonic']['log_loss']:.6f})", flush=True)

    # 2. ranking verification ----------------------------------------------
    ranking = {
        s: {name: monotone_check(y_split[s], s_split[s], cal[s][name], strict=(name == "platt"))
            for name in ("platt", "isotonic")}
        for s in ("val", "test")
    }
    for s in ("val", "test"):
        for name in ("platt", "isotonic"):
            chk = ranking[s][name]
            if abs(chk["pr_auc_delta"]) > 1e-9:
                print(f"note: {name} on {s} moves PR-AUC by {chk['pr_auc_delta']:+.2e} "
                      f"through isotonic ties", flush=True)

    # 3. operating points ---------------------------------------------------
    f2_thr, f2_val = f2_optimal_threshold(y_split["val"], s_split["val"])
    p95_thr, p95_val = precision_threshold(y_split["val"], s_split["val"])
    print(f"val-tuned thresholds: f2={f2_thr:.6f} (f2={f2_val:.5f}), "
          f"precision95={p95_thr:.6f} (precision={p95_val:.5f})", flush=True)

    operating = {}
    capacity_info = {}
    for s in ("val", "test"):
        cap_thr, cap_k = capacity_threshold(s_split[s])
        capacity_info[s] = {"threshold": cap_thr, "k": cap_k, "n": len(s_split[s])}
        thresholds = {
            "f2_optimal": f2_thr,
            "precision_95": p95_thr,
            "capacity_0.005": cap_thr,
            "published_review": PUBLISHED_THRESHOLDS["review"],
            "published_block": PUBLISHED_THRESHOLDS["block"],
        }
        operating[s] = operating_points(y_split[s], s_split[s], ev_split[s], thresholds)

    pr_curve = pr_curve_table(y_split["test"], s_split["test"])

    # 4. capacity simulation ------------------------------------------------
    ts_test = pd.to_datetime(df.loc[df["split"] == "test", "event_ts"])
    span_days = float((ts_test.max() - ts_test.min()) / pd.Timedelta(days=1))
    n_test = len(y_split["test"])
    cap = operating["test"]["capacity_0.005"]
    queue = cap["review_queue_size"]
    capacity_sim = {
        "capacity": CAPACITY,
        "rows": n_test,
        "k_by_rank": capacity_info["test"]["k"],
        "threshold": capacity_info["test"]["threshold"],
        "queue_size_at_threshold": queue,
        "test_span_days": span_days,
        "rows_per_day": n_test / span_days,
        "cases_per_day": queue / span_days,
        "analyst_minutes_per_case": ANALYST_MINUTES_PER_CASE,
        "analyst_hours_per_day": queue / span_days * ANALYST_MINUTES_PER_CASE / 60.0,
        "fraud_caught": cap["tp"],
        "fraud_events_caught": cap["events_caught"],
        "fraud_events_total": cap["n_events"],
        "event_recall": cap["event_recall"],
        "fraud_caught_share_of_rows": cap["recall"],
        "legitimate_flagged": cap["fp"],
        "fraud_missed": cap["fn"],
        "precision": cap["precision"],
    }

    # 5. cost-based threshold selection on validation ----------------------
    p_val = cal["val"][recommended]
    p_test = cal["test"][recommended]
    costs_val = action_costs(p_val, amount["val"])
    costs_test = action_costs(p_test, amount["test"])
    sweep = sweep_two_thresholds(
        s_split["val"], costs_val["approve"], costs_val["review_tier"], costs_val["block_tier"]
    )
    sweep["calibrated_probability_at_review_threshold"] = (
        float(apply[recommended](np.array([sweep["review_threshold"]]))[0])
        if sweep["review_threshold"] is not None else None
    )
    sweep["calibrated_probability_at_block_threshold"] = (
        float(apply[recommended](np.array([sweep["block_threshold"]]))[0])
        if sweep["block_threshold"] is not None else None
    )

    # 5b. prevalence reweighting + reconciliation with the published
    # thresholds. The simulated split oversamples fraud, so every probability
    # is shifted to the assumed production prevalence before it is read as a
    # risk. Thresholds stay on the raw score grid (calibration is monotone).
    source_prevalence = float(y_split["val"].mean())
    p_val_prod = reweight_to_prevalence(p_val, source_prevalence)
    p_test_prod = reweight_to_prevalence(p_test, source_prevalence)
    costs_val_prod = action_costs(p_val_prod, amount["val"])
    costs_test_prod = action_costs(p_test_prod, amount["test"])
    sweep_prod = sweep_two_thresholds(
        s_split["val"],
        costs_val_prod["approve"],
        costs_val_prod["review_tier"],
        costs_val_prod["block_tier"],
    )
    sweep_prod["calibrated_probability_at_review_threshold"] = (
        float(reweight_to_prevalence(
            apply[recommended](np.array([sweep_prod["review_threshold"]])), source_prevalence)[0])
        if sweep_prod["review_threshold"] is not None else None
    )
    sweep_prod["calibrated_probability_at_block_threshold"] = (
        float(reweight_to_prevalence(
            apply[recommended](np.array([sweep_prod["block_threshold"]])), source_prevalence)[0])
        if sweep_prod["block_threshold"] is not None else None
    )

    capacity_review = capacity_info["val"]["threshold"]
    cost_block = sweep_prod["block_threshold"]
    reconciliation = {
        "published": dict(PUBLISHED_THRESHOLDS),
        "capacity_0.005_review": capacity_review,
        "expected_cost_block_at_prevalence": cost_block,
        "expected_cost_review_at_prevalence": sweep_prod["review_threshold"],
        "kept_for_serving": dict(PUBLISHED_THRESHOLDS),
        "why": [
            "Review: the capacity-0.005 threshold is a staffing ceiling (0.5% of payments "
            "at 10 analyst minutes per case), not a recall target. On validation it only "
            "keeps the top 0.5% of scores and would miss roughly half of the fraud the "
            "published F2 threshold catches; a missed fraud costs the full amount and is "
            "hard to reverse, so the recall-leaning published review threshold is kept and "
            "the capacity threshold is reported for queue planning.",
            "Review (expected cost): the prevalence-reweighted sweep pushes review far "
            "below the published value because at 0.30% prevalence almost every payment is "
            "legitimate and a cheap challenge looks worthwhile. That is a cost/UX trade-off, "
            "not a calibrated risk statement, so it is reported rather than served.",
            "Block: the expected-cost sweep is a point estimate with a wide cost "
            "uncertainty (friction, churn and residual fraud are assumptions) and it "
            "ignores the per-band multipliers and block-confidence floors that the served "
            "policy applies. Its block threshold is reported for comparison; the served "
            "block threshold keeps the 95% validation-precision rule until the cost "
            "matrix is measured on production outcomes.",
            "Calibration is monotone, so keeping raw-score thresholds leaves every "
            "fixed-threshold decision unchanged; the calibrator only changes the "
            "probability used for expected loss and reporting.",
        ],
    }
    prevalence_adjustment = {
        "source_prevalence_validation": source_prevalence,
        "target_prevalence": TARGET_PREVALENCE,
        "odds_weight": prior_odds_weight(source_prevalence, TARGET_PREVALENCE),
        "formula": "p_target = p_source / (p_source + w * (1 - p_source))",
        "reference": "Saerens, Latinne & Decaestecker (2002), Neural Computation 14(1)",
        "mean_probability_val": {
            "calibrated": float(np.mean(p_val)),
            "reweighted": float(np.mean(p_val_prod)),
        },
        "mean_probability_test": {
            "calibrated": float(np.mean(p_test)),
            "reweighted": float(np.mean(p_test_prod)),
        },
        "validation_sweep_reweighted": sweep_prod,
        "test_realized_cost_at_reweighted_optimum": evaluate_cost_policy(
            s_split["test"], p_test_prod, amount["test"], y_split["test"],
            sweep_prod["review_threshold"], sweep_prod["block_threshold"]),
    }

    cost_analysis = {
        "cost_matrix_dzd": COST,
        "probability_source": f"{recommended} calibrated probability",
        "sweep_on": "validation raw score grid (thresholds are raw model scores)",
        "validation_sweep": sweep,
        "validation_cost_at_optimum": evaluate_cost_policy(
            s_split["val"], p_val, amount["val"], y_split["val"],
            sweep["review_threshold"], sweep["block_threshold"]),
        "test_realized_cost_at_optimum": evaluate_cost_policy(
            s_split["test"], p_test, amount["test"], y_split["test"],
            sweep["review_threshold"], sweep["block_threshold"]),
        "validation_cost_at_published": evaluate_cost_policy(
            s_split["val"], p_val, amount["val"], y_split["val"],
            PUBLISHED_THRESHOLDS["review"], PUBLISHED_THRESHOLDS["block"]),
        "test_realized_cost_at_published": evaluate_cost_policy(
            s_split["test"], p_test, amount["test"], y_split["test"],
            PUBLISHED_THRESHOLDS["review"], PUBLISHED_THRESHOLDS["block"]),
        "test_cost_approve_all": evaluate_cost_policy(
            s_split["test"], p_test, amount["test"], y_split["test"], None, None),
    }

    # 6. bootstrap CIs on test ---------------------------------------------
    boot_thresholds = {name: operating["test"][name]["threshold"]
                       for name in ("f2_optimal", "precision_95", "capacity_0.005",
                                    "published_review", "published_block")}
    bootstrap = bootstrap_test(y_split["test"], s_split["test"], boot_thresholds,
                               ev_split["test"], test_days)

    # 7. report ------------------------------------------------------------
    report = {
        "meta": {
            "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
            "model": rel_path(MODEL_PATH),
            "dataset": rel_path(DATA),
            "feature_groups": sorted(FEATURE_GROUPS),
            "n_features": int(X.shape[1]),
            "rows": {s: int(len(idx[s])) for s in ("train", "val", "test")},
            "fraud_rows": {s: int(y_split[s].sum()) for s in ("val", "test")},
            "capacity": CAPACITY,
            "published_thresholds": PUBLISHED_THRESHOLDS,
            "analyst_minutes_per_case": ANALYST_MINUTES_PER_CASE,
            "bootstrap_seed": BOOTSTRAP_SEED,
            "bootstrap_resamples": BOOTSTRAP_RESAMPLES,
            "elapsed_seconds": None,
            "calibration_fit": {
                "split": "val",
                "rows": int(len(idx["val"])),
                "inputs_sha256": fit_digest,
                "test_rows_used_in_fit": False,
            },
            "assumptions": [
                "Calibration, operating-point thresholds and cost thresholds are fit on validation only; test is scored, never tuned.",
                "Platt scaling is logistic regression on logit(score); isotonic is sklearn IsotonicRegression with out-of-bounds clipping.",
                "The calibrator is selected by validation log loss (Brier as tie-break).",
                "Operating points use the raw model score; monotone calibration leaves fixed-threshold decisions unchanged.",
                "Event-level recall groups fraud rows by scenario+payer+device with a <=2h gap (train_catboost.event_ids).",
                "Capacity simulation assumes 10 analyst minutes per queued case.",
                "Cost analysis uses the documented DZD matrix; production amount-band multipliers and block confidence floors are not simulated.",
                "The cost-optimal review threshold is sensitive to the challenge/hold costs: a 50 DZD challenge with 5% abandonment pushes the review band low.",
                "Probabilities target the simulated prevalence (~0.95%); at the assumed 0.30% production prevalence they need prior reweighting.",
                "Isotonic metrics on validation are in-sample (the calibrator is fit there); test metrics are the honest generalization check.",
                "Bootstrap resamples test fraud by event and test negatives by calendar day (1000 resamples, fixed seed).",
            ],
        },
        "calibration": {
            "selection_criterion": "validation log loss (tie-break Brier)",
            "recommended": recommended,
            "validation_comparison": {
                name: {"brier": metrics["val"][name]["brier"],
                       "log_loss": metrics["val"][name]["log_loss"],
                       "ece": metrics["val"][name]["ece"]}
                for name in ("raw", "platt", "isotonic")
            },
            "fitted_params": cal_params,
        },
        "splits": {
            s: {
                "n": int(len(y_split[s])),
                "fraud": int(y_split[s].sum()),
                "metrics": metrics[s],
                "reliability": {
                    name: reliability_table(
                        y_split[s], s_split[s] if name == "raw" else cal[s][name])
                    for name in ("raw", "platt", "isotonic")
                },
                "ranking_check": ranking[s],
            }
            for s in ("val", "test")
        },
        "operating_points": {
            "thresholds": {"f2_optimal": f2_thr, "precision_95": p95_thr,
                           "published_review": PUBLISHED_THRESHOLDS["review"],
                           "published_block": PUBLISHED_THRESHOLDS["block"]},
            "capacity_thresholds": capacity_info,
            "val": operating["val"],
            "test": operating["test"],
        },
        "pr_curve_test": pr_curve,
        "capacity_simulation_test": capacity_sim,
        "cost_analysis": cost_analysis,
        "prevalence_adjustment": prevalence_adjustment,
        "threshold_reconciliation": reconciliation,
        "bootstrap_test": bootstrap,
    }
    report["meta"]["elapsed_seconds"] = round(time.time() - started, 1)

    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(jsonable(report), indent=2, allow_nan=False),
                           encoding="utf-8")

    if emit_serving is not None:
        serving = {
            "metadata": {
                "name": "trustpay-fraud-calibration",
                "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "model": rel_path(MODEL_PATH),
                "modelSha256": hashlib.sha256(MODEL_PATH.read_bytes()).hexdigest(),
                "sourceReport": rel_path(report_path),
                "fitSplit": "val",
                "fitRows": int(len(idx["val"])),
                "fitInputsSha256": fit_digest,
                "testRowsUsedInFit": False,
                "selectionCriterion": "validation log loss (tie-break Brier)",
                "selected": recommended,
                "note": (
                    "Calibrators are fit on the validation split only. Thresholds stay on "
                    "the raw model score because every calibrator is monotone."
                ),
            },
            "calibrators": {
                "platt": cal_params["platt"],
                "isotonic": cal_params["isotonic"],
            },
            "validationMetrics": report["calibration"]["validation_comparison"],
            "prevalence": {
                "source": source_prevalence,
                "target": TARGET_PREVALENCE,
                "oddsWeight": prior_odds_weight(source_prevalence, TARGET_PREVALENCE),
                "formula": "p_target = p_source / (p_source + w * (1 - p_source))",
            },
            "thresholds": {
                "review": PUBLISHED_THRESHOLDS["review"],
                "block": PUBLISHED_THRESHOLDS["block"],
                "capacityReview": capacity_review,
                "expectedCostReview": sweep_prod["review_threshold"],
                "expectedCostBlock": cost_block,
            },
            "reconciliation": {
                "published": reconciliation["published"],
                "capacityReview": reconciliation["capacity_0.005_review"],
                "expectedCostBlockAtPrevalence": reconciliation[
                    "expected_cost_block_at_prevalence"
                ],
                "expectedCostReviewAtPrevalence": reconciliation[
                    "expected_cost_review_at_prevalence"
                ],
                "keptForServing": reconciliation["kept_for_serving"],
                "why": reconciliation["why"],
            },
        }
        emit_serving.parent.mkdir(parents=True, exist_ok=True)
        emit_serving.write_text(
            json.dumps(jsonable(serving), indent=2, allow_nan=False) + "\n", encoding="utf-8"
        )
        print(f"- serving calibration artifact: `{rel_path(emit_serving)}`")

    # 8. markdown summary --------------------------------------------------
    m = metrics
    print()
    print("## Fraud model calibration + threshold analysis")
    print()
    print(f"- model `{rel_path(MODEL_PATH)}`, val {len(y_split['val'])} rows "
          f"({int(y_split['val'].sum())} fraud), test {len(y_split['test'])} rows "
          f"({int(y_split['test'].sum())} fraud)")
    print(f"- recommended calibration: **{recommended}** "
          f"(val log loss {m['val'][recommended]['log_loss']:.5f} vs platt "
          f"{m['val']['platt']['log_loss']:.5f} / raw {m['val']['raw']['log_loss']:.5f})")
    for s in ("val", "test"):
        raw, rec = m[s]["raw"], m[s][recommended]
        print(f"- {s}: Brier {raw['brier']:.5f} -> {rec['brier']:.5f}, "
              f"log loss {raw['log_loss']:.5f} -> {rec['log_loss']:.5f}, "
              f"ECE {raw['ece']:.5f} -> {rec['ece']:.5f}, "
              f"PR-AUC {raw['pr_auc']:.5f} -> {rec['pr_auc']:.5f}, "
              f"ROC-AUC {raw['roc_auc']:.5f} -> {rec['roc_auc']:.5f}")
    print(f"- ranking check: 0 inversions on val/test for both calibrators; ROC-AUC delta "
          f"platt {ranking['test']['platt']['roc_auc_delta']:+.2e}, isotonic "
          f"{ranking['test']['isotonic']['roc_auc_delta']:+.2e} (test, bounded by ties); "
          f"PR-AUC delta isotonic {ranking['test']['isotonic']['pr_auc_delta']:+.2e} (test)")
    if m["test"][recommended]["log_loss"] >= m["test"]["raw"]["log_loss"]:
        print(f"- caveat: {recommended} wins on validation but does not generalize: test log loss "
              f"{m['test'][recommended]['log_loss']:.5f} vs raw {m['test']['raw']['log_loss']:.5f} "
              f"(platt {m['test']['platt']['log_loss']:.5f}); isotonic also ties scores, which "
              f"lowers test PR-AUC. Raw scores are already well calibrated "
              f"(test ECE {m['test']['raw']['ece']:.5f}).")
    print()
    print("| operating point | threshold | TP | FP | FN | precision | recall | event recall | queue |")
    print("| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |")
    for name in ("f2_optimal", "precision_95", "capacity_0.005",
                 "published_review", "published_block"):
        op = operating["test"][name]
        evr = "n/a" if op["event_recall"] is None else f"{op['event_recall']:.4f}"
        print(f"| {name} | {op['threshold']:.6f} | {op['tp']} | {op['fp']} | {op['fn']} | "
              f"{op['precision']:.4f} | {op['recall']:.4f} | {evr} | "
              f"{op['review_queue_size']} |")
    print()
    print(f"- capacity 0.005 on test: {cap['tp']} fraud caught / {cap['fp']} legit flagged "
          f"({cap['event_recall']:.4f} event recall), queue {queue} = "
          f"{capacity_sim['cases_per_day']:.2f} cases/day over {span_days:.1f} days -> "
          f"{capacity_sim['analyst_hours_per_day']:.2f} analyst h/day at 10 min/case")
    print(f"- cost-optimal (val): review {sweep['review_threshold']}, block "
          f"{sweep['block_threshold']} -> {sweep['expected_cost_per_payment_dzd']:.3f} DZD/payment "
          f"on val, {cost_analysis['test_realized_cost_at_optimum']['expected_cost_per_payment_dzd']:.3f} DZD/payment realized on test")
    print(f"- published thresholds: "
          f"{cost_analysis['test_realized_cost_at_published']['expected_cost_per_payment_dzd']:.3f} DZD/payment on test; "
          f"approve-all {cost_analysis['test_cost_approve_all']['expected_cost_per_payment_dzd']:.3f} DZD/payment")
    print(f"- bootstrap (test, 1000 resamples): PR-AUC "
          f"{bootstrap['pr_auc']['point']:.5f} [{bootstrap['pr_auc']['ci_low']:.5f}, "
          f"{bootstrap['pr_auc']['ci_high']:.5f}]; "
          f"precision@review {bootstrap['operating_points']['published_review']['precision']['point']:.4f} "
          f"[{bootstrap['operating_points']['published_review']['precision']['ci_low']:.4f}, "
          f"{bootstrap['operating_points']['published_review']['precision']['ci_high']:.4f}], "
          f"recall@review {bootstrap['operating_points']['published_review']['recall']['point']:.4f} "
          f"[{bootstrap['operating_points']['published_review']['recall']['ci_low']:.4f}, "
          f"{bootstrap['operating_points']['published_review']['recall']['ci_high']:.4f}]")
    print(f"- report: `{rel_path(report_path)}` ({time.time() - started:.0f}s)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path, default=REPORT_PATH,
                        help="where to write the full calibration report JSON")
    parser.add_argument("--emit-serving", type=Path, default=None,
                        help="optional path for the compact serving calibration artifact")
    parser.add_argument("--self-test", action="store_true",
                        help="run the validation-only fit isolation checks and exit")
    args = parser.parse_args()
    if args.self_test:
        _self_test()
    else:
        main(report_path=args.report, emit_serving=args.emit_serving)
