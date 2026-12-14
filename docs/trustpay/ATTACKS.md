# TrustPay — Attack Lab Scenarios (9) & Expected Defenses

The lab (`lab` API namespace, A10) runs each scenario against the real
wallets/ledger/risk ports in a sandbox (`kind='lab'` wallets funded from
`lab_funding`), records `lab_runs`/`lab_run_events`, and asserts the
defense below. `lab_defense_settings` lets the user toggle defenses to
watch an attack succeed undefended vs. fail defended — simulation only,
no real systems involved.

| #   | Scenario            | Simulated attack                                         | Expected defense (owner)                                                                                                      |
| --- | ------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 1   | Card-testing        | Rapid tiny topups/checkouts to probe simulated cards     | Velocity + amount-pattern risk rules → `challenge`/`block`; topup velocity limits (A08, A03)                                  |
| 2   | Account-takeover    | Login from new device/IP, then drain wallet              | Auth signals in risk evaluation, withdrawal holds, banned/2FA checks; payout address change hold (A08, A03)                   |
| 3   | Phishing-payout     | Victim induced to pay attacker-controlled identity       | Recipient-risk scoring (new/trusted contacts), payment-request warnings, `hold` for first-time high-value payees (A08, A04)   |
| 4   | Structuring         | Many sub-threshold transfers to evade limits             | Aggregate velocity/amount rules across windows, not per-request checks; structuring rule code in `risk_rules` (A08)           |
| 5   | Velocity-fraud      | Burst of transfers draining account                      | Per-actor per-window count/amount velocity rules → `hold`/`block`, rate-limited procedures (A08, facade rateLimit)            |
| 6   | Refund-abuse        | Repeated refund requests after delivery                  | Refund-to-original-transfer linkage, merchant refund velocity rules, approve/reject workflow (A08, A07)                       |
| 7   | Chargeback-abuse    | Buyer falsely disputes legitimate checkout               | Dispute evidence workflow, buyer/seller history scoring, `risk_events` evidence (A09, A08)                                    |
| 8   | Merchant-collusion  | Merchant + accomplice cycle checkout/refund to mint fees | Collusion signals (shared devices/IPs/wallets), fee-snapshot auditing, admin fraud queue review (A08, A12)                    |
| 9   | Credential-stuffing | Credential lists replayed against login                  | Better Auth rate limits + risk `challenge` on auth actions, generic errors, lockout signals surfaced to admin (A08, identity) |

Contract: `RiskPort.evaluate(request)` returns
`{ decision: 'allow'|'challenge'|'hold'|'block', score, ruleHits }`.
A01 ships an allow-all stub (`adapters/allow-all-risk.ts`); A08 replaces
it with a `risk_rules`-backed evaluator writing `risk_events`. Lab runs
(A10) must assert: defended run = attack blocked/held + `risk_events` row;
undefended run = money moved + ledger still balanced (`reconcile` green).
