---
library_name: catboost
tags:
  - tabular-classification
  - fraud-detection
  - catboost
  - algeria
  - qr-payments
---

# trustpay fraud detector (CatBoost) — v3_grid

CatBoost fraud classifier trained on the **simulated** Algerian QR-payment
dataset (`qr_payments_algeria.parquet`, 400,000 rows, 2026-01-01 to 2026-10-31,
0.9213% fraud; oversampled ~3.09x versus an assumed real 0.29795% prevalence).
Temporal split: train Jan–May (180,991 rows / 1,596 fraud), validation Jun–Jul
(80,168 / 762), held-out test Aug–Oct (138,841 / 1,327; 407 fraud events). This
is a calibrated simulation, not observed transactions.

Model version: `trustpay-fraud-catboost/2026-12-15-v3-grid`. Top-level
`best_model.cbm` is the frozen 48-feature `v3_grid` primary seed-42 train-only
model (SHA-256
`8294b39d3ab06d05629fb74df98efa974395709100977986f4cadc2e3820dcd2`); the refit
train+validation model and all earlier/final versions are in `versions/`.

## Model

- Algorithm: CatBoost, Depthwise growth, 3,000 max iterations, learning rate
  0.05, early stopping on validation (`od_wait=250`), CPU.
- Target: `is_fraud`.
- Features (48 = 41 numeric + 7 categorical): the published 34 features
  (channel, amount, merchant sector/wilaya, payer home wilaya, IP wilaya,
  mismatch flags, device OS/age, hour/calendar features, failed PINs,
  backward-only 1-hour velocity aggregates) plus 14 engineered features:
  12 train-derived velocity-shape / amount-ratio / device-age features and
  2 collusion amount-lattice features (`collusion_grid_flag`,
  `collusion_grid_resid`) fit from train-split merchant-collusion seed rows
  only (effective per-channel 1000-DZD lattice scales: internet 0.978755,
  mobile 0.985864, p2p 0.996916, tpe 0.998406). Raw identifiers, timestamps,
  split metadata, scenario labels and labels are excluded.
- Serving thresholds are chosen on validation only (raw score): review
  `0.10204489950650565` (F2-optimal), block `0.2978428342191232` (smallest
  validation threshold with precision >= 95%). Validation best-F1 threshold is
  `0.48422769582095`.
- Serving calibration was fit on validation only (80,168 rows,
  `testRowsUsedInFit=false`); see the calibration caveat below.

## Held-out results (test split, Aug–Oct)

| Metric                      | `v3_grid` primary seed 42            | 5-seed train-only mean | Refit train+val primary                                  |
| --------------------------- | ------------------------------------ | ---------------------- | -------------------------------------------------------- |
| Test PR-AUC                 | **0.96608** (95% CI 0.95705–0.97368) | 0.96548 +/- 0.00044    | 0.96688 (CI 0.95775–0.97439; 5-seed 0.96679 +/- 0.00018) |
| Test ROC-AUC                | 0.99710 (CI 0.99533–0.99829)         | 0.99709 +/- 0.00059    | 0.99757 (5-seed 0.99738 +/- 0.00030)                     |
| Validation PR-AUC / ROC     | 0.96665 / 0.99706                    | —                      | —                                                        |
| Test Brier / log loss / ECE | 0.00091774 / 0.00458829 / 0.00032090 | —                      | —                                                        |

At served thresholds on test: 1,247 of 1,327 fraud rows flagged (80 missed);
136 of 137,514 legitimate rows flagged (56 blocked, 80 review-only); precision
0.9017 at review / 0.9566 at block (reweighted to assumed real prevalence
0.7466 / 0.8762); recall 0.9397 / 0.9292; event recall 0.8894 (362/407). The
review band is narrow (94 rows, 14 fraud). At the validation best-F1 threshold:
precision 0.9697, recall 0.9171, F1 0.9427, event recall 0.8428.

Version comparison (primary seed 42 test PR-AUC): published 34-feature baseline
0.93137; `v2_ratios` (46f) 0.93549; `v3_grid` (48f) 0.96608;
`v3_partial_noscenario` (37f, **partial not honest no-scenario**) 0.57163;
`v3_strict_noscenario` (6f, **true no-scenario provenance ablation**) 0.01032
(5-seed mean 0.01010 +/- 0.00056; ROC-AUC 0.51224; refit 0.01028).

## Honest evaluation notes

- **No-scenario caveat that matters most:** the 48-feature model uses
  scenario-generated and scenario-derived fields, including a train-fitted
  collusion amount lattice, so the headline 0.96608 PR-AUC is an optimistic
  simulation ceiling, not a production expectation. The true no-scenario
  variant is the 6-feature strict provenance ablation
  (`v3_strict_noscenario`, dropping every column descended from a scenario
  mutation via `tooling/models/evaluation/scenario_provenance.py`), which is
  near chance (test PR-AUC 0.01032, 5-seed 0.01010 +/- 0.00056; ROC-AUC
  0.51224). Quote that strict number as the honest no-scenario baseline; it is
  not a deployable model. The 37-feature `v3_partial_noscenario` result
  (0.57163) keeps scenario-mutated raw fields (amount, channel, IP, device
  age, failed PINs, hour) and is optimistic, not the honest no-scenario result.
- **Calibration caveat:** isotonic (36 knots) was selected over Platt on
  validation log loss before test scoring, but on held-out test its log loss
  (0.005761) and Brier (0.000939) are worse than Platt (0.004576 / 0.000918)
  and raw (0.004588 / 0.000918). Per the pre-registered validation-only
  selection protocol isotonic is kept and the caveat is reported rather than
  switching post hoc using test labels. All calibrators are monotone, so
  thresholds remain on the raw score.
- **No test-set tuning:** all four final versions were frozen in
  `configs/final_selection.json` before the single held-out test evaluation.
  Selection used train/validation rows only (5-seed validation means plus
  expanding-month temporal folds inside Jan–Jul); test rows/labels were never
  used for feature selection, tuning, thresholds or version choice.
- Fraud prevalence is oversampled; reweight for production expectations.
  Row metrics are burst-inflated; event-level recall is reported alongside.
- Historical context from the earlier 34-feature pipeline: 4-fold walk-forward
  with-scenario PR-AUC 0.92282 versus strict no-scenario 0.01057 (95% CI
  0.00949–0.01301; ROC-AUC 0.51373); fixed-split baseline strict ablation
  0.00941 (5-seed mean). These predate the v3 final holdout and are kept as
  context only.

## Files

- `best_model.cbm`, `best_model.json` – frozen `v3_grid` primary model
  (CatBoost binary model and JSON binary-tree export).
- `best_report.json` – full frozen `v3_grid` report (primary and 5-seed
  validation/test metrics, operating points, CIs, scenario/hard-case slices,
  calibration metrics).
- `best_feature_importance.csv` – feature ranking; `model_config.json` –
  frozen training config and feature spec.
- `calibration_artifact.json` – validation-only serving calibration artifact
  (Platt/isotonic parameters, validation metrics, prevalence mapping, threshold
  reconciliation).
- `serving_bundle.json` – exported in-process TypeScript runtime bundle
  (`packages/services/src/risk/fraud/artifacts/trustpay-fraud-catboost.json`).
- `versions/{v2_ratios,v3_grid,v3_partial_noscenario,v3_strict_noscenario}/` –
  frozen per-version `model.cbm`, `model.json`, `refit_model.cbm`,
  `refit_model.json`, `report.json`, `config.json` and feature importance CSVs,
  plus `versions/summary.json` and `versions/collusion_grids.json`. Score `.npy`
  arrays are local scratch and are not uploaded.
- `baseline/` – archived published 34-feature baseline (`best_model.cbm`,
  `best_report.json`, `best_feature_importance.csv`, `metrics.jsonl`,
  `train_catboost.py`, old model card README).
- `configs/` – frozen experiment/selection configs (including
  `final_selection.json`).
- `scripts/` – final training/evaluation/calibration/export/reporting/upload
  code (`final_holdout_eval.py`, `calibrate_serving.py`, `harness.py`,
  `export_serving_bundle.py`, `make_golden_fixture.py`, `c1_report.py`,
  `push_to_hf.py`, `scenario_provenance.py`, `cat_feature_hashes.json`, etc.).
- `FINAL_REPORT.md`, `manifest.json`, `docs/FRAUD-DETECTION.md`,
  `docs/BENCHMARK_RESEARCH.md`, `docs/fraud-evaluation.json` – full report,
  SHA-256 manifest, serving/policy documentation, benchmark context and
  machine-readable benchmark report.
