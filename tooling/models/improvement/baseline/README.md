# Archived published baseline (34-feature CatBoost)

This folder archives the previously published 34-feature TrustPay CatBoost
fraud detector for comparison and reproducibility. It is superseded by the
verified 48-feature `v3_grid` model in `../versions/v3_grid/` (see
`../FINAL_REPORT.md`).

- Model: `best_model.cbm` (CatBoost; SHA-256
  `162d652517ca18552caf8f3c1b230ee04305dcd9531e8fdb69e61ac57e1235e5`)
- Report: `best_report.json` (published validation/test metrics; best
  iteration 234, validation AP 0.93711 / AUC 0.98719, test AP 0.93137 / AUC
  0.98739, best-F1 validation threshold 0.31185)
- Archived HF top-level baseline companions uploaded under `baseline/`:
  `best_feature_importance.csv`, `metrics.jsonl`, `train_catboost.py`
- Features: 34 (channel, amount, merchant identity, payer home wilaya, IP
  wilaya, mismatch flags, device OS/age, hour/calendar features, failed PINs,
  backward-only 1-hour velocity aggregates). Scenario-generated/derived fields
  inflate its metrics; its strict no-scenario ablation was near chance (5-seed
  fixed-split test PR-AUC 0.00941 in the historical evaluation report).

The dataset is a calibrated simulation of Algerian QR payments; it is not
observed transaction data. The baseline was trained with CPU CatBoost and a
temporal train/validation/test split (Jan–May / Jun–Jul / Aug–Oct 2026).
