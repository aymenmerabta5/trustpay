import type {
  NotificationPublishInput,
  NotificationRecord,
  NotificationActor,
} from "../notifications/contracts";
import type { PaymentDomainEvent } from "./contracts";

/** In-app notification sink (the existing notifications service satisfies
 *  this structurally). Optional in the fan-out: events still deliver
 *  webhooks when no notification port is wired. */
export interface DeveloperNotificationPort {
  publish(actor: NotificationActor, input: NotificationPublishInput): Promise<NotificationRecord>;
}

/** Transactional email sink. The caller maps `kind` to the matching
 *  `@repo/email` template (`PaymentReceived`, `PaymentSent`,
 *  `SecurityAlert`, `PayoutRefundNotice`). Optional in the fan-out. */
export interface DeveloperEmailPort {
  send(input: {
    to: string;
    kind: string;
    subject: string;
    event: PaymentDomainEvent;
  }): Promise<{ id: string }>;
}

export interface DeveloperJobsPort {
  enqueueWebhookDelivery(input: {
    deliveryId: string;
    endpointId: string;
    idempotencyKey: string;
  }): Promise<unknown>;
}
