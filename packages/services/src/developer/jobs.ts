import type { JobsService } from "../jobs/service";
import type { JobActor } from "../jobs/contracts";
import type { DeveloperService } from "./service";

/**
 * Job definition for webhook delivery retries.
 *
 * Integrator wiring (required once, noted in the A11 handoff):
 * 1. Insert a `job_definitions` row `{ id, type, enabled: true,
 *     default_max_attempts: 5 }` — `seed/developer.ts` does this.
 * 2. Register a worker handler for `type` that calls
 *     `handleWebhookDeliveryJob(service, payload)`.
 * The publisher enqueues through the existing jobs service when a
 * `DeveloperJobsPort` is supplied; without it, deliveries are attempted
 * inline and remain replayable via the `retryWebhookDelivery` procedure.
 */
export const WEBHOOK_DELIVERY_JOB = {
  id: "trustpay_webhook_delivery",
  type: "trustpay.webhook_delivery",
  enabled: true,
  defaultMaxAttempts: 5,
} as const;

export async function enqueueWebhookDeliveryJob(
  jobs: Pick<JobsService, "runs">,
  actor: JobActor,
  input: { deliveryId: string; endpointId: string },
): Promise<unknown> {
  return await jobs.runs.enqueue(actor, {
    jobId: WEBHOOK_DELIVERY_JOB.id,
    requestKey: `webhook-delivery:${input.deliveryId}`,
    payload: { deliveryId: input.deliveryId, endpointId: input.endpointId },
    maxAttempts: WEBHOOK_DELIVERY_JOB.defaultMaxAttempts,
  });
}

export async function handleWebhookDeliveryJob(
  service: DeveloperService,
  payload: { deliveryId?: unknown; endpointId?: unknown },
): Promise<{ deliveryId: string; status: string }> {
  const deliveryId = typeof payload.deliveryId === "string" ? payload.deliveryId : null;
  if (!deliveryId) throw new Error("webhook delivery job payload is missing deliveryId");
  const delivery = await service.attemptWebhookDelivery(deliveryId);
  return { deliveryId: delivery.id, status: delivery.status };
}
