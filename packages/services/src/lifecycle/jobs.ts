import type { JobsService } from "../jobs/service";
import type { JobActor } from "../jobs/contracts";
import type { LifecycleService } from "./service";

/**
 * Job definitions for recurring debits and escrow timeout release.
 *
 * Integrator wiring (required once, noted in the A07 handoff):
 * 1. Insert `job_definitions` rows — `seed/lifecycle.ts` does this:
 *    `trustpay_recurring_sweep` (type `trustpay.recurring_sweep`),
 *    `trustpay_recurring_run` (type `trustpay.recurring_run`) and
 *    `trustpay_escrow_release` (type `trustpay.escrow_release`).
 * 2. Register worker handlers mapping those types to
 *    `handleRecurringSweepJob` / `handleRecurringRunJob` /
 *    `handleEscrowReleaseJob` with `createLifecycleServiceForRequest()`.
 * 3. Optional `job_schedules` rows so the sweep jobs fire periodically:
 *    recurring sweep every few minutes, escrow release hourly. The run job
 *    is enqueued per due item by the sweep's publisher (see
 *    `enqueueRecurringRunJob`); handlers are idempotent, so worker retries
 *    and duplicate deliveries never double-debit.
 */
export const RECURRING_RUN_JOB = {
  id: "trustpay_recurring_run",
  type: "trustpay.recurring_run",
  enabled: true,
  defaultMaxAttempts: 5,
} as const;

export const RECURRING_SWEEP_JOB = {
  id: "trustpay_recurring_sweep",
  type: "trustpay.recurring_sweep",
  enabled: true,
  defaultMaxAttempts: 3,
} as const;

export const ESCROW_RELEASE_JOB = {
  id: "trustpay_escrow_release",
  type: "trustpay.escrow_release",
  enabled: true,
  defaultMaxAttempts: 5,
} as const;

export async function enqueueRecurringRunJob(
  jobs: Pick<JobsService, "runs">,
  actor: JobActor,
  input: { recurringId: string; scheduledFor: string },
): Promise<unknown> {
  return await jobs.runs.enqueue(actor, {
    jobId: RECURRING_RUN_JOB.id,
    requestKey: `recurring-run:${input.recurringId}:${input.scheduledFor}`,
    payload: { recurringId: input.recurringId, scheduledFor: input.scheduledFor },
    maxAttempts: RECURRING_RUN_JOB.defaultMaxAttempts,
  });
}

export async function handleRecurringRunJob(
  service: LifecycleService,
  payload: { recurringId?: unknown; scheduledFor?: unknown },
): Promise<{ recurringId: string; status: string | null; replayed: boolean }> {
  const recurringId = typeof payload.recurringId === "string" ? payload.recurringId : null;
  if (!recurringId) throw new Error("recurring run job payload is missing recurringId");
  const scheduledFor =
    typeof payload.scheduledFor === "string" ? new Date(payload.scheduledFor) : undefined;
  const runInput: { scheduledFor?: Date } = {};
  if (scheduledFor && !Number.isNaN(scheduledFor.getTime())) runInput.scheduledFor = scheduledFor;
  const result = await service.executeRecurringRun(recurringId, runInput);
  return {
    recurringId,
    status: result.run?.status ?? null,
    replayed: result.replayed,
  };
}

export async function handleRecurringSweepJob(
  service: LifecycleService,
  payload: { now?: unknown } = {},
): Promise<{ processed: number; completed: number; failed: number; skipped: number }> {
  const at = typeof payload.now === "string" ? new Date(payload.now) : undefined;
  const input: { now?: Date } = {};
  if (at && !Number.isNaN(at.getTime())) input.now = at;
  return await service.executeDueRecurring(input);
}

export async function handleEscrowReleaseJob(
  service: LifecycleService,
  payload: { now?: unknown } = {},
): Promise<{ scanned: number; released: number; skippedDisputed: number }> {
  const at = typeof payload.now === "string" ? new Date(payload.now) : undefined;
  const input: { now?: Date } = {};
  if (at && !Number.isNaN(at.getTime())) input.now = at;
  const result = await service.sweepExpiredEscrowHolds(input);
  return {
    scanned: result.scanned,
    released: result.released,
    skippedDisputed: result.skippedDisputed,
  };
}
