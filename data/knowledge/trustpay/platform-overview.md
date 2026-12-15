---
title: TrustPay platform overview
source: trustpay-docs
documentType: knowledge_base
language: en
authorityLevel: 1
entities: product:wallet, product:transfers, product:checkout, product:merchant-tools, product:disputes, product:developer-platform, product:agent, product:admin-console, concept:simulated-money, method:card, method:bank-transfer, role:customer, role:merchant, role:developer, role:admin
---

# TrustPay platform overview

TrustPay is a simulated PayPal-like payments platform. It holds no real funds
and uses no real banks, cards, KYC providers or payment processors. Everything
that moves money in TrustPay is a ledger simulation, so you can explore
payments, disputes, risk and merchant tooling without financial risk.

## What you can do

- Manage a multi-currency wallet and review ledger activity.
- Send money to a person, request money, or pay a merchant through a payment link.
- Create a merchant profile, sell products, issue invoices and request payouts.
- Request refunds, run recurring payments and open buyer-protection disputes.
- Generate API keys and receive signed webhooks as a developer.
- Ask TrustPay Guide, the built-in assistant, where to find a feature.

## Money and currencies

Amounts are integer minor units with a three-letter currency code. DZD is the
platform's main and reference currency; the seeded and system wallets use DZD,
with USD and EUR as supported secondary currencies. Cross-currency transfers
use fixed simulated rates against DZD, for example 1 USD = 134 DZD, 1 EUR =
145.65 DZD, and USD to EUR at 0.92 (EUR to USD at 1.08). Because the rates are
fixed, an exchange rate you see is a demo value, not a market quote.

## Accounts and roles

There are four practical roles:

- Customer: owns a wallet, profile, contacts and payment history.
- Merchant: owns a merchant profile, products, payment links, invoices and payouts.
- Developer: creates API keys and webhook endpoints from the developer settings.
- Admin: reviews fraud events, disputes, users, metrics and the attack lab.

Organizations add owner, admin and member roles on top of this. Admin routes
under `/admin` redirect non-admins and banned users.

## Languages and locale

The interface supports English, French and Arabic. Arabic renders right to
left. The locale follows the NEXT_LOCALE cookie, then the Accept-Language
header, then English; routes are not locale-prefixed. Times are displayed for
the Africa/Algiers time zone.

## Where to start

- New customer: open `/wallet` to see your balances, then `/send` or `/request`.
- New merchant: create a merchant profile at `/merchant`, then add products and links.
- New developer: open `/settings/developer` for API keys and webhooks.
- Curious about fraud: an admin can run scenarios at `/admin/lab`.
