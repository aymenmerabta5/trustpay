---
title: Checkout, payment links and invoices
source: trustpay-docs
documentType: knowledge_base
language: en
authorityLevel: 1
entities: product:checkout, product:payment-links, product:invoices, capability:checkout-sessions, capability:payment-links, capability:qr-codes, capability:pdf-invoices, workflow:checkout-session, concept:risk-decision, status:pending, status:checkout-paid, status:checkout-expired, method:card, method:wallet-balance
---

# Checkout, payment links and invoices

## Payment links

A merchant creates a payment link with a shareable token. The token itself is
the slug: a one-time link ends in `-once` and a reusable link ends in
`-reusable`. Links are active, inactive or archived. A merchant whose account is
suspended, banned, inactive, archived or disabled cannot take payments.

## Checkout sessions

Opening a link creates a checkout session. Sessions expire after 30 minutes by
default and track the amount, fee, net amount, status, paid time, invoice,
guest email, risk decision, hold and whether a challenge is required.

The checkout fee is `ceil(amount × 290 / 10000) + 30`, capped at `amount − 1`.
The merchant receives the net amount; the fee goes to fee revenue.

## Paying

The payer can pay from their wallet balance. A guest payer may enter an email to
receive the invoice and create an account afterwards to see the history. The
token parser accepts a bare token, `/pay/<token>`, a full URL or
`trustpay://pay/<token>`, and rejects path traversal and garbage.

Common checkout errors:

- Insufficient funds in the wallet.
- The payment was blocked by risk.
- The payment is held for review.
- The session was already paid.
- The session expired.
- The link was closed.
- You tried to pay your own link.
- An account is required for this payment.

## QR codes

`GET /pay/qr?token=...` returns a data URL for `<origin>/pay/<token>`. It
requires an authenticated user.

## Invoices

A completed checkout creates an invoice the buyer can view at `/invoices/[id]`
and download as a PDF. Checkout invoice numbers look like
`INV-<merchant-slug>-<8-char session suffix>`. Merchant invoices are numbered
`INV-000001` and support line items, tax, due dates and draft, issued, paid,
voided or processing statuses.
