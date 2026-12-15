# TrustPay Risk Control Plane — Operator Runbook

> **Status:** living document for the phased control plane. This runbook is honest about
> what has shipped and what has not: read the state markers before following any step.
> **Date:** 2026-12-15
> **Audience:** risk on-call operators, fraud analysts, admins, auditors, platform on-call.
> **Companion documents:** [`RISK-TIERS-0-3-CONTROL-PLANE.md`](./RISK-TIERS-0-3-CONTROL-PLANE.md),
> [`STATUS.md`](./STATUS.md), [`RISK-CONTROL-DEMO.md`](./RISK-CONTROL-DEMO.md),
> [`privacy/RBAC-MATRIX.md`](./privacy/RBAC-MATRIX.md),
> [`privacy/RETENTION.md`](./privacy/RETENTION.md),
> [`privacy/CUSTOMER-RECOURSE.md`](./privacy/CUSTOMER-RECOURSE.md),
> [`../HARNESS_SELF_HOSTING.md`](../HARNESS_SELF_HOSTING.md).

## State markers

| Marker      | Meaning                                                                                                                                             |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| **SHIPPED** | Exists in this repository now. You may rely on it.                                                                                                  |
| **STUB**    | Wired but deliberately fails closed. The path exists, yet the capability behind it is not available; expect a typed error, never a pretend success. |
| **PLANNED** | Specified in the control-plane plan but **not implemented yet**. Do not type it and expect it to work.                                              |

A command, button or table marked PLANNED is documentation of the intended fallback, not
an available control. A STUB accepts the request and refuses it honestly. Check the current
phase in [`STATUS.md`](./STATUS.md) before relying on anything.

---

## 1. Purpose and scope

### 1.1 What this runbook covers

The risk control plane governs:

- **agent runs** — Tier 2 case investigations and Tier 3 population sweeps (propose only;
  dispatch is stubbed in this deployment);
- **action proposals** — the human approval, execution, revocation and compensation lifecycle;
- **control state** — master/tier/action kill switches, budgets, concurrency caps;
- **the control event feed** and audit trail.

### 1.2 What the control plane can do

- Show and audit what a run recorded, what it cost, and what it proposed.
- Require a human, hash-bound, expiring approval before any proposed action executes.
- Stop future agent work and future action execution with kill switches.
- Revoke or compensate an executed action where the owning service can actually undo it.
- Enforce the budget ceiling and idempotency so a misbehaving agent has a small blast
  radius (concurrency caps are stored but not enforced yet).

### 1.3 What it cannot do

The hard invariants (plan §0):

- An agent can never move money, change roles, delete data, approve itself, or execute an
  action outside an approved, hash-bound, unexpired action record.
- No arbitrary HTTP, SQL, shell or file access from the agent.
- No hard delete of financial or audit records. "Remove" means revoke, archive, close or
  soft-delete.
- No customer self-service revocation in v1. That is a separate roadmap; staff handle
  customer recourse through the existing channels
  ([`privacy/CUSTOMER-RECOURSE.md`](./privacy/CUSTOMER-RECOURSE.md)).

### 1.4 Deployment state at a glance

| Component                                                                 | State                  | Real location                                                                                                                                                                                                |
| ------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Control service (state machines, approval matrix, budgets, next actions)  | **SHIPPED**            | `packages/services/src/risk/agents/service.ts`, `policy.ts`, `state.ts`                                                                                                                                      |
| Durable records and ports (`RiskControlStore`, dispatcher, executor)      | **SHIPPED**            | `packages/services/src/risk/agents/contracts.ts`, `ports.ts`                                                                                                                                                 |
| Control-plane tables (`risk_agent_*`, `risk_control_*`)                   | **SHIPPED**            | `packages/database/src/schema/risk-agents.ts`; migration `packages/database/drizzle/0009_fearless_molecule_man.sql`                                                                                          |
| Postgres store                                                            | **SHIPPED**            | `packages/api/src/adapters/risk-agents/postgres-store.ts`                                                                                                                                                    |
| oRPC contract, schemas and procedures for `payments.risk.control.*`       | **SHIPPED**            | `packages/api/src/risk/control/contract.ts`, `schemas.ts`, `actions.ts`, `procedures.ts`                                                                                                                     |
| Action executor                                                           | **SHIPPED (partial)**  | `packages/api/src/adapters/risk-agents/action-executor.ts`: real handlers for `request_human`, `assign_case`, `close_case`; every other action type is refused. Executes only while `actions_enabled = true` |
| Harness dispatcher                                                        | **STUB (fail-closed)** | `packages/api/src/composition/risk-agents.ts` (`unavailableDispatcher`) throws `RISK_AGENT_DISABLED`; no Tier 2/3 run reaches Eve                                                                            |
| Mission Control UI (`/risk`)                                              | **SHIPPED**            | `apps/web/src/app/risk/page.tsx`, `apps/web/src/features/risk-control/`; tabs Overview, Live feed, Approvals, Agents, Controls, Audit                                                                        |
| SSE live feed (`GET /api/risk/stream`)                                    | **SHIPPED**            | `apps/web/src/app/api/risk/stream/route.ts`                                                                                                                                                                  |
| Risk jobs (dispatch, execute approved actions, daily budget reset)        | **SHIPPED as jobs**    | `packages/api/src/workers/jobs/registry.ts`; schedules seeded by `packages/database/src/seed/risk-control.ts`; the dispatch job calls the stub above                                                         |
| Harness risk channel (`POST /risk/v1/dispatch`, `POST /risk/v1/cancel`)   | **SHIPPED**            | `apps/harness/agent/channels/risk.ts`                                                                                                                                                                        |
| Harness risk tools and skills (`risk_get_case`, `risk_propose_action`, …) | **SHIPPED**            | `apps/harness/agent/tools/risk_*.ts`, `apps/harness/agent/skills/risk-case-investigation.md`, `risk-portfolio-sweep.md`                                                                                      |
| `risk:control` CLI                                                        | **PLANNED**            | no such script in root `package.json`                                                                                                                                                                        |
| Tier 3 schedules                                                          | **PLANNED**            | deliberately absent from `packages/database/src/seed/risk-control.ts`                                                                                                                                        |
| Control-plane retention / redaction job                                   | **PLANNED**            | no retention wiring for `risk_agent_*` / `risk_control_*`; see [`privacy/RETENTION.md`](./privacy/RETENTION.md)                                                                                              |
| Analyst case-decision screen                                              | **PLANNED**            | `/risk` has no case-decision view; `/admin/fraud` stays admin-only (`apps/web/src/app/admin/layout.tsx`)                                                                                                     |

> **Flag vs switch.** A feature flag controls whether a capability _exists_ in the
> deployment; a kill switch controls whether it _runs right now_. In an incident, use the
> kill switch, not a redeploy.

---

## 2. Roles and authority

### 2.1 Roles

| Role              | Mission Control access (shipped `/risk`)                                | Can approve                          | Can revoke                                                                   | Can kill switch / cancel run |
| ----------------- | ----------------------------------------------------------------------- | ------------------------------------ | ---------------------------------------------------------------------------- | ---------------------------- |
| `analyst`         | Read feed, runs, approvals and controls; request Tier 2 on a queue item | Low/medium, four-eyes where required | Executed reversible/compensable actions via `action:revoke` (policy narrows) | No                           |
| `auditor`         | Read-only: feed, runs, approvals, controls, audit                       | No                                   | No                                                                           | No                           |
| `admin`           | All reads; high-risk approvals; start Tier 3; edit controls             | High + four-eyes                     | Yes                                                                          | Yes                          |
| `superAdmin`      | All, including break-glass                                              | All                                  | All                                                                          | Yes                          |
| `user` / `viewer` | None                                                                    | No                                   | No                                                                           | No                           |

Notes: the Tier 3 sweep form is visible to `analyst` but the service rejects it
(`startTier3Sweep` needs `agent:run` **and** an admin/superAdmin role). Analysts cannot
cancel a run (`agent:control`). Tier 2 requests are accepted for analysts, but dispatch is a
fail-closed stub, so no Eve turn starts. There is no analyst case-decision screen: `/risk` is
Mission Control, and `/admin/fraud` remains inside the admin-only layout.

Permission facts (`packages/services/src/safety/rbac.ts`, matrix in
[`privacy/RBAC-MATRIX.md`](./privacy/RBAC-MATRIX.md)):

| Permission            |     analyst      | auditor | admin | superAdmin |
| --------------------- | :--------------: | :-----: | :---: | :--------: |
| `agent:read`          |       yes        |   yes   |  yes  |    yes     |
| `agent:run`           |       yes        |   no    |  yes  |    yes     |
| `agent:control`       |        no        |   no    |  yes  |    yes     |
| `action:approve`      | yes (low/medium) |   no    |  yes  |    yes     |
| `action:revoke`       | yes (low/medium) |   no    |  yes  |    yes     |
| `control:kill-switch` |        no        |   no    |  yes  |    yes     |

### 2.2 Authority rules

1. **No agent self-approval.** Only a human approves or denies; the agent proposes.
2. **Four-eyes.** When the approval policy requires it, a _different_ human must approve.
   The same actor can never satisfy both halves.
3. **Approval binds to the payload hash.** Any payload change invalidates the approval; the
   action must be re-proposed.
4. **Approvals expire** after 24 h for every risk level (`DEFAULT_ACTION_APPROVAL_TTL_MS`
   in `packages/services/src/risk/agents/service.ts`). There is no shorter high-risk
   window in the shipped code. Expired approvals never execute.
5. **The permission matrix is a ceiling, not a grant.** A specific action may require a
   higher role, four-eyes or another condition. Check both.
6. **Break-glass is loud.** `superAdmin` break-glass requires an explicit reason and leaves
   a banner plus an audit record.
7. **Auditors never decide**, run agents, approve, revoke or control.
8. **No self-approval for human-originated actions.** If you proposed it, someone else approves.
9. **Legal holds are not removable by risk staff.** That requires `retention:run` and a reason.

---

## 3. First response: stop everything

> Use this when agent or action behavior is unsafe and you need it to stop _now_.
> "Stop everything" stops **new** work. It does not by itself terminate an in-flight
> model turn; cancel the affected runs too (§4.1).

### 3.1 Assess first (30 seconds)

1. Is the problem **agents**, **actions**, a **single run**, or a **single case**?
2. Is anything already **executed**? If yes, go to §6 as well.
3. Note the time, the event `seq` and the `risk_control_state.version` you observe.

### 3.2 UI steps

**SHIPPED** at `/risk` (Mission Control). Editing controls requires `agent:control`
(admin/superAdmin).

1. Open `/risk` → **Controls**.
2. Uncheck **Agents enabled** (master) and **Actions enabled** (executor gate).
3. Enter a reason (`INC-###: ...`) and **Save controls**. The version increments and a
   `control.state.updated` event appears in the Live feed and Audit tabs.
4. Open **Agents** → select the run → **Cancel run** (reason required) for anything still
   active. Cancel also requires `agent:control`.

Analysts and auditors can open `/risk` and read the feed, but the save is rejected for
them. Fall back to §3.3/§3.4 only when an admin is unavailable.

### 3.3 CLI fallback

**PLANNED.** The plan specifies a CLI such as the command below. It does not exist in the
root `package.json` yet; the flag names are the planned shape, not a shipped interface.

```bash
# PLANNED — verify with `bun run risk:control -- --help` once the script ships.
bun run risk:control -- --disable-agents --disable-actions \
  --reason "INC-123: suspicious agent proposals"
```

Illustrative flags (PLANNED):

| Flag                                                      | Effect                                           |
| --------------------------------------------------------- | ------------------------------------------------ |
| `--disable-agents`                                        | `agents_enabled = false` (master)                |
| `--disable-actions`                                       | `actions_enabled = false` (executor gate)        |
| `--disable-tier2` / `--disable-tier3`                     | Turn off one tier                                |
| `--enable-agents` / `--enable-tier2` / `--enable-actions` | Resume (recovery only, §10)                      |
| `--expected-version <n>`                                  | Optimistic concurrency, if supported             |
| `--reason "<text>"`                                       | Required, written to the state row and the event |

The planned CLI must write `risk_control_state` and emit a `control.state.updated` event.
Run it as an authorized admin, under a two-person rule, and keep its output.

### 3.4 Database fallback

> **WARNING.** Direct database edits bypass the service: no permission check, no
> four-eyes, and **no event is emitted automatically**. Use this only when the UI and CLI
> are unavailable. Always (a) capture the before/after values and `version`,
> (b) insert the event note in the same change window, and (c) attach the output to the
> incident. Two people should review the statement before it runs.
>
> **Availability:** the tables are defined in
> `packages/database/src/schema/risk-agents.ts` and shipped by migration
> `packages/database/drizzle/0009_fearless_molecule_man.sql`. Confirm the migration has
> been applied to the target database (`bun run db:migrate`) before running any SQL below.

Exact SQL shape against the singleton row (`id = 'default'`):

```sql
-- 0) Read first; keep this output in the incident.
SELECT id, agents_enabled, tier2_enabled, tier3_enabled, actions_enabled,
       auto_dispatch_enabled, max_concurrent_runs, max_runs_per_hour,
       daily_budget_minor, spent_today_minor, version
FROM risk_control_state
WHERE id = 'default';

-- 1) Emergency stop, with optimistic concurrency.
--    Replace <observed version> with the value from step 0.
UPDATE risk_control_state
SET agents_enabled  = false,
    actions_enabled = false,
    updated_by      = '<operator user id>',
    updated_at      = now(),
    reason          = '<INC-###: short reason>',
    version         = version + 1
WHERE id = 'default'
  AND version = <observed version>
RETURNING version, agents_enabled, tier2_enabled, tier3_enabled,
          actions_enabled, auto_dispatch_enabled;

-- 2) Always record the out-of-band change in the control event feed.
INSERT INTO risk_control_events
  (event_type, severity, actor_type, actor_id, title, summary, payload)
VALUES
  ('control.state.updated', 'critical', 'user', '<operator user id>',
   'Emergency stop applied by direct database access',
   'agents_enabled=false, actions_enabled=false (out-of-band change)',
   '{"version": <new version>, "changed": ["agents_enabled", "actions_enabled"], "reason": "<INC-###: short reason>", "channel": "database"}'::jsonb);
```

Rules for the SQL fallback:

- If the `UPDATE` affects **0 rows**, someone else changed the row. Re-read and retry with
  the new version. Never force it with `WHERE id = 'default'` alone.
- If the row is missing, seed the fail-closed default first:
  `INSERT INTO risk_control_state (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;`
  then run the update.
- Never `DELETE` the row. It is a singleton with a check constraint (`id = 'default'`).
- Do not edit `spent_today_minor` by hand except during a documented budget incident, and
  say so in the event note.

### 3.5 What you can do today

Mission Control is live, so use §3.2 first. If an admin cannot reach it, these **existing
platform controls** (SHIPPED, not control-plane features) are the honest options:

- Ask platform on-call to stop the harness and jobs worker processes at the deployment level.
- Disable individual risk rules in `/admin/risk-rules` (admin).
- Lock a customer account in `/admin/fraud` (`payments.risk.setAccountLocked`, admin).
- Handle the specific case in `/admin/fraud` and record the reason there.

### 3.6 After stopping

1. Cancel in-flight runs (§4.1).
2. Capture evidence (§9) before changing anything else.
3. Post in the incident channel: what you stopped, version, reason, time.
4. Open an incident if §6.4 applies.

---

## 4. Scoped controls

Control-state edits require `control:kill-switch`; cancelling a run requires
`agent:control` (both admin/superAdmin). Each change must carry a reason and bump `version`.

### 4.1 Cancel one run

**SHIPPED UI:** `/risk` → **Agents** → run → **Cancel run** (reason required).
**SHIPPED API:** `payments.risk.control.cancelRun({ runId, reason })`; the service method is
`cancelRun` in `packages/services/src/risk/agents/service.ts`. Both require `agent:control`,
so an analyst cannot cancel.

Database fallback (tables shipped by migration 0009):

```sql
UPDATE risk_agent_runs
SET status = 'cancelled',
    cancelled_at = now(),
    cancelled_by = '<operator user id>',
    updated_at = now()
WHERE id = '<run uuid>'
  AND status IN ('queued', 'dispatching', 'running', 'waiting_approval')
RETURNING id, tier, status, address, harness_session_id;
```

> A database update does **not** stop the Eve session. The harness cancel route
> (`POST /risk/v1/cancel`) is SHIPPED in `apps/harness/agent/channels/risk.ts`, but the
> TrustPay dispatcher that calls it is a fail-closed stub
> (`packages/api/src/composition/risk-agents.ts`); `cancelRun` marks the run and enqueues
> the cancel, yet nothing can reach Eve in this deployment. Verify the run has no further
> tool calls.

After cancel:

- The executor must refuse actions proposed by a cancelled run.
- Re-dispatch after a human cancel is suppressed for a cooldown (1 hour per plan §9.2;
  the suppression UI is **PLANNED**). Do not manually re-request Tier 2 during the cooldown.

### 4.2 Suppress a noisy case

**PLANNED.** There is no suppress button yet. Intended behavior: cancel the run and suppress
re-dispatch for the subject during the cooldown, with a reason.

Interim (today): cancel the run, add a case note explaining why, and do not re-request
Tier 2 for that case. Reopen deliberately, not by retry loops.

### 4.3 Disable one tier

Uncheck **Tier 2 enabled** or **Tier 3 enabled** in `/risk` → **Controls** and save with a
reason (SHIPPED UI; `control:kill-switch`). The CLI is **PLANNED**; the SQL shape is §3.4 with
the single column changed.

- Effect: no **new** dispatch for that tier. In-flight runs continue until cancelled.
- Tier 3 schedules are **PLANNED** (none are seeded today). If one exists in a deployment,
  disabling the tier can leave a growing outbox backlog; also disable the schedule through
  the jobs admin path.
- Do not disable Tier 2 as a substitute for cancelling a specific bad run.

### 4.4 Disable actions only

Uncheck **Actions enabled** in `/risk` → **Controls** and save with a reason (SHIPPED UI).

- Use when proposals or approvals look wrong but read-only agent work is fine.
- The executor refuses to execute (`executeApproved` returns without claiming). Proposed and
  approved actions remain (and expire) but do not run.
- Runs may continue to propose; consider also disabling agents if proposals are the problem.

### 4.5 Roll back a rule or model

- Existing admin surfaces (SHIPPED): `/admin/risk-rules` for rule state, and the risk
  workbench model registry/rollback for the fraud model.
- Control-plane action types `disable_rule` / `enable_rule` / `rollback_model` are
  **PLANNED** and human-only (no agent proposals for high-risk actions).
- Record the rule/model version before and after, and the reason.

---

## 5. Handle a bad proposed action

Proposals are safe by construction: nothing has executed yet. Do not approve under pressure.

| Situation                                                      | Do                                                                                              |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Wrong target, wrong amount, or wrong action type               | **Deny** with a reason.                                                                         |
| Payload hash mismatch warning (payload changed since proposal) | **Do not approve.** Deny; ask for a fresh proposal.                                             |
| Target changed since proposal (`RISK_ACTION_STALE`)            | Do not approve. Re-read the case and re-propose.                                                |
| Evidence is thin or contradictory                              | **Request more evidence** with a specific question.                                             |
| You are unsure, or the risk is high/critical                   | **Escalate** to an admin. Do not approve to "see what happens".                                 |
| It is already `approved` but not executed                      | **Deny** it; revocation only applies to executed actions. Let it expire if deny is unavailable. |
| It is `executing`                                              | Do not revoke; wait for the receipt. If it committed wrongly, go to §6.                         |

Rules:

1. Never edit the payload to "fix" an action. A changed payload invalidates the approval and
   the action must be re-proposed.
2. Never approve your own proposal (human-originated actions) and never be both approvers
   for four-eyes.
3. Deny reasons are required; write them for the next human, not for the log.
4. If the proposal suggests the agent saw data it should not have, treat it as a security
   incident and quarantine the run (§5.1).

### 5.1 Quarantine a suspected prompt-injection run

1. Cancel the run (§4.1).
2. Deny every open proposal from that run.
3. Do not execute anything from the run, even if it looks benign.
4. Capture the evidence (§9): step inputs/outputs, the untrusted text, tool calls.
5. Open a security incident. Do not paste raw PII into the ticket.
6. Review whether the tool allowlist or output validation needs a fix before re-enabling.

---

## 6. Handle an executed action

### 6.1 Classify the reversibility honestly

| Class        | Meaning                                                                       | Shipped examples                                                                                                                      |
| ------------ | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Reversible   | A real undo handler restores the prior state                                  | `request_human` (revoke is a no-op receipt); `assign_case` **only** when the payload names a reassignment target                      |
| Compensable  | Cannot undo; a compensating action reduces harm and is linked to the original | `close_case`: the registry calls it compensable, and the executor refuses to revoke it because the case store has no reopen operation |
| Irreversible | Cannot undo                                                                   | `revoke_session`, `revoke_api_key`, money movement (no executor handler is registered for these)                                      |

The action registry is the single source of truth. If the UI or record says `irreversible`,
do not promise an undo. `close_case` is the trap: closing is real and permanent from the
control plane, so verify the disposition before approving it.

### 6.2 Response steps

1. Open the action record and capture the **receipt**: `executed_at`, `executed_by`,
   `result`, audit log id, `payload_hash`, `compensation_action_id`.
2. Verify what actually happened in the owning service (hold released? account locked?
   rule disabled? model rolled back?). Do not trust the receipt alone.
3. Decide: revoke, compensate, or follow-up only.
4. Perform it:
   - `revokeAction` procedure is **SHIPPED**; the executor only revokes `request_human`
     (no-op) and `assign_case` (with a reassignment target), and refuses `close_case`
     because a closed case cannot be reopened by the control plane.
   - The owning service's admin path is SHIPPED for account lock, rules and model rollback.
5. Record the reason and link the compensation action.
6. Notify the customer when the effect is visible to them (staff-initiated; no self-service).
7. Open an incident when §6.4 applies.

### 6.3 Receipt checklist

| Check                                                  | Why                                                                                              |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `executed_at` / `executed_by = system:action-executor` | Proves the executor claimed it once; read the raw row, UI projections mask/hash identifiers      |
| `result`                                               | Handler receipt (kind, ids, timestamps); richer diffs only where the owning service returns them |
| `payload_hash` matches the approved payload            | Proves approval was not bypassed                                                                 |
| `approved_by`, `approved_at`, `approval_reason`        | Proves who authorized it and why                                                                 |
| `compensation_action_id`                               | Links an undo/compensation                                                                       |
| `audit_logs` entry                                     | Financial/sensitive actions also write the audit chain                                           |
| Idempotency key                                        | One key must map to one side effect                                                              |

### 6.4 Open an incident when

- Money moved incorrectly, or a hold was released without justification.
- An account was locked or unlocked incorrectly.
- A rule or model was disabled/rolled back without an approval.
- An action executed without approval, or executed twice.
- A kill switch was not enforced at dispatcher, gateway or executor.
- Raw PII appeared in a step, event or log.
- An approval came from an unauthorized role or the same human twice.

Otherwise a case note is enough. **Never delete** the action, run or audit rows.

---

## 7. Harness outage, stale runs, duplicates, budget

| Symptom                                             | Meaning                                                                    | Operator action                                                                                                      |
| --------------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Harness unreachable > 5 min                         | Agent cannot run; **payments are unaffected**                              | Check harness health; let outbox retry with backoff; do not mass-cancel                                              |
| Run stuck in `dispatching`/`running` past its lease | Heartbeat lost or process died; lease reclaim is **PLANNED**               | Cancel it (§4.1); retry only if the work is still needed. A stuck lease must be cleared manually until reclaim ships |
| Every Tier 2/3 dispatch fails                       | Expected in this tree: the dispatcher is a fail-closed stub                | `RISK_AGENT_DISABLED` / `DISPATCH_FAILED`; `risk_agent_runs.error` records it. Do not retry expecting Eve            |
| Harness down during dispatch                        | Outbox retries, then `dead` after max attempts (reconcile job **PLANNED**) | Check attempts and `last_error`; re-dispatch only through the idempotent path                                        |
| Duplicate dispatch suspected                        | Idempotency key + one-active-run-per-address should prevent it             | Query `risk_agent_runs` by `address`/`idempotency_key`; do not create a second run                                   |
| Duplicate action execution suspected                | One-time executor claim should prevent it                                  | If two receipts exist for one idempotency key → incident (§6.4)                                                      |
| Budget exceeded (`RISK_AGENT_BUDGET_EXCEEDED`, 429) | Daily or per-run budget hit                                                | Check headroom; stop non-essential runs; do not raise the budget mid-incident without reason and approval            |
| `AGENT_NO_OUTPUT`                                   | Run ended without `risk_complete_run`                                      | Run `failed`; retry or investigate manually; never infer actions from free text                                      |
| Tool calls continue after cancel                    | Gateway/executor enforcement gap                                           | Treat as incident; capture evidence                                                                                  |

Budget check:

```sql
SELECT daily_budget_minor, spent_today_minor,
       daily_budget_minor - spent_today_minor AS headroom_minor
FROM risk_control_state
WHERE id = 'default';
```

The daily reset job (`trustpay_risk_budget_reset`, 00:00 UTC, seeded in
`packages/database/src/seed/risk-control.ts`) is **SHIPPED** and uses compare-and-set on
`version`. Do not reset `spent_today_minor` manually unless the incident record says why.

Budget caveat: the dispatcher and tool gateway check the budget ceiling, but nothing accrues
run cost into `spent_today_minor` yet (deferred). Treat the number as operator-maintained
until accrual ships.

### 7.1 Rotate the harness secret

When `HARNESS_INTERNAL_AUTH_SECRET` is leaked or suspected leaked:

1. Generate a new high-entropy secret in the host secret manager (never in git or chat).
2. Update it for both the harness channel and the TrustPay app that signs callbacks
   (`TRUSTPAY_APP_ORIGIN` caller). They must match.
3. Restart the harness and web processes through the supervised lifecycle
   (`bun run start:production`; see [`../HARNESS_SELF_HOSTING.md`](../HARNESS_SELF_HOSTING.md)).
4. Verify a dispatch/cancel round-trip in staging and that old credentials are rejected.
   (This deployment's dispatcher is a stub, so the round-trip needs a wired environment.)
5. Record the rotation in the incident and audit the window for unauthorized dispatches.
6. Every credential derived from the old shared secret (HTTP Basic principal, signed
   lifecycle callbacks) must be treated as compromised.

---

## 8. Approval hygiene and four-eyes conflicts

Before approving, confirm all of these:

- [ ] You read the evidence, not only the summary.
- [ ] The target matches the case (no stale target).
- [ ] The payload hash is unchanged since proposal.
- [ ] The approval is not expired.
- [ ] You understand the reversibility; for `irreversible`, you accept "cannot undo".
- [ ] You are not the proposer (human actions) and are not the only human for four-eyes.
- [ ] You wrote a reason (required for medium risk and above).
- [ ] You are not rubber-stamping a batch: batch approval is allowed only for low-risk
      actions of the same type/target pattern.

Common conflicts and fixes:

| Error / situation           | Meaning                                      | Fix                                                  |
| --------------------------- | -------------------------------------------- | ---------------------------------------------------- |
| `RISK_APPROVAL_FOUR_EYES`   | You are the same actor as the first approver | Ask a different human                                |
| `RISK_APPROVAL_EXPIRED`     | Approval window closed                       | Re-propose; do not re-approve                        |
| `RISK_ACTION_STALE`         | Target changed                               | Re-read and re-propose                               |
| `RISK_APPROVAL_REQUIRED`    | No valid approval                            | Get the required role                                |
| Conflicting human decisions | Two people disagree                          | Deny, re-propose with the new evidence               |
| You own/assigned the case   | Possible conflict of interest                | Prefer a different approver where policy requires it |

If a four-eyes requirement cannot be met (only one person on shift, role missing), **do not
lower the bar**. Escalate (§11); the action waits or expires.

---

## 9. Evidence to collect for an incident review

Collect early. The plan targets 90-day control events and 1-year runs/steps/actions with
payload redaction, but **no retention job is wired for the control-plane tables yet**
(PLANNED): the rows persist until one ships. The existing retention sweep covers the fraud,
payment, session and audit surfaces in [`privacy/RETENTION.md`](./privacy/RETENTION.md), not
`risk_agent_*` / `risk_control_*`.

| Item                                             | Where to get it                                 | Notes                                        |
| ------------------------------------------------ | ----------------------------------------------- | -------------------------------------------- |
| Run id, tier, trigger, status                    | `risk_agent_runs` / run detail                  | Include address and harness session id       |
| Action id, type, target, payload, payload hash   | `risk_agent_actions`                            | The approval binds to this hash              |
| Approvers, reasons, timestamps, four-eyes result | `risk_agent_actions`, approval events           | Who decided what, when                       |
| Audit log ids                                    | Action receipt `result`, `audit_logs`           | Verify the audit chain                       |
| Model, prompt version, policy version            | `risk_agent_runs`                               | Reproducibility                              |
| Steps, tool calls, tokens, cost, errors          | `risk_agent_steps`                              | Redacted; include `call_id` / `trace_id`     |
| Control event range                              | `risk_control_events` by `seq`                  | The SSE cursor is the timeline               |
| Control state version at the time                | Event payload `version` + `risk_control_state`  | No history table: the events are the history |
| Correlation id                                   | Step `trace_id`, event `id`                     | Ties UI, logs and audit together             |
| Who changed controls and why                     | `risk_control_events` (`control.state.updated`) | Include out-of-band DB changes               |

Useful read queries:

```sql
SELECT seq, event_type, severity, actor_type, actor_id, run_id, action_id,
       title, created_at
FROM risk_control_events
WHERE seq BETWEEN <start seq> AND <end seq>
ORDER BY seq;

SELECT * FROM risk_agent_actions WHERE id = '<action uuid>';

SELECT id, tier, status, address, harness_session_id, model, prompt_version,
       policy_version, usage, error, created_at, completed_at, cancelled_at
FROM risk_agent_runs WHERE id = '<run uuid>';
```

Export rules: exports require `audit:read` and the export itself is logged (the export
feature is **PLANNED**; until then use a read-only query and attach the output). Redact PII
before attaching anything to a ticket.

---

## 10. Recovery: re-enable gradually

### 10.1 Preconditions

- [ ] Root cause identified and fixed (or safely contained).
- [ ] Evidence captured (§9).
- [ ] No open proposals from the incident remain.
- [ ] The on-call owner and risk lead agree to resume.
- [ ] You know the current `version` and every flag value.

### 10.2 Re-enable order

One change at a time, each with a reason and a version bump. Actions come **last**.

| Order | Change                                                   | Expected effect       | Verify                                      |
| ----- | -------------------------------------------------------- | --------------------- | ------------------------------------------- |
| 1     | `agents_enabled = true`, `auto_dispatch_enabled = false` | Manual runs only      | One manual Tier 2 run completes             |
| 2     | `tier2_enabled = true`                                   | Tier 2 can run        | Run detail shows steps and a recommendation |
| 3     | `tier3_enabled = true`                                   | Sweeps can run        | One bounded sweep completes within budget   |
| 4     | `actions_enabled = true`                                 | Executor may run      | A test approval executes once and receipts  |
| 5     | `auto_dispatch_enabled = true` (only if intended)        | Queue-driven dispatch | Outbox drains; no duplicate runs            |

If any step misbehaves, flip back immediately and stop.

> Current limit: the dispatcher is a fail-closed stub, so steps 1–3 and 5 cannot complete
> a real Tier 2/3 run in this deployment. You can verify state changes, events and the
> approval/executor path (step 4), not an Eve turn.

### 10.3 Verification checklist

- [ ] Control state shows the intended flags and a higher `version`; the
      `control.state.updated` event exists for each change.
- [ ] Live feed is connected (`/risk` → **Live feed**) or `listEvents` returns new `seq`
      values.
- [ ] No pending/approved-but-unexecuted actions left from the incident.
- [ ] Budget headroom is positive and no run is over budget.
- [ ] No run stuck in an active state; one active run per address.
- [ ] No duplicate actions for one idempotency key; no duplicate receipts.
- [ ] Kill switch is enforced at dispatcher, gateway and executor (drill in staging).
- [ ] Four-eyes still rejects the same actor.
- [ ] Incident updated with what was re-enabled and why.

---

## 11. Escalation contacts

Roles only. **Do not invent names or numbers**; fill this table at the next drill from the
current on-call roster.

| Role                   | When to page                                                     | Contact        |
| ---------------------- | ---------------------------------------------------------------- | -------------- |
| Risk on-call operator  | First responder for control-plane incidents                      | _TBD at drill_ |
| Risk engineering owner | Control service, policies, action registry                       | _TBD at drill_ |
| Platform on-call       | Harness, jobs worker, database, deployment                       | _TBD at drill_ |
| Security on-call       | PII exposure, unauthorized action, secret leak, prompt injection | _TBD at drill_ |
| Database owner         | Approval for the direct SQL fallback (§3.4)                      | _TBD at drill_ |
| Risk/product lead      | Budget, tier and approval-policy decisions                       | _TBD at drill_ |

Escalate immediately (do not wait for a full diagnosis) for: unauthorized execution, money
movement, PII exposure, or a kill switch that does not stop work.

---

## 12. Known limitations

1. **Dispatcher is a fail-closed stub.** `unavailableDispatcher` in
   `packages/api/src/composition/risk-agents.ts` throws `RISK_AGENT_DISABLED`; a Tier 2/3 run
   is recorded and queued but never reaches Eve. The harness risk channel, tools and skills
   exist; they are unreachable until the dispatcher is wired.
2. **No analyst case-decision screen.** `/risk` is reachable by analysts (`agent:read`), but
   it has no case-decision view; `/admin/fraud` remains admin-only. Queue claim/decide
   transport now honors `queue:decide`; assign/override stay admin.
3. **Action executor is partial and off by default.** `actions_enabled` defaults to `false`;
   only `request_human`, `assign_case` and `close_case` have handlers; every other action
   type is refused. `close_case` cannot be revoked.
4. **No customer self-service revocation.** The control plane is staff-only; customer
   recourse goes through support ([`privacy/CUSTOMER-RECOURSE.md`](./privacy/CUSTOMER-RECOURSE.md)).
5. **`risk:control` CLI is PLANNED.** Use the `/risk` UI or the documented SQL fallback.
6. **Tier 3 schedules are PLANNED.** Only dispatch, action execution and budget reset are
   seeded; no scheduled sweep exists.
7. **Retention wiring is PLANNED.** No job prunes or redacts `risk_agent_*` /
   `risk_control_*` yet.
8. **Budget accrual, concurrency caps and lease reclaim are deferred.** The budget ceiling is
   checked, but run cost is not accrued into `spent_today_minor`, `maxConcurrentRuns` /
   `maxRunsPerHour` are stored but not enforced at dispatch, and a stale dispatch lease is
   not reclaimed automatically.
9. **Approval-race hardening is partial.** The one-time executor claim and optimistic status
   updates exist; some races remain deferred.
10. **No auto-approval.** Limited auto-approval is a Phase 4 item, only after precision > 95% and security sign-off.
11. **No Tier 3 → Tier 2 fan-out** in v1; sweeps may only recommend child runs.
12. **Legal holds cannot be removed by risk staff**; retention rules override.
13. **No hard deletes.** "Remove" means revoke, archive, close or soft-delete.
14. **No model training from agent output.** Recommendations become labels for the existing training pipeline, not an autonomous loop.

---

_Related: [control-plane plan](./RISK-TIERS-0-3-CONTROL-PLANE.md) · [status](./STATUS.md) · [RBAC matrix](./privacy/RBAC-MATRIX.md) · [retention](./privacy/RETENTION.md) · [harness self-hosting](../HARNESS_SELF_HOSTING.md)._
