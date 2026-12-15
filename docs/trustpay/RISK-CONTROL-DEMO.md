# TrustPay Risk Control Plane — 5-Minute Demo

> **Status:** demo script for the current tree (2026-12-15). It shows what is live, what
> fails closed, and what is planned. It never claims a Tier 2/3 run reaches Eve.
> **Audience:** risk operations, fraud analysts, admins, auditors, engineering.
> **Companion documents:** [`RISK-CONTROL-RUNBOOK.md`](./RISK-CONTROL-RUNBOOK.md),
> [`RISK-TIERS-0-3-CONTROL-PLANE.md`](./RISK-TIERS-0-3-CONTROL-PLANE.md),
> [`STATUS.md`](./STATUS.md), [`privacy/RBAC-MATRIX.md`](./privacy/RBAC-MATRIX.md).

## Overview

The demo walks Mission Control at `/risk` in six beats:

1. **Overview** — what the control plane knows right now.
2. **Controls** — toggle a kill switch and watch the audited event arrive on the live feed.
3. **Agents** — a seeded Tier 2 run; the Tier 3 form is admin-only.
4. **Approvals** — approve a seeded `request_human`, then explain how execution works.
5. **RBAC** — the same screen as an analyst (optional; no analyst is seeded by default).
6. **Closing** — live vs. stub vs. planned.

Total: about five minutes. Two browser windows help: an admin window and an analyst
incognito window.

## Terminology (EN / FR / AR)

The docs stay in English; the product is localized. Keep names consistent:

| Term                                         | EN                 | FR                                         | AR                            | Rule                                                             |
| -------------------------------------------- | ------------------ | ------------------------------------------ | ----------------------------- | ---------------------------------------------------------------- |
| Mission Control                              | Mission Control    | Centre de contrôle                         | مركز التحكم                   | The staff screen at `/risk`. Translate only when quoting the UI. |
| Risk control plane                           | risk control plane | plan de contrôle des risques               | مستوى التحكم بالمخاطر         | The platform, not the screen.                                    |
| Tier 2 / Tier 3                              | Tier 2 / Tier 3    | Tier 2 / Tier 3                            | Tier 2 / Tier 3               | Product tier names: do not translate.                            |
| `request_human`, `assign_case`, `close_case` | same               | same                                       | same                          | Wire action types: never translate.                              |
| Shipped / Fail-closed stub / Planned         | same               | livré / substitué qui échoue fermé / prévu | مُسلَّم / بديل يفشل مغلقًا / مخطط | State markers from the runbook.                                  |

## Setup

Prerequisites: Bun 1.4.5, a PostgreSQL database configured in `.env.local`, and installed
dependencies. Run from the repository root (`C:\MyWork\trustpay`) in PowerShell.

```powershell
# 1) Dependencies (only if node_modules is missing or stale)
bun run install:verified

# 2) Schema: applies migration 0009_fearless_molecule_man.sql (risk control plane)
bun run db:migrate

# 3) Base seed + Mission Control demo fixture
$env:SEED_RISK_DEMO = "true"
bun run seed:trustpay
Remove-Item Env:SEED_RISK_DEMO

# 4) Web app (terminal 1) and jobs (terminal 2)
bun run dev:web
bun run jobs:start
```

`bun run dev:web` supervises the web app on **http://localhost:3000** by default (check the
terminal if `PORT` is set) and the harness on 4274. Use `bun run dev` instead if you also
want the mobile Expo app. The harness is not used by this demo, because dispatch is stubbed.
`bun run jobs:start` is required for the execution beat: the action executor runs as the
`trustpay_risk_action_execute` job every minute.

The demo seed (`SEED_RISK_DEMO=true`) is idempotent and inserts:

- one **running Tier 2 run** (fixture, `model: "demo"`, no harness session),
- one **proposed `request_human` action** (expires in 24 h),
- one **executed `request_human` action** with two approvals in its receipt.

It only inserts the run when the fraud seed created an analyst-queue row, and the executed
action needs an admin plus a second seeded user. Re-running the seed without
`SEED_RISK_DEMO` does not delete the fixture.

### Accounts

| Account                                                                 | Password       | Role              | Use                                               |
| ----------------------------------------------------------------------- | -------------- | ----------------- | ------------------------------------------------- |
| `admin@trustpay.test`                                                   | `TrustPay123!` | `admin`           | Main demo: controls, Tier 3, approvals            |
| `alice@trustpay.test`                                                   | `TrustPay123!` | `user` (customer) | Analyst beat **only after** the role change below |
| `bob@trustpay.test`, `merchant@trustpay.test`, `attacker@trustpay.test` | `TrustPay123!` | `user`            | Not needed                                        |

### Optional: make alice an analyst

No analyst is seeded by default. The admin Users UI only toggles `user`/`admin`, so promote
alice with one SQL statement, then sign out and back in (or use a fresh incognito window):

```powershell
# Option A: psql (if installed); paste the DATABASE_URL value from .env.local
psql "<DATABASE_URL from .env.local>" -c "UPDATE users SET role = 'analyst' WHERE email = 'alice@trustpay.test';"
```

```powershell
# Option B: bun, from the repo root
Set-Location packages/database
bun --env-file=../../.env.local -e "import { db, pool } from './src/index'; import { users } from './src/schema/index'; import { eq } from 'drizzle-orm'; await db.update(users).set({ role: 'analyst' }).where(eq(users.email, 'alice@trustpay.test')); await pool.end();"
Set-Location ../..
```

Caveats: re-running `bun run seed:trustpay` resets alice to `user`; the session must be
recreated after the change. If you skip this step, say so: "No analyst is seeded, so I am
showing `/risk` as admin; the matrix grants analysts `agent:read` but I cannot act as one
without changing a role."

## The script

### Beat 1 — Overview (0:00–0:30)

Open **http://localhost:3000/risk** as `admin@trustpay.test`. You land on the **Overview**
tab.

What to show: the Mission Control header, the metric tiles (running, waiting approval,
failed; pending approvals; high-risk approvals; spent today), the next-actions panel and
the health strip.

What to say:

> "This is Mission Control, the staff control plane at `/risk`. It is not on the payment
> path: no agent sits in authorization. It shows what exists now, and the status chips are
> honest about what is live."

### Beat 2 — Controls toggle + live event (0:30–1:30)

Open **Controls**. Point at the version, "Updated by", daily budget and the five switches.
Turn on **Agents enabled**, **Tier 2 enabled** and **Actions enabled** (leave Tier 3 off
unless you plan the admin sweep). Enter the reason
`DEMO: enable agents and actions for walkthrough` and press **Save controls**.

Then open **Live feed**. The `control.state.updated` event appears with the new version.
Point at the sequence number and the "Live" status.

What to say:

> "Every control change is versioned, needs a reason, and emits an event. The feed is the
> same append-only ledger the Audit tab reads. Controls are admin-only: an analyst can read
> this screen, but the save is rejected."

If the feed shows **Polling** instead of **Live**, that is the documented SSE fallback, not
a failure.

### Beat 3 — Agents (1:30–2:30)

Open **Agents**. The seeded Tier 2 run is listed as **Running** with model/usage/budget
chips. Select it: the drawer shows the run ledger. It has no steps because it is a fixture,
not a completed Eve turn.

Scroll to **Start a Tier 3 sweep**. As an analyst it is visible but refused: fill the window
and submit, and the server returns `FORBIDDEN` (the service needs `agent:run` plus an admin
role). If you have the admin window, enable Tier 3 and submit there: a run id appears, then
the dispatch job records `DISPATCH_FAILED: Risk agent dispatch is not available in this
deployment` on the run.

What to say:

> "The Tier 3 form is admin-only: the button exists for analysts, the service refuses them.
> Even as admin, this build records the run and then fails closed at the dispatcher. No Eve
> session is created. That is the stub, not a misconfiguration."

### Beat 4 — Approvals with the demo seed (2:30–4:00)

Stay as admin and open **Approvals**. Filter **Proposed**. Open the seeded
**Request human review** action: low risk, reversible, 24 h expiry, target, payload and
payload hash.

Press **Approve**, enter a reason of 3–500 characters
(`DEMO: confirming the seeded request_human proposal`), and submit. Then explain execution
while refreshing after about a minute:

1. Approval is hash-bound: a changed payload invalidates it.
2. The `trustpay_risk_action_execute` job runs every minute, sees `actions_enabled`, claims
   the action once, and calls the allowlisted handler.
3. `request_human` is one of the three real handlers (`request_human`, `assign_case`,
   `close_case`); it writes an executed event and a receipt. Any other action type is
   refused.
4. `close_case` is the one to fear: a closed case cannot be reopened by the control plane.

Finish on the pre-executed seeded action (filter **Executed** or **All**): open it and show
the receipt and the two approvals. The UI masks or hashes identifiers by role, so the
literal `executed_by = system:action-executor` is read from the database row, not the
screen. That is what "executed" looks like.

What to say:

> "Approval is a human, hash-bound, expiring decision. Execution is a separate, one-time
> claim by the executor. This action is reversible; a close_case would not be."

If jobs are not running, the action stays **Approved**. Say exactly that: "Approved, not
executed: execution is a job, and `bun run jobs:start` is not running."

### Beat 5 — RBAC as an analyst (4:00–4:30)

In the analyst incognito window (alice after the role change), open `/risk`.

- It loads: `/risk` is guarded by session + `agent:read`, and analysts hold `agent:read`.
- Controls: change a switch, save → `FORBIDDEN`.
- Agents: submit the Tier 3 form → `FORBIDDEN`.
- Approvals: while a proposed action exists, low/medium actions can be decided and
  high/critical cannot (after Beat 4 the seeded one may already be executed).
- Open `/admin/fraud` → redirected to `/` (the admin layout is admin-only).

What to say:

> "Analysts reach Mission Control and can decide low/medium approvals; queue claim and
> decide now honor `queue:decide`. They cannot assign or override, edit controls, cancel a
> run or start Tier 3. There is still no analyst case-decision screen: `/admin/fraud` is
> admin-only."

If alice was not promoted, show `/risk` as admin and state the limitation instead of
pretending.

### Beat 6 — Closing slide: live vs. stub vs. planned (4:30–5:00)

| State                | What                                                                                                                                                                                                                                                                            |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Live**             | `/risk` Mission Control, SSE live feed, versioned kill switches, approval inbox, Postgres run/action/event ledger, executor for `request_human` / `assign_case` / `close_case`, harness risk channel/tools/skills, budget-reset job, migration `0009_fearless_molecule_man.sql` |
| **Fail-closed stub** | Harness dispatcher: a Tier 2/3 run is recorded but never reaches Eve. Action types outside the three handlers are refused.                                                                                                                                                      |
| **Planned**          | `risk:control` CLI, Tier 3 schedules, control-plane retention, analyst case-decision screen, budget accrual / concurrency caps / lease reclaim, remaining approval-race hardening                                                                                               |

Closing line:

> "The control plane is real; the agent is not wired yet. The system fails closed, and the
> docs say so."

## What can fail, and the exact caveat

| Symptom                                          | Cause                                                                          | Exact caveat                                                                                      |
| ------------------------------------------------ | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Seed exits with an env error                     | No `.env.local` or `@repo/config/server` validation                            | Fix the environment first; nothing else will run.                                                 |
| Seed exits with a DB error                       | PostgreSQL not listening or not migrated                                       | Run `bun run db:migrate` against the configured database.                                         |
| Approvals tab is empty                           | Demo seed not run, or the 24 h approval TTL passed                             | Re-run with `$env:SEED_RISK_DEMO = "true"`; the fixture is idempotent.                            |
| No Tier 2 demo run                               | No analyst-queue row, or no admin user                                         | Run the full `bun run seed:trustpay`; the demo never invents a subject.                           |
| Approve returns an error                         | Reason missing/too short, action expired, wrong role, or the run was cancelled | Read the typed error: `RISK_APPROVAL_EXPIRED`, `RISK_APPROVAL_FOUR_EYES`, `RISK_AGENT_FORBIDDEN`. |
| Approval stays Approved                          | `actions_enabled` is off, or jobs are not running                              | "Approved, not executed: execution is a job, not the click."                                      |
| Tier 3 as admin fails with `RISK_AGENT_DISABLED` | Agents/Tier 3 switch off                                                       | Enable them in Controls first.                                                                    |
| Tier 3 run is created but nothing runs           | Dispatcher stub                                                                | "Risk agent dispatch is not available in this deployment" — expected in this tree.                |
| Live feed shows Polling                          | No `EventSource` or the stream failed                                          | The feed falls back to polling; it is documented, not a bug.                                      |
| Analyst cannot open `/risk`                      | Role not updated, or stale session                                             | Sign out and back in; confirm `users.role = 'analyst'`.                                           |
| Wrong port                                       | `PORT` set in the environment                                                  | Use the URL printed by `bun run dev:web`.                                                         |

## After the demo

Restore the switches with a reason (or leave them in a known state), and demote alice if you
promoted her:

```powershell
# Optional cleanup; the demo fixture rows stay (no hard deletes).
psql "<DATABASE_URL from .env.local>" -c "UPDATE users SET role = 'user' WHERE email = 'alice@trustpay.test';"
```

Related: [runbook](./RISK-CONTROL-RUNBOOK.md) · [plan](./RISK-TIERS-0-3-CONTROL-PLANE.md) ·
[status](./STATUS.md) · [RBAC matrix](./privacy/RBAC-MATRIX.md).
