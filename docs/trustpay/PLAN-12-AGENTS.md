# TrustPay — 12-Subagent Implementation Plan

> **Status:** PLAN ONLY. No implementation until Wave 0 is approved.
> **Goal:** Rebrand this GhostInit monorepo (Bun, Next.js web, Expo mobile, Postgres/Drizzle,
> oRPC typed API, Better Auth, jobs, storage, PDF, notifications, EN/FR/AR i18n) into
> **TrustPay** — a fully simulated PayPal-like electronic payments platform with real
> features (balances, payments, merchants, refunds, disputes) plus a working fraud
> risk engine and an attack lab that demonstrates attacks being stopped.
>
> **Hard rule:** simulation only. No real banks, cards, KYC vendors, or payment
> processors. All money is fictional double-entry ledger entries.

---

## 1. How the 12 agents are organized

Each agent owns **one complete vertical slice, end to end**:

`DB schema (frozen in Wave 0) → service (packages/services) → API (packages/api) → web UI (apps/web) → mobile UI (apps/mobile, where relevant) → tests → i18n fragment → seed data`

An agent is done with its slice only when a seeded user can complete the feature in the
running web (and mobile, where listed) app and all quality gates pass.

Two mechanisms make 12 parallel agents safe:

1. **Wave 0 freezes everything shared.** Agent A01 (alone, first) creates **all** DB
   tables + one migration, **all** oRPC contract schemas (input/output per namespace),
   router wiring with `NOT_IMPLEMENTED` stubs, the seed framework, and the port
   interfaces (`LedgerPort`, `RiskPort`, `AuditPort`). After Wave 0, no agent edits
   `schema/index.ts`, `migrations/`, `packages/api/src/contract.ts`, `router.ts`,
   `context.ts`, or runs `db:generate`. Contract changes after freeze are additive-only
   in the agent's own namespace file, announced in `docs/trustpay/STATUS.md`, and
   reviewed by A01.
2. **Each agent works in its own git worktree/branch** (`agent/<nn>-<slice>`) cut from
   the frozen Wave 0 commit. Agent A12 is the integrator: it merges agent branches into
   `integration` sequentially at wave checkpoints, runs the full gate set, and promotes
   to `main`. Nobody merges to `main` directly except through A12.

### Shared-file ownership (single-writer rules)

| Shared file / area                                                                                    | Sole writer                                                 | Everyone else                                                            |
| ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------ |
| `packages/database/src/schema/*`, `migrations/`, `schema/index.ts`                                    | A01 (Wave 0 only)                                           | Read-only after freeze                                                   |
| `packages/api/src/{contract,router,context}.ts`                                                       | A01 (Wave 0); A12 (integration fixes only)                  | Own namespace folder only                                                |
| `packages/api/src/application`-equivalent composition                                                 | A01                                                         | Call via request context                                                 |
| `apps/web/messages/{en,fr,ar}.json`, `apps/mobile` catalogs                                           | A12 merges fragments at checkpoints                         | Ship `src/features/<slice>/i18n/{en,fr,ar}.json` fragments in own folder |
| `apps/web/src/components/{workspace-navigation,app-shell,header*}.tsx`, mobile `app/_layout.tsx` tabs | A12                                                         | Deliver route list in handoff; create own route/feature files only       |
| `packages/ui` tokens/primitives                                                                       | A12 (Wave 0 rebrand); additive only after                   | Consume, don't fork                                                      |
| `docs/trustpay/STATUS.md`                                                                             | A12                                                         | Append-only "handoff" entries via PR description; A12 folds them in      |
| Seed registration `packages/database/src/seed/index.ts`                                               | A01 framework globs `seed/*.ts` — **no shared edit needed** | Drop own `seed/<slice>.ts` exporting `seed<Slice>(ctx)`                  |
| `package.json` scripts (root)                                                                         | A01 (Wave 0: `seed:trustpay`, `lab:run` placeholders)       | Never edit root `package.json`                                           |

### Existing patterns every agent must follow (verified in repo)

- **API domain pattern** (copy `packages/api/src/notifications/` or `identity/`):
  `contract.ts`, `schemas.ts`, `procedures.ts`, `actions.ts`, `context.ts`, `index.ts`;
  procedures call services, never contain business rules; object-level authz via
  `requireUser`/`requireAdmin` in `packages/api/src/context.ts`.
- **Service pattern** (copy `packages/services/src/notifications/`):
  `contracts.ts`, `ports.ts`, `adapter-contracts.ts`, `errors.ts`, `service.ts`, `index.ts`;
  Drizzle adapters implement ports; `server-only` import.
- **Web feature pattern** (copy `apps/web/src/features/notifications/`):
  feature folder with `queries.ts`, `mutations.ts`, `use-*.ts` hooks, `components/`,
  thin route in `apps/web/src/app/<route>/page.tsx`. TanStack Query owns remote state,
  TanStack Form owns form state. No raw fetch/`useEffect` data loading in components.
- **Mobile feature pattern** (copy `apps/mobile/src/features/notifications/`):
  same shape under `apps/mobile/src/features/<slice>/`, routes in `apps/mobile/app/`.
- **Schema pattern:** Drizzle `pgTable` in `packages/database/src/schema/`, uuid PKs,
  `timestamp(..., { withTimezone: true })`, indexed FKs (see `schema/notifications.ts`).

---

## 2. Global standards (bind every agent)

1. **Money:** integer minor units only (`bigint` columns). Use the `Money` utility from
   A01 (`packages/kernel/src/money.ts`): `{ amountMinor: number, currency }`, parse/format/
   add/compare. Never floats, never ad-hoc arithmetic, never client-side balance math.
2. **Ledger invariants:** every movement is a double-entry transaction whose entries sum
   to zero; balances mutate in the same DB transaction under `SELECT … FOR UPDATE`;
   every mutating procedure takes an idempotency key (unique constraint, replay returns
   the original result). System wallets per currency: `clearing`, `fee_revenue`,
   `escrow`. A07/A03 ship a reconciliation test: randomized ops never create/destroy money.
3. **Status machines are explicit enums** with a transition table in the service; invalid
   transitions throw a typed error (never silently no-op).
4. **Authorization:** every procedure checks object ownership (wallets, payments,
   disputes, keys belong to the caller or to an admin). Cross-user reads are forbidden,
   tested with another seeded user.
5. **Audit:** every sensitive action (wallet adjustment, fraud review, rule change,
   dispute decision, key create/revoke, lab run) writes an `audit_logs` row via
   `AuditPort`: actor, entity, action, before/after JSON, request id. No secrets/PII in
   logs.
6. **Risk enforcement points:** `RiskPort.evaluate(tx)` is called by A04/A05/A03/A07
   before money moves. Decision `allow | challenge | hold | block`: `challenge` =
   step-up OTP (reuse Better Auth 2FA/OTP), `hold` = wallet hold via A01 ledger port,
   `block` = typed failure with reason code. Wave 0 ships an `allow-all` stub adapter;
   A08 replaces it.
7. **Errors:** typed service errors → stable machine codes in API responses. User-facing
   English never originates in services; UI text comes from i18n.
8. **Tests:** unit tests for pure logic (Money, fees, rules, state machines) co-located
   or in the package test setup; integration tests against the test DB for ledger,
   concurrency, idempotency, ownership; A12 owns Playwright E2E for the demo script.
9. **Simulation disclaimer:** "Simulated — no real money" visible in web footer,
   checkout, and mobile profile (A12, Wave 0).
10. **Gates per PR (author runs, A12 re-runs at integration):**
    `bun run typecheck` · `bun run lint:all` · `bun run format:check` · `bun run test` ·
    affected build (`apps/web` build or mobile typecheck) · `ghostinit check --json` clean.

---

## 3. Wave map & dependencies

```
Wave 0 (blocker, solo)     A01 Foundation+Ledger+contracts+seed ──┐
                           A12 Rebrand+shell+i18n fragments ─────┤ (parallel, no deps)
Wave 1 (6 parallel)        A02 Identity/KYC/Contacts             │
                           A03 Wallet/Topup/History ─────────────┤ needs A01
                           A04 P2P + Requests ───────────────────┤ needs A01 ports, A02 contacts (interface)
                           A08 Risk engine ──────────────────────┤ needs A01 ports; replaces stub
                           A11 Dev platform/Webhooks/Statements ─┤ needs A01 (events), A04/A05 hooks later
                           A12 Mobile shell/Admin shell ─────────┘
Wave 2 (5 parallel)        A05 Checkout/Links/QR ── needs A03 wallet, A04 payment core
                           A06 Merchant ────────── needs A05 checkout, A03 payout
                           A07 Refunds/Recurring/Escrow ─ needs A04+A05 payments
                           A09 Disputes ────────── needs A04/A05 payments, storage evidence
                           A10 Attack Lab ──────── needs A03+A04+A08 (builds against ports in W1, completes W2)
Wave 3 (integration)       A12 merges all → demo script → hardening (i18n/RTL sweep, E2E, perf)
                           All agents on bugfix duty for their slice.
```

Rule: an agent never blocks on another agent's _implementation_ — it blocks only on
_interfaces_, which A01 froze in Wave 0. If an interface is wrong, file a contract-change
request (STATUS.md) instead of working around it in your slice.

Timelines are per-wave exit gates, not dates (assume typical subagent throughput):
W0 ≈ 1–2 days, W1 ≈ 1 week, W2 ≈ 1 week, W3 ≈ 3–4 days.

---

## 4. Agent roster — 12 end-to-end slices

### A01 — Foundation, Ledger Engine & Contracts _(Wave 0, SOLO, blocks all)_

**Mission:** Make parallel work possible. Freeze the money core and every shared contract.

**Owns:**

- `docs/trustpay/{ARCHITECTURE,LEDGER,ATTACKS,STATUS}.md` (STATUS stewardship passes to A12)
- `packages/kernel/src/money.ts` (+ index export)
- `packages/database/src/schema/{ledger,profiles,wallet,payments,checkout,merchant,lifecycle,risk,disputes,lab,developer}.ts`, `schema/index.ts`, the single Wave 0 migration, `packages/database/src/seed/{index,base}.ts` (glob framework + base users/system wallets)
- `packages/services/src/ledger/` — `contracts.ts` (Money, journal types), `ports.ts` (`LedgerPort`, `RiskPort`, `AuditPort`, `NotificationPort` re-export from existing notifications service), `service.ts` (post/entries/holds/reconcile), `errors.ts`, `index.ts`
- `packages/api/src/{contract,router,context}.ts` — wire **all** namespaces below with stub procedures throwing `NOT_IMPLEMENTED`; add `paymentsActor`/`riskActor` to `ApiContext`
- Root `package.json` scripts: `seed:trustpay`, `lab:reset` (placeholders)
- Stub adapters: `RiskPort` allow-all; `AuditPort` → `audit_logs` table writer

**Tables (all created here):** `wallets`, `wallet_holds`, `ledger_transactions`,
`ledger_entries`, `audit_logs` · `user_profiles`, `kyc_documents`, `contacts` ·
`simulated_bank_accounts`, `wallet_topups`, `wallet_withdrawals` · `transfers`,
`payment_requests` · `payment_links`, `checkout_sessions` · `merchants`, `products`,
`invoices` · `refunds`, `recurring_payments` · `risk_rules`, `risk_events` ·
`disputes`, `dispute_events` · `lab_runs`, `lab_run_events`, `lab_defense_settings` ·
`api_keys`, `webhook_endpoints`, `webhook_deliveries`.

**Frozen namespaces (schemas here, procedures by owners):**
`payments.wallet.*` (A03) · `payments.profiles.*`, `payments.contacts.*` (A02) ·
`payments.transfers.*`, `payments.requests.*` (A04) · `payments.checkout.*`,
`payments.links.*` (A05) · `payments.merchant.*` (A06) · `payments.refunds.*`,
`payments.recurring.*` (A07) · `payments.risk.*` (A08) · `payments.disputes.*` (A09) ·
`payments.dev.*`, `payments.statements.*` (A11) · `lab.*` (A10) · `payments.admin.*` (A12 shell, A08/A09 queues).

**Deliverables:** migration applies on empty DB; `bun run seed:trustpay` creates
`admin@, alice@, bob@, merchant@, attacker@trustpay.test` (`TrustPay123!`), system
wallets, lab sandbox wallets; each namespace has typed contract + stub; `LEDGER.md`
documents invariants + fee model; reconciliation helper exported for tests.

**Done:** fresh clone → install → migrate → seed → boot web/mobile → every TrustPay
route renders its placeholder; gates green; STATUS.md announces frozen contract SHA.

---

### A02 — Identity, Profiles, KYC & Contacts _(Wave 1)_

**Mission:** Who users are, their TrustPay identity, and who they can pay.

**Owns:** `packages/services/src/profiles/`, `packages/api/src/profiles/`,
`apps/web/src/features/profiles/`, `apps/web/src/app/{profile,settings}/**` (TrustPay parts),
mobile `features/profiles/` + profile/settings screens, i18n fragment `profiles`,
`packages/database/src/seed/profiles.ts`.

**Features (end to end):**

- `@username` claim/change (unique, reserved-word blocklist), display name, avatar (existing storage)
- KYC simulation: `unverified → pending → verified/rejected`, document upload to storage,
  admin approve/reject (procedure exists here in `payments.profiles.admin.*`; A12 surfaces it in admin users page), verification gates higher limits (exposes `kycStatus` via port for A08)
- Contacts/beneficiaries: CRUD, recent recipients, block/unblock user — consumed by A04 send flow
- Account security center data: sessions/devices list + revoke (wrap existing identity service), 2FA status

**Consumes:** `LedgerPort` (none), existing `identity` service, `storage` service.
**Provides:** `ProfilePort` (username lookup, kyc status), contact list for A04.

**Tests:** username uniqueness race, KYC state machine, ownership (can't edit other's profile), block prevents transfer (asserted with A04 in W2 checkpoint).

**Done:** alice claims `@alice`, uploads "ID", admin verifies, bob adds alice as contact on web+mobile.

---

### A03 — Wallet, Simulated Bank & Transaction History _(Wave 1)_

**Mission:** The user's money: balances, top-up/withdraw against a fake bank, and the
transaction history every other feature writes into.

**Owns:** `packages/services/src/wallet/`, `packages/api/src/wallet/`,
`apps/web/src/features/wallet/`, routes `/wallet`, `/transactions`, `/transactions/[id]`,
mobile `features/wallet/` + wallet/transactions screens, i18n `wallet`,
`seed/wallet.ts`.

**Features:**

- Multi-currency wallets (DZD main, USD/EUR supported; fixed simulated FX for
  display conversion only)
- Top up from `simulated_bank_accounts` (fake IBAN/card test instruments; "add test bank"
  flow), withdraw to bank — both post ledger journals via A01 `LedgerPort`, call `RiskPort`
- Available vs pending vs held balances; holds list with release reasons
- Paginated transaction history with filters (type, status, date, amount), detail view =
  receipt (links A11 PDF), CSV export trigger (A11)
- Dashboard balance card data (`payments.wallet.summary`)

**Consumes:** A01 ledger/audit ports, A02 profile basics. **Provides:** `WalletPort`
(balance/hold reads, top-up/withdraw) used by A04/A05/A06/A12 dashboard.

**Tests:** insufficient-funds rejection, concurrent top-ups, hold/release math,
history only shows own transactions, idempotent top-up replay.

**Done:** alice tops up $500 from test bank on web+mobile, sees balance + history entry;
withdrawal lands in simulated bank; dashboard shows real balance.

---

### A04 — P2P Transfers & Money Requests _(Wave 1)_

**Mission:** The core PayPal moment: send money to a person, request money, get paid.

**Owns:** `packages/services/src/transfers/`, `packages/api/src/transfers/`,
`apps/web/src/features/transfers/`, routes `/send`, `/request`, `/request/[token]`,
mobile `features/transfers/` (send/request screens), i18n `transfers`, `seed/transfers.ts`.

**Features:**

- Send by `@username`/email/contact (A02), amount + currency + note, review screen,
  idempotency key per attempt, fee = 0 for P2P same-currency (configurable table for FX fee)
- Payment lifecycle: `pending → completed | failed | held | reversed`, driven by
  `RiskPort` decision (challenge → step-up OTP modal web+mobile; hold → funds held)
- Money requests: create (amount/note/expiry), pay request, decline, cancel; requester +
  payer notifications via existing notification service (A11 templates)
- Escrow-style hold option on send ("release when receiver confirms") — posting via A01
  holds; release/expire logic shared with A07 (A07 owns scheduled release job)

**Consumes:** A01 ledger, A02 `ProfilePort`/contacts, A03 `WalletPort`, `RiskPort` interface.
**Provides:** `payments` records + events consumed by A07 refunds, A09 disputes, A10 lab, A12 metrics.

**Tests:** double-send idempotency, send to self rejected, blocked user rejected,
challenge/hold/block branches with stubbed `RiskPort`, request expiry.

**Done:** alice→bob $50 completes with receipt; money request paid from tokenized link;
a `hold` decision freezes funds observably in A03 wallet.

---

### A05 — Checkout, Payment Links, QR & Purchase Invoices _(Wave 2)_

**Mission:** Let anyone get paid: link/QR checkout a stranger can complete.

**Owns:** `packages/services/src/checkout/`, `packages/api/src/checkout/`,
`apps/web/src/features/checkout/`, routes `/pay/[token]`, `/invoices/[id]` (buyer view),
mobile `features/checkout/` (QR scan → pay sheet), i18n `checkout`, `seed/checkout.ts`.

**Features:**

- Payment links (amount, currency, note, optional invoice metadata, expiry, one-time vs reusable)
- Checkout sessions: pay from TrustPay wallet (balance check), payer email capture for
  guests→account prompt, full status lifecycle incl. `expired`, double-pay protection
- QR generation (web, via `packages/pdf` QR lib) + mobile camera scan (`expo-camera`)
  resolving to the same checkout session
- Purchase invoice document (PDF via A11 templates) tied to completed checkout
- Fee application point: merchant fee rule from A06 config (bps+flat → `fee_revenue` wallet)

**Consumes:** A03 wallet, A04 payment posting, `RiskPort`, A06 merchant fee config (interface; A06 implements in W2 — contract frozen so A05 codes to interface).
**Provides:** completed `payments(kind=checkout)` for A07 refunds/A09 disputes/A06 payouts/A10 lab.

**Tests:** expired link rejected, session paid twice impossible, guest→signup path,
QR token tampering rejected, fee math to the minor unit.

**Done:** bob scans merchant QR on mobile, pays, gets receipt + emailed invoice; replaying the QR fails.

---

### A06 — Merchant, Products, Fees & Payouts _(Wave 2)_

**Mission:** The seller side: sell things, collect, get paid out, minus fees.

**Owns:** `packages/services/src/merchant/`, `packages/api/src/merchant/`,
`apps/web/src/features/merchant/`, routes `/merchant`, `/merchant/products`,
mobile `features/merchant/` (read-only sales + payout), i18n `merchant`, `seed/merchant.ts`.

**Features:**

- Merchant onboarding (extends a user profile or standalone business account flag; business name, logo via storage)
- Products CRUD (name, price, currency, image, stock flag), each product gets A05 payment link + QR
- Invoices issued to buyers (numbered, due date, line items) linked to checkout sessions
- Fee schedule config (standard 2.9% + $0.30 simulated default; category overrides) →
  `fee_revenue` ledger entries; merchant net = gross − fee
- Payouts: "payout now" to merchant wallet or simulated bank (A03 instruments),
  payout history, minimum threshold + schedule

**Consumes:** A05 links/sessions, A03 wallet/bank, A01 ledger. **Provides:** fee config
port for A05, sales aggregates for A12 metrics, paid orders for A09 disputes.

**Tests:** fee table boundaries, payout cannot exceed net balance, product price edit
doesn't alter past invoices, refund (A07) reduces payout correctly.

**Done:** merchant creates "Nimbus Hoodie", shares link/QR, sale from A05 demo settles
net of fee, payout lands in wallet.

---

### A07 — Refunds, Escrow Release & Recurring Payments _(Wave 2)_

**Mission:** Money coming back and money moving on a schedule.

**Owns:** `packages/services/src/lifecycle/`, `packages/api/src/lifecycle/`,
`apps/web/src/features/lifecycle/`, routes `/recurring`, refund actions inside
transaction/checkout/merchant UIs (own dialogs under `features/lifecycle/components`),
mobile `features/lifecycle/` (refund button + recurring list), i18n `lifecycle`,
`seed/lifecycle.ts`, job definitions in `packages/api/src/workers/jobs/` (own registry file `lifecycle-jobs.ts`, registered by A12).

**Features:**

- Refunds: full/partial, buyer-initiated request on eligible payments (completed, within
  window), merchant approve/reject, auto-refund rules (duplicate charge, expired hold);
  refund cannot exceed captured amount; fee portion handling (fee returned pro-rata)
- Escrow: scheduled/auto release of A04 holds (confirm receipt, timeout release), dispute
  freezes release (coordinates A09 via status flag)
- Recurring/scheduled payments: create (amount, cadence via existing jobs capability,
  next-run, cancel/pause), run history; insufficient balance at run → failed run + notification

**Consumes:** A04/A05 `payments`, A01 ledger/holds, jobs service. **Provides:** refund
events for A09 dispute evidence, recurring debits as payments for A08 rules/A12 metrics.

**Tests:** partial refunds sum ≤ captured, refund after dispute-open blocked,
recurring job idempotency (no double debit on worker retry), escrow timeout release.

**Done:** partial refund on the A05 sale; recurring $12/mo subscription debits twice via
job worker; escrow hold auto-releases.

---

### A08 — Risk Engine, Fraud Queue & Step-Up Auth _(Wave 1 core, Wave 2 completes)_

**Mission:** Decide, before money moves, whether a transaction is allowed, challenged,
held, or blocked — and give admins the queue to review the interesting ones.

**Owns:** `packages/services/src/risk/`, `packages/api/src/risk/`,
`apps/web/src/features/risk-admin/`, routes `/admin/fraud`, `/admin/risk-rules`,
mobile `features/risk/` (step-up OTP challenge screen only), i18n `risk`, `seed/risk.ts`.
**Replaces** A01's allow-all `RiskPort` stub adapter (single file swap, announced in STATUS).

**Features:**

- Rule types (config jsonb, enabled flag, priority): `velocity` (count+window),
  `amount_threshold`, `new_recipient` (first payment to a contact), `blacklist`
  (user/email/device), `structuring` (many just-under-threshold), `device_mismatch`
  (new device/IP geo vs history), `refund_velocity`, `login_anomaly` (failed-login bursts → lock)
- Evaluation: score aggregation + precedence (block > hold > challenge > allow),
  per-rule hit recorded in `risk_events` with payload snapshot; thresholds editable by admin
- Enforcement integration: challenge → step-up OTP (Better Auth OTP/2FA flow, resumable
  payment intent), hold → `wallet_holds` + payment `held`, block → typed failure
- Admin fraud queue: held/challenged payments, approve (release) / reject (reverse) with
  reason → audit log; account lock/unlock; blacklist management
- Seeded default rules matching ATTACKS.md so A10 scenarios are deterministic

**Consumes:** A01 ports (`RiskPort` implementer), A02 kyc/device signals, A04/A05/A07 events.
**Provides:** real `RiskPort.evaluate` to all money movers; `risk_events` feed to A10 lab + A12 metrics.

**Tests:** every rule fires at its boundary and not below, precedence order, challenge
resume completes original payment exactly once, queue approve/reject audit rows, rule
toggle takes effect immediately.

**Done:** structuring pattern ($990 × 5) is held; admin releases it from queue; toggling
the rule off lets the same pattern through (lab relies on this).

---

### A09 — Disputes & Buyer Protection _(Wave 2)_

**Mission:** When something goes wrong: claim, evidence, decision, money back.

**Owns:** `packages/services/src/disputes/`, `packages/api/src/disputes/`,
`apps/web/src/features/disputes/`, routes `/disputes`, `/disputes/[id]`, `/admin/disputes`,
mobile `features/disputes/` (open claim, evidence upload, timeline), i18n `disputes`,
`seed/disputes.ts`.

**Features:**

- Open dispute on a completed payment: reasons `item_not_received`, `not_as_described`,
  `unauthorized`, `duplicate_charge`; eligibility window + duplicate-dispute guard
- Evidence: text + file uploads (existing storage), both parties add evidence until
  `under_review`; escrowed funds frozen while open (A04/A07 flag)
- Admin resolution: refund buyer / release to seller / partial split, with reason +
  audit; buyer protection guarantee copy on eligible checkout payments
- Timeline UI (events from `dispute_events`), notifications at each transition (A11)

**Consumes:** A04/A05 payments, A06 orders, storage, A01 audit. **Provides:** dispute
outcomes feeding A07 refund posting, seller risk signals to A08 (`chargeback-abuse` seed rule).

**Tests:** state machine (open→review→resolved, withdraw path), evidence only by parties,
resolution posts correct ledger entries, reopening resolved dispute rejected.

**Done:** bob disputes the hoodie as "not received", uploads photo, admin refunds bob;
merchant sees reason; timeline complete on web+mobile.

---

### A10 — Attack Lab _(Wave 2)_

**Mission:** The showcase: pick an attack, run it against the real stack, watch the
risk engine stop (or miss) it — with defenses toggleable to feel the difference.

**Owns:** `packages/services/src/lab/`, `packages/api/src/lab/`,
`apps/web/src/features/attack-lab/`, route `/admin/lab`, i18n `lab`, `seed/lab.ts`.
(Web-only; mobile shows last-run result read-only — optional stretch.)

**Scenario catalog (from `docs/trustpay/ATTACKS.md`, frozen by A01):**

| Scenario              | Attack                               | Expected defense                             |
| --------------------- | ------------------------------------ | -------------------------------------------- |
| `card-testing`        | 15 small top-ups in 2 min            | velocity, amount pattern                     |
| `account-takeover`    | New device + $2,000 to new recipient | device_mismatch, new_recipient, OTP, lockout |
| `phishing-payout`     | Pay blacklisted recipient            | blacklist                                    |
| `structuring`         | 8 × $990 transfers                   | structuring                                  |
| `velocity-fraud`      | 10 rapid P2P sends                   | velocity                                     |
| `refund-abuse`        | 5 refunds / 1 h on one product       | refund_velocity                              |
| `chargeback-abuse`    | Dispute after confirmed delivery     | dispute evidence → seller wins               |
| `merchant-collusion`  | Circular self-payments               | link detection (velocity + amount)           |
| `credential-stuffing` | 20 failed logins                     | login rate limit + lock                      |

**Features:**

- Scenario runner: executes steps through the **real** A03/A04/A05/A07/A08 services with
  synthetic actor/device/IP metadata against dedicated lab users only; captures per-step
  outcome + `risk_events`; persists `lab_runs`/`lab_run_events`
- Sandbox controls: reset lab wallets to known state, per-defense toggles (write
  `lab_defense_settings` → flips A08 rule `enabled`), drained-money counter
- UI: scenario cards with expected defense, run/reset/toggle controls, animated step
  timeline (ALLOWED / CHALLENGED / HELD / BLOCKED badges), risk-event feed, verdict
  panel ("Stopped by `velocity_check`" vs "Attack succeeded"), defense-off vs
  defense-on comparison run

**Consumes:** everything money-moving (via ports), A08 rule toggles. **Provides:**
demo narrative for A12 E2E; deterministic seeds for QA.

**Tests:** each scenario's expected outcome with defenses on; at least velocity +
structuring succeed with their defense off; lab never touches non-lab users (asserted).

**Done:** the full demo script (§7 steps 3–4) passes end to end in the browser.

---

### A11 — Developer Platform, Webhooks, Notifications, Email & Statements _(Wave 1 skeleton → Wave 2 hooks)_

**Mission:** The platform around the money: programmable access + every receipt/alert.

**Owns:** `packages/services/src/developer/`, `packages/api/src/developer/`,
`packages/pdf/src/templates/{receipt,statement}.tsx` (new files only),
`packages/email` template content for payment/security emails (new templates only),
`apps/web/src/features/developer/`, routes `/settings/developer` (API keys + webhooks),
`/settings/statements`, mobile push registration glue in `features/notifications/`
(existing feature — additive only), i18n `developer`, `seed/developer.ts`.

**Features:**

- API keys: create (shown once, hashed at rest), scopes (read/payments), revoke, rotate;
  sandbox keys prefixed `tp_test_`; key auth middleware for a REST-ish subset? **No** —
  keys authenticate oRPC `payments.dev.*` calls from server-side tests/webhooks only (documented)
- Webhooks: endpoint CRUD, events (`payment.completed`, `payment.held`, `refund.created`,
  `dispute.opened`, …), HMAC-SHA256 signature header, delivery log + retries via jobs,
  replay from admin UI
- Event fan-out: subscribe to domain events (outbox-style table read or service hooks —
  implement as a `developer` listener registered in Wave 1 against A01 `AuditPort` events;
  A04/A05/A06 emit via port, no cross-imports)
- Notifications: payment received/sent, request paid, hold/challenge, dispute updates,
  payout, refund — in-app (existing service) + email templates + mobile push payloads
- Statements & receipts: PDF receipt per payment (extend `packages/pdf` invoice template
  pattern), monthly PDF statement per wallet, CSV export endpoint (A03 UI links here)

**Consumes:** A01 events/audit, existing notification/email/pdf/storage services,
payment events from A04–A09 via ports. **Provides:** webhook delivery log for A10
evidence, statements for A12 demo.

**Tests:** webhook signature verification + tamper rejection, delivery retry/backoff,
key shown-once + hash-at-rest, statement totals reconcile with ledger, email template render smoke.

**Done:** test webhook receiver gets signed `payment.completed`; alice downloads
receipt + statement PDFs; every money event above produces in-app + email notification.

---

### A12 — Rebrand, App Shells, Admin Analytics & Integration _(Wave 0 shell → Wave 3 integrator)_

**Mission:** Make it one product, then make it provably work. Owns integration.

**Owns:**

- Wave 0: rebrand — `packages/ui` tokens, `apps/web/src/components/{brand-wordmark,header*,shell/*,marketing/*}.tsx` + `app/{layout,manifest,opengraph-image}.tsx`, mobile brand (`app.json`, `src/components/brand-wordmark.tsx`), `README.md` TrustPay section, footer disclaimer; i18n fragment system (`scripts/merge-messages.ts` + request config merge) and shared catalogs; web nav (`workspace-navigation.tsx`) + mobile tab layout (`app/_layout.tsx`)
- Wave 1: mobile shell completion (biometric unlock gate, push token registration via existing notifications feature, deep links `trustpay://pay/<token>`), admin shell page `/admin` (links to A08/A09/A10 queues)
- Wave 2–3: `/admin/metrics` (volume, fees collected, fraud caught/blocked, dispute outcomes — read models over ledger/risk tables), audit-log viewer `/admin/audit`, `STATUS.md` stewardship, integration branch merges, Playwright E2E suite (`apps/web/tests/e2e/`), demo seed reset script, final gates + release checklist

**Consumes:** all slices' routes/events. **Provides:** navigation/shell every agent plugs
into, merged i18n catalogs, verified `main`.

**Tests:** E2E for the §7 demo script (headless), RTL/i18n snapshot checks (EN/FR/AR
layout smoke), biometric gate unit test, metrics reconciliation vs ledger.

**Done:** §7 demo passes on a fresh seed; `typecheck/lint:all/format:check/test/build/
ghostinit check` all green on `main`; README + `docs/trustpay/` describe how to run the demo.

---

## 5. Data model summary (frozen by A01 in Wave 0)

Conventions: uuid PKs, `bigint` minor amounts + `currency text(3)`, money columns named
`*Minor`; every payment-like table has `status` enum-text + `idempotency_key` where
applicable; FKs to `users.id` (text, Better Auth) cascade where owned.

| Agent | Tables                                                                           | Key columns besides id/created_at                                                                                                        |
| ----- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| A01   | `wallets`, `wallet_holds`, `ledger_transactions`, `ledger_entries`, `audit_logs` | wallet(user,currency,available_minor,pending_minor,status); entry(tx,wallet,signed_minor); audit(actor,entity,action,before/after jsonb) |
| A02   | `user_profiles`, `kyc_documents`, `contacts`                                     | profile(user_id UK, username UK, kyc_status); contact(owner,contact,status)                                                              |
| A03   | `simulated_bank_accounts`, `wallet_topups`, `wallet_withdrawals`                 | bank(user,label,instrument jsonb); topup(wallet,amount,status,tx_ref)                                                                    |
| A04   | `transfers`, `payment_requests`                                                  | transfer(payer_wallet,payee_wallet,amount,fee,status,idempotency_key UK); request(requester,payer?,amount,token UK,expires_at,status)    |
| A05   | `payment_links`, `checkout_sessions`                                             | link(token UK,merchant?,amount,status,expires); session(link,payer_user?,amount,fee,status)                                              |
| A06   | `merchants`, `products`, `invoices`                                              | merchant(user UK,fee_bps,fee_flat_minor); invoice(number UK,buyer,seller,total,status)                                                   |
| A07   | `refunds`, `recurring_payments`                                                  | refund(payment,amount,status,reason); recurring(wallet,payee,amount,cadence,next_run_at,status)                                          |
| A08   | `risk_rules`, `risk_events`                                                      | rule(type,enabled,priority,config jsonb); event(payment?,rule,decision,score,payload jsonb)                                              |
| A09   | `disputes`, `dispute_events`                                                     | dispute(payment,opened_by,reason,status); event(dispute,actor,kind,payload)                                                              |
| A10   | `lab_runs`, `lab_run_events`, `lab_defense_settings`                             | run(scenario,defenses jsonb,verdict); event(run,step,outcome,detail)                                                                     |
| A11   | `api_keys`, `webhook_endpoints`, `webhook_deliveries`                            | key(user,prefix,hash,scopes,revoked_at); delivery(endpoint,event,attempts,response)                                                      |

System wallets (seeded per currency): `clearing` (simulated bank side), `fee_revenue`,
`escrow`, `lab_funding`. Invariant (reconciliation job + test): for every currency,
Σ wallet balances + Σ holds adjustment = Σ clearing + fees − escrow outstanding.

---

## 6. Route & namespace map

**Web routes** (`apps/web/src/app/`, thin; features in `apps/web/src/features/<slice>/`):

| Route                                                                         | Agent               | Route                             | Agent |
| ----------------------------------------------------------------------------- | ------------------- | --------------------------------- | ----- |
| `/` marketing (rebrand)                                                       | A12                 | `/pay/[token]`, `/invoices/[id]`  | A05   |
| `/dashboard` (balance + activity)                                             | A12 shell, A03 data | `/merchant`, `/merchant/products` | A06   |
| `/wallet`, `/transactions[/[id]]`                                             | A03                 | `/recurring`                      | A07   |
| `/send`, `/request`, `/request/[token]`                                       | A04                 | `/disputes[/[id]]`                | A09   |
| `/profile`, `/settings` (incl. `/settings/developer`, `/settings/statements`) | A02 / A11           | `/admin`, `/admin/users` (exists) | A12   |
| `/admin/fraud`, `/admin/risk-rules`                                           | A08                 | `/admin/disputes`                 | A09   |
| `/admin/lab`                                                                  | A10                 | `/admin/metrics`, `/admin/audit`  | A12   |

**Mobile screens** (`apps/mobile/app/` + `src/features/<slice>/`): wallet home +
transactions (A03), send/request (A04), QR scan + pay sheet (A05), sales/payout read-only
(A06), refund action + recurring (A07), disputes (A09), step-up OTP (A08), notifications/
push/biometric/deep-links (A12), profile/settings (A02). Admin/lab: web-only.

**API namespaces:** `payments.wallet` (A03) · `payments.profiles`, `payments.contacts`
(A02) · `payments.transfers`, `payments.requests` (A04) · `payments.checkout`,
`payments.links` (A05) · `payments.merchant` (A06) · `payments.refunds`,
`payments.recurring` (A07) · `payments.risk` (A08) · `payments.disputes` (A09) ·
`payments.dev`, `payments.statements` (A11) · `payments.admin` (A12 + A08/A09 queues) ·
`lab` (A10).

---

## 7. Integration protocol & acceptance demo

**Flow:** agent branch → PR against `integration` (A12 reviews + runs gates) → wave
checkpoint demo on fresh seed → promote `integration` → `main`. Contract/schema change
requests go in STATUS.md and are implemented by A01 (schema/contracts) — never edited
ad hoc by feature agents. Daily: pull `integration`, update your slice's STATUS entry,
keep gates green on your branch.

**Acceptance demo (A12 automates as E2E; all agents attend Wave 3 checkpoint):**

1. Alice (`alice@trustpay.test`) tops up $500 from a test bank → balance + history correct (A03).
2. Alice sends $50 to `@bob`, then requests $20 and Bob pays it → receipts + notifications (A04/A11).
3. Merchant creates product + payment link; Bob pays via QR scan on mobile → checkout completes, invoice emailed (A05/A06).
4. Merchant refunds half; webhook `refund.created` delivered with valid HMAC (A07/A11).
5. Attack lab: run `structuring` with defenses on → HOLD; disable rule → succeeds; re-enable → HOLD again; verdict explains why (A10/A08).
6. Run `card-testing`, `account-takeover`, `refund-abuse`, `velocity-fraud` → each stopped by its expected defense (A10).
7. Held payment appears in `/admin/fraud`; approve → funds move, audit row written; reject path releases hold with reason (A08).
8. Bob opens dispute with photo evidence; admin refunds; timeline complete (A09).
9. Monthly statement + receipt PDFs download and reconcile with ledger; recurring payment fires from job worker (A11/A07).
10. Switch EN/FR/AR (incl. RTL), dark mode, mobile biometric unlock (A12).
11. Full gate suite green on `main` (§2.10).

## 8. Risks & mitigations

| Risk                               | Mitigation                                                                                          |
| ---------------------------------- | --------------------------------------------------------------------------------------------------- |
| 12 agents diverge on shared shapes | Wave 0 contract freeze; additive-only changes via A01; typed client everywhere                      |
| Schema/migration conflicts         | A01-only schema ownership; single Wave 0 migration; agents never run `db:generate`                  |
| i18n catalog merge conflicts       | Per-slice fragments; A12 merges via script at checkpoints                                           |
| Nav/shell conflicts                | A12 single-writer; agents deliver route manifests, not nav edits                                    |
| Ledger bugs (money from nowhere)   | A01 invariants + reconciliation property test; concurrency + idempotency tests mandatory for movers |
| Agents block on each other's code  | Ports/interfaces frozen in W0; stubs (`RiskPort` allow-all) let slices proceed independently        |
| Lab touches real users             | Dedicated lab users/wallets; test asserts isolation; reset endpoint is admin-only                   |
| Scope creep per slice              | Frozen scenario/feature lists above; additions need STATUS.md proposal + A12 approval               |

## 9. Launch sequence (when approved)

1. **Wave 0:** launch A01 (solo until freeze announced) + A12 (rebrand/shell in parallel).
2. **Wave 1:** launch A02, A03, A04, A08, A11 (+A12 shell completion) from the frozen SHA, each in its own worktree.
3. **Wave 2:** launch A05, A06, A07, A09, A10 from the Wave 1 integration SHA.
4. **Wave 3:** A12 integration + E2E + hardening; all agents fix findings in their slice.
5. Promote to `main`, run acceptance demo (§7), record results in STATUS.md.

_Each agent receives this file plus its §4 brief as its prompt. No agent starts before
its wave dependencies are merged into its base branch._
