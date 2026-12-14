---
library_name: catboost
tags:
  - tabular-classification
  - fraud-detection
  - catboost
  - algeria
  - qr-payments
---

# trustpay fraud detector (CatBoost)

CatBoost fraud classifier trained on the **simulated** Algerian QR-payment
dataset (`qr_payments_algeria.parquet`, 400,000 rows, 2026-01-01 → 2026-10-31,
0.9213% fraud). Temporal split: train Jan–May, validation Jun–Jul, test Aug–Oct.

## Model

- Algorithm: CatBoost (gradient boosting on decision trees), CPU training.
- Target: `is_fraud`.
- Features: channel, amount, merchant sector/wilaya, payer home wilaya, IP
  wilaya, mismatch flags, device OS/age, hour, night flag, failed PINs, and
  backward-only 1-hour velocity aggregates. Identifiers, timestamps and every
  label-derived column are excluded.
- Operating threshold is tuned on validation (best F1) and applied unchanged
  to test.

## Honest evaluation notes

- The dataset is a **calibrated simulation**, not observed Algerian payments;
  market statistics are real but the rows are not.
- `device_is_new` and the `*_1h` velocity columns are scenario-generated, so
  metrics with them enabled are optimistic. The no-scenario ablation is the
  more honest variant.
- Fraud prevalence is oversampled 3.09× vs the assumed real 0.29795%; the
  reweighted precision metric (`p_at_cap_real_prevalence`) corrects for that.
- Event-level recall uses the documented burst grouping (scenario + payer +
  device, ≤ 2 h apart).

## Files

- `best_model.cbm` – trained CatBoost model
- `best_report.json` – config + full val/test metrics of the best round
- `metrics.jsonl` – every round's metrics (self-improvement loop log)
- `best_feature_importance.csv` – feature ranking
- `train_catboost.py` – training + self-improvement loop code
