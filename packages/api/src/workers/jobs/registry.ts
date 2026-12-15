import "server-only";

import { desc, eq } from "drizzle-orm";
import { db, fraudModelRegistry } from "@repo/database";
import { createLifecycleServiceForRequest } from "@repo/services/application";
import { createDeveloperService, handleWebhookDeliveryJob } from "@repo/services/developer";
import {
  handleEscrowReleaseJob,
  handleRecurringRunJob,
  handleRecurringSweepJob,
} from "@repo/services/lifecycle";
import {
  createDriftAlertSource,
  createFraudMonitoringService,
  evaluateRetraining,
  loadTrainingLabels,
  materializeCasesFromQueue,
  materializeFraudLabels,
  planSecondaryReviewSample,
  refreshMaturedLabels,
} from "@repo/services/risk";
import { createRetentionService } from "@repo/services/safety";

/**
 * The drift and retention jobs run without an HTTP request, so they use a
 * dedicated system principal. It is a job identity, never a customer session.
 */
const SYSTEM_JOB_ACTOR = { userId: "system:jobs", role: "superAdmin" } as const;

export interface JobHandlerContext {
  runId: string;
  attempt: number;
  signal: AbortSignal;
  payload: Readonly<Record<string, unknown>>;
}

export type JobHandler = (context: JobHandlerContext) => Promise<unknown>;

/** Optional bounded integer from a job payload; anything else is ignored. */
function payloadInteger(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined;
}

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
  // Fraud monitoring: persist a drift snapshot, dispatch alerts and verify the
  // append-only audit chains. The admin-only guard is satisfied by the system
  // job principal above.
  trustpay_drift_snapshot: async ({ payload, signal }: JobHandlerContext) => {
    if (signal.aborted) throw new Error("Job execution was cancelled");
    const windowMinutes =
      typeof payload.windowMinutes === "number" && Number.isFinite(payload.windowMinutes)
        ? payload.windowMinutes
        : undefined;
    const monitoring = createFraudMonitoringService();
    const { snapshot, alerts, notification } = await monitoring.captureDriftSnapshot(
      SYSTEM_JOB_ACTOR,
      windowMinutes === undefined ? {} : { windowMinutes },
    );
    const chain = await monitoring.runChainVerification(SYSTEM_JOB_ACTOR);
    return {
      snapshotId: snapshot.id,
      status: snapshot.status,
      alerts: alerts.length,
      notification,
      chain,
    };
  },
  // Standalone chain verifier for manual runs; the drift job also runs it on
  // its schedule so a broken chain cannot wait for an operator.
  trustpay_audit_chain_verify: async ({ payload, signal }: JobHandlerContext) => {
    if (signal.aborted) throw new Error("Job execution was cancelled");
    const maxEntries =
      typeof payload.maxEntries === "number" && Number.isInteger(payload.maxEntries)
        ? payload.maxEntries
        : undefined;
    return await createFraudMonitoringService().runChainVerification(
      SYSTEM_JOB_ACTOR,
      maxEntries === undefined ? {} : { maxEntries },
    );
  },
  // Privacy retention: anonymise aged device/network identifiers, honouring
  // legal holds. Dry-run unless the schedule payload explicitly asks for a
  // real sweep, so a manually enqueued run cannot destroy data by accident.
  trustpay_retention_sweep: async ({ payload, signal }: JobHandlerContext) => {
    if (signal.aborted) throw new Error("Job execution was cancelled");
    return await createRetentionService().sweep({ dryRun: payload.dryRun !== false });
  },
  // Label store: the production writer. Analyst dispositions are materialised
  // from the queue (simulated/censored rows keep target NULL).
  trustpay_label_materialization: async ({ payload, signal }: JobHandlerContext) => {
    if (signal.aborted) throw new Error("Job execution was cancelled");
    const limit = payloadInteger(payload.limit);
    const maturityDays = payloadInteger(payload.maturityDays);
    return await materializeFraudLabels(db, {
      ...(limit === undefined ? {} : { limit }),
      ...(maturityDays === undefined ? {} : { maturityDays }),
    });
  },
  // Maturity refresh: promote decided labels once the delayed-label window
  // elapsed. Kept separate so a stuck materialisation cannot delay promotion.
  trustpay_label_maturity: async ({ signal }: JobHandlerContext) => {
    if (signal.aborted) throw new Error("Job execution was cancelled");
    return await refreshMaturedLabels(db);
  },
  // Case management: group live queue alerts by shared entity, persist the
  // case diff and store per-payment top-3 reasons (SHAP + rules) on each link.
  trustpay_case_materialization: async ({ payload, signal }: JobHandlerContext) => {
    if (signal.aborted) throw new Error("Job execution was cancelled");
    const limit = payloadInteger(payload.limit);
    const slaHours = payloadInteger(payload.slaHours);
    return await materializeCasesFromQueue(db, {
      ...(limit === undefined ? {} : { limit }),
      ...(slaHours === undefined ? {} : { slaHours }),
      closeMissing: payload.closeMissing !== false,
    });
  },
  // Secondary-review sampling: deterministic hash sample of decided labels
  // that still need a second rater. Recording the second disposition stays a
  // human action (payments.admin.fraud.recordSecondaryReview).
  trustpay_secondary_review_sample: async ({ payload, signal }: JobHandlerContext) => {
    if (signal.aborted) throw new Error("Job execution was cancelled");
    const rate = typeof payload.rate === "number" ? payload.rate : undefined;
    const seed = typeof payload.seed === "string" ? payload.seed : undefined;
    const sample = await planSecondaryReviewSample(db, {
      ...(rate === undefined ? {} : { rate }),
      ...(seed === undefined ? {} : { seed }),
    });
    return { sampled: sample.map((entry) => entry.queueId), count: sample.length };
  },
  // Retraining decision read from persisted state: the label store (matured,
  // non-simulated confirmations) and the drift-alert rows, never a boolean
  // passed in by the caller. The champion's training time is the baseline.
  trustpay_retraining_evaluation: async ({ payload, signal }: JobHandlerContext) => {
    if (signal.aborted) throw new Error("Job execution was cancelled");
    const now = new Date();
    const [champion] = await db
      .select({
        trainedAt: fraudModelRegistry.trainedAt,
        activatedAt: fraudModelRegistry.activatedAt,
      })
      .from(fraudModelRegistry)
      .where(eq(fraudModelRegistry.status, "champion"))
      .orderBy(desc(fraudModelRegistry.activatedAt))
      .limit(1);
    const labels = await loadTrainingLabels(db);
    const driftAlerts = await createDriftAlertSource(db).listActiveAlerts(now);
    const minConfirmations = payloadInteger(payload.minConfirmations);
    const maxAgeDays = payloadInteger(payload.maxAgeDays);
    return evaluateRetraining({
      labels,
      driftAlerts,
      lastTrainedAt: champion?.trainedAt ?? champion?.activatedAt ?? null,
      now,
      ...(minConfirmations === undefined ? {} : { minConfirmations }),
      ...(maxAgeDays === undefined ? {} : { maxAgeDays }),
    });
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
