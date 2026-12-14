---
title: Developer API keys, webhooks and statements
source: trustpay-docs
documentType: knowledge_base
language: en
authorityLevel: 1
entities: product:developer-platform, capability:api-keys, capability:webhooks, capability:statements, concept:api-key-scopes, concept:hmac-signature, entity:api-key, entity:webhook-endpoint, role:developer
---

# Developer API keys, webhooks and statements

## API keys

Create API keys at `/settings/developer`. A key starts with `tp_test_`, is shown
in plaintext exactly once, and is stored as a SHA-256 hash. Keys carry scopes:
read, payments and webhooks. A key authenticates server-side calls to the
`payments.dev.*` oRPC procedures only; there is no public REST surface.

## Webhooks

Register an endpoint and choose events at `/settings/developer`. Every delivery
is signed with HMAC-SHA256 over the raw request body. The signature header is
`TrustPay-Signature` (also `X-TrustPay-Signature`) with the format
`t=<timestamp>,v1=<hex>`. Verify it against the raw body, not a re-serialized
JSON object, and reject old timestamps.

Subscribed events include payment.completed, payment.sent, payment.held,
payment.failed, payment.request_paid, refund.created, payout.completed,
dispute.opened, dispute.updated, security.challenge and security.alert. The
wildcard `*` subscribes to everything.

Deliveries are logged and can be retried from the developer settings.

## Statements and exports

Statement summaries and details are available per wallet, currency and period,
with CSV export. A receipt is available per payment id. The developer
statements page also exports CSV.

## Errors and retries

Treat webhook handling as idempotent: a delivery may be retried, so deduplicate
on the delivery id. API errors carry a machine code; keep the code, not the
message, in your retry logic.
