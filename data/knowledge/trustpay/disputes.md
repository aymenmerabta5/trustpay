---
title: Disputes and buyer protection
source: trustpay-docs
documentType: knowledge_base
language: en
authorityLevel: 1
entities: product:disputes, capability:dispute-resolution, workflow:dispute, concept:buyer-protection, entity:dispute, status:dispute-open, status:dispute-under-review, status:dispute-resolved, status:dispute-withdrawn, role:customer, role:admin, role:merchant
---

# Disputes and buyer protection

## When you can open a dispute

A completed payment can be disputed within 180 days. Only one open dispute per
payment is allowed. Disputes live at `/disputes` for customers and merchants,
and admins resolve them from the dispute desk.

## Reason codes

- product_not_received
- not_as_described
- fraud
- duplicate
- credit_not_processed
- other

## Statuses

A dispute starts open, may move to under_review, and ends resolved or
withdrawn. Resolved and withdrawn are terminal.

While a dispute is open or under review, the disputed funds stay frozen in
escrow or flagged. Both parties can add evidence only while the case is open.
Admins may still message on non-terminal cases.

## Response window

The merchant has 30 days to respond. After that, the case can still be reviewed,
but the response is late.

## Resolutions

An admin resolves a dispute in one of three ways:

- resolved_buyer: the buyer is refunded.
- resolved_seller: the funds are released to the seller.
- split: the buyer receives an amount between 1 and the disputed amount minus 1.

The resolution posts real (simulated) ledger entries. For checkout and invoice
payments the net sits in escrow; for person-to-person refunds the recipient is
debited. A full refund returns the gross amount and takes the fee slice from fee
revenue.

## Tips

- Add evidence early: screenshots, receipt ids and a clear description.
- A refund request and a dispute can interact: an open dispute blocks refunds.
- You can withdraw your own dispute before it is resolved.
