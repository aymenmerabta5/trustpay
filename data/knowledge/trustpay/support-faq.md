---
title: Support FAQ and common answers
source: trustpay-docs
documentType: faq
language: en
authorityLevel: 1
entities: concept:simulated-money, product:wallet, product:transfers, product:checkout, product:disputes, product:refunds, product:risk-engine, product:developer-platform, product:merchant-tools, capability:two-factor-auth, capability:webhooks, concept:buyer-protection, status:held, status:pending
---

# Support FAQ and common answers

## Is my money real?

No. TrustPay is a simulation: there is no real money, no real bank, no real
card and no real KYC provider. Balances and payouts are test funds, so nothing
is at financial risk.

## Where do I see my balance?

`/wallet` shows available, held and total balances per currency, and
`/transactions` shows the ledger history.

## Why is my payment held?

A risk rule returned the hold decision. The funds are frozen until an admin
reviews the case at `/admin/fraud`. A held transfer is not lost; it is waiting
for a decision.

## Why do I need a verification code?

A challenge decision (for example a new device or a large amount) requires a
one-time code before the payment completes.

## Why was my payment blocked?

A block decision, such as a blacklist or structuring match, stopped it. The
winning rule explains the reason.

## How do I get a refund?

Request a refund on a completed payment from your transaction history. The
merchant approves or rejects it. If the merchant refuses, you can open a
dispute within 180 days when the payment qualifies for buyer protection.

## Why did my payment link fail?

Checkout sessions expire after 30 minutes, links can be closed or already used,
and you cannot pay your own link. Insufficient funds or a risk hold also stop a
payment.

## Can a payment link be paid twice?

No. An already-paid session is rejected, and a one-time link deactivates after
the first completed payment.

## How do I download a statement?

Open `/settings/statements` for PDF or CSV. Developers also have CSV export on
the developer statements page.

## How do I create an API key?

Open `/settings/developer`. Keys start with `tp_test_` and are shown once, so
store the value immediately.

## How do I receive webhooks?

Register an endpoint and events at `/settings/developer`, then verify the
HMAC-SHA256 signature over the raw body on every delivery.

## Why is my payout refused?

Payouts below 1.00 in the currency or above your available balance are rejected.

## How do I get test funds?

An admin can top up balances from `/admin/lab` or through a simulated bank
top-up.

## How do I test the fraud rules?

An admin runs attack scenarios at `/admin/lab` with defenses on or off and reads
the verdict.

## How do I become a merchant?

Create a merchant profile at `/merchant`, then add products and payment links.

## How do I enable two-factor authentication?

Open `/2fa` or Settings then Security. You get TOTP plus single-use backup
codes.

## Can I delete my account?

Yes, from the danger zone in settings. It requires your password and typing
DELETE. Retained financial records may prevent deletion.

## Which languages are supported?

English, French and Arabic. Arabic is right-to-left, and the locale comes from
a cookie or the browser language, with no route prefix.
