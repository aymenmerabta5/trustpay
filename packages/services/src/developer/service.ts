import "server-only";

import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gte, lt, ne, or, sql } from "drizzle-orm";
import {
  apiKeys,
  auditLogs,
  db as defaultDb,
  ledgerEntries,
  ledgerTransactions,
  users,
  webhookDeliveries,
  webhookEndpoints,
  wallets,
} from "@repo/database";
import type { AuditPort } from "../ledger/ports";
import { formatAmountMinor } from "@repo/kernel";
import type {
  ApiKeyRecord,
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
} from "./contracts";
import { DeveloperError, isDeveloperError } from "./errors";
import type { DeveloperEmailPort, DeveloperJobsPort, DeveloperNotificationPort } from "./ports";
import {
  apiKeyPrefixOf,
  assertWebhookUrl,
  buildStatementCsv,
  closingMinorFromLines,
  computeStatementTotals,
  decodeStatementId,
  decryptWebhookSecret,
  encodeStatementId,
  endpointSubscribed,
  encryptWebhookSecret,
  formatWebhookSignatureHeader,
  generateApiKeySecret,
  generateWebhookSecret,
  hashApiKeySecret,
  monthWindow,
  normalizeApiKeyScopes,
  normalizeWebhookEvents,
  openingMinorFromLines,
  signWebhookPayload,
} from "./pure";
import { enqueueWebhookDeliveryJob } from "./jobs";
import type { JobsService } from "../jobs/service";

type Database = typeof defaultDb;

export interface DeveloperServiceDependencies {
  database?: Database;
  now?: () => Date;
  audit?: AuditPort;
  /** Key material for encrypting webhook signing secrets at rest. The
   *  integrator must set `TRUSTPAY_WEBHOOK_SECRET_KEY` in production; the
   *  development fallback below is for the simulated local stack only. */
  encryptionKey?: string;
  fetchImpl?: typeof fetch;
  deliveryTimeoutMs?: number;
  notifications?: DeveloperNotificationPort;
  email?: DeveloperEmailPort;
  jobs?: DeveloperJobsPort;
  jobsService?: Pick<JobsService, "runs">;
}

const DEFAULT_ENCRYPTION_KEY = "trustpay-dev-webhook-key-change-in-production";
const MAX_DELIVERY_ATTEMPTS = 25;

function requireActor(actor: DeveloperActor): string {
  if (!actor?.userId?.trim()) {
    throw new DeveloperError("DEVELOPER_UNAUTHENTICATED", "Authentication is required");
  }
  return actor.userId;
}

function requireAdmin(actor: DeveloperActor): void {
  requireActor(actor);
  if (actor.role !== "admin" && actor.role !== "superAdmin") {
    throw new DeveloperError("DEVELOPER_FORBIDDEN", "Administrator access is required");
  }
}

function clampLimit(limit: number | undefined): number {
  return Math.min(Math.max(limit ?? 20, 1), 100);
}

interface Cursor {
  createdAt: string;
  id: string;
}

function decodeCursor(value: string | undefined): Cursor | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (!parsed || typeof parsed !== "object") throw new Error("invalid cursor");
    const createdAt = Reflect.get(parsed, "createdAt");
    const id = Reflect.get(parsed, "id");
    if (typeof createdAt !== "string" || typeof id !== "string") throw new Error("invalid cursor");
    return { createdAt, id };
  } catch {
    throw new DeveloperError("DEVELOPER_INVALID_INPUT", "Pagination cursor is invalid");
  }
}

function encodeCursor(row: { createdAt: Date; id: string }): string {
  return Buffer.from(
    JSON.stringify({ createdAt: row.createdAt.toISOString(), id: row.id }),
    "utf8",
  ).toString("base64url");
}

function toApiKey(row: typeof apiKeys.$inferSelect): ApiKeyRecord {
  return {
    id: row.id,
    userId: row.userId,
    merchantId: row.merchantId,
    name: row.name,
    keyPrefix: row.keyPrefix,
    scopes: row.scopes ?? [],
    status: row.status,
    lastUsedAt: row.lastUsedAt,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toEndpoint(row: typeof webhookEndpoints.$inferSelect): WebhookEndpointRecord {
  return {
    id: row.id,
    userId: row.userId,
    merchantId: row.merchantId,
    url: row.url,
    description: row.description,
    events: row.events ?? [],
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toDelivery(row: typeof webhookDeliveries.$inferSelect): WebhookDeliveryRecord {
  return { ...row, payload: row.payload ?? {} };
}

const PAYMENT_EVENT_TITLES: Record<string, string> = {
  "payment.completed": "Payment completed",
  "payment.sent": "Payment sent",
  "payment.received": "Payment received",
  "payment.held": "Payment held",
  "payment.failed": "Payment failed",
  "payment.request_paid": "Money request paid",
  "refund.created": "Refund created",
  "payout.completed": "Payout completed",
  "dispute.opened": "Dispute opened",
  "dispute.updated": "Dispute updated",
  "security.challenge": "Security verification required",
  "security.alert": "Security alert",
};

function defaultEventTitle(event: PaymentDomainEvent): string {
  const explicit = event.title?.trim();
  if (explicit) return explicit.slice(0, 160);
  return PAYMENT_EVENT_TITLES[event.type] ?? "TrustPay update";
}

function defaultEventBody(event: PaymentDomainEvent): string {
  const explicit = event.body?.trim();
  if (explicit) return explicit.slice(0, 2_000);
  if (event.amountMinor !== null && event.amountMinor !== undefined && event.currency) {
    const formatted = formatAmountMinor(event.amountMinor, event.currency);
    return `${formatted} ${event.currency}`.slice(0, 2_000);
  }
  return event.type;
}

export function createDeveloperService(deps: DeveloperServiceDependencies = {}) {
  const database = deps.database ?? defaultDb;
  const now = deps.now ?? (() => new Date());
  const audit: AuditPort = deps.audit ?? {
    record: async (entry) => {
      const [row] = await database
        .insert(auditLogs)
        .values({
          actorUserId: entry.actorUserId ?? null,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId ?? null,
          currency: entry.currency ?? null,
          amountMinor: entry.amountMinor ?? null,
          meta: entry.meta ?? {},
        })
        .returning({ id: auditLogs.id });
      return { id: row!.id };
    },
  };
  const encryptionKey =
    deps.encryptionKey ?? process.env["TRUSTPAY_WEBHOOK_SECRET_KEY"] ?? DEFAULT_ENCRYPTION_KEY;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const deliveryTimeoutMs = deps.deliveryTimeoutMs ?? 5_000;

  async function persist<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (isDeveloperError(error)) throw error;
      throw new DeveloperError(
        "DEVELOPER_PERSISTENCE_FAILED",
        "The developer operation could not be committed",
        { cause: error },
      );
    }
  }

  async function ownedWalletIds(userId: string, currency?: string): Promise<string[]> {
    const rows = await database
      .select({ id: wallets.id })
      .from(wallets)
      .where(
        and(eq(wallets.ownerUserId, userId), currency ? eq(wallets.currency, currency) : undefined),
      );
    return rows.map((row) => row.id);
  }

  // --- API keys ---------------------------------------------------------

  async function issueKey(input: {
    userId: string;
    name: string;
    scopes: string[];
    expiresAt: Date | null;
    merchantId?: string | null;
  }): Promise<CreatedApiKey> {
    const secret = generateApiKeySecret();
    const at = now();
    const [row] = await persist(async () =>
      database
        .insert(apiKeys)
        .values({
          userId: input.userId,
          merchantId: input.merchantId ?? null,
          name: input.name,
          keyPrefix: apiKeyPrefixOf(secret),
          keyHash: hashApiKeySecret(secret),
          scopes: input.scopes,
          status: "active",
          expiresAt: input.expiresAt,
          createdAt: at,
          updatedAt: at,
        })
        .returning(),
    );
    return { apiKey: toApiKey(row!), secret };
  }

  const service = {
    async listApiKeys(
      actor: DeveloperActor,
      input: { limit?: number; cursor?: string } = {},
    ): Promise<Page<ApiKeyRecord>> {
      const userId = requireActor(actor);
      const limit = clampLimit(input.limit);
      const cursor = decodeCursor(input.cursor);
      const rows = await persist(async () =>
        database
          .select()
          .from(apiKeys)
          .where(
            and(
              eq(apiKeys.userId, userId),
              cursor
                ? or(
                    lt(apiKeys.createdAt, new Date(cursor.createdAt)),
                    and(
                      eq(apiKeys.createdAt, new Date(cursor.createdAt)),
                      lt(apiKeys.id, cursor.id),
                    ),
                  )
                : undefined,
            ),
          )
          .orderBy(desc(apiKeys.createdAt), desc(apiKeys.id))
          .limit(limit + 1),
      );
      const hasMore = rows.length > limit;
      const page = hasMore ? rows.slice(0, limit) : rows;
      return {
        items: page.map(toApiKey),
        nextCursor: hasMore && page.length > 0 ? encodeCursor(page[page.length - 1]!) : null,
      };
    },

    async createApiKey(
      actor: DeveloperActor,
      input: { name: string; scopes?: string[]; expiresAt?: Date | null },
    ): Promise<CreatedApiKey> {
      const userId = requireActor(actor);
      const name = input.name.trim();
      if (!name || name.length > 200) {
        throw new DeveloperError("DEVELOPER_INVALID_INPUT", "API key name is invalid");
      }
      const scopes = normalizeApiKeyScopes(input.scopes);
      const expiresAt = input.expiresAt ?? null;
      if (expiresAt && expiresAt.getTime() <= now().getTime()) {
        throw new DeveloperError("DEVELOPER_INVALID_INPUT", "API key expiry must be in the future");
      }
      const created = await issueKey({ userId, name, scopes, expiresAt });
      await audit.record({
        actorUserId: userId,
        action: "developer.api_key_created",
        entityType: "api_key",
        entityId: created.apiKey.id,
        meta: { name, scopes, keyPrefix: created.apiKey.keyPrefix },
      });
      return created;
    },

    async revokeApiKey(actor: DeveloperActor, keyId: string): Promise<ApiKeyRecord> {
      const userId = requireActor(actor);
      const at = now();
      const [row] = await persist(async () =>
        database
          .update(apiKeys)
          .set({ status: "revoked", updatedAt: at })
          .where(and(eq(apiKeys.id, keyId), eq(apiKeys.userId, userId)))
          .returning(),
      );
      if (!row) {
        throw new DeveloperError("DEVELOPER_NOT_FOUND", "API key not found");
      }
      await audit.record({
        actorUserId: userId,
        action: "developer.api_key_revoked",
        entityType: "api_key",
        entityId: row.id,
        meta: { keyPrefix: row.keyPrefix },
      });
      return toApiKey(row);
    },

    async rotateApiKey(actor: DeveloperActor, keyId: string): Promise<CreatedApiKey> {
      const userId = requireActor(actor);
      const existing = await persist(async () => {
        const [row] = await database
          .select()
          .from(apiKeys)
          .where(and(eq(apiKeys.id, keyId), eq(apiKeys.userId, userId)))
          .limit(1);
        return row ?? null;
      });
      if (!existing) throw new DeveloperError("DEVELOPER_NOT_FOUND", "API key not found");
      if (existing.status !== "active") {
        throw new DeveloperError("DEVELOPER_CONFLICT", "Only an active API key can be rotated");
      }
      const secret = generateApiKeySecret();
      const at = now();
      const [row] = await persist(async () =>
        database
          .update(apiKeys)
          .set({
            keyPrefix: apiKeyPrefixOf(secret),
            keyHash: hashApiKeySecret(secret),
            lastUsedAt: null,
            updatedAt: at,
          })
          .where(and(eq(apiKeys.id, keyId), eq(apiKeys.userId, userId)))
          .returning(),
      );
      if (!row) throw new DeveloperError("DEVELOPER_NOT_FOUND", "API key not found");
      await audit.record({
        actorUserId: userId,
        action: "developer.api_key_rotated",
        entityType: "api_key",
        entityId: row.id,
        meta: { keyPrefix: row.keyPrefix },
      });
      return { apiKey: toApiKey(row), secret };
    },

    /**
     * Authenticates a presented `tp_test_…` secret for server-side calls to
     * `payments.dev.*`. Keys are NOT a public REST credential: no unauthenticated
     * endpoint accepts them, and browser/session calls use Better Auth.
     */
    async verifyApiKey(secret: string): Promise<ApiKeyRecord | null> {
      const trimmed = secret.trim();
      if (!trimmed) return null;
      const hash = hashApiKeySecret(trimmed);
      return await persist(async () => {
        const [row] = await database
          .select()
          .from(apiKeys)
          .where(eq(apiKeys.keyHash, hash))
          .limit(1);
        if (!row || row.status !== "active") return null;
        if (row.expiresAt && row.expiresAt.getTime() <= now().getTime()) return null;
        const [updated] = await database
          .update(apiKeys)
          .set({ lastUsedAt: now(), updatedAt: now() })
          .where(eq(apiKeys.id, row.id))
          .returning();
        return updated ? toApiKey(updated) : null;
      });
    },

    // --- Webhook endpoints ----------------------------------------------

    async listWebhooks(
      actor: DeveloperActor,
      input: { limit?: number; cursor?: string } = {},
    ): Promise<Page<WebhookEndpointRecord>> {
      const userId = requireActor(actor);
      const limit = clampLimit(input.limit);
      const cursor = decodeCursor(input.cursor);
      const rows = await persist(async () =>
        database
          .select()
          .from(webhookEndpoints)
          .where(
            and(
              eq(webhookEndpoints.userId, userId),
              ne(webhookEndpoints.status, "deleted"),
              cursor
                ? or(
                    lt(webhookEndpoints.createdAt, new Date(cursor.createdAt)),
                    and(
                      eq(webhookEndpoints.createdAt, new Date(cursor.createdAt)),
                      lt(webhookEndpoints.id, cursor.id),
                    ),
                  )
                : undefined,
            ),
          )
          .orderBy(desc(webhookEndpoints.createdAt), desc(webhookEndpoints.id))
          .limit(limit + 1),
      );
      const hasMore = rows.length > limit;
      const page = hasMore ? rows.slice(0, limit) : rows;
      return {
        items: page.map(toEndpoint),
        nextCursor: hasMore && page.length > 0 ? encodeCursor(page[page.length - 1]!) : null,
      };
    },

    async createWebhook(
      actor: DeveloperActor,
      input: { url: string; description?: string | null; events?: string[] },
    ): Promise<CreatedWebhookEndpoint> {
      const userId = requireActor(actor);
      const url = assertWebhookUrl(input.url);
      const events = normalizeWebhookEvents(input.events);
      const signingSecret = generateWebhookSecret();
      const at = now();
      const [row] = await persist(async () =>
        database
          .insert(webhookEndpoints)
          .values({
            userId,
            url,
            description: input.description?.trim() ? input.description.trim().slice(0, 500) : null,
            secretEncrypted: encryptWebhookSecret(signingSecret, encryptionKey),
            events,
            status: "active",
            createdAt: at,
            updatedAt: at,
          })
          .returning(),
      );
      await audit.record({
        actorUserId: userId,
        action: "developer.webhook_created",
        entityType: "webhook_endpoint",
        entityId: row!.id,
        meta: { url, events },
      });
      return { endpoint: toEndpoint(row!), signingSecret };
    },

    async updateWebhook(
      actor: DeveloperActor,
      endpointId: string,
      input: {
        url?: string;
        description?: string | null;
        events?: string[];
        status?: "active" | "disabled";
      },
    ): Promise<WebhookEndpointRecord> {
      const userId = requireActor(actor);
      const patch: Partial<typeof webhookEndpoints.$inferInsert> = { updatedAt: now() };
      if (input.url !== undefined) patch.url = assertWebhookUrl(input.url);
      if (input.description !== undefined) {
        patch.description = input.description?.trim()
          ? input.description.trim().slice(0, 500)
          : null;
      }
      if (input.events !== undefined) patch.events = normalizeWebhookEvents(input.events);
      if (input.status !== undefined) patch.status = input.status;
      const [row] = await persist(async () =>
        database
          .update(webhookEndpoints)
          .set(patch)
          .where(
            and(
              eq(webhookEndpoints.id, endpointId),
              eq(webhookEndpoints.userId, userId),
              ne(webhookEndpoints.status, "deleted"),
            ),
          )
          .returning(),
      );
      if (!row) throw new DeveloperError("DEVELOPER_NOT_FOUND", "Webhook endpoint not found");
      await audit.record({
        actorUserId: userId,
        action: "developer.webhook_updated",
        entityType: "webhook_endpoint",
        entityId: row.id,
        meta: { url: row.url, events: row.events, status: row.status },
      });
      return toEndpoint(row);
    },

    async deleteWebhook(actor: DeveloperActor, endpointId: string): Promise<boolean> {
      const userId = requireActor(actor);
      const [row] = await persist(async () =>
        database
          .update(webhookEndpoints)
          .set({ status: "deleted", updatedAt: now() })
          .where(
            and(
              eq(webhookEndpoints.id, endpointId),
              eq(webhookEndpoints.userId, userId),
              ne(webhookEndpoints.status, "deleted"),
            ),
          )
          .returning({ id: webhookEndpoints.id }),
      );
      if (!row) throw new DeveloperError("DEVELOPER_NOT_FOUND", "Webhook endpoint not found");
      await audit.record({
        actorUserId: userId,
        action: "developer.webhook_deleted",
        entityType: "webhook_endpoint",
        entityId: row.id,
        meta: {},
      });
      return true;
    },

    async listWebhookDeliveries(
      actor: DeveloperActor,
      endpointId: string,
      input: { limit?: number; cursor?: string } = {},
    ): Promise<Page<WebhookDeliveryRecord>> {
      const userId = requireActor(actor);
      const owned = await persist(async () => {
        const [row] = await database
          .select({ id: webhookEndpoints.id })
          .from(webhookEndpoints)
          .where(and(eq(webhookEndpoints.id, endpointId), eq(webhookEndpoints.userId, userId)))
          .limit(1);
        return row ?? null;
      });
      if (!owned) throw new DeveloperError("DEVELOPER_NOT_FOUND", "Webhook endpoint not found");
      const limit = clampLimit(input.limit);
      const cursor = decodeCursor(input.cursor);
      const rows = await persist(async () =>
        database
          .select()
          .from(webhookDeliveries)
          .where(
            and(
              eq(webhookDeliveries.endpointId, endpointId),
              cursor
                ? or(
                    lt(webhookDeliveries.createdAt, new Date(cursor.createdAt)),
                    and(
                      eq(webhookDeliveries.createdAt, new Date(cursor.createdAt)),
                      lt(webhookDeliveries.id, cursor.id),
                    ),
                  )
                : undefined,
            ),
          )
          .orderBy(desc(webhookDeliveries.createdAt), desc(webhookDeliveries.id))
          .limit(limit + 1),
      );
      const hasMore = rows.length > limit;
      const page = hasMore ? rows.slice(0, limit) : rows;
      return {
        items: page.map(toDelivery),
        nextCursor: hasMore && page.length > 0 ? encodeCursor(page[page.length - 1]!) : null,
      };
    },

    async attemptWebhookDelivery(deliveryId: string): Promise<WebhookDeliveryRecord> {
      const delivery = await persist(async () => {
        const [row] = await database
          .select()
          .from(webhookDeliveries)
          .where(eq(webhookDeliveries.id, deliveryId))
          .limit(1);
        return row ?? null;
      });
      if (!delivery) throw new DeveloperError("DEVELOPER_NOT_FOUND", "Webhook delivery not found");
      if (delivery.attempts >= MAX_DELIVERY_ATTEMPTS) {
        throw new DeveloperError("DEVELOPER_CONFLICT", "Webhook delivery attempts exhausted");
      }
      const endpoint = await persist(async () => {
        const [row] = await database
          .select()
          .from(webhookEndpoints)
          .where(eq(webhookEndpoints.id, delivery.endpointId))
          .limit(1);
        return row ?? null;
      });
      if (!endpoint || endpoint.status !== "active") {
        throw new DeveloperError("DEVELOPER_CONFLICT", "Webhook endpoint is not active");
      }
      const secret = endpoint.secretEncrypted
        ? decryptWebhookSecret(endpoint.secretEncrypted, encryptionKey)
        : "";
      const body = JSON.stringify(delivery.payload);
      const parts = signWebhookPayload(secret, body);
      const signatureHeader = formatWebhookSignatureHeader(parts);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), deliveryTimeoutMs);
      let responseCode: number | null = null;
      let lastError: string | null = null;
      try {
        const response = await fetchImpl(endpoint.url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "TrustPay-Event": delivery.eventType,
            "TrustPay-Delivery-Id": delivery.id,
            "TrustPay-Signature": signatureHeader,
            "X-TrustPay-Signature": signatureHeader,
          },
          body,
          signal: controller.signal,
        });
        responseCode = response.status;
        if (response.status < 200 || response.status >= 300) {
          lastError = `Endpoint responded with HTTP ${response.status}`;
        }
      } catch (error) {
        lastError = error instanceof Error ? error.message.slice(0, 500) : "Delivery failed";
      } finally {
        clearTimeout(timer);
      }
      const delivered = responseCode !== null && responseCode >= 200 && responseCode < 300;
      const at = now();
      const [row] = await persist(async () =>
        database
          .update(webhookDeliveries)
          .set({
            status: delivered ? "delivered" : "failed",
            attempts: delivery.attempts + 1,
            responseCode,
            lastError: delivered ? null : lastError,
            deliveredAt: delivered ? at : delivery.deliveredAt,
            updatedAt: at,
          })
          .where(eq(webhookDeliveries.id, delivery.id))
          .returning(),
      );
      return toDelivery(row!);
    },

    async retryWebhookDelivery(
      actor: DeveloperActor,
      deliveryId: string,
    ): Promise<WebhookDeliveryRecord> {
      const userId = requireActor(actor);
      const owned = await persist(async () => {
        const [delivery] = await database
          .select({ id: webhookDeliveries.id, endpointId: webhookDeliveries.endpointId })
          .from(webhookDeliveries)
          .where(eq(webhookDeliveries.id, deliveryId))
          .limit(1);
        if (!delivery) return null;
        const [endpoint] = await database
          .select({ id: webhookEndpoints.id })
          .from(webhookEndpoints)
          .where(
            and(eq(webhookEndpoints.id, delivery.endpointId), eq(webhookEndpoints.userId, userId)),
          )
          .limit(1);
        return endpoint ? delivery : null;
      });
      if (!owned) throw new DeveloperError("DEVELOPER_NOT_FOUND", "Webhook delivery not found");
      await audit.record({
        actorUserId: userId,
        action: "developer.webhook_delivery_replayed",
        entityType: "webhook_delivery",
        entityId: deliveryId,
        meta: { endpointId: owned.endpointId },
      });
      // Enqueue a durable retry when the jobs service is wired; the inline
      // attempt below still applies the replay if no worker consumes it yet.
      if (deps.jobsService) {
        try {
          await enqueueWebhookDeliveryJob(
            deps.jobsService,
            { userId },
            {
              deliveryId,
              endpointId: owned.endpointId,
            },
          );
        } catch {
          // Job enqueue is best-effort here; inline attempt follows.
        }
      } else if (deps.jobs) {
        try {
          await deps.jobs.enqueueWebhookDelivery({
            deliveryId,
            endpointId: owned.endpointId,
            idempotencyKey: `webhook-retry:${deliveryId}`,
          });
        } catch {
          // Best-effort; inline attempt follows.
        }
      }
      return await service.attemptWebhookDelivery(deliveryId);
    },

    // --- Statements & receipts ------------------------------------------

    async listStatements(
      actor: DeveloperActor,
      input: {
        currency?: string;
        year?: number;
        month?: number;
        limit?: number;
        cursor?: string;
      } = {},
    ): Promise<Page<StatementSummary>> {
      const userId = requireActor(actor);
      const currency = input.currency?.trim().toUpperCase() || undefined;
      const current = now();
      const year = input.year ?? current.getUTCFullYear();
      const month = input.month ?? current.getUTCMonth() + 1;
      const { start, end } = monthWindow(year, month);
      const walletRows = await persist(async () =>
        database
          .select()
          .from(wallets)
          .where(
            and(
              eq(wallets.ownerUserId, userId),
              eq(wallets.kind, "user"),
              currency ? eq(wallets.currency, currency) : undefined,
            ),
          )
          .orderBy(asc(wallets.currency), asc(wallets.id)),
      );
      const offset = input.cursor
        ? Number(Buffer.from(input.cursor, "base64url").toString("utf8"))
        : 0;
      const safeOffset = Number.isInteger(offset) && offset >= 0 ? offset : 0;
      const limit = clampLimit(input.limit);
      const summaries: StatementSummary[] = [];
      for (const wallet of walletRows) {
        const opening = await persist(async () => {
          const [row] = await database
            .select({ total: sql<number>`coalesce(sum(${ledgerEntries.amountMinor}), 0)` })
            .from(ledgerEntries)
            .where(and(eq(ledgerEntries.walletId, wallet.id), lt(ledgerEntries.createdAt, start)));
          return Number(row?.total ?? 0);
        });
        const lines = await persist(async () =>
          database
            .select()
            .from(ledgerEntries)
            .where(
              and(
                eq(ledgerEntries.walletId, wallet.id),
                gte(ledgerEntries.createdAt, start),
                lt(ledgerEntries.createdAt, end),
              ),
            )
            .orderBy(asc(ledgerEntries.createdAt), asc(ledgerEntries.sequence)),
        );
        const closing = opening + lines.reduce((sum, line) => sum + line.amountMinor, 0);
        summaries.push({
          id: encodeStatementId({
            walletId: wallet.id,
            currency: wallet.currency,
            from: start.toISOString(),
            to: end.toISOString(),
          }),
          walletId: wallet.id,
          currency: wallet.currency,
          periodStart: start,
          periodEnd: end,
          openingMinor: opening,
          closingMinor: closing,
          entryCount: lines.length,
        });
      }
      const page = summaries.slice(safeOffset, safeOffset + limit);
      const hasMore = safeOffset + limit < summaries.length;
      return {
        items: page,
        nextCursor: hasMore
          ? Buffer.from(String(safeOffset + limit), "utf8").toString("base64url")
          : null,
      };
    },

    async getStatement(
      actor: DeveloperActor,
      input: { statementId: string; from?: Date; to?: Date },
    ): Promise<StatementDetail> {
      const userId = requireActor(actor);
      const decoded = decodeStatementId(input.statementId);
      let walletId: string;
      let from: Date;
      let to: Date;
      if (decoded) {
        walletId = decoded.walletId;
        from = input.from ?? new Date(decoded.from);
        to = input.to ?? new Date(decoded.to);
      } else {
        // `statementId` may be a ledger transaction id (receipt mode) or a
        // wallet id with an explicit period.
        const asTransaction = await service.getReceipt(actor, input.statementId).catch(() => null);
        if (asTransaction && asTransaction.lines.length > 0) {
          const firstWallet = asTransaction.lines[0]!.walletId;
          const lines = asTransaction.lines.map((line) => ({
            id: `${asTransaction.paymentId}:${line.sequence}`,
            transactionId: asTransaction.paymentId,
            walletId: line.walletId,
            createdAt: asTransaction.createdAt,
            kind: line.kind,
            amountMinor: line.amountMinor,
            balanceAfterMinor: line.balanceAfterMinor,
            referenceType: asTransaction.referenceType,
            referenceId: asTransaction.referenceId,
          }));
          return {
            id: input.statementId,
            walletId: firstWallet,
            currency: asTransaction.currency,
            from: asTransaction.createdAt,
            to: asTransaction.createdAt,
            openingMinor: openingMinorFromLines(lines, 0),
            closingMinor: closingMinorFromLines(lines, 0),
            totalsMinor: computeStatementTotals(lines),
            lines,
          };
        }
        walletId = input.statementId;
        const current = now();
        const { start, end } = monthWindow(current.getUTCFullYear(), current.getUTCMonth() + 1);
        from = input.from ?? start;
        to = input.to ?? end;
      }
      const wallet = await persist(async () => {
        const [row] = await database
          .select()
          .from(wallets)
          .where(eq(wallets.id, walletId))
          .limit(1);
        return row ?? null;
      });
      if (
        !wallet ||
        (wallet.ownerUserId !== userId && actor.role !== "admin" && actor.role !== "superAdmin")
      ) {
        throw new DeveloperError("DEVELOPER_NOT_FOUND", "Statement not found");
      }
      if (to.getTime() <= from.getTime()) {
        throw new DeveloperError("DEVELOPER_INVALID_INPUT", "Statement period is invalid");
      }
      const opening = await persist(async () => {
        const [row] = await database
          .select({ total: sql<number>`coalesce(sum(${ledgerEntries.amountMinor}), 0)` })
          .from(ledgerEntries)
          .where(and(eq(ledgerEntries.walletId, wallet.id), lt(ledgerEntries.createdAt, from)));
        return Number(row?.total ?? 0);
      });
      const entryRows = await persist(async () =>
        database
          .select({
            id: ledgerEntries.id,
            transactionId: ledgerEntries.transactionId,
            walletId: ledgerEntries.walletId,
            createdAt: ledgerEntries.createdAt,
            kind: ledgerEntries.kind,
            amountMinor: ledgerEntries.amountMinor,
            balanceAfterMinor: ledgerEntries.balanceAfterMinor,
            referenceType: ledgerTransactions.referenceType,
            referenceId: ledgerTransactions.referenceId,
          })
          .from(ledgerEntries)
          .innerJoin(ledgerTransactions, eq(ledgerTransactions.id, ledgerEntries.transactionId))
          .where(
            and(
              eq(ledgerEntries.walletId, wallet.id),
              gte(ledgerEntries.createdAt, from),
              lt(ledgerEntries.createdAt, to),
            ),
          )
          .orderBy(asc(ledgerEntries.createdAt), asc(ledgerEntries.sequence)),
      );
      const lines: StatementLine[] = entryRows;
      return {
        id: input.statementId,
        walletId: wallet.id,
        currency: wallet.currency,
        from,
        to,
        openingMinor: opening,
        closingMinor: opening + lines.reduce((sum, line) => sum + line.amountMinor, 0),
        totalsMinor: computeStatementTotals(lines),
        lines,
      };
    },

    async getReceipt(actor: DeveloperActor, paymentId: string): Promise<PaymentReceipt> {
      const userId = requireActor(actor);
      const tx = await persist(async () => {
        const [row] = await database
          .select()
          .from(ledgerTransactions)
          .where(eq(ledgerTransactions.id, paymentId))
          .limit(1);
        return row ?? null;
      });
      if (!tx) throw new DeveloperError("DEVELOPER_NOT_FOUND", "Payment not found");
      const entries = await persist(async () =>
        database
          .select()
          .from(ledgerEntries)
          .where(eq(ledgerEntries.transactionId, tx.id))
          .orderBy(asc(ledgerEntries.sequence)),
      );
      const ownedIds = new Set(await ownedWalletIds(userId));
      const isAdmin = actor.role === "admin" || actor.role === "superAdmin";
      const visible = isAdmin ? entries : entries.filter((entry) => ownedIds.has(entry.walletId));
      if (!isAdmin && visible.length === 0) {
        throw new DeveloperError("DEVELOPER_NOT_FOUND", "Payment not found");
      }
      return {
        paymentId: tx.id,
        kind: tx.kind,
        currency: tx.currency,
        createdAt: tx.createdAt,
        referenceType: tx.referenceType,
        referenceId: tx.referenceId,
        lines: visible.map((entry) => ({
          walletId: entry.walletId,
          amountMinor: entry.amountMinor,
          balanceAfterMinor: entry.balanceAfterMinor,
          kind: entry.kind,
          sequence: entry.sequence,
        })),
      };
    },

    async exportStatement(
      actor: DeveloperActor,
      input: { currency: string; from: Date; to: Date; format: "csv" | "json" },
    ): Promise<{ format: "csv" | "json"; content: string }> {
      const userId = requireActor(actor);
      const currency = input.currency.trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(currency)) {
        throw new DeveloperError("DEVELOPER_INVALID_INPUT", "Currency is invalid");
      }
      if (input.to.getTime() <= input.from.getTime()) {
        throw new DeveloperError("DEVELOPER_INVALID_INPUT", "Statement period is invalid");
      }
      const wallet = await persist(async () => {
        const [row] = await database
          .select()
          .from(wallets)
          .where(
            and(
              eq(wallets.ownerUserId, userId),
              eq(wallets.currency, currency),
              eq(wallets.kind, "user"),
            ),
          )
          .limit(1);
        return row ?? null;
      });
      if (!wallet) throw new DeveloperError("DEVELOPER_NOT_FOUND", "Wallet not found");
      const detail = await service.getStatement(actor, {
        statementId: wallet.id,
        from: input.from,
        to: input.to,
      });
      if (input.format === "json") {
        return {
          format: "json",
          content: JSON.stringify(
            {
              walletId: detail.walletId,
              currency: detail.currency,
              from: detail.from.toISOString(),
              to: detail.to.toISOString(),
              openingMinor: detail.openingMinor,
              closingMinor: detail.closingMinor,
              totalsMinor: detail.totalsMinor,
              lines: detail.lines.map((line) => ({
                ...line,
                createdAt: line.createdAt.toISOString(),
              })),
            },
            null,
            2,
          ),
        };
      }
      return {
        format: "csv",
        content: buildStatementCsv({
          currency: detail.currency,
          walletId: detail.walletId,
          from: detail.from,
          to: detail.to,
          openingMinor: detail.openingMinor,
          closingMinor: detail.closingMinor,
          lines: detail.lines,
        }),
      };
    },

    // --- Event fan-out ----------------------------------------------------

    async publishPaymentEvent(event: PaymentDomainEvent): Promise<PublishPaymentEventResult> {
      const eventType = event.type.trim();
      if (!eventType || !event.userId?.trim()) {
        throw new DeveloperError("DEVELOPER_INVALID_INPUT", "Payment event is invalid");
      }
      const eventId = event.id?.trim() || randomUUID();
      const createdAt = now();
      const payload: Record<string, unknown> = {
        id: eventId,
        type: eventType,
        created_at: createdAt.toISOString(),
        data: {
          user_id: event.userId,
          amount_minor: event.amountMinor ?? null,
          currency: event.currency ?? null,
          payment_id: event.paymentId ?? event.referenceId ?? null,
          reference_type: event.referenceType ?? null,
          reference_id: event.referenceId ?? null,
        },
      };
      if (event.meta) Object.assign(payload["data"] as Record<string, unknown>, event.meta);
      const endpoints = await persist(async () =>
        database
          .select()
          .from(webhookEndpoints)
          .where(
            and(eq(webhookEndpoints.userId, event.userId), eq(webhookEndpoints.status, "active")),
          ),
      );
      const deliveries: WebhookDeliveryRecord[] = [];
      for (const endpoint of endpoints) {
        if (!endpointSubscribed(endpoint.events ?? [], eventType)) continue;
        const idempotencyKey = `evt:${eventId}:${endpoint.id}`;
        const [inserted] = await persist(async () =>
          database
            .insert(webhookDeliveries)
            .values({
              endpointId: endpoint.id,
              eventType,
              payload,
              status: "pending",
              attempts: 0,
              idempotencyKey,
              createdAt,
              updatedAt: createdAt,
            })
            .onConflictDoNothing({ target: webhookDeliveries.idempotencyKey })
            .returning(),
        );
        let deliveryRecord: WebhookDeliveryRecord;
        if (inserted) {
          deliveryRecord = toDelivery(inserted);
        } else {
          const [existing] = await persist(async () =>
            database
              .select()
              .from(webhookDeliveries)
              .where(eq(webhookDeliveries.idempotencyKey, idempotencyKey))
              .limit(1),
          );
          if (!existing) continue;
          deliveryRecord = toDelivery(existing);
          const finalDelivery = deliveryRecord;
          deliveries.push(finalDelivery);
          continue;
        }
        const attempted = await service.attemptWebhookDelivery(deliveryRecord.id);
        deliveries.push(attempted);
        if (attempted.status !== "delivered") {
          if (deps.jobsService) {
            try {
              await enqueueWebhookDeliveryJob(
                deps.jobsService,
                { userId: event.userId },
                { deliveryId: attempted.id, endpointId: endpoint.id },
              );
            } catch {
              // Inline attempt already recorded; retry remains available.
            }
          } else if (deps.jobs) {
            try {
              await deps.jobs.enqueueWebhookDelivery({
                deliveryId: attempted.id,
                endpointId: endpoint.id,
                idempotencyKey: `webhook-retry:${attempted.id}`,
              });
            } catch {
              // Best-effort.
            }
          }
        }
      }

      let notificationId: string | null = null;
      if (deps.notifications) {
        try {
          const record = await deps.notifications.publish(
            { userId: event.userId },
            {
              kind: `trustpay.${eventType}`,
              title: defaultEventTitle(event),
              body: defaultEventBody(event),
              href: event.href ?? undefined,
              data: {
                eventId,
                eventType,
                amountMinor: event.amountMinor ?? null,
                currency: event.currency ?? null,
                paymentId: event.paymentId ?? event.referenceId ?? null,
              },
            },
          );
          notificationId = record.id;
        } catch {
          // Notification fan-out is best-effort; webhook delivery above is authoritative.
        }
      }

      let emailId: string | null = null;
      if (deps.email && event.recipientEmail) {
        try {
          const kindByType: Record<string, string> = {
            "payment.completed": "payment_received",
            "payment.sent": "payment_sent",
            "security.alert": "security_alert",
            "security.challenge": "security_alert",
            "payout.completed": "payout_refund_notice",
            "refund.created": "payout_refund_notice",
          };
          const result = await deps.email.send({
            to: event.recipientEmail,
            kind: kindByType[eventType] ?? "payment_received",
            subject: defaultEventTitle(event),
            event,
          });
          emailId = result.id;
        } catch {
          // Email fan-out is best-effort in the simulation.
        }
      }

      return { eventId, deliveries, notificationId, emailId };
    },
  };

  return service;
}

export type DeveloperService = ReturnType<typeof createDeveloperService>;

/** Convenience publisher for other services (A04/A05/A06/A07/A08/A09):
 *  `await publishPaymentEvent(service, event)` after money is committed. */
export async function publishPaymentEvent(
  service: DeveloperService,
  event: PaymentDomainEvent,
): Promise<PublishPaymentEventResult> {
  return await service.publishPaymentEvent(event);
}

/** Resolves a user's email for event fan-out (used by publisher callers). */
export async function resolveUserEmail(database: Database, userId: string): Promise<string | null> {
  const [row] = await database
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row?.email ?? null;
}

export { requireAdmin as assertDeveloperAdmin };
