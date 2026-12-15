"""C1 evaluation report for the TrustPay QR fraud detector.

This script is a dependency-free JSON assembler: it reads the frozen v3
final-holdout reports (``tooling/models/improvement/versions/*/report.json``),
the validation-only serving calibration artifact, and the authoritative
historical walk-forward report. It does not load the dataset or retrain
anything, so running it locally cannot touch test rows or labels.

The final-holdout protocol is:

  * four versions were frozen before the single test evaluation
    (``tooling/models/improvement/configs/final_selection.json``),
  * selection used train/validation rows only (5-seed validation means plus
    expanding-month temporal folds inside Jan-Jul),
  * thresholds are chosen on validation only:
      review (served) = F2-optimal (recall-leaning)
      block  (served) = smallest threshold reaching >= 95% precision
    the best-F1 threshold is also reported to match the published baseline,
  * test labels/rows were never used for feature selection, tuning,
    thresholds, or version choice.

The served model is the 48-feature ``v3_grid`` primary seed-42 train-only model
with validation-only thresholds. Its headline test PR-AUC is optimistic
because the feature set includes scenario-generated/scenario-derived fields
(including a train-fitted collusion amount lattice). The strict
scenario-provenance ablation retains only six never-mutated columns and is
near chance in this simulation; the 37-feature partial ablation is optimistic
too and is labelled as such.

Run from anywhere:

    python tooling/models/catboost/c1_report.py
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parents[2]
IMPROVEMENT = ROOT.parent / "improvement"
VERSIONS = IMPROVEMENT / "versions"
OUT = REPO / "docs" / "trustpay" / "fraud-evaluation.json"
SELECTION = IMPROVEMENT / "configs" / "final_selection.json"
CALIBRATION = IMPROVEMENT / "calibration_artifact.json"
WALKFORWARD = REPO / "tooling" / "models" / "evaluation" / "runs" / "walkforward-report.json"

PRIMARY_VERSION = "v3_grid"
VERSION_IDS = [
    "v2_ratios",
    "v3_grid",
    "v3_partial_noscenario",
    "v3_strict_noscenario",
]


def load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def probability_block(metrics: dict) -> dict:
    return {
        "brier": metrics["brier"],
        "logLoss": metrics["log_loss"],
        "ece": metrics["ece"],
    }


def test_summary(metric_block: dict, bootstrap: dict) -> dict:
    return {
        "prAuc": metric_block["pr_auc"],
        "rocAuc": metric_block["roc_auc"],
        "brier": metric_block["brier"],
        "logLoss": metric_block["log_loss"],
        "ece": metric_block["ece"],
        "prAucBootstrap": bootstrap["pr_auc"],
        "rocAucBootstrap": bootstrap["roc_auc"],
    }


def version_summary(report: dict) -> dict:
    primary = report["primary"]["train_only"]
    refit = report["primary"]["refit"]
    val = primary["val"]
    test = primary["test"]
    policies = primary["policies"]
    aggregate = report["aggregate"]
    return {
        "label": report["label"],
        "notes": report["notes"],
        "selectionSource": report["selection_source"],
        "nFeatures": report["n_features"],
        "features": report["features"],
        "catFeatures": report["cat_features"],
        "primarySeed": report["primary_seed"],
        "seeds": report["seeds"],
        "paramsBase": report["params_base"],
        "thresholds": {
            "bestF1": policies["best_f1"]["thr"],
            "reviewBestF2": policies["best_f2"]["thr"],
            "blockPrecision95": policies["precision_95"]["thr"],
        },
        "validation": {
            "prAuc": val["pr_auc"],
            "rocAuc": val["roc_auc"],
            "brier": val["brier"],
            "logLoss": val["log_loss"],
            "f1AtBestF1": policies["best_f1"]["val_best_f1"],
            "f2AtBestF2": policies["best_f2"]["val_best_f2"],
            "precisionAtBlock": policies["precision_95"]["val_point"]["precision"],
            "bestF1Point": val["at_best_f1"],
            "bestF2Point": val["at_best_f2"],
            "precision95Point": val["at_precision_95"],
        },
        "test": {
            **test_summary(test, primary["bootstrap_test"]),
            "atBestF1": test["at_best_f1"],
            "atBestF2": test["at_best_f2"],
            "atPrecision95": test["at_precision_95"],
            "capacity0p5": test["capacity_0p5"],
            "scenarioRecallAtBestF1": test["scenario_recall_at_best_f1"],
            "scenarioRecallAtPrecision95": test["scenario_recall_at_precision_95"],
            "hardCaseAtBestF1": test["hard_case_at_best_f1"],
            "recallAtFpr": {
                "0.001": test["recall_at_fpr_0_001"],
                "0.005": test["recall_at_fpr_0_005"],
                "0.01": test["recall_at_fpr_0_01"],
                "0.02": test["recall_at_fpr_0_02"],
            },
            "precisionAtFpr": {
                "0.001": test["precision_at_fpr_0_001"],
                "0.005": test["precision_at_fpr_0_005"],
                "0.01": test["precision_at_fpr_0_01"],
                "0.02": test["precision_at_fpr_0_02"],
            },
            "calibrationMetrics": primary["calibration"]["metrics"].get("test"),
        },
        "refitTest": test_summary(refit["test"], refit["bootstrap_test"]),
        "refitThresholdsFrom": refit["thresholds_from"],
        "refitModelSha256": refit["model_sha256"],
        "fiveSeedTrainOnly": aggregate["train_only"],
        "fiveSeedRefit": aggregate["refit"],
        "bootstrapScheme": primary["bootstrap_test"]["scheme"],
    }


def decision_counts(report: dict) -> dict:
    """Derive approve/review/block counts from the two validation thresholds.

    The review operating point is the validation F2 threshold (flagged =
    review + block); the block operating point is the validation >=95%
    precision threshold. Because review < block, the review-only band is the
    difference between the two points.
    """
    test = report["primary"]["train_only"]["test"]
    review = test["at_best_f2"]
    block = test["at_precision_95"]
    flagged = int(review["flagged"])
    blocked = int(block["flagged"])
    fraud_flagged = int(review["tp"])
    fraud_blocked = int(block["tp"])
    legit_flagged = int(review["fp"])
    legit_blocked = int(block["fp"])
    total_rows = int(report["data"]["rows"]["test"])
    total_fraud = int(report["data"]["fraud_rows"]["test"])
    if fraud_flagged + int(review["fn"]) != total_fraud:
        raise ValueError("test fraud count in operating point does not match dataset metadata")
    if fraud_blocked + int(block["fn"]) != total_fraud:
        raise ValueError("block fraud count in operating point does not match dataset metadata")
    review_only = flagged - blocked
    fraud_review_only = fraud_flagged - fraud_blocked
    legit_review_only = legit_flagged - legit_blocked
    if not (flagged >= blocked and fraud_flagged >= fraud_blocked and legit_flagged >= legit_blocked):
        raise ValueError("threshold ordering changed: review point must be a superset of block point")
    if review_only != fraud_review_only + legit_review_only:
        raise ValueError("inconsistent review-band counts in report")

    def reweighted(precision: float) -> float:
        data = report["data"]
        p_sim = sum(data["fraud_rows"].values()) / sum(data["rows"].values())
        # Assumed real prevalence used consistently by the published baseline
        # report and the frozen final-holdout reports for precision reweighting.
        p_real = 0.0029794950843778445
        w_pos = p_real / p_sim
        w_neg = (1.0 - p_real) / (1.0 - p_sim)
        num = precision * w_pos
        return num / (num + (1 - precision) * w_neg)

    precision_review = fraud_flagged / flagged if flagged else 0.0
    precision_block = fraud_blocked / blocked if blocked else 0.0
    precision_review_tier = fraud_review_only / review_only if review_only else 0.0
    return {
        "rows": total_rows,
        "fraudRows": total_fraud,
        "decisions": {
            "approve": total_rows - flagged,
            "review": review_only,
            "block": blocked,
        },
        "fraudFlaggedReviewOrBlock": fraud_flagged,
        "fraudBlocked": fraud_blocked,
        "fraudReviewOnly": fraud_review_only,
        "fraudMissed": total_fraud - fraud_flagged,
        "legitIncorrectlyFlagged": legit_flagged,
        "legitBlocked": legit_blocked,
        "legitReviewOnly": legit_review_only,
        "precisionAtReview": precision_review,
        "precisionAtBlock": precision_block,
        "precisionAtReviewTier": precision_review_tier,
        "reweightedPrecisionAtReview": reweighted(precision_review),
        "reweightedPrecisionAtBlock": reweighted(precision_block),
        "recallAtReview": fraud_flagged / total_fraud if total_fraud else 0.0,
        "eventLevel": {
            "events": review["n_events"],
            "recall": review["event_recall"],
        },
    }


def historical_walkforward() -> dict:
    """Authoritative historical 4-fold walk-forward evaluation.

    This evaluates the earlier 34-feature pipeline with the strict provenance
    drop list. It is context, not the final v3 held-out evaluation.
    """
    if not WALKFORWARD.exists():
        return {"source": str(WALKFORWARD), "note": "walkforward-report.json not found"}
    wf = load_json(WALKFORWARD)
    agg = wf["aggregate"]
    boot = wf["bootstrap"]

    def summary(key: str) -> dict:
        block = agg[key]
        return {
            "prAuc": block["pr_auc"],
            "rocAuc": block["roc_auc"],
            "review": {
                "rowPrecision": block["review_precision"],
                "rowRecall": block["review_recall"],
                "rowF1": block["review_f1"],
                "eventRecall": block["event_recall_review"],
                "eventPrecision": block["event_precision_review"],
            },
            "capacity": {
                "precision": block["capacity_precision"],
                "recall": block["capacity_recall"],
                "eventRecall": block["capacity_event_recall"],
            },
            "prAucCi95": boot[key]["pr_auc"]["ci95"],
            "reviewRowPrecisionCi95": boot[key]["review_precision"]["ci95"],
            "reviewRowRecallCi95": boot[key]["review_recall"]["ci95"],
            "eventRecallCi95": boot[key]["event_recall_review"]["ci95"],
        }

    return {
        "source": "tooling/models/evaluation/walkforward_eval.py",
        "report": "tooling/models/evaluation/runs/walkforward-report.json",
        "generatedAt": wf["meta"].get("generated_at"),
        "note": (
            "Historical 4-fold expanding-window walk-forward evaluation of the earlier "
            "34-feature pipeline (train = every row before the val month, val = month k, "
            "test = month k+1; test blocks are disjoint future months; thresholds "
            "validation-only per fold). It is distinct from the final v3 fixed-holdout "
            "evaluation above and is kept as context. Its 'no_scenario' variant uses the "
            "strict scenario_provenance.py drop list; an older partial 11-column ablation "
            "(keeping scenario-descendant columns) is superseded and is not quoted as the "
            "honest no-scenario result."
        ),
        "protocol": {
            "folds": wf["meta"].get("fold_scheme"),
            "modelConfig": wf["meta"].get("model_config"),
            "capacity": wf["meta"].get("capacity"),
            "bootstrap": wf["meta"].get("bootstrap"),
            "bootstrapSeed": 42,
            "resamples": 1000,
            "prevalence": wf["meta"].get("prevalence"),
            "featurePolicy": {
                "noScenarioDrop": wf["meta"]["feature_policy"]["no_scenario_drop"],
                "noScenarioRetained": wf["meta"]["feature_policy"]["no_scenario_retained"],
                "note": wf["meta"]["feature_policy"].get("note"),
            },
            "python": wf["meta"].get("python"),
        },
        "withScenario": summary("with_scenario"),
        "strictNoScenario": summary("no_scenario"),
    }


def main() -> None:
    if not SELECTION.exists():
        raise SystemExit(f"missing frozen selection: {SELECTION}")
    selection = load_json(SELECTION)
    reports = {vid: load_json(VERSIONS / vid / "report.json") for vid in VERSION_IDS}
    calibration = load_json(CALIBRATION)

    primary_report = reports[PRIMARY_VERSION]
    primary = primary_report["primary"]["train_only"]
    primary_refit = primary_report["primary"]["refit"]
    val = primary["val"]
    test = primary["test"]
    policies = primary["policies"]
    summary = version_summary(primary_report)
    counts = decision_counts(primary_report)
    partial = reports["v3_partial_noscenario"]
    strict = reports["v3_strict_noscenario"]
    partial_primary = partial["primary"]["train_only"]
    strict_primary = strict["primary"]["train_only"]

    versions = {vid: version_summary(reports[vid]) for vid in VERSION_IDS}
    versions[PRIMARY_VERSION]["serving"] = {
        "servedArtifact": "versions/v3_grid/model.cbm",
        "refitModel": "versions/v3_grid/refit_model.cbm",
        "thresholdsSource": "validation-only best-F2 (review) and precision>=95% (block)",
    }

    selected_cal = calibration["metadata"]["selected"]
    cal_metrics = primary["calibration"]["metrics"]
    cal_caveat = (
        "Isotonic minimized validation log loss and was selected before test scoring. "
        "On the held-out test split its log loss/Brier are worse than Platt and raw "
        f"(isotonic log loss {cal_metrics['test']['isotonic']['log_loss']:.6f}, "
        f"Brier {cal_metrics['test']['isotonic']['brier']:.6f}; raw log loss "
        f"{cal_metrics['test']['raw']['log_loss']:.6f}, Brier "
        f"{cal_metrics['test']['raw']['brier']:.6f}). Per the pre-registered validation-only "
        "selection protocol the selected calibrator is kept and this caveat is reported "
        "rather than switching calibrators post hoc using test labels. Thresholds stay on "
        "the raw score because every calibrator is monotone."
    )

    report = {
        "model": (
            f"trustpay-fraud-catboost (CatBoost, {primary_report['n_features']}-feature "
            f"{PRIMARY_VERSION}, versions/{PRIMARY_VERSION}/model.cbm)"
        ),
        "modelVersion": "trustpay-fraud-catboost/2026-12-15-v3-grid",
        "data": "qr_payments_algeria.parquet (simulated, calibrated on Algerian aggregates)",
        "protocol": {
            "split": "temporal: train Jan-May (180991 rows / 1596 fraud), val Jun-Jul (80168 / 762), test Aug-Oct (138841 / 1327)",
            "selection": selection["protocol"],
            "selectionFile": "tooling/models/improvement/configs/final_selection.json",
            "primaryVersion": selection["primary_version"],
            "finalHoldoutScript": "tooling/models/improvement/final_holdout_eval.py",
            "reportDirectory": "tooling/models/improvement/versions",
            "thresholdsChosenOn": "validation only (raw score)",
            "reviewThreshold": "F2-optimal on validation",
            "blockThreshold": "smallest validation threshold with precision >= 95%",
            "capacity": test["capacity_0p5"]["capacity"],
            "refit": "5 seeds train-only with early stopping on validation; refit train+val at fixed iterations with threshold decisions from the train-only validation scores",
            "bootstrap": {
                "scheme": primary["bootstrap_test"]["scheme"],
                "nResamples": primary["bootstrap_test"]["n_resamples"],
                "seed": primary["bootstrap_test"]["seed"],
                "nPositiveEvents": primary["bootstrap_test"]["n_positive_events"],
                "nNegativeDays": primary["bootstrap_test"]["n_negative_days"],
            },
            "collusionGridConstants": primary_report["collusion_grid_constants"],
            "collusionGridNote": (
                "collusion_grid_flag/collusion_grid_resid measure alignment of (channel, amount) "
                "to a per-channel 1000-DZD lattice whose effective scale g and half-width were "
                "fitted from train-split merchant-collusion seed rows only; they are "
                "scenario-signature-derived features and are excluded from both ablations."
            ),
        },
        "thresholds": {
            "review": policies["best_f2"]["thr"],
            "block": policies["precision_95"]["thr"],
            "bestF1": policies["best_f1"]["thr"],
        },
        "validation": {
            "prAuc": val["pr_auc"],
            "rocAuc": val["roc_auc"],
            "reviewF2": policies["best_f2"]["val_best_f2"],
            "blockPrecision": policies["precision_95"]["val_point"]["precision"],
            "bestF1": policies["best_f1"]["val_best_f1"],
            "probability": probability_block(val["probability"]),
            "operatingPoints": {
                "reviewBestF2": val["at_best_f2"],
                "blockPrecision95": val["at_precision_95"],
                "bestF1": val["at_best_f1"],
            },
        },
        "test": {
            **counts,
            "prAuc": test["pr_auc"],
            "rocAuc": test["roc_auc"],
            "prAucBootstrap": primary["bootstrap_test"]["pr_auc"],
            "rocAucBootstrap": primary["bootstrap_test"]["roc_auc"],
            "brier": test["brier"],
            "logLoss": test["log_loss"],
            "ece": test["ece"],
            "pAtCapacity": test["capacity_0p5"]["precision"],
            "rAtCapacity": test["capacity_0p5"]["recall"],
            "capacity0p5": test["capacity_0p5"],
            "operatingPoints": {
                "reviewBestF2": test["at_best_f2"],
                "blockPrecision95": test["at_precision_95"],
                "bestF1": test["at_best_f1"],
            },
            "scenarioRecallAtBestF1": test["scenario_recall_at_best_f1"],
            "scenarioRecallAtPrecision95": test["scenario_recall_at_precision_95"],
            "recallAtFpr": {
                "0.001": test["recall_at_fpr_0_001"],
                "0.005": test["recall_at_fpr_0_005"],
                "0.01": test["recall_at_fpr_0_01"],
                "0.02": test["recall_at_fpr_0_02"],
            },
            "refit": {
                **summary["refitTest"],
                "thresholdsFrom": primary_refit["thresholds_from"],
                "modelSha256": primary_refit["model_sha256"],
            },
            "fiveSeedTrainOnly": summary["fiveSeedTrainOnly"],
            "fiveSeedRefit": summary["fiveSeedRefit"],
        },
        "servingCalibration": {
            "metadata": calibration["metadata"],
            "calibrators": {
                "platt": calibration["calibrators"]["platt"],
                "isotonic": {
                    "n_knots": calibration["calibrators"]["isotonic"]["n_knots"],
                },
            },
            "selected": selected_cal,
            "validationMetrics": cal_metrics["val"],
            "testMetrics": cal_metrics["test"],
            "prevalence": calibration["prevalence"],
            "thresholdReconciliation": calibration["reconciliation"],
            "selectionCaveat": cal_caveat,
        },
        "hardCase": {
            "threshold": test["at_best_f1"]["thr"],
            "thresholdName": "best-F1 validation threshold",
            **test["hard_case_at_best_f1"],
        },
        "hardCaseAblations": {
            "partialNoScenario": {
                "threshold": partial_primary["test"]["at_best_f1"]["thr"],
                "nFeatures": partial["n_features"],
                **partial_primary["test"]["hard_case_at_best_f1"],
            },
            "strictNoScenario": {
                "threshold": strict_primary["test"]["at_best_f1"]["thr"],
                "nFeatures": strict["n_features"],
                **strict_primary["test"]["hard_case_at_best_f1"],
            },
        },
        "hardCaseNote": (
            "With the scenario-generated and scenario-derived fields (including the "
            "train-fitted collusion amount lattice) the 48-feature model separates the hard "
            "case almost perfectly at its validation best-F1 threshold (hardCase). Under the "
            "37-feature PARTIAL ablation the fraud and legitimate new-device burst slices are "
            "both mostly flagged (hardCaseAblations.partialNoScenario), and the label is "
            "optimistic because the partial ablation still keeps scenario-mutated raw fields "
            "(amount, channel, hour, device age, failed PINs). Under the 6-feature STRICT "
            "scenario-provenance ablation the fraud burst slice is not flagged at all "
            "(hardCaseAblations.strictNoScenario), consistent with near-chance headline "
            "ranking: the shape alone carries essentially no transferable signal in this "
            "simulation, so a human must review it."
        ),
        "simulatedAnalystDispositions": {
            "source": "simulated",
            "note": (
                "Not regenerated for the v3 report: c1_report.py now reads frozen report JSON "
                "only and does not load per-row test labels. The previous noisy-analyst toy "
                "counts were illustrative, never human ground truth, and are not part of the "
                "v3 model metrics."
            ),
        },
        "versions": versions,
        "ablation": {
            "strict": {
                "version": "v3_strict_noscenario",
                "label": "Strict scenario-provenance ablation (6 retained features)",
                "features": strict["features"],
                "notes": strict["notes"],
                "nFeatures": strict["n_features"],
                "validation": versions["v3_strict_noscenario"]["validation"],
                "test": versions["v3_strict_noscenario"]["test"],
                "refitTest": versions["v3_strict_noscenario"]["refitTest"],
                "fiveSeedTrainOnly": versions["v3_strict_noscenario"]["fiveSeedTrainOnly"],
                "fiveSeedRefit": versions["v3_strict_noscenario"]["fiveSeedRefit"],
                "dropList": "tooling/models/evaluation/scenario_provenance.py NO_SCENARIO_DROP",
            },
            "partial": {
                "version": "v3_partial_noscenario",
                "label": "Partial operational ablation (37 features, no named scenario columns)",
                "notes": partial["notes"],
                "nFeatures": partial["n_features"],
                "isTrueNoScenario": False,
                "validation": versions["v3_partial_noscenario"]["validation"],
                "test": versions["v3_partial_noscenario"]["test"],
                "refitTest": versions["v3_partial_noscenario"]["refitTest"],
                "fiveSeedTrainOnly": versions["v3_partial_noscenario"]["fiveSeedTrainOnly"],
                "fiveSeedRefit": versions["v3_partial_noscenario"]["fiveSeedRefit"],
            },
            "disclaimer": (
                "Only the strict scenario-provenance ablation is the true no-scenario lower "
                "bound. It drops every scenario-descendant column (including device_is_new, "
                "*_1h velocity aggregates, derived ratios, raw amount/channel/IP/device-age/"
                "hour/failed-PIN fields, calendar fields and the collusion lattice features). "
                "The 37-feature partial ablation drops only named scenario columns, pure "
                "derived features and month_idx; it keeps scenario-mutated raw fields, so its "
                "~0.57 test PR-AUC is optimistic and must not be quoted as the no-scenario "
                "production expectation."
            ),
        },
        "historicalWalkForward": historical_walkforward(),
        "caveats": [
            "Simulated data: market aggregates are real, transaction rows, fraud labels and scenarios are not observed payments.",
            (
                f"The full {primary_report['n_features']}-feature v3_grid model uses scenario-generated and "
                "scenario-derived fields, including a train-fitted collusion amount lattice, so "
                f"its test PR-AUC {test['pr_auc']:.4f} is an optimistic ceiling, not a production expectation."
            ),
            (
                f"The true no-scenario variant is the 6-feature strict scenario-provenance ablation "
                f"(5-seed train-only test PR-AUC {versions['v3_strict_noscenario']['fiveSeedTrainOnly']['test_pr_auc']['mean']:.6f} "
                f"+/- {versions['v3_strict_noscenario']['fiveSeedTrainOnly']['test_pr_auc']['std']:.6f}, "
                f"ROC-AUC {versions['v3_strict_noscenario']['fiveSeedTrainOnly']['test_roc_auc']['mean']:.6f}), "
                "near chance in this simulation and not a deployable model. The 37-feature partial "
                f"ablation (test PR-AUC {partial_primary['test']['pr_auc']:.4f}) is optimistic because it keeps "
                "scenario-mutated raw fields and must not be quoted as the honest no-scenario result."
            ),
            (
                "Serving calibration was fit on validation only; isotonic was selected on validation "
                "log loss and kept per the pre-registered protocol even though its held-out test "
                "log loss/Brier are worse than Platt and raw. Thresholds remain on the raw score."
            ),
            "Thresholds and version/feature choices were fixed on train/validation rows before the single held-out test evaluation; the test split was never used for selection.",
            "Row metrics are burst-inflated; event-level recall is reported alongside.",
            "A review flag is a candidate, not a confirmed fraud; only a human disposition confirms one.",
            "Prevalence is oversampled (0.92% in the simulation vs assumed 0.30% real); reweighted precision is reported for the review/block operating points.",
            "The historicalWalkForward block is context from an earlier 4-fold protocol and 34-feature pipeline, not the final v3 held-out result.",
        ],
    }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    t = report["test"]
    print(
        json.dumps(
            {
                "model": report["model"],
                "thresholds": report["thresholds"],
                "validation": {
                    k: report["validation"][k] for k in ("prAuc", "rocAuc", "reviewF2", "blockPrecision")
                },
                "test": {
                    "rows": t["rows"],
                    "fraudRows": t["fraudRows"],
                    "prAuc": t["prAuc"],
                    "rocAuc": t["rocAuc"],
                    "decisions": t["decisions"],
                    "fraudFlaggedReviewOrBlock": t["fraudFlaggedReviewOrBlock"],
                    "fraudMissed": t["fraudMissed"],
                    "legitIncorrectlyFlagged": t["legitIncorrectlyFlagged"],
                    "eventRecall": t["eventLevel"]["recall"],
                    "refitPrAuc": t["refit"]["prAuc"],
                },
                "strictNoScenarioFiveSeedPrAuc": versions["v3_strict_noscenario"]["fiveSeedTrainOnly"][
                    "test_pr_auc"
                ],
                "partialNoScenarioTestPrAuc": partial_primary["test"]["pr_auc"],
            },
            indent=2,
        )
    )
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
