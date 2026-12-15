import { createHash } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import {
  analystQueue,
  jobDefinitions,
  jobSchedules,
  riskAgentActions,
  riskAgentRuns,
  riskControlState,
  users,
} from "../schema/index";
import type { SeedContext } from "./index";

/**
 * Scheduler wiring for the risk control plane jobs
 * (handlers: packages/api/src/workers/jobs/registry.ts).
 *
 * Idempotent: the definitions are keyed by id, a schedule is only inserted
 * when no row exists for the same job + cron expression, and the control-state
 * singleton is inserted with `onConflictDoNothing`. Dispatch and action
 * execution run every minute; the budget reset runs daily at 00:00 UTC.
 * Tier 3 sweeps are deliberately absent until their phase ships.
 */
interface ScheduledJob {
  id: string;
  type: string;
  defaultMaxAttempts: number;
  expression: string;
  payload: Record<string, unknown>;
  maxAttempts: number;
  /** Daily schedule (UTC). */
  hour?: number;
  minute?: number;
  /** Every-N-minutes schedule (cron interval form). */
  intervalMinutes?: number;
}

const STATE_ID = "default";

const SCHEDULED_JOBS: readonly ScheduledJob[] = [
  {
    id: "trustpay_risk_agent_dispatch",
    type: "trustpay_risk_agent_dispatch",
    defaultMaxAttempts: 2,
    expression: "* * * * *",
    intervalMinutes: 1,
    payload: {},
    maxAttempts: 2,
  },
  {
    id: "trustpay_risk_action_execute",
    type: "trustpay_risk_action_execute",
    defaultMaxAttempts: 2,
    expression: "* * * * *",
    intervalMinutes: 1,
    payload: {},
    maxAttempts: 2,
  },
  {
    id: "trustpay_risk_budget_reset",
    type: "trustpay_risk_budget_reset",
    defaultMaxAttempts: 2,
    expression: "0 0 * * *",
    hour: 0,
    minute: 0,
    payload: {},
    maxAttempts: 2,
  },
];

function nextRunAt(now: Date, job: ScheduledJob): Date {
  if (job.intervalMinutes !== undefined) {
    const step = job.intervalMinutes * 60_000;
    return new Date(Math.ceil((now.getTime() + 1) / step) * step);
  }
  const hour = job.hour ?? 0;
  const minute = job.minute ?? 0;
  const candidate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour, minute, 0, 0),
  );
  if (candidate.getTime() <= now.getTime()) candidate.setUTCDate(candidate.getUTCDate() + 1);
  return candidate;
}

export async function seedRiskControl(ctx: SeedContext): Promise<void> {
  const { db } = ctx;
  const now = ctx.now();
  for (const job of SCHEDULED_JOBS) {
    await db
      .insert(jobDefinitions)
      .values({
        id: job.id,
        type: job.type,
        enabled: true,
        defaultMaxAttempts: job.defaultMaxAttempts,
      })
      .onConflictDoNothing({ target: jobDefinitions.id });
    const [existing] = await db
      .select({ id: jobSchedules.id })
      .from(jobSchedules)
      .where(and(eq(jobSchedules.jobId, job.id), eq(jobSchedules.expression, job.expression)))
      .limit(1);
    if (existing) continue;
    await db.insert(jobSchedules).values({
      jobId: job.id,
      expression: job.expression,
      timezone: "UTC",
      enabled: true,
      payload: job.payload,
      maxAttempts: job.maxAttempts,
      nextRunAt: nextRunAt(now, job),
    });
  }

  // Singleton kill-switch/budget row. Every switch stays off (an operator
  // enables a tier from Mission Control) and the caps mirror the Postgres
  // store's safe defaults. Existing state is never overwritten.
  await db
    .insert(riskControlState)
    .values({
      id: STATE_ID,
      agentsEnabled: false,
      tier2Enabled: false,
      tier3Enabled: false,
      actionsEnabled: false,
      autoDispatchEnabled: false,
      maxConcurrentRuns: 4,
      maxRunsPerHour: 60,
      dailyBudgetMinor: 5000,
      spentTodayMinor: 0,
      updatedBy: "system:risk-agent",
      updatedAt: now,
      reason: "initial",
      version: 1,
    })
    .onConflictDoNothing({ target: riskControlState.id });
}

// ---------------------------------------------------------------------------
// Optional Mission Control demo fixture
//
// The default seed above is untouched. Set SEED_RISK_DEMO=true to also insert
// one running Tier 2 run and two `request_human` actions (one awaiting a human,
// one executed with two approval eyes) so the Mission Control screens have
// data to render. Every row uses a fixed UUID/idempotency key with
// `onConflictDoNothing`, and every jsonb field carries a `demo: true` marker.
// No money moves and no real PII is stored.
// ---------------------------------------------------------------------------

const DEMO_RUN_ID = "d0000000-0000-4000-8000-000000000001";
const DEMO_PROPOSED_ACTION_ID = "d0000000-0000-4000-8000-000000000002";
const DEMO_EXECUTED_ACTION_ID = "d0000000-0000-4000-8000-000000000003";
const DEMO_RUN_KEY = "risk-demo:tier2-run";
const DEMO_PROPOSED_KEY = "risk-demo:action:request-human:proposed";
const DEMO_EXECUTED_KEY = "risk-demo:action:request-human:executed";
const DEMO_APPROVAL_TTL_MS = 24 * 60 * 60_000;
const DEMO_PAYLOAD = { reason: "Demo: confirm the case disposition" } as const;

/** Stable JSON (sorted keys) so the demo payload hash is canonical. */
function canonicalJson(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) =>
    left < right ? -1 : left > right ? 1 : 0,
  );
  return `{${entries
    .map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`)
    .join(",")}}`;
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export async function seedRiskControlDemo(ctx: SeedContext): Promise<void> {
  if (process.env.SEED_RISK_DEMO !== "true") return;
  const { db } = ctx;
  const now = ctx.now();
  const payloadHash = sha256Hex(canonicalJson(DEMO_PAYLOAD));

  // The run points at a real seeded queue row. Without one there is nothing to
  // investigate, so the run is skipped instead of inventing a subject.
  const [queue] = await db
    .select({ id: analystQueue.id })
    .from(analystQueue)
    .orderBy(asc(analystQueue.flaggedAt), asc(analystQueue.id))
    .limit(1);

  let runId: string | null = null;
  if (queue) {
    await db
      .insert(riskAgentRuns)
      .values({
        id: DEMO_RUN_ID,
        tier: "tier2",
        trigger: "queue",
        address: `risk-case:queue:${queue.id}:demo`,
        harnessSessionId: null,
        status: "running",
        subjectType: "queue",
        subjectId: queue.id,
        scope: { demo: true, queueId: queue.id, brief: "Demo Tier 2 investigation" },
        inputHash: sha256Hex(`risk-demo:${queue.id}`),
        idempotencyKey: DEMO_RUN_KEY,
        model: "demo",
        promptVersion: "demo",
        policyVersion: "demo",
        budget: { maxSteps: 20, maxTokens: 60_000, maxCostMinor: 50, maxWallClockMs: 5 * 60_000 },
        usage: { steps: 2, tokensIn: 1200, tokensOut: 400, costMinor: 7, durationMs: 45_000 },
        outcome: null,
        error: null,
        createdByType: "system",
        createdById: "system:risk-agent",
        attempts: 0,
        leaseUntil: null,
        startedAt: new Date(now.getTime() - 60_000),
        completedAt: null,
        cancelledAt: null,
        cancelledBy: null,
        createdAt: new Date(now.getTime() - 120_000),
        updatedAt: now,
      })
      .onConflictDoNothing();
    const [storedRun] = await db
      .select({ id: riskAgentRuns.id })
      .from(riskAgentRuns)
      .where(eq(riskAgentRuns.id, DEMO_RUN_ID))
      .limit(1);
    runId = storedRun?.id ?? null;
  }

  if (runId && queue) {
    await db
      .insert(riskAgentActions)
      .values({
        id: DEMO_PROPOSED_ACTION_ID,
        runId,
        stepId: null,
        actionType: "request_human",
        targetType: "task",
        targetId: `demo-task:${runId}`,
        payload: { ...DEMO_PAYLOAD },
        payloadHash,
        riskLevel: "low",
        reversibility: "reversible",
        status: "proposed",
        approvalRequired: true,
        expiresAt: new Date(now.getTime() + DEMO_APPROVAL_TTL_MS),
        idempotencyKey: DEMO_PROPOSED_KEY,
        result: {
          demo: true,
          rationale: "Demo fixture: ask a human to confirm the case disposition.",
        },
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();
  }

  // Two distinct seeded humans for the executed receipt. An analyst persona is
  // used when present; otherwise the second seeded user is recorded with their
  // real role (the demo never invents an approval authority).
  const seededUsers = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .orderBy(asc(users.id));
  const admin =
    seededUsers.find((user) => user.role === "admin") ??
    seededUsers.find((user) => user.role === "superAdmin") ??
    null;
  const secondEye =
    seededUsers.find((user) => user.role === "analyst") ??
    seededUsers.find((user) => user.id !== admin?.id) ??
    null;
  if (!admin || !secondEye) return;

  const executedAt = new Date(now.getTime() - 5 * 60_000);
  await db
    .insert(riskAgentActions)
    .values({
      id: DEMO_EXECUTED_ACTION_ID,
      runId,
      stepId: null,
      actionType: "request_human",
      targetType: "task",
      targetId: `demo-task:${DEMO_EXECUTED_ACTION_ID}`,
      payload: { ...DEMO_PAYLOAD },
      payloadHash,
      riskLevel: "low",
      reversibility: "reversible",
      status: "executed",
      approvalRequired: true,
      approvedBy: admin.id,
      approvedAt: executedAt,
      executedAt,
      executedBy: "system:action-executor",
      expiresAt: new Date(now.getTime() + DEMO_APPROVAL_TTL_MS),
      idempotencyKey: DEMO_EXECUTED_KEY,
      result: {
        demo: true,
        kind: "human_review",
        taskId: DEMO_EXECUTED_ACTION_ID,
        executedAt: executedAt.toISOString(),
        approvals: [
          { userId: admin.id, role: admin.role, demo: true },
          { userId: secondEye.id, role: secondEye.role, demo: true },
        ],
      },
      createdAt: executedAt,
      updatedAt: executedAt,
    })
    .onConflictDoNothing();
}
