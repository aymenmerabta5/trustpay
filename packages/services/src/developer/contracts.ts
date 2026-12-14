import type { Money } from "@repo/kernel";

export type { Money };

export interface DeveloperActor {
  userId: string;
  role?: string | null;
}

/** Scopes accepted on developer API keys. Keys authenticate server-side
 *  calls to the `payments.dev.*` oRPC procedures only — there is no public
 *  REST surface (see service README notes in `index.ts`). */
export const API_KEY_SCOPES = ["read", "payments", "webhooks"] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export const WEBHOOK_EVENT_TYPES = [
  "payment.completed",
  "payment.sent",
  "payment.held",
  "payment.failed",
  "payment.request_paid",
  "refund.created",
  "payout.completed",
  "dispute.opened",
  "dispute.updated",
  "security.challenge",
  "security.alert",
] as const;
export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number] | (string & {});

export const WEBHOOK_WILDCARD_EVENT = "*";

export interface ApiKeyRecord {
  id: string;
  userId: string;
  merchantId: string | null;
  name: string;
  keyPrefix: string;
  scopes: string[];
  status: string;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreatedApiKey {
  apiKey: ApiKeyRecord;
  /** Plaintext secret, returned exactly once at creation/rotation. */
  secret: string;
}

export interface WebhookEndpointRecord {
  id: string;
  userId: string;
  merchantId: string | null;
  url: string;
  description: string | null;
  events: string[];
  status: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreatedWebhookEndpoint {
  endpoint: WebhookEndpointRecord;
  /** Plaintext signing secret, returned exactly once at creation. */
  signingSecret: string;
}

export interface WebhookDeliveryRecord {
  id: string;
  endpointId: string;
  eventType: string;
  payload: Record<string, unknown>;
  status: string;
  attempts: number;
  responseCode: number | null;
  lastError: string | null;
  idempotencyKey: string;
  deliveredAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface StatementLine {
  id: string;
  transactionId: string;
  walletId: string;
  createdAt: Date;
  kind: string;
  amountMinor: number;
  balanceAfterMinor: number;
  referenceType: string | null;
  referenceId: string | null;
}

export interface StatementSummary {
  id: string;
  walletId: string;
  currency: string;
  periodStart: Date;
  periodEnd: Date;
  openingMinor: number;
  closingMinor: number;
  entryCount: number;
}

export interface StatementDetail {
  id: string;
  walletId: string;
  currency: string;
  from: Date;
  to: Date;
  openingMinor: number;
  closingMinor: number;
  totalsMinor: { inMinor: number; outMinor: number };
  lines: StatementLine[];
}

export interface PaymentReceipt {
  paymentId: string;
  kind: string;
  currency: string;
  createdAt: Date;
  referenceType: string | null;
  referenceId: string | null;
  lines: {
    walletId: string;
    amountMinor: number;
    balanceAfterMinor: number;
    kind: string;
    sequence: number;
  }[];
}

/**
 * Domain event published by money-moving services (A04 transfers, A05
 * checkout, A06 payouts, A07 refunds, A08 risk, A09 disputes) into the
 * developer fan-out. Other services call `publishPaymentEvent` from
 * `@repo/services/developer` — they never import webhook internals.
 */
export interface PaymentDomainEvent {
  /** Stable event id; also the webhook delivery idempotency basis. */
  id?: string;
  type: string;
  /** Owning user whose webhook endpoints + inbox receive the event. */
  userId: string;
  amountMinor?: number | null;
  currency?: string | null;
  referenceType?: string | null;
  referenceId?: string | null;
  paymentId?: string | null;
  recipientEmail?: string | null;
  locale?: string | null;
  title?: string | null;
  body?: string | null;
  href?: string | null;
  meta?: Readonly<Record<string, unknown>>;
}

export interface PublishPaymentEventResult {
  eventId: string;
  deliveries: WebhookDeliveryRecord[];
  notificationId: string | null;
  emailId: string | null;
}
