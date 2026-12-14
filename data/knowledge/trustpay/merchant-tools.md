---
title: Merchant tools, invoices and payouts
source: trustpay-docs
documentType: knowledge_base
language: en
authorityLevel: 1
entities: product:merchant-tools, product:invoices, capability:merchant-payouts, capability:pdf-invoices, workflow:payout, entity:merchant, entity:product-record, entity:invoice, role:merchant, status:pending, status:completed
---

# Merchant tools, invoices and payouts

## Merchant profile

At `/merchant` you create a merchant profile with a business name, a unique
slug, contact email, settlement currency, fee settings and a payout wallet.
The slug appears in payment URLs and invoice numbers, so it must be unique.

## Products

A merchant can add products with a name, description, SKU, currency, price,
active/inactive/archived status, a linked payment link and an image. A product
is a catalog entry; the actual payment happens through its payment link or an
invoice.

## Merchant invoices

Merchant invoices are numbered `INV-000001`. They support line items, tax, a
due date and draft, issued, paid, voided or processing statuses. Pricing is
snapshotted on the invoice, so later product price changes do not rewrite an
issued invoice.

## Fees

A merchant's fee is configured in basis points (0 to 10000) plus a fixed fee in
minor units. Changing the configuration applies only to future invoices and
payments. The default is 290 bps plus 30 minor units.

## Payouts

Payouts move settled merchant funds to the merchant wallet or a simulated bank
or clearing account. A payout below 100 minor units (1.00 in the currency) is
rejected, and a payout above the available balance is rejected too. Payouts are
idempotent and appear in the wallet history.

## Invoices and receipts

Buyers can download invoice PDFs from `/invoices/[id]`. PDF rendering runs
server-side with at most two concurrent renders, and fonts are reloaded per
document so Arabic shaping cannot leak between documents.
