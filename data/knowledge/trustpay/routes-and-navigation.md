---
title: Routes and navigation map
source: trustpay-docs
documentType: knowledge_base
language: en
authorityLevel: 2
entities: product:wallet, product:transfers, product:payment-requests, product:checkout, product:merchant-tools, product:disputes, product:agent, product:admin-console, product:attack-lab, product:developer-platform, product:invoices, route:wallet-page, route:send-page, route:request-page, route:pay-page, route:checkout-page, route:invoices-page, route:merchant-page, route:disputes-page, route:agent-page, route:fraud-admin, route:lab-admin, route:developer-settings
---

# Routes and navigation map

Use these paths when you guide someone through TrustPay.

## Customer

- `/wallet`: balances, top-ups, withdrawals, bank accounts, holds.
- `/transactions`: payment history and receipts.
- `/send`: send money to a person.
- `/request`: create a money request and share its link.
- `/settings`: profile, security, passkeys, sessions, danger zone.
- `/settings/developer`: API keys, webhooks, statements.
- `/settings/statements`: statement download.
- `/2fa`: two-factor setup.
- `/notifications`: in-app notification inbox.
- `/agent`: TrustPay Guide assistant.

## Checkout and invoices

- `/pay/[token]`: the checkout page.
- `/pay/qr?token=...`: QR code data URL (authenticated).
- `/checkout`: checkout workspace.
- `/invoices/[id]`: invoice view and PDF download.

## Merchant

- `/merchant`: merchant profile, products, invoices, payouts.

## Disputes

- `/disputes`: your disputes as a customer or merchant.

## Admin

- `/admin`: overview and metrics.
- `/admin/fraud`: fraud queue.
- `/admin/users`: user management.
- `/admin/users/create`: create a user.
- `/admin/lab`: attack lab.

## Agent

- `/agent`: chat with TrustPay Guide, the built-in assistant.

Navigation is role-aware: a customer sees wallet and payments, a merchant sees
merchant tools, and an admin sees the admin section.
