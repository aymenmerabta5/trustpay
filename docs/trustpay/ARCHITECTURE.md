# TrustPay — Architecture & Agent Ownership (Wave 0 freeze)

Base SHA: `456ee961fe321cbaed2e86d76cf6e89a3c4a1033` ("Wave 0 contract freeze", A01).

TrustPay is a **simulation** of a PayPal-like payments platform on the GhostInit
monorepo (Bun 1.4.5, Next.js 16 web, Expo mobile, Postgres + Drizzle, oRPC,
Better Auth). There are no real banks, cards, KYC providers, or payment
providers. Money is always integer minor units (`bigint` columns `*Minor`,
`@repo/kernel` `Money`). Billing SDKs are absent by design (AGENTS.md).

## Layering (binding, from AGENTS.md)

- `apps/web` / `apps/mobile` — presentation only. Routes adapt params/guards
  and delegate to feature screens; feature `queries.ts`/`mutations.ts`/hooks
  own remote state and workflows. No business rules in routes or views.
- `packages/api` — oRPC contracts + transport procedures. Procedures call
  services; they do not reimplement business rules. Frozen schemas live here.
- `packages/services` — application policies and ports (`packages/services/src/ledger`
  is the money core). Transport handlers stay thin.
- `packages/database` — Drizzle schemas/migrations/seed. No domain policy here.
- `packages/kernel` — framework-free primitives (`Money`, `Result`).

Import public package entry points only (`@repo/services/ledger`,
`@repo/database`, `@repo/kernel`). Never reach into another package's private
source path.

## Ownership map (Wave 0 freeze)

| Agent | Scope                                     | API namespace (`appContract`)                   | Folder(s)                                                            |
| ----- | ----------------------------------------- | ----------------------------------------------- | -------------------------------------------------------------------- |
| A01   | Foundation, ledger, contracts freeze      | — (wires all)                                   | kernel/money, database/schema+seed, services/ledger, api/* contracts |
| A02   | Profiles, username, KYC, contacts         | `payments.profiles`, `payments.contacts`        | api/profiles                                                         |
| A03   | Wallet, bank accounts, topups/withdrawals | `payments.wallet`                               | api/wallet                                                           |
| A04   | Transfers, payment requests               | `payments.transfers`, `payments.requests`       | api/transfers                                                        |
| A05   | Checkout sessions, payment links          | `payments.checkout`, `payments.links`           | api/checkout                                                         |
| A06   | Merchants, products, invoices, payouts    | `payments.merchant`                             | api/merchant                                                         |
| A07   | Refunds, recurring payments               | `payments.refunds`, `payments.recurring`        | api/lifecycle                                                        |
| A08   | Risk engine, rules, fraud queue           | `payments.risk`, shared `payments.admin` review | api/risk (+ shared api/admin)                                        |
| A09   | Disputes                                  | `payments.disputes`, shared `payments.admin`    | api/disputes (+ shared api/admin)                                    |
| A10   | Attack lab (9 scenarios)                  | `lab`                                           | api/lab                                                              |
| A11   | Developer: API keys, webhooks, statements | `payments.dev`, `payments.statements`           | api/developer                                                        |
| A12   | Admin console, metrics, audit view        | `payments.admin`                                | api/admin (contract frozen by A01)                                   |

Every procedure currently throws a typed `NOT_IMPLEMENTED` oRPC error
(`501`). Wave-1 agents replace stubs **inside their own folder only** and
must not rename frozen inputs/outputs. New fields may be added only as
optional inputs / additive outputs with integrator approval.

## Data model (Drizzle, `packages/database/src/schema/`)

One file per domain: `ledger.ts` (wallets, wallet_holds, ledger_transactions,
ledger_entries, audit_logs), `profiles.ts`, `wallet.ts`, `payments.ts`,
`checkout.ts`, `merchant.ts`, `lifecycle.ts`, `risk.ts`, `disputes.ts`,
`lab.ts`, `developer.ts`. Conventions: `uuid` PK `defaultRandom()`,
`bigint({mode:"number"})` `*Minor` columns, `varchar(3)` currency,
timestamptz timestamps, indexed FKs (users are `text` ids from Better Auth),
`text` status enums, unique `idempotency_key` where noted. See LEDGER.md.

## Composition status (integrator note)

The ledger service is a real Drizzle implementation exposed as
`@repo/services/ledger` and a composition factory exists at
`packages/services/src/application/composition/ledger.ts` (plus the
allow-all `RiskPort` stub A08 replaces). It is intentionally **not** yet
wired into the `RequestApplication` facade (`facade.ts`/`server.ts`):
A03/A04 wire it when implementing the first real procedures. Until then
`ApiContext.paymentsActor` / `riskActor` are populated null-safely in
`packages/api/src/context.ts` for transport-layer use.
