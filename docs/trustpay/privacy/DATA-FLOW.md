# Data flow (TrustPay risk and safety)

Companion to [`../PRIVACY-COMPLIANCE.md`](../PRIVACY-COMPLIANCE.md). This is the
detailed view of where personal and operational data comes from, where it is
stored, who can transform it and where it leaves the system.

```mermaid
flowchart TB
  subgraph SRC["Sources"]
    S1["Sign-up and KYC documents"]
    S2["Checkout: amount, channel, merchant, QR payload"]
    S3["Device and network signals: device id, IP, OS, session"]
    S4["Merchant profile and payout wallet"]
    S5["Dispute evidence and messages"]
    S6["Analyst / auditor / admin actions"]
  end

  subgraph INGEST["Ingestion and processing"]
    P1["QR integrity and pre-scoring<br/>parseEmvCoPayload, validateQrPayload"]
    P2["Fraud detector<br/>features.ts + CatBoost + policy"]
    P3["Cost policy<br/>amount band, expected loss"]
    P4["Safety service<br/>limits, merchant trust, freeze, reports, receipts"]
    P5["Privacy helpers<br/>hashIdentifier, maskIdentifier, redactForRole"]
    P6["Retention job<br/>planRetention + legal holds"]
    P7["Audit writer<br/>privacy.sensitive_read, retention_sweep, legal_hold_*"]
  end

  subgraph STORE["PostgreSQL stores"]
    D1[("users / user_profiles / contacts")]
    D2[("transfers / checkout_sessions / invoices / ledger")]
    D3[("fraud_assessments / analyst_queue / analyst_decisions")]
    D4[("audit_logs (append-only convention)")]
  end

  subgraph OUT["Outputs"]
    O1["Customer pay screen and settings"]
    O2["Analyst case view (masked identifiers)"]
    O3["Auditor view (masked, no notes)"]
    O4["Supervisor view (hashed identifiers)"]
    O5["Exports and statements"]
    O6["CTRF declaration (manual, confidential)"]
  end

  S1 --> D1
  S4 --> D1
  S2 --> P1 --> P2
  S3 --> P2
  P2 --> P3 --> D3
  P2 --> P7
  D2 --> P4
  D1 --> P4
  P4 --> D3
  P4 --> P7
  S5 --> D2
  S6 --> D3
  S6 --> P7
  D1 --> P5
  D3 --> P5
  P5 --> O2
  P5 --> O3
  P5 --> O4
  P5 --> O5
  D4 --> P6
  D2 --> P6
  D3 --> P6
  P6 --> P7
  D2 --> O1
  D3 --> O1
  D3 --> O6
```

## Notes per flow

| Flow                  | What moves                                                     | Control                                                 |
| --------------------- | -------------------------------------------------------------- | ------------------------------------------------------- |
| Checkout → detector   | Features only; identifiers, timestamps and labels are excluded | `features.ts`; golden-vector test                       |
| Detector → queue      | Decision, score, thresholds, action, reason codes              | Two-threshold policy; queue mirrors action              |
| Queue → analyst view  | Case fields projected through `redactForRole`                  | `analyst-dto.ts`; device/IP masked                      |
| User → safety service | Authenticated user id; no identifier accepted from the body    | Actor derived from the session                          |
| Safety → queue        | Customer report row (`flagged_by = customer`, priority 2)      | Redacted free text; evidence refs store the reporter id |
| Audit → retention     | Legal-hold create/release events only                          | Append-only events; hold id in `meta`                   |
| Retention → stores    | Nulls `ip_address`, `user_agent`, `device_id` on expired rows  | Dry-run default; admin permission; counts audited       |
| Queue → CTRF          | A human-written declaration, not an automated export           | Supervisor decision; confidentiality; no tipping off    |

## What does not flow

- Raw identifiers never enter model features, reason-code text, analytics
  events, logs or error messages.
- The customer DTO never carries model scores, thresholds, model versions,
  confidence, analyst notes or other parties' identifiers.
- Secret-named fields (password, token, key, cookie, credential, pepper) are
  dropped at every depth by `redactForRole`, for every role.
- Declarations to the CTRF never reach the customer surface.
