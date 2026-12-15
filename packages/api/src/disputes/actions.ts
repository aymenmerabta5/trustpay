import { ORPCError } from "@orpc/server";
import { createDisputesServiceForRequest } from "@repo/services/application";
import type {
  DisputeActor,
  DisputeEventRecord,
  DisputeRecord,
  DisputeReasonCode,
  DisputeResolution,
} from "@repo/services/disputes";
import { createServiceORPCError } from "../utils/service-error";
import type { DisputesTransportContext } from "./context";

const disputeErrorCodeMap = {
  DISPUTE_NOT_FOUND: "NOT_FOUND",
  DISPUTE_PAYMENT_NOT_FOUND: "NOT_FOUND",
  LEDGER_WALLET_NOT_FOUND: "NOT_FOUND",
  DISPUTE_FORBIDDEN: "FORBIDDEN",
  DISPUTE_RISK_BLOCKED: "FORBIDDEN",
  DISPUTE_INVALID_INPUT: "BAD_REQUEST",
  DISPUTE_INVALID_AMOUNT: "BAD_REQUEST",
  DISPUTE_INVALID_TRANSITION: "CONFLICT",
  DISPUTE_ALREADY_OPEN: "CONFLICT",
  DISPUTE_PAYMENT_NOT_ELIGIBLE: "CONFLICT",
  DISPUTE_RESOLUTION_FAILED: "CONFLICT",
  LEDGER_INSUFFICIENT_FUNDS: "CONFLICT",
  LEDGER_WALLET_INACTIVE: "CONFLICT",
  DISPUTE_PERSISTENCE_FAILED: "INTERNAL_SERVER_ERROR",
  LEDGER_PERSISTENCE_FAILED: "INTERNAL_SERVER_ERROR",
} as const;

async function invokeDispute<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    return createServiceORPCError(error, {
      codeMap: disputeErrorCodeMap,
      fallbackMessage: "The dispute operation failed",
      fallbackCode: "INTERNAL_SERVER_ERROR",
    });
  }
}

function requireActor(context: DisputesTransportContext): DisputeActor {
  const actor = context.paymentsActor ?? context.riskActor ?? null;
  if (!actor?.userId) {
    throw new ORPCError("UNAUTHORIZED", { message: "Authentication is required" });
  }
  return { userId: actor.userId, role: actor.role ?? null };
}

/** Procedure-level admin gate; the service re-checks the same role. */
function requireAdminActor(context: DisputesTransportContext): DisputeActor {
  const actor = requireActor(context);
  if (actor.role !== "admin" && actor.role !== "superAdmin") {
    throw new ORPCError("FORBIDDEN", { message: "Administrator role is required" });
  }
  return actor;
}

function toDisputeDto(record: DisputeRecord) {
  return {
    id: record.id,
    transferId: record.transferId,
    checkoutSessionId: record.checkoutSessionId,
    invoiceId: record.invoiceId,
    merchantId: record.merchantId,
    openedByUserId: record.openedByUserId,
    againstUserId: record.againstUserId,
    currency: record.currency,
    amountMinor: record.amountMinor,
    reasonCode: record.reasonCode,
    status: record.status,
    resolution: record.resolution,
    resolutionNote: record.resolutionNote,
    dueAt: record.dueAt?.toISOString() ?? null,
    resolvedAt: record.resolvedAt?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
  };
}

function toDisputeEventDto(record: DisputeEventRecord) {
  return {
    id: record.id,
    disputeId: record.disputeId,
    actorUserId: record.actorUserId,
    actorKind: record.actorKind,
    eventType: record.eventType,
    body: record.body,
    evidenceUrl: record.evidenceUrl,
    createdAt: record.createdAt.toISOString(),
  };
}

type Call<TContext, TInput> = { context: TContext; input: TInput };

export function createDisputesActions<TContext extends DisputesTransportContext>() {
  return {
    openDispute: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        transferId?: string;
        checkoutSessionId?: string;
        invoiceId?: string;
        amountMinor: number;
        currency: string;
        reasonCode: DisputeReasonCode;
        againstUserId?: string;
        details?: string;
        idempotencyKey?: string;
      }
    >) =>
      await invokeDispute(async () => {
        const actor = requireActor(context);
        const service = createDisputesServiceForRequest();
        const result = await service.openDispute(actor, {
          ...(input.transferId !== undefined ? { transferId: input.transferId } : {}),
          ...(input.checkoutSessionId !== undefined
            ? { checkoutSessionId: input.checkoutSessionId }
            : {}),
          ...(input.invoiceId !== undefined ? { invoiceId: input.invoiceId } : {}),
          amountMinor: input.amountMinor,
          currency: input.currency,
          reasonCode: input.reasonCode,
          ...(input.againstUserId !== undefined ? { againstUserId: input.againstUserId } : {}),
          ...(input.details !== undefined ? { details: input.details } : {}),
          ...(input.idempotencyKey !== undefined ? { idempotencyKey: input.idempotencyKey } : {}),
        });
        return toDisputeDto(result);
      }),
    listDisputes: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        limit?: number;
        cursor?: string;
        role?: "opener" | "against" | "merchant" | "all";
        status?: string;
      }
    >) =>
      await invokeDispute(async () => {
        const actor = requireActor(context);
        const service = createDisputesServiceForRequest();
        const page = await service.listDisputes(actor, {
          ...(input.role ? { role: input.role } : {}),
          ...(input.status ? { status: input.status } : {}),
          ...(input.limit !== undefined ? { limit: input.limit } : {}),
          ...(input.cursor ? { cursor: input.cursor } : {}),
        });
        return { items: page.items.map(toDisputeDto), nextCursor: page.nextCursor };
      }),
    getDispute: async ({ context, input }: Call<TContext, { disputeId: string }>) =>
      await invokeDispute(async () => {
        const actor = requireActor(context);
        const service = createDisputesServiceForRequest();
        return toDisputeDto(await service.getDispute(actor, input.disputeId));
      }),
    submitEvidence: async ({
      context,
      input,
    }: Call<TContext, { disputeId: string; body: string; evidenceUrl?: string }>) =>
      await invokeDispute(async () => {
        const actor = requireActor(context);
        const service = createDisputesServiceForRequest();
        const result = await service.submitEvidence(actor, input.disputeId, {
          body: input.body,
          ...(input.evidenceUrl !== undefined ? { evidenceUrl: input.evidenceUrl } : {}),
        });
        return toDisputeEventDto(result);
      }),
    addDisputeMessage: async ({
      context,
      input,
    }: Call<TContext, { disputeId: string; body: string }>) =>
      await invokeDispute(async () => {
        const actor = requireActor(context);
        const service = createDisputesServiceForRequest();
        const result = await service.addDisputeMessage(actor, input.disputeId, input.body);
        return toDisputeEventDto(result);
      }),
    escalateDispute: async ({
      context,
      input,
    }: Call<TContext, { disputeId: string; reason?: string }>) =>
      await invokeDispute(async () => {
        const actor = requireActor(context);
        const service = createDisputesServiceForRequest();
        const result = await service.escalateDispute(actor, input.disputeId, input.reason);
        return toDisputeDto(result);
      }),
    withdrawDispute: async ({
      context,
      input,
    }: Call<TContext, { disputeId: string; reason?: string }>) =>
      await invokeDispute(async () => {
        const actor = requireActor(context);
        const service = createDisputesServiceForRequest();
        const result = await service.withdrawDispute(actor, input.disputeId, input.reason);
        return toDisputeDto(result);
      }),
    resolveDispute: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        disputeId: string;
        resolution: DisputeResolution;
        resolutionNote?: string;
        amountMinor?: number;
      }
    >) =>
      await invokeDispute(async () => {
        const actor = requireActor(context);
        const service = createDisputesServiceForRequest();
        const result = await service.resolveDispute(actor, input.disputeId, {
          resolution: input.resolution,
          ...(input.resolutionNote !== undefined ? { resolutionNote: input.resolutionNote } : {}),
          ...(input.amountMinor !== undefined ? { amountMinor: input.amountMinor } : {}),
        });
        return toDisputeDto(result);
      }),
    listDisputeEvents: async ({
      context,
      input,
    }: Call<TContext, { disputeId: string; limit?: number; cursor?: string }>) =>
      await invokeDispute(async () => {
        const actor = requireActor(context);
        const service = createDisputesServiceForRequest();
        const page = await service.listDisputeEvents(actor, input.disputeId, {
          ...(input.limit !== undefined ? { limit: input.limit } : {}),
          ...(input.cursor ? { cursor: input.cursor } : {}),
        });
        return { items: page.items.map(toDisputeEventDto), nextCursor: page.nextCursor };
      }),
    getDisputeMetrics: async ({ context, input }: Call<TContext, { days?: number }>) =>
      await invokeDispute(async () => {
        const actor = requireAdminActor(context);
        const service = createDisputesServiceForRequest();
        return await service.getMetrics(
          actor,
          input.days !== undefined ? { days: input.days } : {},
        );
      }),
    exportDisputeAudit: async ({ context, input }: Call<TContext, { disputeId: string }>) =>
      await invokeDispute(async () => {
        const actor = requireActor(context);
        const service = createDisputesServiceForRequest();
        return await service.getDisputeAuditProjection(actor, input.disputeId);
      }),
  };
}
