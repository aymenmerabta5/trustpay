# TrustPay fraud CatBoost improvement — final report

Date: 2026-12-15

This report records the complete improvement loop for the TrustPay QR-payment
fraud detector (`aymenmerabta12/trustpay-fraud-catboost`). The model stays a
CatBoost classifier trained on the existing simulated Algerian QR dataset; no
external data, no test-set tuning and no non-CatBoost model family were used.
Every selected version was frozen before the single held-out test evaluation of
`configs/final_selection.json`.

## 1. Result in one table

Held-out test split = Aug–Oct, 138,841 rows / 1,327 fraud rows / 407 fraud
events. "Primary" is the pre-registered primary seed (42) trained on Jan–May
with early stopping on Jun–Jul validation. "5-seed" aggregates seeds
42, 7, 13, 21, 2024 under the same train/validation protocol. "Refit" retrains
the primary seed on train+validation at fixed iterations and applies thresholds
chosen from train-only validation scores (test is never used for thresholds).

| Artifact / version                                          | Features | Val PR-AUC  | Test PR-AUC (primary) | 95% bootstrap CI      | Test ROC-AUC | 5-seed test PR-AUC      | Refit test PR-AUC (primary / 5-seed mean) |
| ----------------------------------------------------------- | -------- | ----------- | --------------------- | --------------------- | ------------ | ----------------------- | ----------------------------------------- |
| Published baseline (`baseline/best_model.cbm`)              | 34       | 0.93711     | 0.93137               | — (historical report) | 0.98739      | 0.93140 +/- 0.00033     | 0.93292 (5-seed mean)                     |
| `v2_ratios` (velocity/device ratios)                        | 46       | 0.94206     | 0.93549               | 0.92306–0.94619       | 0.98808      | 0.93547 +/- 0.00046     | 0.93848 / 0.93805                         |
| **`v3_grid` (pre-registered primary, served)**              | **48**   | **0.96665** | **0.96608**           | **0.95705–0.97368**   | **0.99710**  | **0.96548 +/- 0.00044** | **0.96688 / 0.96679**                     |
| `v3_partial_noscenario` (partial ablation; NOT no-scenario) | 37       | 0.61602     | 0.57163               | 0.51398–0.62484       | 0.92830      | 0.57361 +/- 0.00495     | 0.58915 / 0.58507                         |
| `v3_strict_noscenario` (true provenance ablation)           | 6        | 0.01125     | 0.01032               | 0.00902–0.01238       | 0.51224      | 0.01010 +/- 0.00056     | 0.01028 / 0.01012                         |

Bootstrap CIs are stratified 1,000-resample percentile intervals with seed 42
(fraud rows resampled by event; legitimate rows by calendar day). The baseline
row is the published baseline report; it predates the frozen v3 protocol and is
kept for comparison, not re-scored under the final seed sweep.

The validation-only selection evidence behind `v3_grid` was stronger than the
ratio-only version: multi-seed validation PR-AUC 0.96594 +/- 0.0005 versus
0.94114 +/- 0.0010, and expanding-month temporal-fold mean AP 0.96161 (best of
the finalists; `v2_ratios` 0.93391). Test was read once for the four frozen
versions after that selection.

## 2. Protocol and leakage control

- **Dataset:** `tooling/data_collecting` output
  `qr_payments_algeria.parquet` (400,000 rows, 2026-01-01 to 2026-10-31,
  0.9213% fraud; oversampled ~3.09x versus the assumed real 0.29795% prevalence).
  This is a calibrated simulation, not observed transactions.
- **Temporal split:** train Jan–May = 180,991 rows / 1,596 fraud; validation
  Jun–Jul = 80,168 rows / 762 fraud; test Aug–Oct = 138,841 rows / 1,327 fraud.
  Feature statistics such as channel amount z-scores, identifiers, timestamps,
  scenario labels and labels are excluded or fit on training rows only.
- **Frozen final selection:** `configs/final_selection.json` pre-registered the
  four versions and the primary version before running
  `final_holdout_eval.py`. Hyperparameters for every final version: CatBoost
  Depthwise, 3,000 iterations max, learning rate 0.05, early stopping
  `od_wait=250`, seed 42 (plus the four other seeds), CPU.
- **Thresholds:** chosen on validation only from the raw primary train-only
  model scores. Test never enters threshold selection.
  - review (served) = F2-optimal validation threshold (recall-leaning)
  - block (served) = smallest validation threshold with precision >= 95%
  - best-F1 validation threshold reported to match the published baseline.
- **Refit evaluation:** 5 seeds train-only with early stopping on validation;
  refit retrains on train+validation at the train-only fixed iteration budget
  and reuses thresholds derived from train-only validation.
- **Historical walk-forward report:** the earlier 4-fold expanding-window
  evaluation (`tooling/models/evaluation/runs/walkforward-report.json`) used a
  34-feature pipeline and is kept as historical context, distinct from the v3
  fixed-holdout numbers above.

## 3. Final serving model: `v3_grid` (48 features)

Artifact: `versions/v3_grid/model.cbm` (served primary seed 42, SHA-256
`8294b39d3ab06d05629fb74df98efa974395709100977986f4cadc2e3820dcd2`);
`versions/v3_grid/refit_model.cbm` (SHA-256
`d6923c8e4e7e18c0c606a99e08038589b749d3f1a5e050d82162b0aa7864b839`).
JSON model exports (`model.json` / `refit_model.json`) are shipped for the
TypeScript serving bundle; `save_model(format="python")` does not support
Depthwise trees, so the exporter uses CatBoost's JSON binary-tree format.

### 3.1 Features

The 48 features extend the published baseline 34 features with 14 engineered
features (all fit or computed per row using training-derived layout constants
only):

- 12 velocity-shape / amount-ratio / device-age features:
  `payer_amt_per_txn_1h`, `amt_vs_payer_avg_1h`, `merchant_over_device_1h`,
  `merchant_over_payer_1h`, `payer_over_device_1h`, `velocity_sum_excess`,
  `velocity_nonpayer_max`, `payer_device_count_diff`,
  `merchant_device_count_diff`, `device_age_log`, `device_age_lt2`,
  `device_age_lt30`.
- 2 collusion amount-lattice features: `collusion_grid_flag`,
  `collusion_grid_resid`. For each channel, a 1,000-DZD lattice scale `g` and
  feasible half-width are estimated from train-split merchant-collusion seed
  rows only:
  `k = max(1, rint(amount_dzd / (1000 * g)))`,
  `resid = abs(amount_dzd - 1000 * k * g)`,
  `tol = 0.007 + 1000 * k * half_width`,
  `collusion_grid_flag = (resid <= tol)`,
  `collusion_grid_resid = min(resid, 5)`.
  Constants frozen from train rows: internet `g=0.9787550943396226`,
  half_width `9.433962255833706e-08`, `n_seed=14`; mobile `g=0.98586375`,
  half_width `1.250000000008189e-06`, `n_seed=16`; p2p
  `g=0.9969157671568627`, half_width `1.715686270831185e-08`, `n_seed=17`;
  tpe `g=0.9984056790123457`, half_width `6.172839511764394e-08`,
  `n_seed=3`.
  These two features are scenario-signature-derived from the simulation's
  collusion lattice; they are not label-derived and are excluded from both
  no-scenario ablations.

Categorical features remain `channel`, `merchant_sector_naa`,
`merchant_wilaya`, `scf_revenue_account`, `payer_home_wilaya`, `ip_wilaya`,
`device_os`; the other 41 features are numeric.

### 3.2 Validation and test metrics (primary seed 42)

| Metric                                             | Validation    | Test                                                               |
| -------------------------------------------------- | ------------- | ------------------------------------------------------------------ |
| Rows / fraud rows                                  | 80,168 / 762  | 138,841 / 1,327                                                    |
| PR-AUC                                             | 0.966655      | 0.966076                                                           |
| ROC-AUC                                            | 0.997061      | 0.997098                                                           |
| PR-AUC 95% bootstrap CI                            | —             | 0.957045–0.973678                                                  |
| ROC-AUC 95% bootstrap CI                           | —             | 0.995328–0.998286                                                  |
| Brier score                                        | 0.00092378    | 0.00091774                                                         |
| Log loss                                           | 0.00454964    | 0.00458829                                                         |
| 10-bin ECE                                         | 0.00030980    | 0.00032090                                                         |
| Best iteration / fit seconds                       | 211 / 55.42 s | —                                                                  |
| 5-seed test PR-AUC                                 | —             | 0.96548 +/- 0.00044                                                |
| 5-seed test ROC-AUC                                | —             | 0.99709 +/- 0.00059                                                |
| 5-seed refit test PR-AUC                           | —             | 0.96679 +/- 0.00018 (primary refit 0.966877, CI 0.957747–0.974393) |
| 5-seed refit test ROC-AUC                          | —             | 0.99738 +/- 0.00030 (primary refit 0.997568)                       |
| Refit test PR-AUC (primary seed 42)                | —             | 0.966877                                                           |
| Recall at fixed FPR 0.001 / 0.005 / 0.01 / 0.02    | —             | 0.93971 / 0.96307 / 0.97212 / 0.97664                              |
| Precision at fixed FPR 0.001 / 0.005 / 0.01 / 0.02 | —             | 0.90036 / 0.65005 / 0.48387 / 0.32024                              |

The fixed-FPR precision numbers are in the frozen `versions/v3_grid/report.json`
raw metrics. Validation PR-AUC/ROC-AUC improved over the published baseline
(0.93711 / 0.98719); the improvement is driven by the new velocity-shape,
device-age and collusion-lattice features.

### 3.3 Thresholds and operating points

Served thresholds (stored in the serving bundle and calibration artifact):
review = `0.10204489950650565` (validation F2-optimal), block =
`0.2978428342191232` (validation precision >= 95%). Best-F1 threshold =
`0.48422769582095`.

| Operating point (validation-chosen)  | Val precision | Val recall | Val F1  | Val event recall  | Test precision | Test recall | Test F1 | Test flagged / TP / FP | Test event recall | Test reweighted precision |
| ------------------------------------ | ------------- | ---------- | ------- | ----------------- | -------------- | ----------- | ------- | ---------------------- | ----------------- | ------------------------- |
| Review = best-F2 (`0.1020449`)       | 0.90464       | 0.94619    | 0.92495 | 0.89540 (214/239) | 0.90166        | 0.93971     | 0.92030 | 1,383 / 1,247 / 136    | 0.88943 (362/407) | 0.74664                   |
| Block = precision>=95% (`0.2978428`) | 0.95013       | 0.92520    | 0.93750 | 0.86611 (207/239) | 0.95656        | 0.92916     | 0.94266 | 1,289 / 1,233 / 56     | 0.86978 (354/407) | 0.87618                   |
| Best-F1 (`0.4842277`)                | 0.96556       | 0.91995    | 0.94220 | 0.85774 (205/239) | 0.96972        | 0.91711     | 0.94268 | 1,255 / 1,217 / 38     | 0.84275 (343/407) | 0.91145                   |

Because review < block, applying the two served thresholds gives on test:
approved 137,458; review-only 94 (14 fraud, 80 legitimate); blocked 1,289
(1,233 fraud, 56 legitimate); total flagged 1,383; missed fraud 80; legitimate
incorrectly flagged 136. The review-only tier precision is 14/94 = 0.14894, so
the review tier is narrow and mostly legitimate at the served thresholds; the
block tier carries precision and recall. The fixed top-0.5% capacity point has
`k=694` test rows, precision 1.0, recall 0.52298, event recall 0.52088
(212/407); on validation `k=400`, precision 1.0, recall 0.52493, event recall
0.46862 (112/239).

### 3.4 Scenario recall (test, at best-F1 threshold)

| Scenario           | Fraud rows | Caught @ best-F1 | Recall @ best-F1 | Caught @ precision95 | Recall @ precision95 |
| ------------------ | ---------- | ---------------- | ---------------- | -------------------- | -------------------- |
| account_takeover   | 342        | 302              | 0.88304          | 306                  | 0.89474              |
| merchant_collusion | 234        | 234              | 1.00000          | 234                  | 1.00000              |
| phishing           | 45         | 22               | 0.48889          | 27                   | 0.60000              |
| sim_swap           | 51         | 44               | 0.86275          | 48                   | 0.94118              |
| small_burst        | 555        | 549              | 0.98919          | 550                  | 0.99099              |
| stolen_device      | 100        | 66               | 0.66000          | 68                   | 0.68000              |

Collusion recall jumps from 0.80342 (best-F1) on `v2_ratios` to 1.00000 on
`v3_grid`, directly reflecting the collusion lattice features. Phishing remains
the weakest scenario (0.48889 best-F1 recall), followed by stolen_device
(0.66000).

### 3.5 Hard case (small burst on new device, test)

| Model / threshold                            | Fraud slice flagged rate (555 rows) | Legit slice flagged rate (486 rows) |
| -------------------------------------------- | ----------------------------------- | ----------------------------------- |
| `v3_grid` @ best-F1 `0.484228`               | 549/555 = 0.98919                   | 2/486 = 0.00412                     |
| `v3_partial_noscenario` @ best-F1 `0.246003` | 472/555 = 0.85045                   | 432/486 = 0.88889                   |
| `v3_strict_noscenario` @ best-F1 `0.049113`  | 0/555 = 0.00000                     | 3/486 = 0.00617                     |

With scenario-generated/derived features the hard-case slice is nearly
perfectly separable. Under the partial ablation both fraud and legitimate
bursts are heavily flagged (the label is optimistic because the partial drop
keeps scenario-mutated raw fields). Under the strict provenance ablation fraud
bursts are not flagged at all, consistent with near-chance ranking.

## 4. Honest no-scenario ablations

Only the strict scenario-provenance ablation is the true no-scenario lower
bound. `tooling/models/evaluation/scenario_provenance.py` drops every column
descending from a scenario mutation: the named `device_is_new` and `*_1h`
scenario fields, pure derived functions, but also raw fields the generator
mutates (`channel`, `amount_dzd` and its transforms, `ip_wilaya`,
`ip_mismatch`, `geo_mismatch`, `device_os`, `device_age_days`, hour/calendar
fields, `failed_pins_1h`, `pins_gt0`, `device_id_freq`) plus calendar
month/time proxies. The 6 features retained are merchant identity
(`merchant_sector_naa`, `merchant_wilaya`, `scf_revenue_account`), payer home
wilaya and payer/merchant train-window frequency (`payer_id_freq`,
`merchant_id_freq`).

| Ablation                                      | Features | Val PR-AUC / ROC  | Test PR-AUC (CI)          | Test ROC-AUC (CI)         | 5-seed test PR-AUC  | Refit test PR-AUC | Test best-F1 precision / recall / F1                                           |
| --------------------------------------------- | -------- | ----------------- | ------------------------- | ------------------------- | ------------------- | ----------------- | ------------------------------------------------------------------------------ |
| Strict provenance (`v3_strict_noscenario`)    | 6        | 0.01125 / 0.52068 | 0.01032 (0.00902–0.01238) | 0.51224 (0.47552–0.55054) | 0.01010 +/- 0.00056 | 0.01028           | best-F1 point threshold 0.04911: 0.00594 / 0.00678 / 0.00633 (9 TP / 1,507 FP) |
| Partial operational (`v3_partial_noscenario`) | 37       | 0.61602 / 0.93788 | 0.57163 (0.51398–0.62484) | 0.92830 (0.90861–0.94638) | 0.57361 +/- 0.00495 | 0.58915           | best-F1 point threshold 0.24600: 0.61008 / 0.62020 / 0.61510 (823 TP / 526 FP) |

The partial ablation's 37 features are the baseline minus named scenario
columns, pure derived columns and `month_idx`, plus several additional derived
fields; it keeps scenario-mutated raw fields such as amount, channel, IP,
device age, failed PINs and hour, so its 0.57 test PR-AUC is **not** a
no-scenario production expectation. On test it catches 0 collusion rows, 0.602
ATO, 0.622 phishing, 0.902 sim-swap, 0.850 small-burst and 0.710
stolen-device fraud at its own best-F1 threshold, with capacity precision
0.67003. Strict provenance is near chance across every scenario (best-F1 recall
<= 0.0196 in all six scenarios, capacity precision 0.00432) and is not a
deployable model. The fixed temporal split baseline's strict ablation was also
near chance (5-seed test PR-AUC 0.00941, from `eval_catboost.json`); the
historical 4-fold walk-forward strict no-scenario PR-AUC is 0.01057 (95%
bootstrap CI 0.00949–0.01301, ROC-AUC 0.51373), confirming the same conclusion
under a second protocol.

**Headline honesty statement:** the 48-feature served model's 0.96608 test
PR-AUC is an optimistic ceiling that assumes scenario-generated and
scenario-derived fields (including the train-fitted collusion amount lattice)
are available at inference time. The strict no-scenario variant is near chance
in this simulated dataset; quote the strict number as the honest
no-scenario baseline, not as a deployable system. `docs/trustpay/fraud-evaluation.json`
and the app/mobile metric caveats state this distinction.

## 5. Validation-only serving calibration

`calibrate_serving.py` fit Platt and isotonic calibrators on validation rows
only (80,168 rows; SHA-256 of fit inputs
`f74c8eccd6d7e1b76b9428cb95604fa8157e77c8919db9058991852b65366fe0`;
`testRowsUsedInFit=false`). Model:
`versions/v3_grid/model.cbm` (SHA-256
`8294b39d3ab06d05629fb74df98efa974395709100977986f4cadc2e3820dcd2`).
Selection criterion was validation log loss (tie-break Brier). Isotonic
(36 knots) won on validation and was selected **before** test scoring:

| Split      | Calibrator                                       | Brier      | Log loss   | 10-bin ECE    |
| ---------- | ------------------------------------------------ | ---------- | ---------- | ------------- |
| Validation | raw                                              | 0.00092378 | 0.00454964 | 0.00030980    |
| Validation | Platt (`coef=0.9417445`, `intercept=-0.0817835`) | 0.00092058 | 0.00453424 | 0.00019491    |
| Validation | isotonic (36 knots, selected)                    | 0.00088418 | 0.00412819 | ~0 (1.88e-19) |
| Test       | raw                                              | 0.00091774 | 0.00458829 | 0.00032090    |
| Test       | Platt                                            | 0.00091783 | 0.00457561 | 0.00022079    |
| Test       | isotonic (selected)                              | 0.00093913 | 0.00576123 | 0.00027393    |

**Honest caveat:** isotonic was selected on validation log loss, but on held-out
test its log loss (0.005761) and Brier (0.000939) are worse than both Platt and
raw; Platt has the best test log loss/ECE. Per the pre-registered
validation-only selection protocol we keep isotonic and report the caveat
rather than switching calibrators post hoc using test labels. All calibrators
are monotone, so serving thresholds stay on the raw score; the calibrator only
changes the probability used for expected loss and reporting. The artifact
also contains an assumed-real-prevalence mapping (source 0.00950504 -> target
0.003, odds weight 3.18915) and a documented threshold reconciliation that keeps
the validation F2 review threshold and validation precision-95 block threshold
instead of capacity/expected-cost alternatives; see `calibration_artifact.json`
and `versions/v3_grid/report.json` for the exact reasoning.

## 6. Why the model improved and version history

- **Baseline 34 features:** published `best_model.cbm`, validation PR-AUC
  0.93711, test PR-AUC 0.93137 (5-seed 0.93140 +/- 0.00033; refit 5-seed mean
  0.93292 +/- 0.00059).
- **`v2_ratios` (46 features):** added 12 train-derived velocity-shape,
  amount-ratio and device-age features. Validation PR-AUC rose to 0.94206
  (multi-seed val mean 0.94114 +/- 0.0010); temporal mean AP 0.93391; held-out
  test PR-AUC 0.93549 (CI 0.92306–0.94619), improvement over baseline while
  strictly staying within validation-only selection.
- **`v3_grid` (48 features, served):** added the two collusion lattice
  features. Validation PR-AUC 0.96665 (multi-seed 0.96594 +/- 0.0005; temporal
  mean AP 0.96161); held-out test PR-AUC 0.96608 (CI 0.95705–0.97368), ROC-AUC
  0.99710, refit 0.96688, 5-seed test mean 0.96548 +/- 0.00044. Collusion
  recall at best-F1 reached 1.0 (234/234) versus 0.80342 for `v2_ratios`.
- **`v3_partial_noscenario` (37 features):** operational partial ablation; test
  PR-AUC 0.57163, useful only as a diagnostic of what survives when named
  scenario columns are removed but scenario-mutated raw fields remain. Not the
  honest no-scenario variant.
- **`v3_strict_noscenario` (6 features):** provenance-based strict ablation;
  test PR-AUC 0.01032, ROC-AUC 0.51224, refit 0.01028, 5-seed mean 0.01010
  +/- 0.00056. Near chance; this is the true no-scenario result.

Every version was trained and evaluated through the validation-only harness;
the final four versions were selected and frozen in `configs/final_selection.json`
before `final_holdout_eval.py` touched the test split.

## 7. Benchmark context

`BENCHMARK_RESEARCH.md` records the external benchmark context (ULB/Worldline
Credit Card Fraud, BAF, PaySim/chronological benchmark studies, fraud detection
handbook, operational alert-capacity literature). Those datasets are not used
for training or tuning; they inform metric choice (PR-AUC primary, ROC-AUC,
recall at fixed FPRs, validation-chosen operating points, fixed alert capacity,
event-level recall, calibrated probability metrics, stratified bootstrap CIs)
and honest caveats. TrustPay is a calibrated simulation of Algerian QR payments
with 0.9213% fraud, so absolute scores cannot be ranked directly against those
leaderboards. The evaluation uses chronological splits, validation-only
thresholds, full vs strict no-scenario ablation, and one final test evaluation
of frozen artifacts; it does not use external datasets or benchmark-specific
gaming.

## 8. Serving integration and artifact map

- Model bundle: `packages/services/src/risk/fraud/artifacts/trustpay-fraud-catboost.json`
  (48 features, 41 float + 7 categorical, CatBoost JSON binary trees, CTR
  tables, one-hot features; SHA-256
  `f26157f037c8afcc679929342cb30556579fd535f4592e6bb6b95354e5092d8c`; source
  model SHA-256 `8294b39d3ab06d05629fb74df98efa974395709100977986f4cadc2e3820dcd2`).
- Calibration artifact: `packages/services/src/risk/fraud/artifacts/trustpay-fraud-calibration.json`
  (same bytes as `calibration_artifact.json`; SHA-256
  `aa11417ab90df026f1e413a332e669f478cfec588f8d6c32e1f82c357dbfaf72`).
- Feature builder: `packages/services/src/risk/fraud/features.ts` implements
  all 48 features with the same float32 rounding and frozen collusion grid
  constants; `catboost-runtime.ts` supports CatBoost JSON binary trees, one-hot
  and CTR evaluation; `fraud-explain/contributions.ts` walks binary paths.
- Golden fixture: `packages/services/tests/fixtures/catboost-golden.json`
  (20 validation rows checked against CatBoost `predict_proba`; max diff 0).
  Local parity probes across six rows including failing scenario inputs matched
  CatBoost predictions with 0.000e+00 max difference.
- Frozen training/eval/export sources: `tooling/models/improvement/final_holdout_eval.py`,
  `calibrate_serving.py`, `harness.py`, `run_experiments.py`,
  `temporal_validation.py`; exporters `tooling/models/catboost/export_serving_bundle.py`,
  `make_golden_fixture.py`, `c1_report.py`; feature hashes
  `tooling/models/catboost/cat_feature_hashes.json`.
- Version directories under `tooling/models/improvement/versions/` contain
  `model.cbm`, `model.json`, `refit_model.cbm`, `refit_model.json`,
  `report.json`, `config.json`, `feature_importance.csv`,
  `refit_feature_importance.csv` (scores `.npy` arrays are local scratch and
  not part of the HF artifact upload). `versions/summary.json` and
  `versions/collusion_grids.json` summarize frozen aggregates and grid
  constants.
- Manifest: `tooling/models/improvement/manifest.json` lists SHA-256 hashes and
  sizes for frozen artifacts, baseline archive, scripts and docs.
- Repository documentation: `docs/trustpay/FRAUD-DETECTION.md` (serving and
  policy architecture), `docs/trustpay/fraud-evaluation.json` (machine-readable
  benchmark report generated by `c1_report.py`), and the HF model card in
  `tooling/models/catboost/hf_upload/README.md`.

## 9. Reproduce

All CatBoost training/evaluation/export steps require the Ultron environment
(`catboost 1.2.10`, `scikit-learn 1.6.1`, `pandas 2.3.3`, Python); local
repository tooling and `c1_report.py` are dependency-free.

```bash
# Frozen final holdout (validation selection already fixed in configs/final_selection.json):
cd tooling/models/improvement
python -u final_holdout_eval.py            # -> versions/*/report.json, models, scores

# Serving calibration fit on validation only:
python -u calibrate_serving.py             # -> calibration_artifact.json

# Serving bundle / golden fixture / offline report:
cd ../catboost
python export_serving_bundle.py            # -> test_bundle.json
python make_golden_fixture.py              # -> golden.json
python c1_report.py                        # -> docs/trustpay/fraud-evaluation.json

# HF upload from the repository root (uses local HF session/token; never prints it):
python tooling/models/catboost/push_to_hf.py --repo-id aymenmerabta12/trustpay-fraud-catboost
```

The historical evaluation scripts in `tooling/models/evaluation/` remain
available for reference (`walkforward_eval.py`, `eval_catboost.py`,
`multiwindow_features.py`, `smoke_gate.py`); their reports predate the final
v3 models. The final frozen artifacts and reports in
`versions/` are the authoritative source for the v3 numbers.

## 10. Verification notes

- Local TypeScript tests for the fraud pipeline (`bun run --cwd packages/services test`)
  passed in the model-update pass: 682 pass / 0 fail across 52 files, including
  the 48-feature parity, golden fixture, calibration and adversarial tests.
- Exact full-repository gates for the final tree (typecheck, lint:all,
  format:check, full test, build) are recorded in the task handoff; the
  repository's `ghostinit check` CLI is unavailable in this environment if the
  pinned version cannot be resolved. No safeguards were weakened to obtain green
  output.
