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

| Piece                                       | Path                                                                                               |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| CatBoost serving bundle                     | `packages/services/src/risk/fraud/artifacts/trustpay-fraud-catboost.json`                          |
| TypeScript inference runtime                | `packages/services/src/risk/fraud/catboost-runtime.ts`                                             |
| Feature pipeline (34 training features)     | `packages/services/src/risk/fraud/features.ts`                                                     |
| Two-threshold policy + rules + reason codes | `packages/services/src/risk/fraud/policy.ts`                                                       |
| Detector entry point                        | `packages/services/src/risk/fraud/model.ts`                                                        |
| Scoring, queue, dispositions, metrics       | `packages/services/src/risk/fraud-service.ts`                                                      |
| Tables                                      | `packages/database/src/schema/risk.ts` (`fraud_assessments`, `analyst_queue`, `analyst_decisions`) |
| oRPC procedures                             | `packages/api/src/risk/{schemas,contract,actions,procedures}.ts`                                   |
| Admin console                               | `apps/web/src/features/risk-admin/` (`/admin/fraud`)                                               |
| Benchmark report                            | `docs/trustpay/fraud-evaluation.json`                                                              |
| Training / export / evaluation              | `tooling/models/catboost/`                                                                         |

## The model

- **Algorithm:** CatBoost (gradient boosting on decision trees), CPU training.
- **Artifact:** `best_model.cbm`, published as
  [`aymenmerabta12/trustpay-fraud-catboost`](https://huggingface.co/aymenmerabta12/trustpay-fraud-catboost)
  with `best_report.json`, `metrics.jsonl` and the training code.
- **Target:** `is_fraud` on the simulated Algerian QR-payment table
  (`qr_payments_algeria.parquet`, 400,000 rows, temporal split).
- **Features:** channel, amount, merchant sector/wilaya, payer home wilaya, IP
  wilaya, mismatch flags, device OS/age, hour/calendar features, failed PINs,
  and backward-only 1-hour velocity aggregates. Identifiers, timestamps and
  every label-derived column are excluded.

### Head-to-head (5-seed test PR-AUC, same protocol)

| Model        | Test PR-AUC | Refit train+val PR-AUC | ROC-AUC     | Val PR-AUC  |
| ------------ | ----------- | ---------------------- | ----------- | ----------- |
| **CatBoost** | **0.93134** | **0.93308**            | 0.98757     | **0.93711** |
| XGBoost      | 0.92776     | 0.93110                | **0.98826** | 0.93589     |
| LightGBM     | 0.92478     | 0.92635                | 0.98721     | 0.93680     |

CatBoost wins test PR-AUC under both the standard split and the refit
protocol, and has very low seed variance. The margin over XGBoost (~0.004 AP)
is real but small; XGBoost keeps the best ROC-AUC by 0.0007. At the review
operating point event-level recall is a practical tie between CatBoost
(~0.8806) and XGBoost (0.8796), with LightGBM behind (0.8550).

**Caveat that matters more than the ranking:** removing the
scenario-generated features (`device_is_new`, velocity aggregates) drops
CatBoost's test PR-AUC from 0.931 to **0.799** while ROC-AUC barely moves. The
no-scenario number is the honest production expectation; the 0.93 is a ceiling
that assumes those signals exist at inference time.

## In-app inference

The web app serves the model itself, with no Python sidecar:

1. `tooling/models/catboost/export_serving_bundle.py` imports CatBoost's own
   generated Python export and writes the model tables (float borders, cat
   hashes, CTR tables, oblivious trees) plus the feature layout to a JSON
   bundle.
2. `catboost-runtime.ts` mirrors CatBoost's `apply_catboost_model` exactly,
   including CTR target statistics and 64-bit hash combining (BigInt).
3. `packages/services/tests/fraud-detection.test.ts` checks 22 golden rows
   against CatBoost's own predictions to 9 decimal places, and checks that the
   feature builder reproduces the training vector bit-for-bit (float32
   rounding included).

Regenerate after changing the model:

```bash
cd tooling/models/catboost
python export_serving_bundle.py
python make_golden_fixture.py
```

## Decision policy

Two thresholds on the model score (the CatBoost Logloss head's probability; it
is not separately calibrated):

- `score < review` -> **approve**
- `review <= score < block` -> **review**
- `score >= block` -> **block**

The thresholds are chosen on **validation only**:

| Threshold | Value    | Rule                                                |
| --------- | -------- | --------------------------------------------------- |
| review    | 0.163050 | F2-optimal (recall-leaning)                         |
| block     | 0.247937 | smallest validation threshold with precision >= 95% |

Transparent rules can only **raise** severity: blacklist match -> block,
failed PINs (>=3) on a new device -> block (SIM-swap pattern), a small-payment
burst on a new device -> review (hard case), and extreme payer velocity ->
review. Each decision carries reason codes (`RC_NEW_DEVICE`, `RC_VELOCITY_1H`,
`RC_AMOUNT_ANOMALY`, `RC_FAILED_PINS`, `RC_IP_MISMATCH`, `RC_GEO_MISMATCH`,
`RC_SIM_SWAP_PATTERN`, `RC_PHISHING_CHANNEL`, `RC_MERCHANT_RISK`,
`RC_MODEL_HIGH_SCORE`, plus the app-level `RC_BLACKLIST_MATCH` and
`RC_BURST_NEW_DEVICE`) with concrete values in the detail text.

The trade-off is explicit and measured on the test split:

|                                                     | Value                      |
| --------------------------------------------------- | -------------------------- |
| Fraud flagged (review or block)                     | 1,187 of 1,327             |
| **Missed fraud** (approved)                         | **140 rows (10.5%)**       |
| Legitimate payments incorrectly flagged             | 108 (77 blocked)           |
| Precision, review operating point                   | 0.9166                     |
| Precision reweighted to the assumed real prevalence | **0.7794**                 |
| Precision, block operating point                    | 0.9387 (reweighted 0.8311) |
| Event-level fraud recall                            | 0.8747                     |

Lowering the thresholds catches more fraud but flags more legitimate
customers; raising them does the reverse. The review threshold is tuned for
recall (a missed fraud is expensive and hard to reverse), while the block
threshold demands 95% validation precision (blocking is disruptive). One
honest caveat: on this test split the review band is narrow (39 rows, 8 of
them fraud, tier precision 0.205) versus 1,256 blocks -- the model is very
confident on most rows, so "review" is a small tier, not a broad safety net.
The reweighted precision matters because the simulation oversamples fraud
3.09x; at the assumed real prevalence 0.30%, 92% precision becomes ~78%.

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
  payer, merchant, device, IP and the two thresholds next to the explanations.
- `fraud.payment_scored` and queue actions are written to `audit_logs` through
  the same audit port as the general risk service.

API procedures under `payments.risk`:
`scoreQrPayment`, `listAnalystQueue`, `getAnalystQueueItem`,
`claimAnalystQueueItem`, `assignAnalystQueueItem`, `releaseAnalystQueueItem`,
`setAnalystDisposition`, `escalateAnalystQueueItem`, `reopenAnalystQueueItem`,
`overrideAnalystDisposition`, `expireAnalystQueueItem`, `listAnalystDecisions`,
`getFraudMetrics`.

Access: any authenticated user can score their own payment; queue reads and
actions require an admin, and assign/override require a supervisor
(`superAdmin`).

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

`docs/trustpay/fraud-evaluation.json` holds the offline benchmark
(`python tooling/models/catboost/c1_report.py`):

| Metric (test split, Aug–Oct)            | Value                 |
| --------------------------------------- | --------------------- |
| Rows / fraud rows                       | 138,841 / 1,327       |
| PR-AUC / ROC-AUC                        | 0.93137 / 0.98739     |
| Fraud flagged review or block           | 1,187 (1,179 blocked) |
| Fraud missed (approved)                 | 140                   |
| Legitimate payments incorrectly flagged | 108 (77 blocked)      |
| Precision at review / recall            | 0.9166 / 0.8945       |
| Precision reweighted to real prevalence | 0.7794                |
| Event-level fraud recall                | 0.87469 (407 events)  |

The simulated analyst dispositions in that report are **simulated** (a noisy
85% / 92% analyst) and are labelled as such; they are only there to show how
confirmed catches and false alarms are counted separately.

## Hard case

The dataset contains legitimate phone-shopping bursts and fraudulent
small-burst attacks, both on brand-new devices. Measured on the test split
(`hardCase` in `fraud-evaluation.json`):

| Slice                              | Rows | Mean score | Flagged | Blocked |
| ---------------------------------- | ---- | ---------- | ------- | ------- |
| Fraud small burst, new device      | 555  | 0.9496     | 98.7%   | 98.4%   |
| Legitimate small burst, new device | 486  | 0.0095     | 0.6%    | 0.6%    |

So with the scenario-generated features the model separates this "hard case"
almost perfectly -- it is not hard for the model as trained. The honest view
is the no-scenario ablation (`hardCaseNoScenario`): without
`device_is_new` and the velocity aggregates, fraud and legitimate bursts both
have mean scores around 0.37-0.38, and **99.6% of the legitimate bursts are
flagged** alongside 98.6% of the fraud bursts. That is the real dilemma: the
shape alone cannot tell a shopping burst from an attack, so a human must
review it, and the false-alarm cost is high when those signals are absent.

The console's "Hard case" preset scores the same shape interactively. Because
the served model has the scenario features, it returns block (score ~0.98) --
the analyst note in the UI still says a review flag is a candidate, and the
queue keeps every block for post-hoc review.

## Limitations

- Simulated data: the amounts, channel mix and month weights are calibrated on
  real Algerian aggregates, but the rows, fraud labels and scenarios are not
  observed payments.
- Scenario-generated features inflate PR-AUC; quote the no-scenario ablation.
- Prevalence is oversampled (0.92% vs an assumed 0.30%); reweight for
  production expectations.
- Rows inside a burst are correlated, so row-level precision/recall over-weight
  a few attacks; event-level recall is reported alongside.
- The model is a decision aid. A review flag is a candidate, and only a human
  disposition confirms fraud.

## End-to-end tests

The Playwright suite in `apps/web/e2e` drives the C1 console on both clients
(Next web and the Expo web client) against a seeded database, with an opt-in
headed demo. See [`FRAUD-E2E.md`](./FRAUD-E2E.md) for the coverage matrix,
prerequisites and commands.

## Reproduce

```bash
# Model + bundle + golden fixture
cd tooling/models/catboost
python train_catboost.py --rounds 8        # only if retraining
python export_serving_bundle.py
python make_golden_fixture.py
python c1_report.py

# App
cd ../../..
bun test packages/services/tests/fraud-detection.test.ts
bun run typecheck && bun run lint:all && bun run test
```
