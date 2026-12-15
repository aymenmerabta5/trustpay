# QR Payment Fraud Detection (C1)

Instant QR payment fraud detection for TrustPay, built around the trained
CatBoost detector. It covers the whole C1 loop: score a payment, return
`approve / review / block`, explain the decision, queue review cases, record
analyst dispositions in an append-only log, and report detection separately
from false alarms.

> TrustPay is a simulation: no real money and no real payments. The detector
> was trained on a **simulated** Algerian QR-payment dataset and its
> dispositions are demo data unless a human analyst records them.

## Where things live

| Piece                                             | Path                                                                                            |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| CatBoost serving bundle                           | `packages/services/src/risk/fraud/artifacts/trustpay-fraud-catboost.json`                       |
| Calibration artifact                              | `packages/services/src/risk/fraud/artifacts/trustpay-fraud-calibration.json`                    |
| TypeScript inference runtime                      | `packages/services/src/risk/fraud/catboost-runtime.ts`                                          |
| Feature pipeline (48 training features)           | `packages/services/src/risk/fraud/features.ts`                                                  |
| Two-threshold policy + rules + reason codes       | `packages/services/src/risk/fraud/policy.ts`                                                    |
| Detector entry point                              | `packages/services/src/risk/fraud/model.ts`                                                     |
| Scoring, queue, dispositions, metrics             | `packages/services/src/risk/fraud-service.ts`                                                   |
| Velocity / trust loaders, reproducibility         | `packages/services/src/risk/fraud/`                                                             |
| Model explanations and ranked reasons             | `packages/services/src/risk/fraud-explain/`                                                     |
| Drift, champion/challenger, decision chain        | `packages/services/src/risk/monitoring/`                                                        |
| Case grouping and the persisted case store        | `packages/services/src/risk/cases/`                                                             |
| Label governance, label store, secondary review   | `packages/services/src/risk/labels/`                                                            |
| Fail-safe, rule lifecycle and governance registry | `packages/services/src/risk/failsafe/`                                                          |
| Redaction, retention policy, pepper, audit reads  | `packages/services/src/risk/privacy/`                                                           |
| Customer safety capability (limits, trust, holds) | `packages/services/src/safety/`                                                                 |
| Tables                                            | `packages/database/src/schema/{risk,risk-monitoring,risk-cases,risk-labels}.ts`                 |
| oRPC procedures                                   | `packages/api/src/risk/` and `packages/api/src/safety/` (mounted at `payments.profiles.safety`) |
| Admin console                                     | `apps/web/src/features/risk-admin/` (`/admin/fraud`)                                            |
| Job handlers and schedules                        | `packages/api/src/workers/jobs/registry.ts`, `packages/database/src/seed/fraud-jobs.ts`         |
| Benchmark report                                  | `docs/trustpay/fraud-evaluation.json`                                                           |
| Training / export / evaluation                    | `tooling/models/catboost/`, `tooling/models/improvement/`, `tooling/models/evaluation/`         |

## The model

- **Algorithm:** CatBoost (gradient boosting on decision trees, Depthwise growth), CPU training.
- **Artifact:** frozen 48-feature `v3_grid` primary seed-42 model
  (`versions/v3_grid/model.cbm`, `model.json`; refit siblings alongside),
  published as
  [`aymenmerabta12/trustpay-fraud-catboost`](https://huggingface.co/aymenmerabta12/trustpay-fraud-catboost)
  with the versioned artifacts, calibration artifact, reports, scripts and
  manifest. Serving version: `trustpay-fraud-catboost/2026-12-15-v3-grid`.
- **Target:** `is_fraud` on the simulated Algerian QR-payment table
  (`qr_payments_algeria.parquet`, 400,000 rows, temporal split).
- **Features:** the published 34 features (channel, amount, merchant
  sector/wilaya, payer home wilaya, IP wilaya, mismatch flags, device OS/age,
  hour/calendar features, failed PINs, backward-only 1-hour velocity
  aggregates) plus 14 engineered features: 12 velocity-shape / amount-ratio /
  device-age features and 2 collusion amount-lattice features
  (`collusion_grid_flag`, `collusion_grid_resid`) fit on train-split
  merchant-collusion seed rows only (per-channel effective 1000-DZD lattice
  constants: internet `g=0.978755`, mobile `g=0.985864`, p2p `g=0.996916`,
  tpe `g=0.998406`). Identifiers, timestamps, scenario labels and
  label-derived columns are excluded. See
  [`tooling/models/improvement/FINAL_REPORT.md`](../../tooling/models/improvement/FINAL_REPORT.md)
  for formulas, constants, feature order and hashes.

### Version history and held-out results

All versions were frozen in `tooling/models/improvement/configs/final_selection.json`
before the single test evaluation. Selection used train/validation rows only
(5-seed validation means plus expanding-month temporal folds inside Jan-Jul);
the test split (Aug-Oct: 138,841 rows / 1,327 fraud / 407 events) was never used
for feature, hyperparameter, threshold or version choice. Thresholds are chosen
on validation only (review = F2-optimal; block = smallest validation threshold
with precision >= 95%). The table reports the pre-registered primary seed-42
train-only model (refit and 5-seed aggregates are in `FINAL_REPORT.md` and
`fraud-evaluation.json`):

| Version / artifact                                        | Features | Val PR-AUC  | Test PR-AUC | Test ROC-AUC | Test Brier / log loss   | 5-seed test PR-AUC      |
| --------------------------------------------------------- | -------- | ----------- | ----------- | ------------ | ----------------------- | ----------------------- |
| Published baseline (`baseline/best_model.cbm`)            | 34       | 0.93711     | 0.93137     | 0.98739      | —                       | 0.93140 +/- 0.00033     |
| `v2_ratios`                                               | 46       | 0.94206     | 0.93549     | 0.98808      | 0.001293 / 0.007103     | 0.93547 +/- 0.00046     |
| **`v3_grid` (served)**                                    | **48**   | **0.96665** | **0.96608** | **0.99710**  | **0.000918 / 0.004588** | **0.96548 +/- 0.00044** |
| `v3_partial_noscenario` (partial, not honest no-scenario) | 37       | 0.61602     | 0.57163     | 0.92830      | 0.005651 / 0.025296     | 0.57361 +/- 0.00495     |
| `v3_strict_noscenario` (true provenance ablation)         | 6        | 0.01125     | 0.01032     | 0.51224      | 0.009630 / 0.055590     | 0.01010 +/- 0.00056     |

Held-out `v3_grid` primary test PR-AUC 0.96608 has stratified bootstrap 95% CI
0.95705–0.97368; test ROC-AUC CI 0.99533–0.99829; refit test PR-AUC 0.96688
(CI 0.95775–0.97439); 5-seed refit mean 0.96679 +/- 0.00018. Its validation
PR-AUC 0.96665 reflects multi-seed validation 0.96594 +/- 0.0005 and
temporal-fold mean AP 0.96161, both best among the finalists.
The collusion-lattice features lifted merchant-collusion test recall (at
best-F1) from 0.80342 on `v2_ratios` to 1.00000 (234/234) on `v3_grid`.

### Historical baseline model-family comparison (34-feature study)

This table predates the v3 improvements and compares the published 34-feature
baseline with XGBoost and LightGBM under the same original 5-seed protocol; no
fresh non-CatBoost runs were made for v3 (the task keeps CatBoost).

| Model        | Test PR-AUC | Refit train+val PR-AUC | ROC-AUC     | Val PR-AUC  |
| ------------ | ----------- | ---------------------- | ----------- | ----------- |
| **CatBoost** | **0.93140** | **0.93292**            | 0.98764     | **0.93711** |
| XGBoost      | 0.92776     | 0.93110                | **0.98826** | 0.93589     |
| LightGBM     | 0.92478     | 0.92635                | 0.98721     | 0.93680     |

CatBoost won that baseline test PR-AUC under both the standard split and the
refit protocol with low seed variance; the margin over XGBoost (~0.004 AP) was
small and XGBoost kept the best baseline ROC-AUC by 0.0007.

**Caveat that matters more than the ranking:** the no-scenario ablation removes
every column that descends from a scenario mutation, not only the columns named
after a scenario. `tooling/models/evaluation/scenario_provenance.py` derives the
list from `tooling/data_collecting/build_algeria_dataset.py`: besides
`device_is_new`, the 1h velocity aggregates and their pure functions, it drops
`channel`, `amount_dzd` and its transforms, `ip_wilaya` / `ip_mismatch` /
`geo_mismatch`, `device_os`, `device_age_days`, hour- and timestamp-derived
calendar fields, `failed_pins_1h` / `pins_gt0` and `device_id_freq`; only
merchant identity (`merchant_sector_naa`, `merchant_wilaya`,
`scf_revenue_account`), payer home wilaya and payer/merchant train-window
frequency survive (six features). For the v3 48-feature pipeline this strict
ablation (`v3_strict_noscenario`) gives test PR-AUC **0.01032** (5-seed mean
0.01010 +/- 0.00056; ROC-AUC 0.51224; refit 0.01028), near chance. For
context, the earlier baseline 34-feature fixed split gave 0.00941 (5-seed
mean; ROC-AUC 0.49538) and the historical 4-fold walk-forward gave **0.01057**
(95% CI 0.00949–0.01301; ROC-AUC 0.51373) versus with-scenario 0.92282. The
ablation is a deliberately conservative lower bound, not a deployable model,
and the result is blunt: once every scenario-touched column is gone,
essentially no fraud signal remains in this simulated dataset.

The **37-feature partial ablation** (`v3_partial_noscenario`) drops only named
scenario columns, pure derived functions and `month_idx`; it keeps
scenario-mutated raw fields (amount, channel, IP, device age, failed PINs,
hour). Its test PR-AUC 0.57163 is **not** the honest no-scenario result and must
not be quoted as a production expectation. The 48-feature model's 0.96608 test
PR-AUC is an optimistic ceiling that assumes scenario-generated and
scenario-derived signals (including the train-fitted collusion amount lattice)
are available at inference time. Quote the strict number as the honest
no-scenario baseline.

## In-app inference

The web app serves the model itself, with no Python sidecar:

1. `tooling/models/catboost/export_serving_bundle.py` reads the frozen
   `versions/v3_grid` model's CatBoost JSON export (`model.json`, with
   `model.cbm` hashed for provenance) and writes the model tables (float
   borders, categorical hashes from `cat_feature_hashes.json`, CTR tables,
   binary-tree nodes) plus the 48-feature layout, thresholds, training
   constants and published metrics to a JSON serving bundle. CatBoost's
   Python-export format only supports oblivious trees, so the Depthwise
   model uses the JSON binary-tree schema; the runtime still understands the
   legacy oblivious schema for the hand-computed explanation fixtures.
2. `catboost-runtime.ts` evaluates CatBoost JSON binary trees (true -> right,
   false -> left, FloatFeature float32 border comparisons, OneHotFeature
   categorical compares and OnlineCtr Borders/Counter tables), matching
   CatBoost's `predict_proba` semantics.
3. `packages/services/tests/fraud-detection.test.ts` checks 20 golden
   validation rows against CatBoost's own predictions, and checks that the
   48-feature builder reproduces the training vector bit-for-bit (float32
   rounding included, including the collusion-grid formulas and constants).
   Local parity probes across six rows including failing scenario inputs
   matched CatBoost predictions with 0.000e+00 max difference.

Regenerate after changing the model (requires the frozen version directory;
the golden fixture generator needs CatBoost/pandas/numpy in the Ultron
environment):

```bash
cd tooling/models/catboost
python export_serving_bundle.py \
  --version-dir ../improvement/versions/v3_grid \
  --no-scenario-report ../improvement/versions/v3_strict_noscenario/report.json
python make_golden_fixture.py
```

## Decision policy

Two thresholds on the raw model score (the CatBoost Logloss head's
probability). The serving calibration artifact
(`fraud/calibration.ts`, fitted on validation only) additionally reports a
calibrated probability and a production-prevalence probability, and the cost
layer uses the reweighted probability; the approve/review/block thresholds
themselves stay on the raw score so the published operating point is
reproducible:

- `score < review` -> **approve**
- `review <= score < block` -> **review**
- `score >= block` -> **block**

The thresholds are chosen on **validation only**:

| Threshold | Value    | Rule                                                |
| --------- | -------- | --------------------------------------------------- |
| review    | 0.102045 | F2-optimal (recall-leaning)                         |
| block     | 0.297843 | smallest validation threshold with precision >= 95% |
| best-F1   | 0.484228 | best validation F1 (published-baseline comparison)  |

Serving calibration note: the calibration artifact was fit on validation rows
only (80,168 rows; `testRowsUsedInFit=false`) and selected isotonic (36 knots)
over Platt by validation log loss before test scoring. Isotonic's held-out test
log loss (0.005761) and Brier (0.000939) are worse than Platt (0.004576 /
0.000918) and raw (0.004588 / 0.000918); per the pre-registered validation-only
protocol the selected isotonic calibrator is kept and the caveat is reported
rather than switched post hoc using test labels. Because calibrators are
monotone, the approve/review/block thresholds remain on the raw score; the
calibrated and production-prevalence probabilities feed expected loss and
reporting.

Transparent rules can only **raise** severity: blacklist match -> block,
failed PINs (>=3) on a new device -> block (SIM-swap pattern), a small-payment
burst on a new device -> review (hard case), and extreme payer velocity ->
review. Each decision carries reason codes (`RC_NEW_DEVICE`, `RC_VELOCITY_1H`,
`RC_AMOUNT_ANOMALY`, `RC_FAILED_PINS`, `RC_IP_MISMATCH`, `RC_GEO_MISMATCH`,
`RC_SIM_SWAP_PATTERN`, `RC_PHISHING_CHANNEL`, `RC_MERCHANT_RISK`,
`RC_MODEL_HIGH_SCORE`, plus the app-level `RC_BLACKLIST_MATCH` and
`RC_BURST_NEW_DEVICE`) with concrete values in the detail text.

The trade-off is explicit and measured on the test split:

|                                                     | Value                                                           |
| --------------------------------------------------- | --------------------------------------------------------------- |
| Fraud flagged (review or block)                     | 1,247 of 1,327                                                  |
| **Missed fraud** (approved)                         | **80 rows (6.0%)**                                              |
| Legitimate payments incorrectly flagged             | 136 (56 blocked, 80 review-only)                                |
| Precision, review operating point (flagged 1,383)   | 0.9017                                                          |
| Precision reweighted to the assumed real prevalence | **0.7466**                                                      |
| Precision, block operating point (flagged 1,289)    | 0.9566 (reweighted 0.8762)                                      |
| Event-level fraud recall (review operating point)   | 0.8894 (362 of 407 events)                                      |
| Best-F1 operating point (flagged 1,255; 38 FP)      | precision 0.9697, recall 0.9171, F1 0.9427, event recall 0.8428 |

Lowering the thresholds catches more fraud but flags more legitimate
customers; raising them does the reverse. The review threshold is tuned for
recall (a missed fraud is expensive and hard to reverse), while the block
threshold demands 95% validation precision (blocking is disruptive). One
honest caveat: on this test split the review band is narrow (94 rows, 14 of
them fraud, tier precision 0.1489) versus 1,289 blocks -- the model is very
confident on most rows, so "review" is a small tier, not a broad safety net.
The reweighted precision matters because the simulation oversamples fraud
3.09x; at the assumed real prevalence 0.30%, 90.2% precision becomes ~74.7%.
The 5-seed test mean is 0.96548 +/- 0.00044 PR-AUC, and the served thresholds
are those of the primary seed-42 model; the pre-registered refit model
(train+validation, 0.96688 test PR-AUC) is shipped alongside for retraining
comparisons.

### Amount-aware, cost-sensitive action

The probability thresholds only choose the score band. On top of them,
`cost-policy.ts` compares the expected loss of each action in DZD (the cost
layer is applied to DZD payments only):

```
approve   = p * A
challenge = p * A * residualAfterChallenge + (1 - p) * challengeFriction
hold      = p * A * residualAfterHold      + (1 - p) * holdFriction
review    = p * A * residualAfterReview    + reviewCost
block     = p * A * residualAfterBlock     + (1 - p) * falseBlockCost
```

`A` is the payment amount, `p` the model score. Friction is a fixed cost plus
`abandonmentRate * A * margin`, so fraud loss grows with the full amount while
friction only grows with the PSP margin: a large payment is never cheaper to
block just because it is large.

Amount bands tighten the thresholds and raise the proof required for an
irreversible block:

| Band      | Amount (DZD)     | Review × | Block × | Block confidence floor |
| --------- | ---------------- | -------- | ------- | ---------------------- |
| micro     | < 1,000          | 1.25     | 1.50    | 0.50                   |
| low       | 1,000 – 10,000   | 1.10     | 1.15    | 0.50                   |
| medium    | 10,000 – 50,000  | 1.00     | 1.00    | 0.60                   |
| high      | 50,000 – 200,000 | 0.85     | 0.90    | 0.80                   |
| very_high | >= 200,000       | 0.70     | 0.80    | 0.90                   |

Default cost matrix (`DEFAULT_FRAUD_COST_MATRIX`): challenge 50 DZD + 5%
abandonment, hold 120 DZD + 10% abandonment (only above 50,000 DZD), review
250 DZD, false block 500 DZD + 50% churn, margin 2%, residual fraud 12% after a
challenge, 3% after a hold, 2% after a review, 0% after a block.

Policy table (the cost table breaks ties, the table sets the guardrails):

- `score >= block` (or the band floor): high/very-high amounts are **blocked**;
  smaller amounts take the cheapest of challenge / hold / block, never approve.
- `review <= score < block`: **never block**. Micro/low -> **challenge**,
  very-high -> **hold settlement**, medium/high -> the cheapest of review,
  challenge or hold.
- `score < review`: approve unless a step-up's expected cost is lower (large
  amount, moderate probability).

Internal actions are persisted and mapped back to the required three outputs:
`approve -> approve`, `review | challenge | hold -> review`, `block -> block`.
Every assessment stores `action`, `amount_band`, `expected_loss_minor`,
`expected_fraud_loss_minor` and the full `cost_breakdown`; the queue mirrors the
action and expected loss, and the audit entry carries them too. The web scorer
and the analyst queue (web and mobile) display the action, amount band and
expected loss.

## Analyst queue and decision log

`analyst_queue` follows `tooling/data_collecting/data/docs/ANALYST_QUEUE.md`:

- Dispositions are `confirmed_fraud | legitimate | escalated`.
- `final_label` is stored separately (1 / 0 / NULL) and never written back
  into any dataset label.
- `disposition_source` is `analyst`, `simulated` or `imported_external`;
  simulated rows have no `analyst_id` and are excluded from human metrics.
- Lifecycle: `pending -> claim -> in_review -> set_disposition -> decided`
  (or `escalated`), plus `reopen`, `override` (supervisor), `expire`.
- Every action appends to `analyst_decisions` with actor, server time and a
  SHA-256 hash chain (`prev_hash`, `entry_hash`); rows are never updated or
  deleted by the service.
- Appends are serialized under a Postgres advisory lock and `occurred_at` is
  forced strictly monotonic, so the canonical chain order `(occurred_at, id)`
  matches insertion order even under clock skew. `verifyDecisionChain`
  (exported from `@repo/database/schema`) recomputes each payload hash and
  reports the first broken link; the demo seed uses the same payload builder.
- A payment that is re-scored while its queue item is still open updates that
  item with the newest assessment and appends a `rescore` entry instead of
  leaving a stale snapshot.
- Queue reads join the assessment, so an analyst sees the amount and currency,
  the two thresholds next to the explanations, and payer/merchant/device/IP
  identifiers only through the redaction matrix: the admin console is a
  `supervisor` projection, so those values are one-way hashes, never raw
  identifiers (`privacy/analyst-dto.ts`, applied in `packages/api`).
- `fraud.payment_scored` and queue actions are written to `audit_logs` through
  the same audit port as the general risk service.

API procedures under `payments.risk`:
`scoreQrPayment`, `listAnalystQueue`, `getAnalystQueueItem`,
`claimAnalystQueueItem`, `assignAnalystQueueItem`, `releaseAnalystQueueItem`,
`setAnalystDisposition`, `escalateAnalystQueueItem`, `reopenAnalystQueueItem`,
`overrideAnalystDisposition`, `expireAnalystQueueItem`, `listAnalystDecisions`,
`getFraudMetrics`, plus the monitoring surface:
`getRiskMonitoringOverview`, `runDriftSnapshot`, `listDriftSnapshots`,
`listDriftAlerts`, `acknowledgeDriftAlert`, `listFraudModels`,
`registerFraudModel`, `startModelShadow`, `activateFraudModel`,
`retireFraudModel`, `rollbackFraudModel`, `evaluateChallenger`,
`listDecisionAudit`, `verifyRiskAuditChains`, `setRuleKillSwitch`,
`promoteRule`.

Case/label read models live under `payments.admin`
(`listFraudCases`, `getFraudLabelMetrics`, `getFraudRetrainingDecision`).
Customer safety procedures are mounted as `payments.profiles.safety`
(`getOverview`, `getDailyLimit`, `checkPayment`, `listTrustedMerchants`,
`setMerchantTrusted`, `freezeAccount`, `reportFraud`, `listMyFraudReports`,
`verifyReceipt`, `analyst.listCases`, `analyst.getCase`,
`privacy.listHolds`, `privacy.runRetentionSweep`, `privacy.createLegalHold`,
`privacy.releaseLegalHold`).

Access: any authenticated user can score their own payment; queue reads and
actions require an admin, and assign/override require a supervisor
(`superAdmin`). Safety procedures check the `safety` RBAC matrix in addition
to authentication.

## Reporting: detection vs false alarms

The admin console and `getFraudMetrics` keep these separate:

- **Flagged for review** – model candidates (`review` + `block`); not fraud.
- **Confirmed fraud** – only from a human disposition (`final_label = 1`).
- **False alarms** – payments a human marked legitimate after review.
- **Simulated dispositions** – shown with a SIM label and excluded from every
  human metric (precision, confirmation rate, false alarms).

Definitions used by `getFraudMetrics`: `precisionAtReview` is
`confirmed_fraud / (confirmed_fraud + legitimate)` (an escalation is a third
outcome, not a negative), dispositions are windowed by `decided_at` with a
`flagged_at` fallback, and `pendingReview` counts items still in `pending`
rather than every open item.

`docs/trustpay/fraud-evaluation.json` holds the offline benchmark, assembled
by the dependency-free `python tooling/models/catboost/c1_report.py` from the
frozen v3 version reports, validation-only calibration artifact and historical
walk-forward JSON. Its blocks are `protocol`, `thresholds`, `validation`,
`test` (decision counts, operating points, scenario recall, refit, 5-seed
aggregates, bootstrap CIs), `versions`, `ablation` (`strict` and `partial`),
`servingCalibration`, `hardCase`, `hardCaseAblations` and `historicalWalkForward`.
The authoritative historical walk-forward numbers remain
`tooling/models/evaluation/runs/walkforward-report.json` (4-fold expanding
window, earlier 34-feature pipeline); they are context distinct from the final
v3 fixed-holdout evaluation:

| Metric (v3 final held-out test split, Aug–Oct)      | Value                                                                          |
| --------------------------------------------------- | ------------------------------------------------------------------------------ |
| Rows / fraud rows                                   | 138,841 / 1,327                                                                |
| PR-AUC / ROC-AUC                                    | 0.96608 / 0.99710                                                              |
| PR-AUC 95% bootstrap CI                             | 0.95705–0.97368                                                                |
| Fraud flagged review or block                       | 1,247 (1,233 blocked, 14 review-only)                                          |
| Fraud missed (approved)                             | 80                                                                             |
| Legitimate payments incorrectly flagged             | 136 (56 blocked, 80 review-only)                                               |
| Precision at review / recall                        | 0.9017 / 0.9397                                                                |
| Precision reweighted to real prevalence             | 0.7466                                                                         |
| Precision at block / recall                         | 0.9566 / 0.9292 (reweighted 0.8762)                                            |
| Event-level fraud recall (review point)             | 0.8894 (362 of 407 events)                                                     |
| 5-seed test PR-AUC / refit test PR-AUC              | 0.96548 +/- 0.00044 / primary refit 0.96688 (5-seed refit 0.96679 +/- 0.00018) |
| Strict provenance no-scenario test PR-AUC           | 0.01032 (5-seed 0.01010 +/- 0.00056; ROC-AUC 0.51224)                          |
| Partial ablation test PR-AUC (not true no-scenario) | 0.57163                                                                        |

The `simulatedAnalystDispositions` entry in the v3 report is a stub noting it
was not regenerated because `c1_report.py` reads frozen report JSON only and
does not load per-row test labels; earlier noisy-analyst toy counts were
illustrative, never human ground truth, and are not part of the v3 metrics.
In the app, simulated dispositions remain labelled SIM and excluded from human
metrics; confirmed catches and false alarms are counted separately from analyst
disposition records.

## Beyond scoring: what is wired and what is advisory

The C1 hardening added modules, tables and API surfaces around the detector.
They are not all on the live decision path:

**Wired**

- Velocity snapshots and trust lookups are loaded inside `scoreQrPayment`
  (`fraud/velocity-loader.ts`, `fraud/trust-loader.ts`), and QR pre-scoring is
  merged into the rule context (`qr/qr-pre-scoring.ts`). The served CatBoost
  vector is the 48-feature `v3_grid` layout evaluated by the in-process runtime.
- Serving calibration is applied to every assessment (`fraud/calibration.ts`);
  the raw score still drives the two thresholds. The v3 calibration artifact
  (validation-fitted isotonic, with Platt/raw metrics alongside) feeds the
  calibrated and prevalence-reweighted probabilities used by the cost layer and
  reporting; because the calibrator is monotone, fixed raw-score thresholds are
  unchanged. Adversarial scenario tests were updated for the new calibration
  and cost-layer behavior (for example, a legit high-value low-score payment
  can still be step-up challenged by the cost layer even though its model
  band is approve).
- Expected-loss actions, amount bands and cost breakdowns are persisted and
  returned by the API and the analyst console.
- Monitoring is exposed through `payments.risk`: drift snapshots and alerts,
  champion/challenger registry, shadow decisions, decision-input hash chain
  verification and rule kill-switch/promotion.
- `trustpay_drift_snapshot` runs daily at 03:15 UTC (`job_schedules`, seeded by
  `seed/fraud-jobs.ts`) and writes one snapshot plus one alert row per breached
  signal. `trustpay_retention_sweep` runs daily at 04:30 UTC with
  `{ "dryRun": false }`; a manually enqueued run stays a dry run unless its
  payload says otherwise.
- The customer safety namespace is live under `payments.profiles.safety`, and
  the checkout pay path now enforces the daily limit through a
  `CheckoutSafetyPort` inside `payCheckoutSession` (the app preflight is no
  longer the only check).
- Legal holds are append-only audit entries; the retention sweep honours them
  and the privacy pepper (`TRUSTPAY_PRIVACY_PEPPER`) fails closed in production.
- The fail-safe module (latency budget, circuit breaker, bounded degradation)
  and the rule-set guard are used by the risk service.

**Advisory / not wired**

- The persisted case store (`fraud_cases`, `fraud_case_items`) and label store
  (`fraud_label_store`, `fraud_label_reviews`) are migrated and tested, but
  the admin procedures still group cases and compute label metrics in memory
  from `analyst_queue`. Nothing materialises cases or labels automatically.
- Secondary review sampling, active-learning export and the retraining
  evaluator are library functions; no job or screen drives them yet.
- Champion/challenger promotion is an admin action; there is no automatic
  promotion job.
- The daily-limit check inside checkout is in-request, not serialized: two
  concurrent payments can both read the same spent total before either posts.
  A truly atomic limit needs a database lock around check-and-post.
- The merchant-trust toggle is revocable on mobile and web, but there is no
  merchant picker to trust a new merchant from the safety screen.

## Hard case

The dataset contains legitimate phone-shopping bursts and fraudulent
small-burst attacks, both on brand-new devices. Measured on the test split
(`hardCase` in `fraud-evaluation.json` at the validation best-F1 threshold
0.484228):

| Slice                              | Rows | Fraud rows | Flagged (rate) |
| ---------------------------------- | ---- | ---------- | -------------- |
| Fraud small burst, new device      | 555  | 555        | 549 (98.9%)    |
| Legitimate small burst, new device | 486  | 0          | 2 (0.4%)       |

So with the scenario-generated and scenario-derived features the model separates
this "hard case" almost perfectly -- it is not hard for the model as trained.
The committed `fraud-evaluation.json` also carries `hardCaseAblations`:

| Ablation                                             | Threshold | Fraud slice flagged | Legit slice flagged |
| ---------------------------------------------------- | --------- | ------------------- | ------------------- |
| `v3_partial_noscenario` (37 features; partial)       | 0.246003  | 472/555 (85.0%)     | 432/486 (88.9%)     |
| `v3_strict_noscenario` (6 features; true provenance) | 0.049113  | 0/555 (0.0%)        | 3/486 (0.6%)        |

The partial ablation still keeps scenario-mutated raw fields (amount, channel,
hour, IP, device age, failed PINs), so both bursts are heavily flagged and its
reading is optimistic. Under the strict provenance ablation the fraud burst
slice is not flagged at all, consistent with near-chance headline ranking:
the shape alone carries essentially no transferable signal in this simulation,
so a human must review it.

The console's "Hard case" preset scores the same shape interactively. Because
the served model has the scenario features, it returns Block at the served
thresholds -- the analyst note in the UI still says a review flag is a
candidate, and the queue keeps every block for post-hoc review.

## Limitations

- Simulated data: the amounts, channel mix and month weights are calibrated on
  real Algerian aggregates, but the rows, fraud labels and scenarios are not
  observed payments.
- Scenario-generated and scenario-derived features inflate PR-AUC, including
  the two collusion amount-lattice features fit from train-split
  merchant-collusion seed rows; the 0.96608 test PR-AUC is an optimistic
  ceiling. Quote the strict no-scenario ablation (`scenario_provenance.py`,
  v3 strict test PR-AUC 0.01032 / 5-seed 0.01010), which is near chance in this
  simulation. The 37-feature partial ablation (0.57163) is optimistic because
  it keeps scenario-mutated raw fields and must not be quoted as the honest
  no-scenario result.
- Calibration selection caveat: isotonic was chosen on validation log loss
  before test scoring, but on held-out test its log loss/Brier are worse than
  Platt/raw; per the pre-registered validation-only protocol it is kept and
  reported rather than switched post hoc using test labels.
- Prevalence is oversampled (0.92% vs the assumed 0.30% real); reweight for
  production expectations. The review band is narrow (94 test rows, 14 fraud
  at the served thresholds), so "review" is not a broad safety net.
- Small segments in the historical walk-forward evaluation are unproven, not
  weak: the new-customer segment has 18 fraud rows, so it is marked
  insufficient; payer-history terciles (560-613 fraud rows each) give the
  powered view there. The final v3 report does not claim segment-level
  significance beyond its scenario/hard-case slices.
- Rows inside a burst are correlated, so row-level precision/recall over-weight
  a few attacks; event-level recall is reported alongside.
- The model is a decision aid. A review flag is a candidate, and only a human
  disposition confirms fraud.
- The multi-window feature experiment report
  (`tooling/models/evaluation/runs/multiwindow-report.json`) was regenerated
  with the strict drop list, but its no-scenario recovery is an upper bound:
  the multi-window features are computed from the same scenario-mutated stream
  (timestamp, amount, device), so they can re-encode the burst shape the
  scenario created. The clean no-scenario estimate is the strict ablation /
  historical walk-forward report.

## End-to-end tests

The Playwright suite in `apps/web/e2e` drives the C1 console on both clients
(Next web and the Expo web client) against a seeded database, with an opt-in
headed demo. See [`FRAUD-E2E.md`](./FRAUD-E2E.md) for the coverage matrix,
prerequisites and commands.

## Reproduce

```bash
# Frozen final version evaluation (Ultron remote environment with CatBoost/sklearn/pandas;
# configs/final_selection.json was frozen before this single test pass):
cd tooling/models/improvement
python -u final_holdout_eval.py           # -> versions/*/report.json, model.cbm/model.json, scores
python -u calibrate_serving.py            # -> calibration_artifact.json (validation-only fit)

# Serving bundle + golden fixture + offline report:
cd ../catboost
python export_serving_bundle.py \
  --version-dir ../improvement/versions/v3_grid \
  --no-scenario-report ../improvement/versions/v3_strict_noscenario/report.json
python make_golden_fixture.py             # validation rows only, needs CatBoost on Ultron
python c1_report.py                       # dependency-free JSON report -> docs/trustpay/fraud-evaluation.json

# Hugging Face upload (local session/token; builds staging package and never prints token):
cd ../../..
python tooling/models/catboost/push_to_hf.py \
  --repo-id aymenmerabta12/trustpay-fraud-catboost

# Historical offline evaluation (pinned env: tooling/models/evaluation/requirements.txt)
cd tooling/models/evaluation
python smoke_gate.py                      # cheap gate: walkforward --smoke twice + calibrate --self-test
python -u walkforward_eval.py             # full 4-fold protocol -> runs/walkforward-report.json
python -u eval_catboost.py                # 5-seed fixed split -> runs/eval_catboost.json
python -u calibrate_thresholds.py         # thresholds/calibration -> runs/calibration-report.json
python -u multiwindow_features.py         # multi-window experiment -> runs/multiwindow-report.json

# App
cd ../../..
bun run db:generate && bun run db:migrate && bun run seed:trustpay
bun run --cwd packages/services test
bun run typecheck && bun run lint:all && bun run test
```

### Evaluation environment and gate

The final v3 reports were produced through the Ultron remote environment
(catboost 1.2.10, scikit-learn 1.6.1, pandas 2.3.3) using `final_holdout_eval.py`
and `calibrate_serving.py`; `tooling/models/improvement/versions/*/report.json`
records their configs, data counts, feature lists and metrics. The historical
evaluation reports under `tooling/models/evaluation/` were produced with Python
3.13.0b3, catboost 1.2.10, numpy 2.5.5, pandas 3.1.2, pyarrow 26.0.1 and
scikit-learn 1.10.0, pinned in
`tooling/models/evaluation/requirements.txt`; the walk-forward report records
them in `meta.python` together with its exact command. The fixed
train/val/test split is never modified: the historical walk-forward ignores it
and `eval_catboost.py` reads it as-is; the final v3 scripts drop test rows from
the harness until the frozen single test evaluation.

`smoke_gate.py` is the documented local Python gate for the historical
evaluators (the repository CI workflow runs only the Bun gates, so it is not
wired there): it runs `walkforward_eval.py --smoke` twice and requires identical
metric lines, then `calibrate_thresholds.py --self-test`, which proves test rows
cannot enter the calibration fit. It writes nothing and takes about a minute on
the committed dataset.
