# Analyst Queue & Disposition Log — schema contract

**Purpose.** The C1 application must let a human analyst review flagged QR payments and record a disposition.
This document defines the queue, the disposition values, the reason codes and the append-only decision log the
app must implement.

**What the dataset ships.** Nothing of this: `qr_payments_algeria.parquet` has 33 columns and **none** is a
disposition, queue, analyst or decision-log column. `is_fraud` is the dataset's simulated ground truth, not an
analyst decision. The queue is application state created by C1; it is not part of the training table.

**Hard separation rule.** The queue lives in its own tables/schema. `is_fraud` is immutable. A disposition is
**never** joined into feature construction or training, and a `final_label` is **never** written back into
`is_fraud`. Auto-generated dispositions (rules, heuristics, an LLM, or a simulator) must carry
`disposition_source = 'simulated'` and must never be counted as human ground truth.

---

## 1. Queue table (`analyst_queue`)

One row per flagged transaction (a transaction can be re-queued later under a new `queue_id`).

| Column                     | Type        | Null | Description                                                                                                         |
| -------------------------- | ----------- | ---- | ------------------------------------------------------------------------------------------------------------------- |
| `queue_id`                 | text / UUID | no   | Primary key (ULID/UUID).                                                                                            |
| `txn_id`                   | text        | no   | FK to `qr_payments_algeria.txn_id` in benchmark mode, or the app's payment id in production.                        |
| `environment`              | enum        | no   | `production`, `sandbox`, `benchmark`. Benchmark rows are synthetic-dataset rows.                                    |
| `flagged_at`               | timestamptz | no   | When the item entered the queue.                                                                                    |
| `flagged_by`               | enum        | no   | `model`, `rule`, `analyst`, `import`.                                                                               |
| `model_name`               | text        | yes  | e.g. `qr-fraud-nn`; null for rule/manual flags.                                                                     |
| `model_version`            | text        | yes  | Immutable version string of the scoring artefact.                                                                   |
| `score`                    | double      | yes  | Model score in [0, 1] at flag time (snapshot).                                                                      |
| `decision`                 | enum        | no   | Three-class decision at flag time: `approve`, `review`, `block` (from two thresholds).                              |
| `threshold_review`         | double      | yes  | Review threshold in force at flag time.                                                                             |
| `threshold_block`          | double      | yes  | Block threshold in force at flag time.                                                                              |
| `reason_codes`             | text[]      | no   | One or more codes from §4 (machine-generated at flag time).                                                         |
| `priority`                 | smallint    | no   | 1 (highest) … 5, or an SLA tier.                                                                                    |
| `status`                   | enum        | no   | `pending`, `in_review`, `decided`, `escalated`, `expired`.                                                          |
| `assigned_analyst_id`      | text        | yes  | Current owner (claim).                                                                                              |
| `assigned_at`              | timestamptz | yes  | When the item was claimed.                                                                                          |
| `sla_due_at`               | timestamptz | yes  | Deadline derived from priority.                                                                                     |
| `disposition`              | enum        | yes  | `confirmed_fraud`, `legitimate`, `escalated` (only when decided/escalated).                                         |
| `disposition_source`       | enum        | yes  | `analyst`, `simulated`, `imported_external`.                                                                        |
| `analyst_id`               | text        | yes  | The human who set the current disposition (null for simulated).                                                     |
| `disposition_reason_codes` | text[]      | yes  | Analyst-selected codes explaining the disposition.                                                                  |
| `decided_at`               | timestamptz | yes  | When the current disposition was set.                                                                               |
| `final_label`              | smallint    | yes  | `1` only with `confirmed_fraud`, `0` only with `legitimate`, `NULL` for `escalated`/open. Separate from `is_fraud`. |
| `notes`                    | text        | yes  | Free-text analyst note (no secrets or card data).                                                                   |
| `evidence_refs`            | jsonb       | yes  | Links to case evidence (device history, IPs, merchant record) — references, not raw PII.                            |
| `superseded_by_queue_id`   | text        | yes  | Set when a later queue entry replaces this one.                                                                     |
| `updated_at`               | timestamptz | no   | Last state change.                                                                                                  |

Constraints: unique open entry per `txn_id` (partial unique index where `status in ('pending','in_review','escalated')`);
`final_label` consistency check with `disposition`; `disposition_source = 'analyst'` requires `analyst_id` and
`decided_at`; `disposition_source = 'simulated'` requires `analyst_id IS NULL`.

---

## 2. Decision log (`analyst_decisions`) — append-only

Every action on a queue item is a new row; rows are never updated or deleted.

| Column               | Type        | Null | Description                                                                                                            |
| -------------------- | ----------- | ---- | ---------------------------------------------------------------------------------------------------------------------- |
| `decision_id`        | text / UUID | no   | Primary key.                                                                                                           |
| `queue_id`           | text        | no   | FK to `analyst_queue`.                                                                                                 |
| `txn_id`             | text        | no   | Denormalised for audit.                                                                                                |
| `actor_type`         | enum        | no   | `analyst`, `supervisor`, `system`, `simulator`.                                                                        |
| `actor_id`           | text        | no   | Analyst id, service name or simulator id.                                                                              |
| `action`             | enum        | no   | `claim`, `assign`, `release`, `request_info`, `set_disposition`, `escalate`, `reopen`, `override`, `expire`, `import`. |
| `from_status`        | enum        | yes  | Status before the action.                                                                                              |
| `to_status`          | enum        | yes  | Status after the action.                                                                                               |
| `disposition_before` | enum        | yes  | Previous disposition.                                                                                                  |
| `disposition_after`  | enum        | yes  | New disposition.                                                                                                       |
| `reason_codes`       | text[]      | yes  | Codes attached to this action.                                                                                         |
| `score_snapshot`     | double      | yes  | Score the actor saw at decision time.                                                                                  |
| `notes`              | text        | yes  | Short rationale.                                                                                                       |
| `occurred_at`        | timestamptz | no   | Server time, not client time.                                                                                          |
| `request_id`         | text        | yes  | Idempotency key.                                                                                                       |
| `prev_hash`          | text        | yes  | Optional tamper-evidence chain.                                                                                        |
| `entry_hash`         | text        | yes  | Optional hash of this entry.                                                                                           |

The current queue state must be reconstructible by replaying `analyst_decisions`; the `analyst_queue` row is a
materialised view of that log.

---

## 3. Disposition values

| Value             | Meaning                                                                | `final_label` |
| ----------------- | ---------------------------------------------------------------------- | ------------- |
| `confirmed_fraud` | Analyst confirmed fraud after review.                                  | 1             |
| `legitimate`      | Analyst judged the payment legitimate.                                 | 0             |
| `escalated`       | Needs a supervisor, a second analyst or an external report; not final. | NULL          |

`disposition_source = 'simulated'` means the disposition was generated by a script, rule, LLM or simulator. Such
rows are useful for UI demos and pipeline tests, but they must be filtered out of every "confirmed" metric and
clearly labelled in the UI (e.g. "SIMULATED DISPOSITION").

---

## 4. Reason-code taxonomy (initial set)

| Code                  | Meaning                                                           |
| --------------------- | ----------------------------------------------------------------- |
| `RC_NEW_DEVICE`       | Device younger than 7 days (`device_is_new`).                     |
| `RC_VELOCITY_1H`      | High payer/device/merchant count in the last hour.                |
| `RC_AMOUNT_ANOMALY`   | Amount far from the channel/merchant baseline.                    |
| `RC_FAILED_PINS`      | Repeated failed PINs in the last hour.                            |
| `RC_IP_MISMATCH`      | IP wilaya differs from the payer's home wilaya.                   |
| `RC_GEO_MISMATCH`     | IP wilaya differs from the merchant wilaya.                       |
| `RC_SIM_SWAP_PATTERN` | Failed PINs plus a new device/SIM pattern.                        |
| `RC_PHISHING_CHANNEL` | Internet-channel payment with a suspicious amount/device pattern. |
| `RC_MERCHANT_RISK`    | Merchant-level risk signal.                                       |
| `RC_MODEL_HIGH_SCORE` | Model score above the review/block threshold.                     |
| `RC_MANUAL_REFERRAL`  | Flagged by a human, not a model.                                  |
| `RC_EXTERNAL_REPORT`  | Reported by a partner, customer or authority.                     |

Codes must be versioned in the app; add new codes rather than redefining old ones.

---

## 5. Lifecycle

```
pending ──claim──> in_review ──set_disposition──> decided
   │                  │  └──escalate──> escalated ──reopen──> in_review
   └──expire──> expired                         └──override──> decided
```

- A reviewer claims an item (`claim`), reviews the evidence, then sets one disposition.
- `escalated` items are returned to the queue with a supervisor or a second analyst (`reopen`).
- Re-opening a decided item creates a new log row; the previous disposition stays in the log.
- An `override` needs a supervisor id and a reason code.

---

## 6. Illustrative record (every value simulated)

This is a shape example, **not** a real disposition:

```json
{
  "queue_id": "Q-2026-000123",
  "txn_id": "TX-00123456",
  "environment": "benchmark",
  "flagged_at": "2026-09-14T10:22:31Z",
  "flagged_by": "model",
  "model_name": "qr-fraud-nn",
  "model_version": "0.3.0",
  "score": 0.87,
  "decision": "review",
  "reason_codes": ["RC_NEW_DEVICE", "RC_VELOCITY_1H", "RC_FAILED_PINS"],
  "priority": 2,
  "status": "decided",
  "disposition": "confirmed_fraud",
  "disposition_source": "simulated",
  "analyst_id": null,
  "decided_at": "2026-09-14T10:25:00Z",
  "final_label": 1,
  "notes": "Example only - generated by a simulator, not a human analyst."
}
```

In benchmark mode the UI should show `is_fraud` (when the app is allowed to) as **dataset ground truth**, never as
an analyst disposition.

---

## 7. Metrics the queue must expose

Report human and simulated dispositions separately:

- **Alert volume** per day, by priority and reason code.
- **Precision at the review budget** = `confirmed_fraud / reviewed` (human dispositions only).
- **Confirmation rate** = `confirmed_fraud / (confirmed_fraud + legitimate)`.
- **Escalation rate** = `escalated / reviewed`.
- **Backlog** = open `pending` + `in_review` items; **age** distribution.
- **Time to decision** = `decided_at − flagged_at` (median, p90); **SLA breach rate** = share with
  `decided_at > sla_due_at`.
- **Rework** = reopened / decided; **override rate** = overrides / decided.
- **Inter-analyst agreement** (Cohen's κ) on a double-reviewed sample.
- **Drift**: confirmation rate by scenario, channel, split and model version.

---

## 8. Anti-leakage and evaluation rules

1. Queue/disposition tables are joined to the payment table **only for evaluation and reporting**, never when
   building features or training a model.
2. If a model is trained on analyst feedback, that is a separate, explicitly versioned dataset; `is_fraud` must
   not be replaced by `final_label`.
3. `disposition_source = 'simulated'` rows must be excluded from precision/recall of the human review process and
   from any "confirmed fraud" count.
4. `escalated` is not a negative class and has no `final_label`; exclude it or model it as a third outcome.
5. Never expose `fraud_scenario`, `hard_case` or `label_source` to the analyst or the model (§6 of the data card).
6. A queue entry flagged on a benchmark row inherits the dataset's caveats: oversampled prevalence, burst
   inflation, entity overlap across splits. Report event-level and reweighted metrics alongside row-level ones.

---

## 9. Access, audit and retention

- Role-based access: analysts see assigned items; supervisors see all and approve overrides; auditors read the log.
- `analyst_id` is a stable pseudonymous id, never a personal email in the payment table.
- The decision log is append-only with server timestamps; retention follows the project's legal policy.
- Free-text notes must not contain full card numbers, PINs, tokens or other secrets.
- Export of queue data for ML requires the same review as any personal-data export.

---

## 10. C1 acceptance checklist

- [ ] `analyst_queue` and `analyst_decisions` exist with the fields above (or a documented superset).
- [ ] Disposition is restricted to `confirmed_fraud | legitimate | escalated`.
- [ ] `final_label` is stored separately from `is_fraud`; nothing writes back to `is_fraud`.
- [ ] Simulated dispositions are labelled in the UI and excluded from human metrics.
- [ ] Claim / assign / escalate / reopen / override are all logged with actor and server time.
- [ ] Reason codes come from a versioned taxonomy.
- [ ] The metrics in §7 are queryable, split by `disposition_source`.
- [ ] Access control and append-only audit are enforced.
