import { and, eq } from "drizzle-orm";
import { jobDefinitions, jobSchedules } from "../schema/index";
import type { SeedContext } from "./index";

/**
 * Scheduler wiring for the fraud-monitoring and retention jobs
 * (handlers: packages/api/src/workers/jobs/registry.ts).
 *
 * Idempotent: the definitions are keyed by id and a schedule is only inserted
 * when no row exists for the same job + cron expression. The drift snapshot
 * runs daily after the day's traffic (03:15 UTC); the retention sweep runs
 * daily at 04:30 UTC and is the only scheduled run allowed to anonymise
 * (payload `dryRun: false`). A manually enqueued retention run stays a
 * dry-run unless its payload explicitly says otherwise.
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
  /** Hourly schedule at a fixed minute (cron `M * * * *`). */
  minuteOfHour?: number;
}

const SCHEDULED_JOBS: readonly ScheduledJob[] = [
  {
    id: "trustpay_drift_snapshot",
    type: "trustpay_drift_snapshot",
    defaultMaxAttempts: 2,
    expression: "15 3 * * *",
    hour: 3,
    minute: 15,
    payload: { windowMinutes: 1440 },
    maxAttempts: 2,
  },
  {
    id: "trustpay_retention_sweep",
    type: "trustpay_retention_sweep",
    defaultMaxAttempts: 2,
    expression: "30 4 * * *",
    hour: 4,
    minute: 30,
    payload: { dryRun: false },
    maxAttempts: 2,
  },
  // Case materialisation runs often: the analyst UI reads persisted cases, so
  // a new alert should become visible within one quarter hour.
  {
    id: "trustpay_case_materialization",
    type: "trustpay_case_materialization",
    defaultMaxAttempts: 2,
    expression: "*/15 * * * *",
    intervalMinutes: 15,
    payload: {},
    maxAttempts: 2,
  },
  // The label store is written from the queue hourly, then matured separately:
  // a disposition only becomes training-eligible after its maturity window.
  {
    id: "trustpay_label_materialization",
    type: "trustpay_label_materialization",
    defaultMaxAttempts: 2,
    expression: "10 * * * *",
    minuteOfHour: 10,
    payload: {},
    maxAttempts: 2,
  },
  {
    id: "trustpay_label_maturity",
    type: "trustpay_label_maturity",
    defaultMaxAttempts: 2,
    expression: "20 * * * *",
    minuteOfHour: 20,
    payload: {},
    maxAttempts: 2,
  },
  // Daily downstream consumers of the persisted state: the secondary-review
  // sample and the retraining decision (label store + drift alerts).
  {
    id: "trustpay_secondary_review_sample",
    type: "trustpay_secondary_review_sample",
    defaultMaxAttempts: 2,
    expression: "45 3 * * *",
    hour: 3,
    minute: 45,
    payload: { rate: 0.1 },
    maxAttempts: 2,
  },
  {
    id: "trustpay_retraining_evaluation",
    type: "trustpay_retraining_evaluation",
    defaultMaxAttempts: 2,
    expression: "50 3 * * *",
    hour: 3,
    minute: 50,
    payload: {},
    maxAttempts: 2,
  },
];

function nextRunAt(now: Date, job: ScheduledJob): Date {
  if (job.intervalMinutes !== undefined) {
    const step = job.intervalMinutes * 60_000;
    return new Date(Math.ceil((now.getTime() + 1) / step) * step);
  }
  if (job.minuteOfHour !== undefined) {
    const candidate = new Date(now.getTime());
    candidate.setUTCSeconds(0, 0);
    candidate.setUTCMinutes(job.minuteOfHour);
    if (candidate.getTime() <= now.getTime()) candidate.setUTCHours(candidate.getUTCHours() + 1);
    return candidate;
  }
  const hour = job.hour ?? 0;
  const minute = job.minute ?? 0;
  const candidate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour, minute, 0, 0),
  );
  if (candidate.getTime() <= now.getTime()) candidate.setUTCDate(candidate.getUTCDate() + 1);
  return candidate;
}

export async function seedFraudJobs(ctx: SeedContext): Promise<void> {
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
}
