# RBAC matrix (shipped roles)

Companion to [`../PRIVACY-COMPLIANCE.md`](../PRIVACY-COMPLIANCE.md). Source of
truth for the safety permissions:
`packages/services/src/safety/rbac.ts` (`SAFETY_ROLE_MATRIX`). Role definitions:
`packages/auth/src/access.ts`.

## Roles actually shipped

| Role         | Kind            | Meaning                                                                 |
| ------------ | --------------- | ----------------------------------------------------------------------- |
| `user`       | customer        | Normal authenticated customer.                                          |
| `viewer`     | read-only       | Legacy read-only account; no safety powers.                             |
| `analyst`    | fraud staff     | Reads and decides analyst-queue cases. Not an administrator.            |
| `auditor`    | oversight staff | Reads cases and audit data, read-only. Not an administrator.            |
| `admin`      | administrator   | Supervisor: assign/override cases, read audit, run retention and holds. |
| `superAdmin` | administrator   | Everything, including every safety permission.                          |

`adminRoles` for the Better Auth admin plugin remains `["admin", "superAdmin"]`,
so `analyst` and `auditor` cannot open the admin console. The admin console
itself is guarded separately (`packages/api/src/context.ts` `requireAdmin`).

Two honest limitations remain:

- Mission Control now exists for analysts and auditors: `/risk`
  (`apps/web/src/app/risk/page.tsx`) is guarded by session + `agent:read`, and the
  SSE feed (`/api/risk/stream`) and control procedures check the same permission.
  It is not a case-decision screen, though: the analyst/auditor case reads
  (`payments.profiles.safety.analyst.*`) and the admin fraud-case operations
  enforce the safety matrix at the action level, but the only case screen still
  lives inside the admin console (`/admin/fraud`), which these roles cannot open.
- `queue:decide` is granted to analysts in the matrix and the queue decision
  transport now honors it: claim, release, `payments.risk.setAnalystDisposition`,
  escalate and reopen all check `queue:decide` (`packages/api/src/risk/actions.ts`);
  `queue:read` gates the queue reads. Assign (`queue:assign`) and override
  (`queue:override`) remain admin/superAdmin only.

The admin fraud-case surface (`packages/api/src/admin/actions.ts`) now checks
`hasSafetyPermission` instead of an unconditional admin check for reads,
claims, assignments, closure, active-learning export and secondary-review
recording, so the matrix is the effective policy wherever the route is
reachable.

## Safety permission matrix

Legend: yes = granted; no = denied.

| Permission            | user | viewer | analyst | auditor | admin | superAdmin |
| --------------------- | :--: | :----: | :-----: | :-----: | :---: | :--------: |
| `safety:self`         | yes  |   no   |   yes   |   yes   |  yes  |    yes     |
| `safety:report`       | yes  |   no   |   yes   |   yes   |  yes  |    yes     |
| `safety:freeze`       | yes  |   no   |   yes   |   yes   |  yes  |    yes     |
| `queue:read`          |  no  |   no   |   yes   |   yes   |  yes  |    yes     |
| `queue:decide`        |  no  |   no   |   yes   |   no    |  yes  |    yes     |
| `queue:assign`        |  no  |   no   |   no    |   no    |  yes  |    yes     |
| `queue:override`      |  no  |   no   |   no    |   no    |  yes  |    yes     |
| `audit:read`          |  no  |   no   |   no    |   yes   |  yes  |    yes     |
| `retention:run`       |  no  |   no   |   no    |   no    |  yes  |    yes     |
| `agent:read`          |  no  |   no   |   yes   |   yes   |  yes  |    yes     |
| `agent:run`           |  no  |   no   |   yes   |   no    |  yes  |    yes     |
| `agent:control`       |  no  |   no   |   no    |   no    |  yes  |    yes     |
| `action:approve`      |  no  |   no   |   yes   |   no    |  yes  |    yes     |
| `action:revoke`       |  no  |   no   |   yes   |   no    |  yes  |    yes     |
| `control:kill-switch` |  no  |   no   |   no    |   no    |  yes  |    yes     |

The `agent:*`, `action:*` and `control:*` rows are control-plane permissions for
Mission Control. The matrix grants the permission; the action registry still
narrows what a role may do with it. In particular, analyst `action:approve` and
`action:revoke` apply only to low/medium-risk actions, with four-eyes where the
approval policy requires it. `/risk` is now analyst-reachable and queue decisions
honor `queue:decide`; the remaining access gap is the missing analyst
case-decision screen, not a missing permission
([`../RISK-CONTROL-RUNBOOK.md`](../RISK-CONTROL-RUNBOOK.md),
[`../RISK-TIERS-0-3-CONTROL-PLANE.md`](../RISK-TIERS-0-3-CONTROL-PLANE.md) §11.2).

Raw identifiers are not a permission. No role receives them from the case
projection; see the redaction table below.

## Redaction roles (case projection)

`projectAnalystCase` maps application roles to redaction roles:

| Application role         | Redaction role | Identifiers (device, IP, payer, merchant, txn) | Analyst notes | Score |
| ------------------------ | -------------- | ---------------------------------------------- | ------------- | ----- |
| `analyst`                | `analyst`      | masked                                         | yes           | yes   |
| `auditor`                | `auditor`      | masked                                         | no            | yes   |
| `admin`, `superAdmin`    | `supervisor`   | hashed with pepper                             | yes           | yes   |
| `user`, `viewer`, others | none           | case access denied                             | -             | -     |

## Enforcement points

1. **Transport** (`packages/api/src/safety/actions.ts`): `requirePermission`
   rejects with `FORBIDDEN` before the service is called.
2. **Service** (`requireSafetyPermission` in `rbac.ts`): re-checks the same
   permission, so a new transport cannot bypass it.
3. **Projection** (`analyst-dto.ts`): even an authorised caller gets masked or
   hashed identifiers, never raw values.
4. **Audit** (`audit-read.ts`): case reads append `privacy.sensitive_read` with
   purpose, role and field names.
5. **Mission Control route** (`apps/web/src/app/risk/page.tsx` and
   `apps/web/src/app/api/risk/stream/route.ts`): session + `agent:read`; the
   page redirects and the stream answers 401/403 otherwise. Control-state
   writes and run cancels are enforced again in the service
   (`control:kill-switch`, `agent:control`).

## Tests

`packages/services/tests/safety-rbac.test.ts` asserts each role's grants and
denials, including that an auditor can never decide, run agents, approve, revoke
or control; an analyst can never assign, override, audit, run retention or
control the kill switch; and only administrators receive every control-plane
permission.
