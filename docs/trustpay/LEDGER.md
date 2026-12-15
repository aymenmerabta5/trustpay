# TrustPay — Ledger Invariants & Fee Model

## Core rules (non-negotiable)

1. **Double entry.** Every `ledger_transactions` row has `ledger_entries`
   whose signed `amountMinor` values sum to exactly zero, in one currency.
   `PostTransactionInput` is rejected otherwise (`LEDGER_UNBALANCED`).
2. **Integer minor units only.** All amounts are safe integers; floats are
   rejected at `@repo/kernel` `createMoney` and at the service boundary.
3. **Atomic balance updates.** `postTransaction`, `createHold`,
   `releaseHold`, `captureHold` run in a single DB transaction. Wallets are
   locked with `SELECT ... FOR UPDATE` in **ascending wallet-id order**
   (deadlock-free regardless of entry order in the request).
4. **Idempotency.** `ledger_transactions.idempotency_key` is unique.
   Replaying the same key returns the original posted transaction with
   `replayed: true` and posts nothing twice (also safe under races via
   `ON CONFLICT DO NOTHING` + re-read). Domain tables (topups, withdrawals,
   transfers, checkouts, refunds, recurring runs, webhook deliveries) carry
   their own unique `idempotency_key` columns for the same reason.
5. **No negative user wallets.** A `kind='user'` wallet's
   `balanceMinor - heldMinor` (available) may never go below zero.
   System/lab wallets may go negative (see below).
6. **Balance-after auditability.** Each entry stores `balanceAfterMinor`
   (the wallet balance after that entry, in `sequence` order), so history
   can be replayed and reconciled entry-by-entry.
7. **Every posting is audited.** The same transaction inserts an
   `audit_logs` row (`ledger.posted` / `ledger.hold_created` / ...).
   `AuditPort.record` is the standalone append path.

## Wallets

`wallets.kind`: `user` (owner = `owner_user_id`), `system`, `lab`.
System wallets (one per currency DZD/USD/EUR, `system_kind`; DZD is the
reference currency):

| system_kind   | Meaning                                                                                            |
| ------------- | -------------------------------------------------------------------------------------------------- |
| `clearing`    | Simulated external money in/out (topups debit it, withdrawals credit it). Goes negative by design. |
| `fee_revenue` | Platform fee income.                                                                               |
| `escrow`      | Funds held during checkout/disputes (`captureHold` destination/source).                            |
| `lab_funding` | Funds attack-lab sandbox wallets.                                                                  |

`wallet_holds` reserve available balance without moving it:
`available = balanceMinor - heldMinor`. Holds are `active | released |
captured | expired`.

## Posting examples (all must sum to zero)

- Topup 100.00 DZD: user `+10000`, clearing `-10000` (kind `topup`).
- Transfer 50.00, fee 1.50: recipient `+4850`, sender `-5000`, fee_revenue
  `+150` (kind `transfer`).
- Checkout: buyer `-amount`, escrow `+(amount-fee)`, fee_revenue `+fee`;
  escrow releases to merchant payout wallet on capture/completion.
- Refund: merchant `-amount`, buyer `+amount` (fee not returned by
  default; see fee model).
- Dispute reversal: escrow `-(amount)`, merchant `-0`... implemented by
  A09 as a reversal posting referencing the original transaction id.

## Fee model (defaults; A06/A04 own policy, A01 freezes columns)

- Merchant fee default: **290 bps (2.9%) + 30 minor units** fixed
  (`merchants.fee_bps`, `merchants.fee_fixed_minor`). `feeMinor` is
  snapshotted on every money-moving row (transfers, checkouts, invoices,
  refunds, recurring) so later policy changes never rewrite history.
- Consumer-to-consumer transfers: `feeMinor = 0` by default.
- Refunds do not return the original fee unless `fee_reversal_minor > 0`
  is explicitly approved (A07 policy).
- `netMinor = amountMinor - feeMinor` everywhere it appears.

## Reconciliation

`LedgerPort.reconcile(currency)` recomputes every wallet balance from
`ledger_entries`, verifies each transaction sums to zero, and returns
`{ walletsChecked, transactionsChecked, discrepancies, balanced }`.
A12's admin metrics surface this; a daily invariant test keeps it green.

## Tests

```bash
bun test packages/kernel/tests/money.test.ts
bun test packages/services/tests/ledger.test.ts   # pure invariants + DB-gated integration
```

DB-gated tests use the local dev database, create throwaway wallets, and
clean up after themselves; they self-skip when no DB is reachable.
