import "server-only";

/**
 * Developer platform (A11): API keys, webhooks, statements, and the
 * payment-event fan-out used by A04/A05/A06/A07/A08/A09.
 *
 * Integration notes for other slices / the integrator:
 * - API keys (`tp_test_…`, SHA-256 at rest, shown once) authenticate
 *   server-side calls to `payments.dev.*` only. There is no public REST
 *   surface; browser calls keep using the Better Auth session.
 * - After money commits, call `publishPaymentEvent(service, event)` (or
 *   `service.publishPaymentEvent(event)`). It creates signed webhook
 *   deliveries for the event owner's subscribed endpoints, publishes an
 *   in-app notification when a notification port is wired, and sends the
 *   matching transactional email when an email port + recipient are given.
 * - Webhook retries: `WEBHOOK_DELIVERY_JOB` must be registered as a jobs
 *   worker (see `jobs.ts`); failed inline attempts enqueue a retry job
 *   when a jobs service is supplied, and remain replayable manually.
 */
export {
  createDeveloperService,
  publishPaymentEvent,
  resolveUserEmail,
  type DeveloperService,
  type DeveloperServiceDependencies,
} from "./service";
export { DeveloperError, DEVELOPER_ERROR_CODES, isDeveloperError } from "./errors";
export type { DeveloperErrorCode } from "./errors";
export {
  API_KEY_PREFIX,
  apiKeyPrefixOf,
  assertWebhookUrl,
  buildStatementCsv,
  computeStatementTotals,
  decodeStatementId,
  decryptWebhookSecret,
  encodeStatementId,
  encryptWebhookSecret,
  endpointSubscribed,
  escapeCsvCell,
  formatWebhookSignatureHeader,
  generateApiKeySecret,
  generateWebhookSecret,
  hashApiKeySecret,
  isKnownWebhookEvent,
  monthWindow,
  normalizeApiKeyScopes,
  normalizeWebhookEvents,
  sha256Hex,
  signWebhookPayload,
  verifyWebhookSignature,
  type WebhookSignatureParts,
} from "./pure";
export { WEBHOOK_DELIVERY_JOB, enqueueWebhookDeliveryJob, handleWebhookDeliveryJob } from "./jobs";
export { API_KEY_SCOPES, WEBHOOK_EVENT_TYPES, WEBHOOK_WILDCARD_EVENT } from "./contracts";
export type {
  ApiKeyRecord,
  ApiKeyScope,
  CreatedApiKey,
  CreatedWebhookEndpoint,
  DeveloperActor,
  Page,
  PaymentDomainEvent,
  PaymentReceipt,
  PublishPaymentEventResult,
  StatementDetail,
  StatementLine,
  StatementSummary,
  WebhookDeliveryRecord,
  WebhookEndpointRecord,
  WebhookEventType,
} from "./contracts";
export type { DeveloperEmailPort, DeveloperJobsPort, DeveloperNotificationPort } from "./ports";
