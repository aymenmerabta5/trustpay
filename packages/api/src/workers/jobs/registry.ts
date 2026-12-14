import "server-only";

import { createLifecycleServiceForRequest } from "@repo/services/application";
import { createDeveloperService, handleWebhookDeliveryJob } from "@repo/services/developer";
import {
  handleEscrowReleaseJob,
  handleRecurringRunJob,
  handleRecurringSweepJob,
} from "@repo/services/lifecycle";

export interface JobHandlerContext {
  runId: string;
  attempt: number;
  signal: AbortSignal;
  payload: Readonly<Record<string, unknown>>;
}

export type JobHandler = (context: JobHandlerContext) => Promise<unknown>;

/** Add application handlers here. Missing handlers fail the run; they never report success. */
export const jobHandlers = {
  "system.echo": async ({ payload, signal }: JobHandlerContext) => {
    if (signal.aborted) throw new Error("Job execution was cancelled");
    return { echoed: payload };
  },
  // TrustPay (A07/A11 integrator wiring): keys are job_definition ids seeded
  // by seed/lifecycle.ts + seed/developer.ts. Handlers are idempotent, so
  // worker retries never double-debit or double-deliver.
  trustpay_recurring_run: async ({ payload, signal }: JobHandlerContext) => {
    if (signal.aborted) throw new Error("Job execution was cancelled");
    return await handleRecurringRunJob(createLifecycleServiceForRequest(), payload);
  },
  trustpay_recurring_sweep: async ({ payload, signal }: JobHandlerContext) => {
    if (signal.aborted) throw new Error("Job execution was cancelled");
    return await handleRecurringSweepJob(createLifecycleServiceForRequest(), payload);
  },
  trustpay_escrow_release: async ({ payload, signal }: JobHandlerContext) => {
    if (signal.aborted) throw new Error("Job execution was cancelled");
    return await handleEscrowReleaseJob(createLifecycleServiceForRequest(), payload);
  },
  trustpay_webhook_delivery: async ({ payload, signal }: JobHandlerContext) => {
    if (signal.aborted) throw new Error("Job execution was cancelled");
    return await handleWebhookDeliveryJob(createDeveloperService(), payload);
  },
} satisfies Readonly<Record<string, JobHandler>>;

export const jobDefinitions = Object.freeze(
  Object.keys(jobHandlers).map((id) => ({
    id,
    type: id,
    enabled: true,
    defaultMaxAttempts: 3,
  })),
);

export function getJobHandler(jobId: string): JobHandler {
  if (!Object.hasOwn(jobHandlers, jobId))
    throw new Error("No handler is registered for job " + jobId);
  const handler: unknown = Reflect.get(jobHandlers, jobId);
  if (typeof handler !== "function")
    throw new Error("Invalid handler registration for job " + jobId);
  return handler as JobHandler;
}
