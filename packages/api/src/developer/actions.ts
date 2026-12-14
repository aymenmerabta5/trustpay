import { ORPCError } from "@orpc/server";
import { createDeveloperService, type DeveloperService } from "@repo/services/developer";
import type { PaymentsActor } from "@repo/services/ledger";
import { createServiceORPCError } from "../utils/service-error";
import type { DeveloperTransportContext } from "./context";

const developerErrorCodeMap = {
  DEVELOPER_UNAUTHENTICATED: "UNAUTHORIZED",
  DEVELOPER_FORBIDDEN: "FORBIDDEN",
  DEVELOPER_NOT_FOUND: "NOT_FOUND",
  DEVELOPER_INVALID_INPUT: "BAD_REQUEST",
  DEVELOPER_CONFLICT: "CONFLICT",
  DEVELOPER_PERSISTENCE_FAILED: "INTERNAL_SERVER_ERROR",
} as const;

type Call<TContext, TInput> = { context: TContext; input: TInput };

function actorFromContext(context: DeveloperTransportContext): PaymentsActor {
  const actor = context.paymentsActor ?? context.riskActor ?? null;
  if (!actor?.userId) {
    throw new ORPCError("UNAUTHORIZED", { message: "Authentication is required" });
  }
  return actor;
}

function createService(): DeveloperService {
  return createDeveloperService();
}

async function invoke<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    return createServiceORPCError(error, {
      codeMap: developerErrorCodeMap,
      fallbackMessage: "The developer operation failed",
    });
  }
}

function apiKeyDto(key: Awaited<ReturnType<DeveloperService["listApiKeys"]>>["items"][number]) {
  return {
    id: key.id,
    name: key.name,
    keyPrefix: key.keyPrefix,
    scopes: key.scopes,
    status: key.status,
    lastUsedAt: key.lastUsedAt?.toISOString() ?? null,
    expiresAt: key.expiresAt?.toISOString() ?? null,
    createdAt: key.createdAt.toISOString(),
  };
}

function webhookDto(
  endpoint: Awaited<ReturnType<DeveloperService["listWebhooks"]>>["items"][number],
) {
  return {
    id: endpoint.id,
    url: endpoint.url,
    description: endpoint.description,
    events: endpoint.events,
    status: endpoint.status,
    createdAt: endpoint.createdAt.toISOString(),
  };
}

function deliveryDto(
  delivery: Awaited<ReturnType<DeveloperService["listWebhookDeliveries"]>>["items"][number],
) {
  return {
    id: delivery.id,
    endpointId: delivery.endpointId,
    eventType: delivery.eventType,
    status: delivery.status,
    attempts: delivery.attempts,
    responseCode: delivery.responseCode,
    lastError: delivery.lastError,
    deliveredAt: delivery.deliveredAt?.toISOString() ?? null,
    createdAt: delivery.createdAt.toISOString(),
  };
}

export function createDeveloperActions<TContext extends DeveloperTransportContext>() {
  return {
    listApiKeys: async ({ context, input }: Call<TContext, { limit?: number; cursor?: string }>) =>
      await invoke(async () => {
        const actor = actorFromContext(context);
        const page = await createService().listApiKeys(actor, input);
        return { items: page.items.map(apiKeyDto), nextCursor: page.nextCursor };
      }),

    createApiKey: async ({
      context,
      input,
    }: Call<TContext, { name: string; scopes?: string[]; expiresAt?: string }>) =>
      await invoke(async () => {
        const actor = actorFromContext(context);
        const created = await createService().createApiKey(actor, {
          name: input.name,
          scopes: input.scopes,
          expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        });
        return { apiKey: apiKeyDto(created.apiKey), secret: created.secret };
      }),

    revokeApiKey: async ({ context, input }: Call<TContext, { keyId: string }>) =>
      await invoke(async () => {
        const actor = actorFromContext(context);
        return apiKeyDto(await createService().revokeApiKey(actor, input.keyId));
      }),

    rotateApiKey: async ({ context, input }: Call<TContext, { keyId: string }>) =>
      await invoke(async () => {
        const actor = actorFromContext(context);
        const rotated = await createService().rotateApiKey(actor, input.keyId);
        return { apiKey: apiKeyDto(rotated.apiKey), secret: rotated.secret };
      }),

    listWebhooks: async ({ context, input }: Call<TContext, { limit?: number; cursor?: string }>) =>
      await invoke(async () => {
        const actor = actorFromContext(context);
        const page = await createService().listWebhooks(actor, input);
        return { items: page.items.map(webhookDto), nextCursor: page.nextCursor };
      }),

    createWebhook: async ({
      context,
      input,
    }: Call<TContext, { url: string; description?: string; events?: string[] }>) =>
      await invoke(async () => {
        const actor = actorFromContext(context);
        const created = await createService().createWebhook(actor, input);
        return { ...webhookDto(created.endpoint), signingSecret: created.signingSecret };
      }),

    updateWebhook: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        endpointId: string;
        url?: string;
        description?: string;
        events?: string[];
        status?: "active" | "disabled";
      }
    >) =>
      await invoke(async () => {
        const actor = actorFromContext(context);
        const { endpointId, ...patch } = input;
        return webhookDto(await createService().updateWebhook(actor, endpointId, patch));
      }),

    deleteWebhook: async ({ context, input }: Call<TContext, { endpointId: string }>) =>
      await invoke(async () => {
        const actor = actorFromContext(context);
        return { deleted: await createService().deleteWebhook(actor, input.endpointId) };
      }),

    listWebhookDeliveries: async ({
      context,
      input,
    }: Call<TContext, { endpointId: string; limit?: number; cursor?: string }>) =>
      await invoke(async () => {
        const actor = actorFromContext(context);
        const { endpointId, ...pageInput } = input;
        const page = await createService().listWebhookDeliveries(actor, endpointId, pageInput);
        return { items: page.items.map(deliveryDto), nextCursor: page.nextCursor };
      }),

    retryWebhookDelivery: async ({ context, input }: Call<TContext, { deliveryId: string }>) =>
      await invoke(async () => {
        const actor = actorFromContext(context);
        return deliveryDto(await createService().retryWebhookDelivery(actor, input.deliveryId));
      }),
  };
}

export function createStatementsActions<TContext extends DeveloperTransportContext>() {
  return {
    listStatements: async ({
      context,
      input,
    }: Call<
      TContext,
      { currency?: string; year?: number; month?: number; limit?: number; cursor?: string }
    >) =>
      await invoke(async () => {
        const actor = actorFromContext(context);
        const page = await createService().listStatements(actor, input);
        return {
          items: page.items.map((summary) => ({
            id: summary.id,
            currency: summary.currency,
            periodStart: summary.periodStart.toISOString(),
            periodEnd: summary.periodEnd.toISOString(),
            openingMinor: summary.openingMinor,
            closingMinor: summary.closingMinor,
            entryCount: summary.entryCount,
          })),
          nextCursor: page.nextCursor,
        };
      }),

    getStatement: async ({
      context,
      input,
    }: Call<TContext, { statementId: string; from?: string; to?: string }>) =>
      await invoke(async () => {
        const actor = actorFromContext(context);
        const detail = await createService().getStatement(actor, {
          statementId: input.statementId,
          from: input.from ? new Date(input.from) : undefined,
          to: input.to ? new Date(input.to) : undefined,
        });
        return {
          id: detail.id,
          walletId: detail.walletId,
          currency: detail.currency,
          from: detail.from.toISOString(),
          to: detail.to.toISOString(),
          openingMinor: detail.openingMinor,
          closingMinor: detail.closingMinor,
          totalsMinor: detail.totalsMinor,
          lines: detail.lines.map((line) => ({
            id: line.id,
            createdAt: line.createdAt.toISOString(),
            kind: line.kind,
            amountMinor: line.amountMinor,
            balanceAfterMinor: line.balanceAfterMinor,
            referenceType: line.referenceType,
          })),
        };
      }),

    getReceipt: async ({ context, input }: Call<TContext, { paymentId: string }>) =>
      await invoke(async () => {
        const actor = actorFromContext(context);
        const receipt = await createService().getReceipt(actor, input.paymentId);
        return {
          paymentId: receipt.paymentId,
          kind: receipt.kind,
          currency: receipt.currency,
          createdAt: receipt.createdAt.toISOString(),
          referenceType: receipt.referenceType,
          referenceId: receipt.referenceId,
          lines: receipt.lines,
        };
      }),

    exportStatement: async ({
      context,
      input,
    }: Call<TContext, { currency: string; from: string; to: string; format: "csv" | "json" }>) =>
      await invoke(async () => {
        const actor = actorFromContext(context);
        return await createService().exportStatement(actor, {
          currency: input.currency,
          from: new Date(input.from),
          to: new Date(input.to),
          format: input.format,
        });
      }),
  };
}
