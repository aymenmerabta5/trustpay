# Privacy and data retention (TrustPay risk)

> **Simulation and legal caveat.** TrustPay is a simulated payments platform:
> there is no real money, no real payment network and the fraud data is
> synthetic unless a human analyst records a disposition. This document is an
> engineering privacy policy for that simulation and is **not legal advice**.
> It refers to the applicable frameworks by name and describes obligations
> generally; it does not claim article numbers or a definitive legal reading.
> A real deployment must have its retention schedule, notices and transfer
> arrangements reviewed by Algerian counsel and its data-protection officer.

## Scope

This note covers personal and operational data handled by the risk and fraud
stack: checkout risk scoring, the QR fraud detector, the analyst queue, the
append-only decision log, and the admin/audit surfaces. It pairs with
[`FRAUD-DETECTION.md`](FRAUD-DETECTION.md), which describes the detector and
the decision chain. The executable policy lives in
`packages/services/src/risk/privacy/retention.ts`; this document explains the
intent and the operating rules.

Principles applied here:

- **Purpose limitation:** risk data is used for fraud prevention, dispute
  evidence, security and legally required reporting, not for advertising.
- **Minimisation:** the detector consumes behavioural and payment features,
  never raw names, emails, phone numbers, IBANs, card data or IP strings.
- **Default deny:** a field is hidden unless the role matrix explicitly
  allows it.
- **Accountability:** every analyst/admin action is attributable and the
  decision log is append-only and hash-chained.

## Data-flow table

| Data                                               | Origin                                  | Path                                                                         | Category     |
| -------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------- | ------------ |
| Customer/merchant name, email, phone, IBAN, wallet | Onboarding, checkout, merchant settings | Auth and database; hashed or masked when exported to risk views              | `identifier` |
| Payment amount, currency, channel, merchant sector | Checkout, ledger                        | Ledger entries and the fraud assessment snapshot                             | `payment`    |
| Device fingerprint, OS, IP-derived wilaya, session | Checkout, agent clients                 | Risk features; raw values stay in the source store, analytics use pseudonyms | `device`     |
| Model score, action, thresholds, reason codes      | Fraud detector                          | `fraud_assessments`, analyst queue, audit log                                | `decision`   |
| Analyst disposition, final label, override reason  | Analyst and supervisor console          | `analyst_decisions` (append-only, hash-chained), queue item                  | `label`      |
| Access, admin and scoring events                   | API, admin console, jobs                | `audit_logs`; security monitoring                                            | `audit`      |

The training pipeline excludes identifiers, timestamps and label-derived
columns. Serving keeps the same discipline: identifiers may be used to look up
a case, but they are not model inputs and must not appear in reason-code text.

## Retention table

These are **policy defaults**, not a statement of a statutory minimum or
maximum. `RETENTION_POLICY` in `retention.ts` is the source of truth;
`canRetain(category, ageDays)` is inclusive at the boundary (a record exactly
at the limit is retained, one day later it is not). A legal hold overrides
scheduled deletion, and backups follow the same schedule once rotated.

| Category     |  Default | Basis (general)                                                          | Notes                                                                   |
| ------------ | -------: | ------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| `identifier` |  2 years | Law 18-07; necessity for the payment service                             | Delete or anonymise after last activity; keep a legal-hold exception.   |
| `payment`    | 10 years | Accounting/banking record-keeping; Banque d'Algérie payment-system rules | Needed for disputes, tax review and supervisory examination.            |
| `device`     |  2 years | Law 18-07; fraud-prevention legitimate interest                          | Raw signals are not model features; analytics use pseudonyms.           |
| `decision`   |  5 years | Fraud-prevention interest; dispute evidence; CTRF AML/CFT reporting      | Score, action, thresholds and reason codes for each decision.           |
| `label`      |  5 years | Fraud model governance; CTRF AML/CFT reporting                           | Dispositions are append-only and never written back as training labels. |
| `audit`      |  5 years | Accountability and security; Law 18-07; CTRF record-keeping              | Access/admin events; incident evidence may be held longer.              |

Operational logs that are not needed for one of these purposes should be
short-lived (days to weeks), aggregated or dropped at ingestion. Do not extend
a window "just in case": every category needs a documented purpose.

## Role matrix

`redactForRole(record, role, fields)` projects a record down to the fields a
role may see. `fields` is the requested projection; the function classifies
each field name (identifier, secret, decision, operational, analyst, other)
and applies this matrix:

| Field class                                                              | `customer`   | `analyst`    | `supervisor` | `auditor`    |
| ------------------------------------------------------------------------ | ------------ | ------------ | ------------ | ------------ |
| Outcome (decision, action, status, label, disposition, outcome)          | yes          | yes          | yes          | yes          |
| Model-internal (score, threshold, model version, confidence)             | not returned | yes          | yes          | yes          |
| Operational (amount, channel)                                            | yes          | yes          | yes          | yes          |
| Identifier                                                               | not returned | masked       | hashed       | masked       |
| Analyst notes/comments                                                   | not returned | yes          | yes          | not returned |
| Unknown "other" field                                                    | not returned | not returned | yes          | not returned |
| Secret (token, password, key, authorization, cookie, credential, pepper) | never        | never        | never        | never        |

Consequences:

- A **customer** sees the outcome and payment basics, never another party's
  identifiers, analyst notes, internal reasoning text, model scores,
  thresholds, model versions or confidence values.
- An **auditor** can reconstruct decisions and amounts but sees identifiers
  only in masked form; free-text analyst notes are outside the audit scope.
- An **analyst** gets the operational case plus their own notes; identifiers
  are masked, not raw.
- A **supervisor** gets the full non-secret record, but identifiers are
  one-way hashed so the projection can be shared for review without exposing
  the source value.
- **No role** receives raw identifiers, tokens or passwords from this helper.
  Raw identifiers remain in the source systems behind authentication and
  purpose-bound access.

Field classification is name-based and deliberately conservative; an
unrecognised field is available only to `supervisor`. When adding a field,
give it a clear name and add a test to the role matrix rather than widening
the default.

## Identifier hashing and minimisation

- `hashIdentifier(raw, pepper?)` returns a lowercase SHA-256 hex digest. It is
  one-way and stable, so it can join events for the same identifier without
  storing the value.
- The **pepper is a parameter only**, read from the deployment secret manager.
  Never hardcode a pepper, commit it, or reuse a model artifact as a secret.
  An omitted/empty pepper is still one-way but weak against dictionary attacks
  on low-entropy values such as emails; production exports should always use
  a pepper.
- `maskIdentifier(value)` keeps a short prefix and suffix for support
  correlation and always replaces the middle. It is for display, not for
  matching.
- Hashes are pseudonyms, not anonymous data: treat them as personal data and
  apply the same access and retention rules.
- Raw identifiers must not appear in model features, reason codes, analytics
  events, logs, error messages or exported case notes. Use the hashed case
  reference instead.
- Never use a hash as an authorization token. Ownership is derived from the
  authenticated session, not from a supplied identifier.

## Audit access

- The audit log is append-only and hash-chained; no service updates or deletes
  entries. Integrity verification is described in `FRAUD-DETECTION.md`.
- Access to audit/admin data is least-privilege: analysts see their queue,
  supervisors see escalations and overrides, and auditors get read-only
  projections. Every privileged read or export is itself audited.
- Production database browsing is not an access path. Break-glass access
  requires an incident/ticket reference, a stated purpose, and post-use review.
- Exports go through the redacted projection, are watermarked with the actor
  and timestamp, and are deleted when the case closes unless a hold applies.
- Access is reviewed periodically and on role change; departed staff lose
  access immediately. Audit data follows the `audit` retention window and may
  be held longer for an incident or legal proceeding.

## Dispute, refund and escalation runbook

1. **Intake.** Create a case reference and capture the minimum facts. Verify
   the requester from the authenticated session; never authenticate with a
   full card number, IBAN or other secret.
2. **Evidence.** Look up the payment and decision by internal reference. Use
   `redactForRole` for the requester's role; the case note stores the masked
   or hashed identifier, not the raw value.
3. **Triage.** If the payment is legitimate, move to the refund path. If fraud
   or account takeover is suspected, escalate to a supervisor with the reason
   codes and amounts; do not argue the model score with the customer.
4. **Refund.** Use the disputes/ledger workflow so the reversal links to the
   original payment. Never edit or delete the fraud assessment, queue item or
   decision-log entry to "clean up" a refund.
5. **AML/CFT escalation.** If the facts suggest money laundering or terrorist
   financing, the supervisor decides whether a declaration to the CTRF is
   required. Keep the declaration and its working papers confidential, retain
   them per the applicable window, and **do not tip off** the customer.
6. **Legal hold.** If litigation, a regulator or law enforcement asks for
   preservation, record the scope, owner and expected end date. The hold
   pauses deletion for the affected records only.
7. **Closure.** Purge transient device/identifier data when its window ends;
   keep the decision, label and audit evidence. Record the outcome and any
   control improvement.
8. **Breach.** If personal data may have been exposed, follow the security
   incident process, preserve evidence, and notify the competent authority
   and affected people as Law 18-07 requires.

## Framework mapping

The mapping below is indicative, not a legal opinion. Algeria's rules overlap
and the exact obligations depend on TrustPay's role and licensing.

| Framework                                                  | What it generally covers                                                                                                                                   | How this policy maps it                                                                                     |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| **Law 18-07** (personal data protection)                   | Lawful purpose, fairness, minimisation, retention limits, security, data-subject rights, breach handling, transfer conditions                              | Purpose-limited risk processing; the retention table; hashing/masking; role-based access; incident runbook. |
| **Règlement Banque d'Algérie n°2005-07** (payment systems) | Payment-system rules, traceability, operational risk, fraud monitoring, incident reporting to the central bank                                             | Payment and decision records; audit trail; fraud queue; incident escalation; retention of payment evidence. |
| **CTRF AML/CFT declarations**                              | Customer due diligence, suspicious-transaction reporting, record-keeping, confidentiality/no tipping-off, cooperation with the financial intelligence unit | Escalation step; confidential declarations; label/decision retention; no disclosure to the customer.        |

Practical reading:

- **Law 18-07** asks for a lawful basis and a stated purpose, and gives people
  rights over their data (information, access, correction, objection). The
  role matrix and retention windows are the technical expression of that;
  product notices and the request-handling procedure are separate deliverables.
- **The Banque d'Algérie payment-system regulation** expects sound
  operational controls around payment services: traceability, risk management,
  fraud monitoring and reporting of significant incidents. Keeping payment,
  decision and audit records coherent for their windows supports that.
- **CTRF obligations** are AML/CFT-focused: know the customer, watch for
  suspicious activity, declare when required, keep the records and stay
  silent toward the customer. A fraud disposition is not automatically a
  declaration; a human supervisor makes that call and documents it.

Because these frameworks can change and their application depends on facts a
simulation does not have (licence, contracts, cross-border flows), revisit
this policy with counsel before any real deployment.

## Code and tests

| Piece                 | Path                                                |
| --------------------- | --------------------------------------------------- |
| Retention/RBAC module | `packages/services/src/risk/privacy/retention.ts`   |
| Behavioural tests     | `packages/services/tests/privacy-retention.test.ts` |
| Fraud design and log  | `docs/trustpay/FRAUD-DETECTION.md`                  |

The module exports `DataCategory`, `RetentionRule`, `RETENTION_POLICY`,
`hashIdentifier`, `canRetain`, `maskIdentifier` and `redactForRole`. It is
pure TypeScript plus `node:crypto`, so it can be reused by API handlers, jobs
and admin surfaces without a database dependency.

## Checklist before a real deployment

- [ ] Confirm the lawful basis and notices for each category with counsel.
- [ ] Configure the pepper in the secret manager and document rotation.
- [ ] Schedule and monitor deletion/anonymisation jobs per category.
- [ ] Review access roles and audit-log access periodically.
- [ ] Test a legal hold, a refund and a CTRF escalation end to end.
- [ ] Keep the role matrix and retention table covered by tests when fields
      or windows change.
