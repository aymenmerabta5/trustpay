# TrustPay

**TrustPay is a simulated payments platform — no real money.** It models a
PayPal-like experience end to end (wallets, send/request, payment links,
recurring payments, merchant payouts, disputes, fraud/risk review) with
simulated balances only: money is tracked in integer minor units in a
double-entry ledger, and no real banks, cards, KYC providers, or payment
providers are involved. Balances shown in TrustPay are worthless by design —
the simulation is safe to explore and safe to break.

TrustPay is built on the [GhostInit](https://github.com/aymenmerabta5/ghostinit)
modular-monolith base (Bun 1.4.5, Next.js 16 web, Expo mobile,
PostgreSQL + Drizzle, typed oRPC API, Better Auth). Internal identifiers
(`@repo/*` packages, workspace names) are unchanged from the generated base;
only the product brand, routes, and copy are TrustPay's.

## Fraud detection (C1)

QR payment fraud detection is integrated end to end: a CatBoost model scores
each payment in-process (TypeScript runtime, no Python sidecar), two thresholds
turn the score into `approve / review / block`, and flagged payments land in an
analyst queue with `confirmed_fraud / legitimate / escalated` dispositions and
an append-only, hash-chained decision log. Model flags, human-confirmed fraud
and false alarms are reported separately. The analyst queue, case evidence and
metrics are available in the web admin console (`/admin/fraud`) and the mobile
admin console. Agent messages are normalized before they reach the Harness
model: card numbers, IBANs, CVVs, passwords and credentials are replaced with
`[REDACTED_*]` placeholders on the server-side facade, so both the web and
mobile agent clients are covered. See
[`docs/trustpay/FRAUD-DETECTION.md`](docs/trustpay/FRAUD-DETECTION.md) and the
benchmark in [`docs/trustpay/fraud-evaluation.json`](docs/trustpay/fraud-evaluation.json).

## Run TrustPay locally

From the repository root:

```bash
bun run install:verified   # committed clone; fresh --no-install output uses install:bootstrap
bun run db:generate        # after schema changes
bun run db:migrate         # or: bun run db:push for a quick local database
bun run dev                # web (and mobile tooling) dev servers
bun run dev:web            # web + agent harness only (Node/Turbopack dev server)
```

Quality gates: `bun run typecheck`, `bun run lint:all`,
`bun run format:check`, `bun run test`, `bun run build`, and
`ghostinit check --json`. See `AGENTS.md` for the binding architecture,
i18n (EN/FR/AR), and frontend-boundary rules.

Dependency installs reject package versions published less than 604800 seconds ago. The generated `bunfig.toml` has no minimum-release-age exclusions.

For a committed clone, run `bun run install:verified`. For fresh output created
with `--no-install`, run `bun run install:bootstrap` once to resolve without
lifecycle scripts, attest the public-registry lock, and then install frozen.

## Dependency security

`bun run install:verified` and `bun run install:bootstrap` automatically apply compatible security fixes that satisfy the release-age and integrity policy, then verify the installed graph. `ghostinit upgrade` also repairs dependencies unless `--no-install` is explicit.

Use `bun run security:audit` for a read-only report, `bun run security:fix --dry-run` to preview, and `bun run security:fix` to repair and run the installed audit plus `typecheck`, `lint:all`, and `test`. Add `--json` for machine output. These scripts do not require GhostInit as a dependency; the CLI provides `ghostinit security audit|fix` too.

Fixes retain the seven-day delay and only reviewed exact exceptions. High/critical or unknown unresolved findings block repair; unreviewed low/moderate findings remain visible and explicit audit/fix exits nonzero. Keep the verified security floors in `ghostinit.config.json.dependencySecurity` so later reconciliation preserves repaired versions.

After a failed install, source changes may already be applied. Inspect `.ghostinit/security-installation.json` and retry the fix after resolving the reported cause; installed dependencies are not rolled back. A `CLEANUP_UNVERIFIED` journal blocks mutation until process cleanup is independently verified and the journal is explicitly reconciled.
If `init` fails after attempting installation in an initially empty directory, it preserves the incomplete project and its recovery record. A dependency fix alone does not finish creation state or local secrets; resolve the cause, repeat the original `init` selections with `--force`, and follow any bootstrap instruction.

- Browser Harness traffic must use `/api/agent/harness/v1/*`; raw `/eve/v1/*` routes accept only the generated server-side proxy credential, and every durable session operation is owner/tenant checked.
