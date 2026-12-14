# LightGBM QR-payment fraud detector (C1)

Best LightGBM model for **C1 - Instant QR Payment Fraud Detection** on the reviewed
Algerian dataset in [`tooling/data_collecting`](../../data_collecting). The three-way
`approve / review / block` decision is a rule on the calibrated fraud score with two
thresholds; the model itself is binary (`is_fraud`).

## Measured results (temporal test split, Aug-Oct 2026, 138,841 rows)

| Metric                           | 5-seed average | Refit on train+val |
| -------------------------------- | -------------- | ------------------ |
| PR-AUC (average precision)       | 0.9248         | **0.9263**         |
| ROC-AUC                          | 0.9872         | -                  |
| Recall at 99% precision          | 0.775          | -                  |
| Precision at 90% recall          | 0.841          | -                  |
| Fraud rows caught (review/block) | 1,182          | 1,181              |
| Legitimate rows flagged          | 102            | 99                 |
| Event-level fraud recall         | 0.855          | -                  |

Validation PR-AUC of the winning config: 0.9368 (200-trial Optuna search, TPE, seed 42).

## Files

| Path                               | What                                         |
| ---------------------------------- | -------------------------------------------- |
| `features.py`                      | Feature preparation (leaky columns excluded) |
| `train_lightgbm.py`                | Train, calibrate, two thresholds, evaluate   |
| `tune_lightgbm.py`                 | Optuna hyperparameter search                 |
| `params/best_params.json`          | Winning hyperparameters                      |
| `artifacts/model.txt`              | Trained LightGBM booster                     |
| `artifacts/metrics.json`           | Full validation/test metrics                 |
| `artifacts/feature_importance.csv` | Gain/split importance                        |

## Data

`features.py` reads `tooling/data_collecting/data/processed/qr_payments_algeria.parquet`
by default (override with `QR_DATA_DIR`, `QR_DATA_PATH`, `QR_HARD_CASES_PATH`).
The transaction table is a **simulated** Algerian QR payment stream calibrated on
official GIE Monétique / Bank of Algeria / ONS aggregates. No real customer data.
Read [`DATA_CARD.md`](../../data_collecting/data/docs/DATA_CARD.md) first.

## Features

Used: `channel`, `device_os`, `merchant_sector_naa`, `merchant_wilaya`,
`payer_home_wilaya`, `ip_wilaya`, log amount, amount relative to the channel mean,
cyclic hour, night flag, log device age, `device_is_new`, `ip_mismatch`,
`geo_mismatch`, `failed_pins_1h`, and the four backward 1-hour velocity columns.

Never used: `fraud_scenario`, `hard_case`, `label_source`, `split`, `is_fraud`,
raw IDs, `merchant_name`, `event_ts`.

## Reproduce

```bash
pip install -r requirements.txt
python tune_lightgbm.py --trials 200 --timeout 1800          # optional: re-search
python train_lightgbm.py --params params/best_params.json --seeds 5 --refit-full --tag best
```

Expected output is printed and saved to `artifacts/metrics_<tag>.json`.

## Decision policy

- Score = calibrated (isotonic on val) LightGBM probability.
- `t_block`: smallest threshold with validation precision >= 95%.
- `t_review`: validation F2-optimal threshold (recall-weighted).
- `score >= t_block` -> block, `score >= t_review` -> review queue, else approve.

## Caveats

- The dataset is a calibrated simulation, not observed payments; prevalence is
  oversampled (~3.09x). Reweight before quoting precision (see the data card).
- `device_is_new` and the velocity columns are scenario-generated signals; ablate
  them when reporting.
- `artifacts/model.txt` is the booster of the final seed; the metrics above are the
  5-seed average. Retrain with `--seeds 5` for exact reproduction.
- A review flag is a candidate, not a confirmed fraud. Confirmed catches require an
  analyst disposition (see `DATA_CARD.md` and `ANALYST_QUEUE.md`).
- The same checkpoint is stored through Ultron on Hugging Face
  (`aymenmerabta12/ultron-checkpoints`, `hf_export/checkpoint_009263`).
