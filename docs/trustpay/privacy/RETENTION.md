# Retention schedule and legal holds

Companion to [`../PRIVACY-COMPLIANCE.md`](../PRIVACY-COMPLIANCE.md). Policy
defaults are in `packages/services/src/risk/privacy/retention.ts`
(`RETENTION_POLICY`); the job is
`packages/services/src/safety/retention-service.ts`.

## Schedule

| Category     | Days | Years | Example data                                                                  | Applies to                                                                 |
| ------------ | ---: | ----: | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `identifier` |  730 |     2 | name, email, phone, IBAN, wallet owner, contact identifiers                   | `user_profiles`, `contacts`, `users`, case notes                           |
| `payment`    | 3650 |    10 | transfer and checkout amounts, fees, invoices, ledger transactions            | `transfers`, `checkout_sessions`, `invoices`, ledger tables                |
| `device`     |  730 |     2 | device id, IP address, user agent, session metadata                           | `risk_events`, `fraud_assessments`, `sessions`                             |
| `decision`   | 1825 |     5 | decision, action, score, thresholds, amount band, expected loss, reason codes | `fraud_assessments`, `analyst_queue`                                       |
| `label`      | 1825 |     5 | disposition, final label, decision-log entries                                | `analyst_queue`, `analyst_decisions` (append-only, never deleted by a job) |
| `audit`      | 1825 |     5 | access, admin, sensitive reads, hold and sweep events                         | `audit_logs`                                                               |

Boundary: `canRetain(category, ageDays)` returns true when
`ageDays <= retentionDays`. A record exactly at the limit is kept; the next day
it is eligible. Negative or non-finite ages are never treated as fresh.

## Hold semantics

- A hold is an append-only pair of audit events:
  `privacy.legal_hold_created` and `privacy.legal_hold_released`, keyed by a
  generated `holdId` and a `subjectUserId`.
- A hold with no `expiresAt` lasts until released. An expired hold stops
  covering records at the exact expiry instant.
- The retention planner checks holds first: an expired window under an active
  hold is kept with reason `legal_hold`.
- Holds pause anonymisation only for the affected subject's records.

## Job behaviour

| Aspect         | Behaviour                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trigger        | `payments.profiles.safety.privacy.runRetentionSweep` (admin permission) and the scheduled `trustpay_retention_sweep` job                                                                                                                                                                                                                                                                       |
| Default        | `dryRun: true`; nothing is written unless `dryRun: false` is requested                                                                                                                                                                                                                                                                                                                         |
| Batch          | 500 rows per table per run                                                                                                                                                                                                                                                                                                                                                                     |
| Data touched   | device: `risk_events.ip_address/user_agent`, `fraud_assessments.ip_address/device_id`, `sessions.ip_address/user_agent`; decision: assessment actor/beneficiary/merchant/device/IP identifiers after 5 years; payment: `transfers.recipient_identifier/note` after 10 years; audit: `audit_logs.actor_user_id`, `entity_id` and free-form `meta` (replaced by `{redacted:true}`) after 5 years |
| Data untouched | `analyst_decisions`, ledger rows, payment amounts, legal-hold events (excluded so a hold cannot be silently scrubbed)                                                                                                                                                                                                                                                                          |
| Audit          | Every executed (non-dry-run) sweep appends `privacy.retention_sweep` with counts per category and no personal data                                                                                                                                                                                                                                                                             |
| Scheduling     | `trustpay_retention_sweep` daily at 04:30 UTC (payload `dryRun:false`), seeded by `packages/database/src/seed/fraud-jobs.ts`                                                                                                                                                                                                                                                                   |

## Open items

- Monitoring of the scheduled sweep is still a deployment task.
- Profile contact fields need a product-level deletion flow; this job covers
  the risk, payment, session and audit surfaces.
- Backups follow the same schedule once rotated; a hold must also cover
  backups when litigation requires it.
