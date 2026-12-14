---
title: Transfers, payment requests and escrow
source: trustpay-docs
documentType: knowledge_base
language: en
authorityLevel: 1
entities: product:transfers, product:payment-requests, capability:p2p-send, capability:escrow, capability:holds, workflow:transfer, workflow:payment-request, concept:escrow, concept:risk-decision, method:wallet-balance, status:pending, status:completed, status:failed, status:held, status:cancelled
---

# Transfers, payment requests and escrow

## Sending money

At `/send` you can send money to a recipient by @username, email address or
phone number. You choose the amount, currency and an optional note. If the
recipient is unknown, the platform tells you instead of guessing. You cannot
send money to yourself, and you cannot send to a contact you blocked.

Same-currency transfers are free. A cross-currency transfer pays 100 basis
points with a minimum of 50 and a maximum of 500 minor units, converted with the
fixed simulated rates.

## Transfer outcomes

A transfer can be pending, completed, failed, held or cancelled. A risk hold
freezes the funds until an admin reviews it; a risk challenge asks for a
one-time code before the transfer resumes. The risk engine can also block a
transfer outright.

## Escrow

You can attach escrow to a send. The funds are held rather than delivered, and
the recipient confirms receipt. If the recipient never confirms, an escrow
sweep releases the transfer automatically after 7 days. A dispute can freeze
the escrow while it is open.

## Payment requests

At `/request` you create a request with a payer, amount, currency, note and
expiry, then share the `/request/[token]` link. The payer can pay it, decline
it, and you can cancel it. Requests expire after 7 days by default. Paid,
declined and expired are the terminal outcomes.

## Statuses you may see

- pending: the transfer or request is created but not settled.
- completed: the ledger posting succeeded.
- failed: the ledger or risk engine rejected it.
- held: funds are frozen pending review.
- cancelled: you or the system stopped it before settlement.
