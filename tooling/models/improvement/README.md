# TrustPay CatBoost fraud model improvement

This directory contains the validation-only improvement loop for the TrustPay
QR-payment CatBoost fraud detector. The final served model is the 48-feature
`v3_grid` version (`configs/final_selection.json`, primary seed 42, Depthwise
CatBoost, 3,000 max iterations, learning rate 0.05, early stopping on
validation). The full metrics, bootstrap CIs, calibration caveat, ablation
tables and version history are in [`FINAL_REPORT.md`](./FINAL_REPORT.md);
external benchmark context is in [`BENCHMARK_RESEARCH.md`](./BENCHMARK_RESEARCH.md).

## Headline (held-out test split, Aug–Oct 2026)

- Rows / fraud rows: 138,841 / 1,327; 407 fraud events.
- `v3_grid` primary test PR-AUC **0.96608** (95% bootstrap CI 0.95705–0.97368),
  ROC-AUC **0.99710** (CI 0.99533–0.99829), Brier 0.00091774, log loss
  0.00458829, ECE 0.00032090.
- 5-seed train-only test PR-AUC **0.96548 +/- 0.00044**; primary refit
  (train+validation) test PR-AUC **0.96688** (CI 0.95775–0.97439; 5-seed refit
  mean 0.96679 +/- 0.00018).
- Validation-only serving thresholds: review `0.102045` (F2-optimal), block
  `0.297843` (precision >= 95%). At these thresholds on test: 1,247 of 1,327
  fraud rows flagged (80 missed), 136 of 137,514 legitimate rows flagged
  (56 blocked, 80 review-only), event recall 0.88943 (362/407), precision
  0.9017 at review / 0.9566 at block (reweighted to assumed real prevalence:
  0.7466 / 0.8762).
- **Honest no-scenario result:** `v3_strict_noscenario` (6 provenance-retained
  features) test PR-AUC **0.01032** (CI 0.00902–0.01238), ROC-AUC 0.51224,
  5-seed mean **0.01010 +/- 0.00056**, refit 0.01028 — near chance. The
  48-feature 0.96608 score is an optimistic simulation ceiling because it uses
  scenario-generated/scenario-derived fields, including a train-fitted collusion
  amount lattice.
- `v3_partial_noscenario` (37 features) test PR-AUC **0.57163** is a partial
  operational ablation that keeps scenario-mutated raw fields; it is **not** the
  true no-scenario result and must not be quoted as a production expectation.
- Calibration was fit on validation only (80,168 rows, `testRowsUsedInFit=false`);
  isotonic (36 knots) was selected before test scoring on validation log loss,
  but its held-out test log loss/Brier are worse than Platt/raw. The
  pre-registered selection is kept and the caveat disclosed; thresholds stay on
  the raw score because calibrators are monotone.

## Protocol (no test leakage)

- `harness.py` drops test rows before feature building and exposes the
  validation-only feature/metric helpers. Code `split` is temporal: train
  Jan–May (180,991 / 1,596 fraud), validation Jun–Jul (80,168 / 762), test
  Aug–Oct (138,841 / 1,327). All fit statistics (channel amount z-scores,
  frequency counts, calibration, thresholds, collusion lattice constants) are
  fit on training/validation rows only.
- `run_experiments.py` and `temporal_validation.py` evaluate candidate feature
  sets and expanding-month temporal folds inside Jan–Jul. Selection used 5-seed
  validation means plus temporal-fold stability only.
- `configs/final_selection.json` freezes the four final versions and the
  pre-registered primary `v3_grid` before `final_holdout_eval.py` runs the
  single test evaluation. `final_holdout_eval.py` trains 5 seeds with early
  stopping on validation, evaluates the frozen primary on test once, refits
  train+validation at fixed iterations, computes stratified bootstrap CIs
  (fraud rows resampled by event, legitimate rows by calendar day), scenario
  recall, hard-case slices and calibration metrics, and writes `versions/`.
- `calibrate_serving.py` fits Platt/isotonic calibrators on validation only and
  writes `calibration_artifact.json` with threshold reconciliation notes.

## Files

- `FINAL_REPORT.md` — authoritative metrics, CIs, ablation tables, calibration
  caveat, version history, artifact map and reproduction commands.
- `BENCHMARK_RESEARCH.md` — external fraud-detection benchmark context and how
  its protocol lessons map onto TrustPay's calibrated simulation.
- `configs/` — frozen experiment configs, including `final_selection.json`
  (the pre-registered four final versions and primary selection).
- `versions/` — frozen final artifacts per version:
  `v2_ratios`, `v3_grid`, `v3_partial_noscenario`, `v3_strict_noscenario`.
  Each contains `config.json`, `feature_importance.csv`, `model.cbm`,
  `model.json`, `refit_feature_importance.csv`, `refit_model.cbm`,
  `refit_model.json`, `report.json` and score arrays (`*.npy`, local only;
  excluded from the HF upload). `versions/summary.json` aggregates the frozen
  reports and `versions/collusion_grids.json` records the collusion lattice
  constants.
- `baseline/` — archived published 34-feature baseline model/report/README
  (`best_model.cbm`, `best_report.json`, `README.md`).
- `harness.py`, `run_experiments.py`, `temporal_validation.py`,
  `final_holdout_eval.py`, `calibrate_serving.py` — validation-only training,
  feature, temporal-fold, final-holdout and serving-calibration code.
- `calibration_artifact.json` — validation-only calibration output; identical
  bytes are embedded in the serving artifact
  `packages/services/src/risk/fraud/artifacts/trustpay-fraud-calibration.json`.
- `manifest.json` — SHA-256 hashes and sizes for frozen model/report artifacts,
  baseline archive, serving bundle and scripts.
- `train.py` / `ultron_runtime.py` — legacy Ultron runtime starter example from
  the initial project scaffold; they are not used by the final model pipeline.
- Other `*.py` helpers (`diagnose_baseline.py`, `probe_collusion.py`,
  `check_fold_grids.py`, `summarize_runs.py`, etc.) are exploratory scripts from
  the improvement loop. Auxiliary exporters/reporters live in
  `../catboost/` (`export_serving_bundle.py`, `make_golden_fixture.py`,
  `c1_report.py`, `push_to_hf.py`).

## Reproduce

```bash
# Final frozen selection + validation-only calibration (Ultron env: catboost,
# scikit-learn, pandas, numpy; test is evaluated once by final_holdout_eval):
cd tooling/models/improvement
python -u final_holdout_eval.py
python -u calibrate_serving.py

# Serving bundle / golden fixture / offline JSON report:
cd ../catboost
python export_serving_bundle.py \
  --version-dir ../improvement/versions/v3_grid \
  --no-scenario-report ../improvement/versions/v3_strict_noscenario/report.json
python make_golden_fixture.py
python c1_report.py

# Hugging Face upload (staged from frozen artifacts; uses local HF token/session):
cd ../../..
python tooling/models/catboost/push_to_hf.py \
  --repo-id aymenmerabta12/trustpay-fraud-catboost
```

The serving-side feature builder/runtime and golden fixture live in
`packages/services/src/risk/fraud/` and
`packages/services/tests/fixtures/catboost-golden.json`; repository docs are
`docs/trustpay/FRAUD-DETECTION.md` and `docs/trustpay/fraud-evaluation.json`.
