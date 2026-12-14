---
title: Refunds and recurring payments
source: trustpay-docs
documentType: knowledge_base
language: en
authorityLevel: 1
entities: product:refunds, product:recurring-payments, capability:refund-requests, capability:recurring-billing, workflow:refund, workflow:recurring-payment, entity:refund, status:refund-requested, status:refund-approved, status:refund-rejected, concept:idempotency
---

# Refunds and recurring payments

## Asking for a refund

On a completed payment you can request a refund. The merchant approves or
rejects it. The refunded amount cannot exceed what was captured, and an open
dispute blocks new refunds on the same payment. A refund moves through
requested, approved or rejected.

If the merchant refuses, you can open a dispute within 180 days when the payment
qualifies for buyer protection.

## Refund fees

The fee is reversed pro rata:
`floor(originalFee × refundAmount / originalAmount)`, capped at the original
fee. A full refund returns the gross amount, taking the fee slice back from fee
revenue.

## Recurring payments

Recurring payments support day, week, month and year intervals. A subscription
is active, paused, cancelled, ended, failed or pending, and its run history
shows the next run, the last run and the reason for a failure. Pausing stops
future charges without deleting the history; cancelling ends the agreement.

Three background jobs keep this moving: `trustpay.recurring_sweep`,
`trustpay.recurring_run` and `trustpay.escrow_release`. They are idempotent, so a
retried job cannot charge a customer twice.

## Escrow release

An escrow transfer is released when the recipient confirms receipt. If nobody
confirms, the escrow sweep releases it after 7 days, unless a dispute has frozen
it.
