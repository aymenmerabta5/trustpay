# Framework mapping: Law 18-07, Banque d'Algérie 2005-07, CTRF

Companion to [`../PRIVACY-COMPLIANCE.md`](../PRIVACY-COMPLIANCE.md). Indicates
how TrustPay's engineering controls map to the three Algerian frameworks the
brief names. **Not legal advice.** Article numbers are quoted only where the
official text or a reliable secondary source was available; "uncertain" means a
real deployment must confirm with counsel or the regulator.

## 1. Law 18-07 of 10 June 2018 (personal data protection), amended by Law 25-11 of 24 July 2025

Scope (art. 4): public or private entities processing personal data in Algeria,
plus foreign controllers using processing means located there. Authorities
involved: the ANPDP (Autorité Nationale de Protection des Données à caractère
Personnel), installed in 2023.

| #   | Obligation                                                                                                       | Trigger / threshold             | Timeline / form                                                                           | Control                                                                               | Evidence                                         | Confidence                                                |
| --- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------- |
| 1   | Prior declaration to the ANPDP (art. 13)                                                                         | Any processing                  | Electronic filing; receipt within 48 hours (art. 13)                                      | Processing register; declaration workflow (organisational)                            | ANPDP receipt; register entry                    | High (text)                                               |
| 2   | Prior authorisation for transfers abroad, third-party communication, interconnection                             | Cross-border / third-party flow | Before processing                                                                         | Server-only secrets; no vendor SDK in domain code; redacted exports                   | Authorisation file; export audit                 | Medium (application depends on facts)                     |
| 3   | Lawful, fair, purpose-limited, minimal, accurate, time-limited processing (art. 9)                               | Any processing                  | Continuous                                                                                | Purpose-limited risk use; role projection; retention windows                          | This policy; tests; audit log                    | High (text)                                               |
| 4   | Data-subject rights: information (art. 32), access, rectification, objection, automated-decision rights          | Request by a person             | Statutory handling                                                                        | Recourse procedure; receipt verification; masked support views                        | Request ticket; `privacy.sensitive_read` entries | High (rights), Medium (exact deadlines beyond 18-07 text) |
| 5   | Security of processing (technical and organisational measures)                                                   | Any processing                  | Continuous                                                                                | RBAC, hashing/masking, pepper, append-only decision log, audited reads, retention job | RBAC matrix; tests; audit log                    | High                                                      |
| 6   | Register of processing activities and automated operations log (arts. 41 bis 2 and 41 bis 3, added by Law 25-11) | Controller and processor        | Kept current; provided to the ANPDP on request                                            | `audit_logs` (operations); this policy; retention schedule                            | Audit entries; register document                 | High (text), Medium (format expectations)                 |
| 7   | DPO appointment and contact with the authority                                                                   | Controllers                     | Before processing / continuous                                                            | Organisational role                                                                   | DPO appointment letter                           | High                                                      |
| 8   | Breach handling and notification                                                                                 | Personal-data breach            | 5 days for electronic-communications providers (Law 25-11); other controllers _uncertain_ | Incident runbook; evidence preservation; no silent deletion                           | Incident record; notification copy               | Medium                                                    |
| 9   | No direct marketing without prior consent (art. 37)                                                              | Marketing use                   | Always                                                                                    | Risk data is not used for advertising                                                 | Purpose statement                                | High (text)                                               |

Penalties: secondary sources (Gide, 2026) report criminal penalties up to five
years' imprisonment and a 500,000 DZD fine. _Uncertain_, verify with counsel.

## 2. Règlement Banque d'Algérie n°2005-07 of 28 December 2005 (payment-system security)

Published in JO n°37 of 4 June 2006. It addresses payment-system participants;
TrustPay is a simulation and has no licence. The mapping is about engineering
discipline, not a claim to be a regulated participant.

| #   | Obligation (article)                                                                            | Trigger                      | Timeline         | Control                                                            | Evidence                           | Confidence                               |
| --- | ----------------------------------------------------------------------------------------------- | ---------------------------- | ---------------- | ------------------------------------------------------------------ | ---------------------------------- | ---------------------------------------- |
| 1   | Security devices meeting international standards (art. 3)                                       | Payment-system participation | Before operation | Risk engine, fail-safe scoring caps, integrity-checked QR payloads | Architecture; fraud tests          | High (text)                              |
| 2   | Security includes availability, integrity, traceability, confidentiality, auditability (art. 5) | All components               | Continuous       | Ledger invariants, hash-chained decision log, RBAC, audited reads  | Tests; decision-chain verification | High (text)                              |
| 3   | Qualified, competent payment staff (art. 5)                                                     | Operations                   | On assignment    | Least-privilege role matrix                                        | Access reviews                     | High (text)                              |
| 4   | Remote backup and continuity resources (art. 6)                                                 | Participants                 | Before operation | Infrastructure concern; documented in deployment notes             | DR runbook (outside this policy)   | High (text), low in code                 |
| 5   | Incident reporting to the central bank                                                          | Significant incident         | _Uncertain_      | Incident runbook and evidence preservation                         | Incident record                    | Low - confirm channel with the regulator |

Law 23-09 of 21 June 2023 (monetary and banking law) confirms the Bank of
Algeria's oversight of payment systems and means (arts. 58-59), including the
security of payment means and the standardisation committee.

## 3. CTRF AML/CFT (Law 05-01, Instruction CTRF 01-2023, Decree 06-05)

The CTRF is the financial intelligence unit created by executive decree
02-127 (2002). Reporting entities send declarations of suspicion; the CTRF
analyses them and can forward to the prosecutor.

| #   | Obligation                                    | Trigger                        | Timeline / form                                                                     | Control                                                                   | Evidence                       | Confidence                      |
| --- | --------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------ | ------------------------------- |
| 1   | Customer due diligence and ongoing monitoring | Business relationship          | Before and during                                                                   | KYC levels drive daily limits; freeze and reports are attributable        | KYC records; limit status      | High                            |
| 2   | Suspicious-transaction declaration            | Suspicion exists               | As soon as it exists, without delay; model fixed by Decree 06-05                    | Supervisor decides; declaration kept confidential                         | CTRF acknowledgement           | High                            |
| 3   | Postpone the operation when possible          | Suspected funds                | Before execution when possible                                                      | Hold/challenge actions; risk holds                                        | Assessment action; hold record | High                            |
| 4   | Record keeping                                | Any transaction / relationship | At least 5 years after the transaction or end of relationship (Instruction 01-2023) | `payment` (10 y), `decision`/`label`/`audit` (5 y) windows                | Retention policy; audit log    | High                            |
| 5   | No tipping off                                | Suspected or declared          | Always                                                                              | Customer DTO never carries declaration state; reason-code copy is generic | Redaction tests; DTO           | High                            |
| 6   | Respond to CTRF requests                      | Request                        | Deadlines set by the CTRF                                                           | Manual compliance process                                                 | Correspondence                 | High                            |
| 7   | Protective measures (art. 18 of Law 05-01)    | Suspicion                      | Per the law                                                                         | Risk holds and account freeze                                             | Hold records                   | Medium (scope depends on facts) |

## Cross-framework controls

| Control                        | Law 18-07 | 2005-07 | CTRF | Where                                              |
| ------------------------------ | :-------: | :-----: | :--: | -------------------------------------------------- |
| Retention windows per category |    yes    |   yes   | yes  | `risk/privacy/retention.ts`, `safety/retention.ts` |
| Role-based redaction           |    yes    |   yes   | yes  | `risk/privacy/retention.ts`, `analyst-dto.ts`      |
| Audited sensitive reads        |    yes    |   yes   | yes  | `risk/privacy/audit-read.ts`, `safety/service.ts`  |
| Hash-chained decision log      |    yes    |   yes   | yes  | `analyst_decisions`, `verifyDecisionChain`         |
| Legal hold                     |    yes    |   yes   | yes  | `safety/retention-service.ts`                      |
| No tipping off                 |     -     |    -    | yes  | Customer DTO and generic safety copy               |
| Daily limit and freeze         |    yes    |    -    | yes  | `safety/service.ts`, checkout screens              |

## Honest limits

- The retention job covers device/IP columns of the risk tables; other
  identifier columns need a product-level deletion flow.
- The audit log is append-only by application convention, not enforced by a
  database trigger; only `analyst_decisions` is hash-chained.
- Scheduling of the retention job, ANPDP filings and CTRF declarations are
  operational processes, not code in this repository.
- Article-level readings and the 5-day breach deadline for non-telecom
  controllers must be confirmed by Algerian counsel.
