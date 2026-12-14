---
title: Wallet, balances and the ledger
source: trustpay-docs
documentType: knowledge_base
language: en
authorityLevel: 1
entities: product:wallet, capability:topups, capability:withdrawals, capability:ledger-posting, capability:holds, capability:reconciliation, capability:statements, concept:double-entry, concept:minor-units, concept:idempotency, entity:wallet, entity:ledger-account, entity:ledger-transaction, entity:hold, workflow:transfer, method:simulated-bank-account
---

# Wallet, balances and the ledger

Your wallet at `/wallet` shows three numbers per currency: available balance,
held balance and total balance. Available is what you can spend now; held is
reserved by pending payments, escrow or risk holds; total is the two added
together. `/transactions` lists the history behind those numbers.

## Wallet kinds

There are three wallet kinds: user wallets, system wallets and lab wallets.
System wallets exist per currency for clearing, fee revenue, escrow and lab
funding. Lab wallets belong to the isolated attack-lab personas.

## Double-entry ledger

Every money movement is a ledger transaction with entries that sum to exactly
zero in one currency. If the entries do not balance, the ledger rejects the
transaction with LEDGER_UNBALANCED. Posting, holds, releases and captures run
in one database transaction, and wallets are locked in ascending wallet-id
order to avoid deadlocks.

A user wallet can never go below zero: available equals balance minus held, and
a user wallet may not become negative. System and lab wallets may. Each entry
stores the balance after the posting, so a wallet's history can be audited in
sequence.

## Holds

A hold reserves available balance without moving it. Holds are used by escrow
transfers, risk holds and some payment flows. A hold is active, released,
captured or expired. Releasing returns the amount to available; capturing turns
it into an actual posting.

## Idempotency

Ledger idempotency keys are unique. Replaying the same key returns the original
transaction with replayed: true instead of moving money twice. The same idea
protects retries of transfers, refunds and payouts.

## Fees

Merchant payments default to 290 basis points plus 30 minor units. Same-currency
person-to-person transfers are free. Fees are snapshotted at the time of the
payment, so changing a merchant's fee configuration never rewrites an existing
invoice or payment.

## Reconciliation and audit

The ledger can reconcile a currency: it recomputes balances, verifies that every
transaction sums to zero and reports any discrepancy. Every posting also writes
an audit-log row such as ledger.posted or ledger.hold_created.

## Top-ups, withdrawals and statements

You can top up from a simulated bank account or card instrument and withdraw to
one; both are fake instruments with masked display values. Statements for a
wallet and currency are available as summaries, details, CSV export and a PDF
receipt per payment.
