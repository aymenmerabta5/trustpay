import { and, eq } from "drizzle-orm";
import { jobDefinitions, jobSchedules, riskControlState } from "../schema/index";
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
