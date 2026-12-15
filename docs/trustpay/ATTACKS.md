# TrustPay — Attack Lab Scenarios & Expected Defenses

The lab (`lab` API namespace, A10) runs each scenario against the real
wallets/ledger/risk ports in a sandbox (`kind='lab'` wallets funded from
`lab_funding`), records `lab_runs`/`lab_run_events`, and asserts the
defense below. `lab_defense_settings` lets the user toggle defenses to
watch an attack succeed undefended vs. fail defended — simulation only,
no real systems involved.

Besides the nine money-movement scenarios, the lab exposes a QR drill
(`lab.runQrAdversarial`, recorded as a `qr_adversarial` run): the ten QR
scenarios of the second table executed by the pure validator with its defense
profile, moving no money.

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

## QR payment scenarios (10)

The QR validator (`packages/services/src/risk/qr/`) runs inside the real
customer payment flow, not only the admin scoring console:

- checkout session creation and payment (`payCheckoutSession`) validate a
  scanned/pasted payload **before** `risk.evaluate` (the fraud scoring call);
- the expected amount is read from the server-side payment link/session, never
  from the QR;
- the merchant name shown to the customer comes from the TrustPay registry,
  never from tag 59 of the payload;
- hard rejects stop the payment, warnings are shown but do not raise it;
- a sticker swap (printed name differs from the payload) blocks by default;
  the customer can continue only after explicitly confirming the mismatch
  (`merchantNameConfirmed`), which downgrades it to a warning;
- a merchant first seen less than 30 days ago warns (`RC_QR_NEW_MERCHANT`) and
  a merchant with recorded disputes/complaints warns
  (`RC_QR_REPORTED_ACTIVITY`); both are advisory and never raise the decision;
- the scan source is **self-declared by the client**: it is evidence, not
  detection. The validator cannot see a camera and never claims to. Gallery
  scans always warn (`RC_QR_GALLERY_SCAN`) and URL content is always rejected
  (`RC_QR_URL_SCHEME`);
- only DZD (EMVCo currency `012`) is accepted; another currency is an explicit
  `unsupported_currency` reject, never reinterpreted as DZD;
- merchant onboarding now defaults to DZD (an Algerian merchant created
  without an explicit currency can actually accept QR payments).

Defense-off comparison runs disable only the named control(s) through a
`defenseProfile` (for example `merchant_name`, `amount_binding`,
`merchant_registry`, `collect_shape`, `source_warnings`; the URL entry disables
both the URL-scheme reject and the payment-shape gate, since either alone still
stops a link). They never remove the attack payload or downgrade the run to a
parse-only check, and the undefended attack is asserted to **succeed**
(validator `ok`, detector `approve`).

Executable counterparts: `packages/services/tests/qr-adversarial-scenarios.test.ts`
(validator/detector/velocity library over the shared fixture
`packages/services/src/risk/qr/adversarial-fixtures.json`), `qr-integrity.test.ts`
and `qr-checkout-integration.test.ts` (checkout + scorePayment). The same fixture
is executed by the A10 QR drill (`lab.runQrAdversarial`, a `qr_adversarial` lab
run: `defenseEnabled: true` records the blocks, `false` records the undefended
attack as allowed).

| #   | Scenario                     | Setup                                                                                              | Expected defense                                                                      | Expected decision                                                               | Expected reason codes                                        | Legitimate control                                                 |
| --- | ---------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------ |
| 1   | Sticker replacement          | Attacker sticker with a valid code is pasted over the merchant's printed QR; printed name differs. | Printed-name vs payload comparison + registry display of the real merchant.           | Block by default; continue only after explicit customer confirmation (warning). | `RC_QR_MERCHANT_NAME_MISMATCH`                               | Same code with the printed name matching the payload.              |
| 2   | Fake merchant QR             | Payload carries a merchant reference that is not in the registry (or is suspended).                | Registry lookup, not the payload name; suspended/unknown status rejected.             | Block.                                                                          | `RC_QR_UNKNOWN_MERCHANT`, `RC_QR_SUSPENDED_MERCHANT`         | Same amount at a registered active merchant.                       |
| 3   | Amount tampering             | QR binds 4,200 DZD but the payment request is 3,800 DZD (or vice versa).                           | Server-side amount binding (`expectedAmountDzd` from session), cent-exact compare.    | Block.                                                                          | `RC_QR_AMOUNT_MISMATCH`, `RC_QR_AMOUNT_MISSING`              | Charge the amount the code binds.                                  |
| 4   | Refund / overpayment         | A collect / request-to-pay code (or negative amount) is shown as a merchant payment.               | Collect-shape detection before scoring.                                               | Block.                                                                          | `RC_QR_COLLECT_REQUEST`, `RC_QR_NON_PAYMENT`                 | Genuine merchant payment for the same amount.                      |
| 5   | ATO then QR cash-out         | Hijacked session pays a high amount from a new device with a 1h velocity burst.                    | New-device signal, velocity rule, model score, step-up challenge.                     | Review or block (at least review).                                              | `RC_NEW_DEVICE`, `RC_VELOCITY_1H`, `RC_MODEL_HIGH_SCORE`     | Owner pays the same amount from a known device at normal velocity. |
| 6   | SIM swap                     | Three or more failed PINs on a brand-new device.                                                   | Failed-PIN + new-device SIM-swap rule; block and freeze.                              | Block.                                                                          | `RC_SIM_SWAP_PATTERN`, `RC_FAILED_PINS`                      | One failed PIN (typo) on a known device.                           |
| 7   | Mule cash-in                 | One device/IP is reused by several payers inside the link window.                                  | Point-in-time cross-entity links; mule pre-scoring raises to review.                  | Review.                                                                         | `RC_MULE_CASH_IN`                                            | One payer reusing their own device.                                |
| 8   | Remote access / screen share | First-time beneficiary paid from a new device with a high amount.                                  | Trust signals (new beneficiary/device), model score, step-up challenge.               | Review.                                                                         | `RC_NEW_BENEFICIARY`, `RC_NEW_DEVICE`, `RC_MODEL_HIGH_SCORE` | Established beneficiary (seen a year ago, many payments).          |
| 9   | Merchant collusion           | Merchant runs a high 1h transaction velocity combined with a new device/accomplice.                | Merchant velocity rule, fee-snapshot audit, analyst queue.                            | Review or block (at least review).                                              | `RC_MERCHANT_RISK`, `RC_NEW_DEVICE`                          | Normal merchant volume from a known device.                        |
| 10  | Phishing payout              | Scanned content is a URL scheme, or a screenshot from the gallery instead of the live camera.      | URL payloads are rejected; gallery scans warn; no merchant registry entry for a link. | Block for URL; warn (pay screen) for gallery.                                   | `RC_QR_URL_SCHEME`, `RC_QR_GALLERY_SCAN`                     | Normal merchant payment scanned from the camera.                   |

Notes:

- The QR validator also rejects a payload that resolves to a different
  registered merchant than the payment request (`RC_QR_MERCHANT_MISMATCH`),
  and a payload stating a non-DZD currency
  (`RC_QR_UNSUPPORTED_CURRENCY`); neither can be downgraded by confirmation.
- New-merchant and reported-activity warnings are asserted as warnings (the
  payment stays `ok`); their defense-off run disables
  `merchant_reputation_warnings`.
- These scenarios are asserted in the services test suite (CI `bun test`) and
  executed by the A10 QR drill (`lab.runQrAdversarial`); a defended run records
  the validator blocks and a defense-off run records the attack as allowed, so
  neither side is a documentation-only claim.
