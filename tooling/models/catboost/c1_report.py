"""C1 evaluation report for the TrustPay QR fraud detector.

Produces the numbers the C1 mission asks for, from the published CatBoost
model and the temporal split (train Jan-May, val Jun-Jul, test Aug-Oct):

  * ranking quality: test PR-AUC and ROC-AUC (fraud is the minority class)
  * two thresholds chosen on validation only:
      review = F2-optimal (recall-leaning)
      block  = smallest threshold reaching >= 95% precision
  * approve / review / block counts, fraud flagged, legitimate payments
    incorrectly flagged, event-level recall
  * a compact precision-recall curve for the test split
  * the hard case slice (small bursts on a new device: fraud vs legitimate)
  * simulated analyst dispositions over the review queue, clearly labelled,
    so confirmed catches can be separated from false alarms

Nothing here looks at test labels to tune anything: thresholds and the
feature pipeline are fixed before the test split is scored.

Run from this directory: python c1_report.py
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd
from catboost import CatBoostClassifier, Pool
from sklearn.metrics import average_precision_score, precision_recall_curve, roc_auc_score

from train_catboost import build_features, event_ids, load_frame, select

ROOT = Path(__file__).resolve().parent
MODEL = ROOT / "runs" / "best_model.cbm"
OUT = ROOT.parents[2] / "docs" / "trustpay" / "fraud-evaluation.json"
SEED = 20261214
CAPACITY = 0.005
FEATURES = {"core", "engineered", "scenario"}
NO_SCENARIO = {"core", "engineered"}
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
    "verbose": 0,
    "random_seed": 42,
}
P_SIM = 3685 / 400_000
P_REAL = 0.0029794950843778445


def reweighted_precision(precision: float) -> float:
    """Precision at the assumed real prevalence instead of the oversampled one."""
    w_pos = P_REAL / P_SIM
    w_neg = (1.0 - P_REAL) / (1.0 - P_SIM)
    numerator = precision * w_pos
    return numerator / (numerator + (1 - precision) * w_neg)


def policies(y_val: np.ndarray, s_val: np.ndarray) -> dict[str, float]:
    order = np.argsort(-s_val)
    ys = y_val[order]
    tp = np.cumsum(ys).astype(float)
    fp = np.cumsum(1 - ys).astype(float)
    fn = float(ys.sum()) - tp
    precision = tp / np.maximum(tp + fp, 1.0)
    f2 = 5 * tp / np.maximum(5 * tp + 4 * fn + fp, 1.0)
    review_index = int(np.argmax(f2))
    block_index = int(np.flatnonzero(precision >= 0.95).max()) if (precision >= 0.95).any() else 0
    return {
        "review": float(s_val[order][review_index]),
        "block": float(s_val[order][block_index]),
        "reviewValF2": float(f2[review_index]),
        "blockValPrecision": float(precision[block_index]),
    }


def decide(score: np.ndarray, thresholds: dict[str, float]) -> np.ndarray:
    out = np.full(score.shape, "approve", dtype=object)
    out[score >= thresholds["review"]] = "review"
    out[score >= thresholds["block"]] = "block"
    return out


def event_recall(fraud: pd.DataFrame, flagged: np.ndarray) -> dict:
    if len(fraud) == 0:
        return {"events": 0, "recall": None}
    events = event_ids(fraud)
    frame = pd.DataFrame({"event": events, "hit": flagged})
    grouped = frame.groupby("event")["hit"].max()
    return {"events": int(grouped.size), "recall": round(float(grouped.mean()), 5)}


def pr_curve(y: np.ndarray, s: np.ndarray, points: int = 60) -> list[dict]:
    precision, recall, thresholds = precision_recall_curve(y, s)
    if len(thresholds) == 0:
        return []
    indexes = np.unique(np.linspace(0, len(thresholds) - 1, min(points, len(thresholds))).astype(int))
    return [
        {
            "threshold": round(float(thresholds[i]), 6),
            "precision": round(float(precision[i]), 5),
            "recall": round(float(recall[i]), 5),
        }
        for i in indexes
    ]


def simulate_analyst(flagged_y: np.ndarray, rng: np.random.Generator) -> dict:
    """A clearly-simulated analyst: noisy dispositions, never ground truth."""
    outcomes = {"confirmed_fraud": 0, "legitimate": 0, "escalated": 0}
    for label in flagged_y:
        draw = rng.random()
        if label == 1:
            outcome = "confirmed_fraud" if draw < 0.85 else "escalated" if draw < 0.90 else "legitimate"
        else:
            outcome = "legitimate" if draw < 0.92 else "escalated" if draw < 0.95 else "confirmed_fraud"
        outcomes[outcome] += 1
    return {
        "source": "simulated",
        "note": "Noisy simulated analyst (fraud: 85% confirm / 5% escalate / 10% clear; legitimate: 92% clear / 3% escalate / 5% false confirm). Not human ground truth.",
        **outcomes,
    }


def main() -> None:
    df = load_frame()
    x_all, groups = build_features(df)
    x, cats = select(x_all, groups, FEATURES)
    y = df["is_fraud"].astype(int).to_numpy()
    split = df["split"].to_numpy()
    index = {name: np.flatnonzero(split == name) for name in ("train", "val", "test")}

    model = CatBoostClassifier()
    model.load_model(str(MODEL))
    scores = {
        name: model.predict_proba(Pool(x.iloc[idx], cat_features=cats))[:, 1]
        for name, idx in index.items()
    }
    thresholds = policies(y[index["val"]], scores["val"])
    test_y = y[index["test"]]
    test_s = scores["test"]
    decisions = decide(test_s, thresholds)
    flagged = decisions != "approve"

    fraud_rows = test_y == 1
    test_fraud = df.loc[index["test"]].loc[fraud_rows]
    fraud_flagged = flagged & fraud_rows
    legit_flagged = flagged & ~fraud_rows
    review_only = decisions == "review"
    blocked = decisions == "block"

    k = max(1, int(len(test_s) * CAPACITY))
    top = np.argsort(-test_s)[:k]

    hard = df.loc[index["test"]].assign(score=test_s, flagged=flagged, decision=decisions)
    hard = hard[hard["hard_case"] != "none"]
    hard_report = {}
    for case, group in hard.groupby("hard_case"):
        hard_report[str(case)] = {
            "rows": int(len(group)),
            "meanScore": round(float(group["score"].mean()), 5),
            "flaggedRate": round(float(group["flagged"].mean()), 5),
            "blockRate": round(float((group["decision"] == "block").mean()), 5),
        }

    # Same slice under the honest no-scenario model (same protocol, its own
    # validation-tuned thresholds). Shows whether the "hard case" is hard only
    # because of the scenario-generated features.
    xn, cats_n = select(x_all, groups, NO_SCENARIO)
    model_n = CatBoostClassifier(**CONFIG)
    model_n.fit(
        Pool(xn.iloc[index["train"]], y[index["train"]], cat_features=cats_n),
        eval_set=Pool(xn.iloc[index["val"]], y[index["val"]], cat_features=cats_n),
        use_best_model=True,
    )
    val_n = model_n.predict_proba(Pool(xn.iloc[index["val"]], cat_features=cats_n))[:, 1]
    thresholds_n = policies(y[index["val"]], val_n)
    test_n = model_n.predict_proba(Pool(xn.iloc[index["test"]], cat_features=cats_n))[:, 1]
    decisions_n = decide(test_n, thresholds_n)
    hard_n = df.loc[index["test"]].assign(
        score=test_n, flagged=decisions_n != "approve", decision=decisions_n
    )
    hard_n = hard_n[hard_n["hard_case"] != "none"]
    hard_n_report = {}
    for case, group in hard_n.groupby("hard_case"):
        hard_n_report[str(case)] = {
            "rows": int(len(group)),
            "meanScore": round(float(group["score"].mean()), 5),
            "flaggedRate": round(float(group["flagged"].mean()), 5),
            "blockRate": round(float((group["decision"] == "block").mean()), 5),
        }

    rng = np.random.default_rng(SEED)
    flagged_y = test_y[flagged]
    simulated = simulate_analyst(flagged_y, rng)
    precision_review = float(fraud_flagged.sum() / max(1, flagged.sum()))
    precision_block = float((blocked & fraud_rows).sum() / max(1, blocked.sum()))

    report = {
        "model": "trustpay-fraud-catboost (CatBoost, best_model.cbm)",
        "data": "qr_payments_algeria.parquet (simulated, calibrated on Algerian aggregates)",
        "protocol": {
            "split": "temporal: train Jan-May, val Jun-Jul, test Aug-Oct",
            "thresholdsChosenOn": "validation only",
            "reviewThreshold": "F2-optimal",
            "blockThreshold": "smallest val threshold with precision >= 95%",
            "capacity": CAPACITY,
        },
        "thresholds": {
            "review": round(thresholds["review"], 6),
            "block": round(thresholds["block"], 6),
        },
        "validation": {
            "prAuc": round(float(average_precision_score(y[index["val"]], scores["val"])), 5),
            "rocAuc": round(float(roc_auc_score(y[index["val"]], scores["val"])), 5),
            "reviewF2": round(thresholds["reviewValF2"], 5),
            "blockPrecision": round(thresholds["blockValPrecision"], 5),
        },
        "test": {
            "rows": int(len(test_y)),
            "fraudRows": int(test_y.sum()),
            "prAuc": round(float(average_precision_score(test_y, test_s)), 5),
            "rocAuc": round(float(roc_auc_score(test_y, test_s)), 5),
            "pAtCapacity": round(float(test_y[top].sum() / k), 5),
            "rAtCapacity": round(float(test_y[top].sum() / max(1, test_y.sum())), 5),
            "decisions": {
                "approve": int((decisions == "approve").sum()),
                "review": int(review_only.sum()),
                "block": int(blocked.sum()),
            },
            "fraudFlaggedReviewOrBlock": int(fraud_flagged.sum()),
            "fraudBlocked": int((blocked & fraud_rows).sum()),
            "fraudReviewOnly": int((review_only & fraud_rows).sum()),
            "fraudMissed": int((~flagged & fraud_rows).sum()),
            "legitIncorrectlyFlagged": int(legit_flagged.sum()),
            "legitBlocked": int((blocked & ~fraud_rows).sum()),
            "legitReviewOnly": int((review_only & ~fraud_rows).sum()),
            "precisionAtReview": round(precision_review, 5),
            "precisionAtBlock": round(precision_block, 5),
            "precisionAtReviewTier": round(
                float((review_only & fraud_rows).sum() / max(1, review_only.sum())), 5
            ),
            "reweightedPrecisionAtReview": round(reweighted_precision(precision_review), 5),
            "reweightedPrecisionAtBlock": round(reweighted_precision(precision_block), 5),
            "recallAtReview": round(float(fraud_flagged.sum() / max(1, fraud_rows.sum())), 5),
            "eventLevel": event_recall(test_fraud, fraud_flagged[fraud_rows]),
        },
        "hardCase": hard_report,
        "hardCaseNoScenario": hard_n_report,
        "hardCaseNote": (
            "With scenario-generated features the model separates the hard case almost "
            "perfectly (see hardCase); the no-scenario ablation (hardCaseNoScenario) is "
            "the honest view of how hard a new-device small burst really is."
        ),
        "simulatedAnalystDispositions": simulated,
        "prCurve": pr_curve(test_y, test_s),
        "caveats": [
            "Simulated data: market aggregates are real, transaction rows are not.",
            "device_is_new and the *_1h velocity columns are scenario-generated; PR-AUC with them is optimistic (no-scenario ablation is in eval_catboost.json).",
            "Row metrics are burst-inflated; event-level recall is reported alongside.",
            "A review flag is a candidate, not a confirmed fraud; only a human disposition confirms one.",
            "Simulated dispositions are labelled and must never be counted as human ground truth.",
        ],
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(report, indent=2), encoding="utf-8")

    test = report["test"]
    print(json.dumps({k: test[k] for k in ("rows", "fraudRows", "prAuc", "rocAuc")}, indent=2))
    print(
        f"thresholds review={report['thresholds']['review']} block={report['thresholds']['block']}\n"
        f"fraud flagged {test['fraudFlaggedReviewOrBlock']} (blocked {test['fraudBlocked']}), "
        f"legit flagged {test['legitIncorrectlyFlagged']} (blocked {test['legitBlocked']}), "
        f"missed {test['fraudMissed']}, event recall {test['eventLevel']['recall']}\n"
        f"precision review={test['precisionAtReview']} "
        f"(reweighted {test['reweightedPrecisionAtReview']}), "
        f"block={test['precisionAtBlock']} "
        f"(reweighted {test['reweightedPrecisionAtBlock']})\n"
        f"hard case (scenario) {report['hardCase']}\n"
        f"hard case (no scenario) {report['hardCaseNoScenario']}\n"
        f"simulated analyst {simulated}\n"
        f"wrote {OUT}"
    )


if __name__ == "__main__":
    main()
