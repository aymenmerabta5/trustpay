# Fraud-detection benchmark context and evaluation protocol

This note records the benchmark research used to judge the TrustPay CatBoost
fraud model and explains how the model is evaluated against standard
fraud-detection practice. External datasets are **not** used for training or
tuning (the task requires using the existing TrustPay data and pretrained
Hugging Face model only); their role is to define appropriate metrics,
validation protocol, and honest comparison caveats.

## Why standard benchmarks look the way they do

| Source                                                                                                                    | What it contributes                                                                                                                                                                                                                                                                                       | Link                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ULB / Worldline Credit Card Fraud dataset (Machine Learning Group, Université Libre de Bruxelles)                         | Canonical severe-imbalance transaction benchmark (284,807 rows, 492 fraud = 0.172%). Publishers explicitly recommend AUPRC over accuracy under class imbalance.                                                                                                                                           | https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud ; https://www.kaggle.com/datasets/MLG-ULB/CREDITCARDFRAUD/data                                                                                                                              |
| _Rethinking unsupervised credit card fraud detection: A leakage-controlled chronological benchmark_ (2026)                | Evaluates ULB and PaySim (6.36M simulated mobile-money transactions, 0.129% fraud) under chronological splits, validation-only thresholds, and PR-AUC primary reporting. Shows ROC-AUC (e.g. 0.967) can stay high while PR-AUC remains much lower and rankings change.                                    | https://www.sciencedirect.com/science/article/pii/S2590005626007162                                                                                                                                                                                 |
| Bank Account Fraud (BAF) dataset suite, NeurIPS 2022 (Jesus et al., Feedzai)                                              | Realistic synthetic bank-account-opening fraud suite with temporal dynamics, extreme imbalance, controlled bias variants, and stress testing of ML/fairness performance. Motivates temporal validation and distribution-shift reporting.                                                                  | https://arxiv.org/abs/2211.13358 ; https://github.com/feedzai/bank-account-fraud                                                                                                                                                                    |
| _Reproducible Machine Learning for Credit Card Fraud Detection — Practical handbook_ (Le Borgne et al.)                   | Fraud-specific validation guidance: chronological hold-out, repeated hold-out, and **prequential validation**; argues for Average Precision and Card Precision@k (CP@k) alongside ROC-AUC; shows resampling/class-weighting benefits are metric-dependent and can hurt AP/CP@k; cost-sensitive framework. | https://fraud-detection-handbook.github.io/fraud-detection-handbook/Chapter_5_ModelValidationAndSelection/ValidationStrategies.html ; https://fraud-detection-handbook.github.io/fraud-detection-handbook/Chapter_6_ImbalancedLearning/Summary.html |
| _A Systematic Review of Machine Learning in Credit Card Fraud Detection Under Original Class Imbalance_ (Computers, 2025) | Review finding: accuracy/ROC dominate, AUC-PR is underused despite skew, and cost/business-linked, threshold-specific reporting is needed.                                                                                                                                                                | https://doi.org/10.3390/computers14100437                                                                                                                                                                                                           |
| Operational alert-capacity / cost-sensitive studies (e.g. 2025–2026 fraud pipelines)                                      | Report validation-chosen thresholds, fixed alert capacity (top-quantile) precision/recall, calibration (Brier/ECE), and event/system-level metrics rather than a single benchmark score.                                                                                                                  | https://www.sciencedirect.com/science/article/pii/S1062737525001118 ; https://www.sciencedirect.com/science/article/pii/S2590005626007162                                                                                                           |

## Mapping to the TrustPay evaluation

The TrustPay dataset is a **calibrated simulation** of Algerian QR payments
(400,000 rows, fraud prevalence 0.9213% oversampled ~3.09× vs assumed real
0.29795%), not observed transactions. Its absolute PR-AUC therefore cannot be
ranked directly against ULB, PaySim, or BAF leaderboards. Instead the
evaluation follows the protocol lessons from those benchmarks:

1. **Temporal, leakage-controlled splits** — train Jan–May, validation Jun–Jul,
   held-out test Aug–Oct. All feature statistics (channel amount z-score,
   entity frequencies if used) are fit on training rows only. Raw identifiers,
   timestamps, split metadata, fraud scenario labels and labels never enter
   features; the strict-ablation identifier-frequency features are train-window
   counts only. Internal expanding-month folds (`mar_apr`, `apr_may`, `jun_jul`) provide
   prequential-style checks using only train/validation months; the final test
   block is scored once after validation selection.
2. **Threshold-free ranking metrics** — PR-AUC (primary), ROC-AUC, and recall
   at false-positive rates 0.1%, 0.5%, 1%, 2%.
3. **Operational metrics at validation-chosen thresholds** —
   - best-F1 threshold (matching the published CatBoost report),
   - F2-optimal review threshold (recall-leaning),
   - smallest threshold reaching ≥95% validation precision (block).
     Precision, recall, F1, confusion counts, and precision reweighted to the
     assumed real prevalence are reported for each.
4. **Alert-capacity view** — precision/recall in the top 0.5% of scores
   (analogous to CP@k / fixed review capacity) plus event-level fraud recall
   (burst grouping: same scenario + payer + device, gap ≤ 2 h).
5. **Robustness and honesty checks** —
   - multi-seed validation/test variance,
   - temporal fold stability,
   - full served model vs honest **strict no-scenario** provenance ablation
     (dropping every scenario-descendant column via
     `tooling/models/evaluation/scenario_provenance.py`: `device_is_new`,
     `*_1h` velocity aggregates, pure derived functions, and raw fields the
     generator mutates such as `amount_dzd`, `channel`, `ip_wilaya`,
     `device_os`, `device_age_days`, hour/calendar fields, `failed_pins_1h`
     and `device_id_freq`; the 6 strictly retained features are merchant
     identity, payer home wilaya and payer/merchant train-window frequencies),
     with the 37-feature partial ablation reported separately and clearly
     labelled optimistic because it keeps scenario-mutated raw fields,
   - calibration (Brier, log loss, 10-bin ECE, validation-only Platt/isotonic
     selection, with the held-out test calibration caveat disclosed),
   - stratified bootstrap CIs (fraud by event, legitimate by calendar day),
   - segmented recall by fraud scenario and hard-case slices.
6. **No test-set tuning** — every feature change, hyperparameter, threshold,
   and version decision is made on train/validation only; the final test script
   applies frozen choices once (`configs/final_selection.json` was frozen before
   the single final holdout evaluation).

## Result summary

See `FINAL_REPORT.md` for the measured validation/test metrics, bootstrap CIs,
calibration caveat, strict vs partial ablation distinction and version history.
The final served 48-feature `v3_grid` model reaches held-out test PR-AUC 0.96608
(5-seed train-only mean 0.96548 +/- 0.00044, refit primary 0.96688), while the
true strict no-scenario 6-feature variant is near chance (test PR-AUC 0.01032,
5-seed mean 0.01010 +/- 0.00056; historical walk-forward strict ablation
0.01057 with 95% CI 0.00949–0.01301). The full 48-feature score is therefore an
optimistic simulation ceiling, not a production expectation.
