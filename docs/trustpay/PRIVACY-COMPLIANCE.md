# Privacy and data retention (TrustPay risk)

> **Simulation and legal caveat.** TrustPay is a simulated payments platform:
> there is no real money, no real payment network and the fraud data is
> synthetic unless a human analyst records a disposition. This document is an
> engineering privacy policy for that simulation and is **not legal advice**.
> Article numbers are quoted only where the official text or a reliable
> secondary source was available; anything marked _uncertain_ needs Algerian
> counsel. A real deployment must have its retention schedule, notices,
> declarations and transfer arrangements reviewed by a DPO and counsel.

## Scope

This note covers personal and operational data handled by the risk, fraud and
safety stack: checkout risk scoring, the QR fraud detector, the analyst queue,
the append-only decision log, the safety service (daily limits, merchant trust,
account freeze, fraud reports, receipt verification, retention) and the
admin/audit surfaces. It pairs with [`FRAUD-DETECTION.md`](../FRAUD-DETECTION.md).
The executable policy lives in:

- `packages/services/src/risk/privacy/retention.ts` (categories, windows,
  hashing, masking, role projection);
- `packages/services/src/risk/privacy/pepper.ts` (pepper from server config);
- `packages/services/src/risk/privacy/analyst-dto.ts` (case projection);
- `packages/services/src/risk/privacy/audit-read.ts` (audited reads);
- `packages/services/src/safety/` (daily limits, trusted merchants, freeze,
  fraud reports to the analyst queue, receipts, retention job and legal holds);
- `packages/services/src/safety/rbac.ts` (permission matrix).

Supporting detail lives in [`privacy/`](privacy/): data flow, retention
schedule, RBAC matrix, customer recourse and the framework mapping.

## Principles applied

- **Purpose limitation:** risk data is used for fraud prevention, dispute
  evidence, security and legally required reporting, not advertising.
- **Minimisation:** the detector consumes behavioural and payment features,
  never raw names, emails, phone numbers, IBANs, card data or IP strings. Analyst
  projections replace device/IP/user identifiers with a mask or a hash.
- **Default deny:** a field is hidden unless the role matrix explicitly allows
  it; identifiers are never returned raw by the projection helper.
- **Accountability:** privileged reads and writes are attributable, sensitive
  reads are audited, and the analyst decision log is hash-chained.
- **Storage limitation:** each category has a window, a legal basis and a hold
  exception; the retention job anonymises expired device/identifier columns.

## Data-flow diagram

```mermaid
flowchart LR
  subgraph Sources
    ONB[Onboarding / KYC]
    CHK[Checkout and QR scan]
    MER[Merchant settings]
    AGT[Agent and API clients]
    ANL[Analyst / auditor console]
  end

  subgraph Stores["Datastores (PostgreSQL)"]
    USR[(users, user_profiles, contacts)]
    PAY[(transfers, checkout_sessions, invoices)]
    FRD[(fraud_assessments, analyst_queue, analyst_decisions)]
    AUD[(audit_logs append-only)]
  end

  subgraph Processing
    DET[CatBoost detector + rules]
    SAF[Safety service: limits, trust, freeze, reports, receipts]
    RED[Privacy helpers: hash / mask / redactForRole]
    RET[Retention and legal-hold job]
  end

  subgraph Outputs
    CUS[Customer pay and settings screens]
    CASE[Analyst / auditor case views]
    EXP[Exports and reports]
    CTRF[CTRF suspicious-transaction declaration]
  end

  ONB --> USR
  MER --> USR
  CHK --> PAY
  CHK --> DET
  AGT --> DET
  DET --> FRD
  DET --> AUD
  CHK --> SAF
  SAF --> USR
  SAF --> FRD
  SAF --> AUD
  ANL --> FRD
  ANL --> AUD
  FRD --> RED
  USR --> RED
  RED --> CASE
  RED --> EXP
  RET --> PAY
  RET --> FRD
  AUD --> RET
  FRD --> CTRF
  PAY --> CUS
  FRD --> CUS
```

Solid arrows are normal flows. `RET` reads hold events from `AUD` and
anonymises expired columns in `PAY`/`FRD`; it never touches `AUD` or
`analyst_decisions`. Declarations to the CTRF leave the system only through a
human supervisor decision.

## Retention table

The policy defaults below are product defaults, not a statement of a statutory
minimum or maximum. `RETENTION_POLICY` is the source of truth and
`canRetain(category, ageDays)` is inclusive at the boundary (a record exactly at
the limit is retained, one day later it is not). A legal hold overrides
scheduled deletion. The detailed schedule is in
[`privacy/RETENTION.md`](privacy/RETENTION.md).

| Category     |  Default | Applies to (examples)                                           | Legal basis (general)                                                    | Hold / exception                             |
| ------------ | -------: | --------------------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------- |
| `identifier` |  2 years | customer, payer and merchant identifiers; profile fields        | Law 18-07; necessity for the payment service                             | Legal hold, open dispute or CTRF declaration |
| `payment`    | 10 years | transfers, checkout sessions, invoices, ledger entries          | Accounting/banking record-keeping; Banque d'Algérie payment-system rules | Legal hold; supervisory or tax examination   |
| `device`     |  2 years | device ids, IP addresses, user agents, session metadata         | Law 18-07; fraud-prevention legitimate interest                          | Legal hold; security incident                |
| `decision`   |  5 years | fraud assessments, scores, actions, thresholds, reason codes    | Fraud-prevention interest; dispute evidence; CTRF record-keeping         | Legal hold; open case                        |
| `label`      |  5 years | analyst dispositions, final labels, queue history (append-only) | Fraud model governance; CTRF record-keeping                              | Legal hold; ongoing investigation            |
| `audit`      |  5 years | access/admin events, sensitive reads, holds, retention runs     | Accountability and security; Law 18-07; CTRF record-keeping              | Legal hold; litigation or regulator request  |

Operational logs that are not needed for one of these purposes should be
short-lived (days to weeks), aggregated or dropped at ingestion. Do not extend a
window "just in case": every category needs a documented purpose.

### What the retention job actually does

`createRetentionService` (`packages/services/src/safety/retention-service.ts`):

- scans in batches of 500 per table and applies each category's window:
  - `device` (730 days): nulls `ip_address`/`user_agent` on `risk_events`,
    `ip_address`/`device_id` on `fraud_assessments` and
    `ip_address`/`user_agent` on `sessions`;
  - `decision` (5 years): nulls the actor, beneficiary, merchant, device and IP
    identifiers attached to an assessment, keeping the decision, score,
    thresholds and reason codes;
  - `payment` (10 years): nulls `transfers.recipient_identifier` and the free
    note, keeping amounts and ledger evidence;
  - `audit` (5 years): nulls `audit_logs.actor_user_id`/`entity_id` and replaces
    the free-form `meta` with `{redacted:true}`, keeping action, type and time.
    Legal-hold create/release events are excluded, so scrubbing can never
    silently release a hold;
- keeps every row whose actor, beneficiary or payload subject has an active
  legal hold;
- is dry-run by default; execution is an admin-only procedure
  (`payments.profiles.safety.privacy.runRetentionSweep`) or the scheduled
  `trustpay_retention_sweep` job;
- appends a `privacy.retention_sweep` audit entry (counts only) for every
  executed run, including the scheduled one;
- **never** deletes `audit_logs`, `analyst_decisions` or ledger rows - those are
  evidence that follows its own window and a human process.

Legal holds are append-only audit events (`privacy.legal_hold_created` /
`privacy.legal_hold_released`) with a hold id, subject, reason, reference and
optional expiry. This reuses the existing schema (no new table) and keeps a
hold's history immutable from the service's point of view.

### Audit log: what is actually true

- `audit_logs` is **append-only by application convention**: no service exposes
  update or delete, but there is no database trigger that would stop a DBA from
  altering a row. Do not claim more than that.
- `analyst_decisions` **is** hash-chained (`prev_hash`, `entry_hash`) and
  `verifyDecisionChain` recomputes the chain and reports the first broken link.
- Sensitive reads (analyst case views, receipt verification) append
  `privacy.sensitive_read` entries with the actor, purpose, role and field names
  - never field values.

## Role and permission matrix

The shipped Better Auth roles are `user`, `viewer`, `analyst`, `auditor`,
`admin` and `superAdmin` (`packages/auth/src/access.ts`). Only `admin` and
`superAdmin` are administrator roles. Safety permissions are defined in
`packages/services/src/safety/rbac.ts` and enforced in the service **and** the
oRPC transport (`packages/api/src/safety/actions.ts`).

| Permission       | `user` | `viewer` | `analyst` | `auditor` | `admin` | `superAdmin` |
| ---------------- | :----: | :------: | :-------: | :-------: | :-----: | :----------: |
| `safety:self`    |  yes   |    no    |    yes    |    yes    |   yes   |     yes      |
| `safety:report`  |  yes   |    no    |    yes    |    yes    |   yes   |     yes      |
| `safety:freeze`  |  yes   |    no    |    yes    |    yes    |   yes   |     yes      |
| `queue:read`     |   no   |    no    |    yes    |    yes    |   yes   |     yes      |
| `queue:decide`   |   no   |    no    |    yes    |    no     |   yes   |     yes      |
| `queue:assign`   |   no   |    no    |    no     |    no     |   yes   |     yes      |
| `queue:override` |   no   |    no    |    no     |    no     |   yes   |     yes      |
| `audit:read`     |   no   |    no    |    no     |    yes    |   yes   |     yes      |
| `retention:run`  |   no   |    no    |    no     |    no     |   yes   |     yes      |
| raw identifiers  |   no   |    no    |    no     |    no     |   no    |      no      |

The case projection uses the redaction roles `analyst`, `auditor` and
`supervisor` (admin/superAdmin):

| Field class                                            | `customer`   | `analyst` | `auditor` | `supervisor` |
| ------------------------------------------------------ | ------------ | --------- | --------- | ------------ |
| Outcome (decision, action, status, label, disposition) | yes          | yes       | yes       | yes          |
| Model-internal (score, threshold, model version)       | not returned | yes       | yes       | yes          |
| Operational (amount, currency, channel, timestamps)    | yes          | yes       | yes       | yes          |
| Identifier (device, IP, payer, merchant, txn)          | not returned | masked    | masked    | hashed       |
| Analyst notes/comments                                 | not returned | yes       | not       | yes          |
| Unknown "other" field                                  | not returned | not       | not       | yes          |
| Secret (token, password, key, cookie, pepper)          | never        | never     | never     | never        |

The full RBAC rationale is in [`privacy/RBAC-MATRIX.md`](privacy/RBAC-MATRIX.md).

## Identifier hashing and pepper configuration

- `hashIdentifier(raw, pepper?)` returns a lowercase SHA-256 hex digest. It is
  one-way and stable, so events can be joined without storing the value.
- The pepper comes from server configuration: `TRUSTPAY_PRIVACY_PEPPER`
  (`packages/services/src/risk/privacy/pepper.ts`), minimum 16 characters.
  - Production: a missing or short pepper fails closed with
    `PrivacyConfigError` when a hashing path runs.
  - Development/test: an absent pepper is allowed (documented fallback) so
    local work keeps running; the hash is then weaker against dictionary
    attacks on low-entropy values.
  - Never hardcode, commit or reuse a model artifact as the pepper. Rotating it
    breaks joins with old hashes, so keep old values only as long as the window
    requires.
- `maskIdentifier(value)` keeps a short prefix and suffix for support
  correlation and always replaces the middle. It is for display, not matching.
- Hashes are pseudonyms, not anonymous data: they stay personal data and follow
  the same access and retention rules.
- Never use a hash as an authorization token: ownership comes from the
  authenticated session.

## Audit access

- Access to audit/admin data is least-privilege: analysts see their queue,
  auditors get read-only projections, administrators run retention and holds.
- Every privileged read or export is itself audited (`privacy.sensitive_read`).
- Production database browsing is not an access path. Break-glass access
  requires an incident/ticket reference, a stated purpose and post-use review.
- Exports go through the redacted projection, are watermarked with actor and
  timestamp, and are deleted when the case closes unless a hold applies.
- Access is reviewed periodically and on role change; departed staff lose
  access immediately.

## Customer recourse procedure

Short version; the detailed runbook is
[`privacy/CUSTOMER-RECOURSE.md`](privacy/CUSTOMER-RECOURSE.md).

1. **Stop the loss.** The customer can freeze the account in one tap
   (Settings → Safety), which bans the account and revokes sessions.
2. **Report.** "Report fraud" in Settings creates a real `analyst_queue` entry
   (`flagged_by = customer`, priority 2) with the redacted description and
   optional receipt reference, and returns a case reference. The report is
   visible under "My reports".
3. **Verify.** The receipt checker resolves the invoice by number/id and shows
   the merchant, amount and status to its payer or merchant owner (never to a
   stranger).
4. **Dispute/refund.** The dispute path (`/disputes`) links the refund to the
   original payment, keeps the fraud assessment intact and lets both parties
   submit evidence.
5. **Triage.** An analyst reads the redacted case, decides
   `confirmed_fraud | legitimate | escalated`; a supervisor can override.
   Reason codes are mapped to short EN/FR/AR customer messages.
6. **AML/CFT.** If the facts suggest laundering or terrorist financing, a
   supervisor decides on a CTRF declaration, keeps it confidential and does
   **not** tip off the customer.
7. **Legal hold.** Litigation, a regulator or law enforcement can trigger a
   hold with scope, owner and end date; deletion pauses for those records only.
8. **Closure.** Transient device/identifier data is purged at its window end;
   decision, label and audit evidence stay for theirs.
9. **Breach.** Suspected exposure follows the incident process with evidence
   preservation and notification to the authority and affected people.

## Framework mapping

Indicative, not a legal opinion. Algeria's rules overlap and the exact duties
depend on TrustPay's role and licensing. The detailed table with controls and
evidence is in [`privacy/FRAMEWORKS.md`](privacy/FRAMEWORKS.md).

### Law 18-07 (personal data protection), amended by Law 25-11 (2025)

| Obligation (source)                                                                           | Threshold / trigger                   | Timeline / form                                                                                               | TrustPay control                                                                      | Evidence                                |
| --------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------- |
| Prior declaration to the ANPDP before processing (art. 13)                                    | Any processing of personal data       | Electronic filing; receipt within 48 hours per art. 13                                                        | Processing register and declaration workflow (operational deliverable)                | ANPDP receipt; register entry           |
| Prior authorisation for transfer abroad, third-party communication, interconnection           | Cross-border or third-party data flow | Before the processing                                                                                         | Server-only access, redacted exports, no vendor SDK in domain code                    | Authorisation file; export logs         |
| Lawful, fair, purpose-limited, minimal processing (art. 9)                                    | Any processing                        | Continuous                                                                                                    | Purpose-limited risk processing; role projection; no identifiers as features          | Retention policy; tests; audit of reads |
| Information, access, rectification, objection rights (arts. 32 ff.)                           | Data subject request                  | Statutory request handling                                                                                    | Recourse procedure; receipt verification; masked identifiers in support views         | Request ticket; audit entries           |
| Security of processing (technical and organisational measures)                                | Any processing                        | Continuous                                                                                                    | RBAC, hashing/masking, pepper, append-only decision log, audited reads, retention job | RBAC matrix; tests; audit log           |
| Register of processing activities and automated operations log (arts. 41 bis 2/3, added 2025) | Controllers and processors            | Kept current; available to the ANPDP on request                                                               | `audit_logs` (operations), this policy, retention schedule                            | Audit entries; register document        |
| DPO appointment and contact with the authority                                                | Controllers                           | Before processing / continuously                                                                              | Organisational role (not code)                                                        | DPO appointment letter                  |
| Breach notification                                                                           | Personal-data breach                  | Within 5 days for electronic-communications providers (Law 25-11 practice, _uncertain_ for other controllers) | Incident runbook, evidence preservation, no silent deletion                           | Incident record; notification copy      |

Secondary sources report criminal penalties up to 5 years and 500,000 DZD (Gide, 2026) - _uncertain_, verify with counsel.

### Règlement Banque d'Algérie n°2005-07 (payment-system security)

| Obligation (article)                                                                            | Threshold / trigger           | Timeline                          | TrustPay control                                                      | Evidence                           |
| ----------------------------------------------------------------------------------------------- | ----------------------------- | --------------------------------- | --------------------------------------------------------------------- | ---------------------------------- |
| Security devices meeting international standards (art. 3)                                       | Payment-system participants   | Before operation and continuously | Risk engine, fail-safe scoring caps, integrity-checked QR payloads    | Architecture doc; fraud tests      |
| Security includes availability, integrity, traceability, confidentiality, auditability (art. 5) | All payment-system components | Continuous                        | Ledger invariants, hash-chained decision log, RBAC, audited reads     | Tests; decision-chain verification |
| Qualified and competent payment staff (art. 5)                                                  | Operations                    | On assignment                     | Role matrix and least privilege                                       | Access reviews                     |
| Remote backup and continuity resources (art. 6)                                                 | Participants                  | Before operation                  | Deployment concern (infrastructure), documented in self-hosting notes | DR runbook (outside this policy)   |

Law 23-09 (21 June 2023) confirms the Bank of Algeria's oversight of payment
systems and means (arts. 58-59); specific incident reporting channels are
_uncertain_ here and must be confirmed with the regulator.

### CTRF AML/CFT (Law 05-01, Instruction CTRF 01/02-2023, Decree 06-05)

| Obligation                                    | Threshold / trigger                                                        | Timeline / form                                              | TrustPay control                                                           | Evidence                       |
| --------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------- | ------------------------------ |
| Customer due diligence and ongoing monitoring | Business relationship                                                      | Before and during                                            | KYC levels drive daily limits; freeze and reports are attributable         | KYC records; limit status      |
| Suspicious-transaction declaration            | Suspicion exists                                                           | Dès qu'il existe; without delay; model fixed by decree 06-05 | Supervisor decides; declaration kept confidential off the customer surface | CTRF receipt (accusé)          |
| Postpone the operation when possible          | Suspected funds                                                            | Before execution when possible                               | Hold/challenge actions; risk holds                                         | Assessment action; hold record |
| Record keeping                                | 5 years after the transaction or end of relationship (Instruction 01-2023) | Continuous                                                   | `payment`, `decision`, `label`, `audit` windows (5-10 years)               | Retention policy; audit log    |
| No tipping off                                | Suspected declaration                                                      | Always                                                       | Customer DTO never carries declaration state; reason-code copy is generic  | Redaction tests; DTO           |
| Respond to CTRF requests                      | Request                                                                    | Deadlines set by the CTRF                                    | Manual process (outside the app)                                           | Correspondence                 |

## Dispute, refund and escalation runbook

1. **Intake.** Create a case reference and capture the minimum facts. Verify the
   requester from the authenticated session; never authenticate with a full card
   number, IBAN or other secret.
2. **Evidence.** Look up the payment and decision by internal reference. Use
   `redactForRole` for the requester's role; the case note stores the masked or
   hashed identifier, not the raw value.
3. **Triage.** If legitimate, move to refund. If fraud or takeover is suspected,
   escalate to a supervisor with reason codes and amounts; never argue the model
   score with the customer.
4. **Refund.** Use the disputes/ledger workflow so the reversal links to the
   original payment. Never edit or delete the assessment, queue item or decision
   entry to "clean up" a refund.
5. **AML/CFT escalation.** A supervisor decides on a CTRF declaration, keeps
   working papers confidential and does not tip off the customer.
6. **Legal hold.** Record scope, owner and expected end date; the hold pauses
   deletion for the affected records only.
7. **Closure.** Purge transient device/identifier data at window end; keep the
   decision, label and audit evidence. Record the outcome.
8. **Breach.** Follow the security-incident process and notify as Law 18-07
   requires.

## Reason codes and customer copy

`packages/services/src/risk/safety/messages.ts` (exported as
`@repo/services/risk-safety`) maps detector reason codes, including trust codes
(`RC_MERCHANT_RISK`, `RC_BLACKLIST_MATCH`, `RC_QR_UNKNOWN_MERCHANT`, ...), to
short EN/FR/AR titles and bodies with no thresholds, scores or model names.
Checkout on web and mobile renders these next to the QR verification result,
and every new UI label ships in the feature's EN/FR/AR i18n fragment.

## Code and tests

| Piece                      | Path                                                               |
| -------------------------- | ------------------------------------------------------------------ |
| Retention/RBAC/redaction   | `packages/services/src/risk/privacy/retention.ts`                  |
| Pepper configuration       | `packages/services/src/risk/privacy/pepper.ts`                     |
| Analyst DTO projection     | `packages/services/src/risk/privacy/analyst-dto.ts`                |
| Audited sensitive reads    | `packages/services/src/risk/privacy/audit-read.ts`                 |
| Safety service             | `packages/services/src/safety/service.ts`                          |
| Daily-limit / report rules | `packages/services/src/safety/pure.ts`                             |
| Permission matrix          | `packages/services/src/safety/rbac.ts`                             |
| Retention job and holds    | `packages/services/src/safety/retention-service.ts`                |
| API namespace              | `packages/api/src/safety/` (mounted at `payments.profiles.safety`) |
| Tests                      | `packages/services/tests/{privacy-*,safety-*,disputes}.test.ts`    |
| Fraud design and log       | `docs/trustpay/FRAUD-DETECTION.md`                                 |

## Checklist before a real deployment

- [ ] Confirm the lawful basis, notices and ANPDP declaration/authorisations with counsel.
- [ ] Configure `TRUSTPAY_PRIVACY_PEPPER` in the secret manager and document rotation.
- [ ] Schedule and monitor the retention job per category (the job exists; scheduling is a deployment task).
- [ ] Decide whether legal holds must be stored outside the audit log for independent access control.
- [ ] Review access roles and audit-log access periodically.
- [ ] Test a legal hold, a refund and a CTRF escalation end to end.
- [ ] Keep the role matrix and retention table covered by tests when fields or windows change.
