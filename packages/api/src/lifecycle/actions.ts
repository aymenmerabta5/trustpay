import { ORPCError } from "@orpc/server";
import {
  createLifecycleServiceForRequest,
  type LifecycleActor,
  type RecurringRecord,
  type RefundRecord,
} from "@repo/services/lifecycle";
import { createServiceORPCError } from "../utils/service-error";
import type { LifecycleTransportContext } from "./context";

const lifecycleErrorCodeMap = {
  LIFECYCLE_NOT_FOUND: "NOT_FOUND",
  REFUND_PAYMENT_NOT_FOUND: "NOT_FOUND",
  RECURRING_MERCHANT_NOT_FOUND: "NOT_FOUND",
  REFUND_WALLET_NOT_FOUND: "NOT_FOUND",
  LIFECYCLE_FORBIDDEN: "FORBIDDEN",
  REFUND_RISK_BLOCKED: "FORBIDDEN",
  LIFECYCLE_INVALID_INPUT: "BAD_REQUEST",
  LIFECYCLE_INVALID_AMOUNT: "BAD_REQUEST",
  LIFECYCLE_INVALID_CURRENCY: "BAD_REQUEST",
  REFUND_EXCEEDS_CAPTURED: "CONFLICT",
  REFUND_DISPUTED: "CONFLICT",
  REFUND_NOT_REVIEWABLE: "CONFLICT",
  REFUND_PAYMENT_NOT_ELIGIBLE: "CONFLICT",
  REFUND_INSUFFICIENT_FUNDS: "CONFLICT",
  LIFECYCLE_INVALID_STATE: "CONFLICT",
  LIFECYCLE_PERSISTENCE_FAILED: "INTERNAL_SERVER_ERROR",
  LEDGER_INSUFFICIENT_FUNDS: "CONFLICT",
  LEDGER_WALLET_NOT_FOUND: "NOT_FOUND",
  LEDGER_WALLET_INACTIVE: "CONFLICT",
  LEDGER_PERSISTENCE_FAILED: "INTERNAL_SERVER_ERROR",
} as const;

async function invokeLifecycle<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    return createServiceORPCError(error, {
      codeMap: lifecycleErrorCodeMap,
      fallbackMessage: "The lifecycle operation failed",
      fallbackCode: "INTERNAL_SERVER_ERROR",
    });
  }
}

function requireActor(context: LifecycleTransportContext): LifecycleActor {
  const actor = context.paymentsActor ?? context.riskActor ?? null;
  if (!actor?.userId) {
    throw new ORPCError("UNAUTHORIZED", { message: "Authentication is required" });
  }
  return { userId: actor.userId, role: actor.role ?? null };
}

function toRefundDto(record: RefundRecord) {
  return {
    id: record.id,
    transferId: record.transferId,
    checkoutSessionId: record.checkoutSessionId,
    invoiceId: record.invoiceId,
    merchantId: record.merchantId,
    requesterUserId: record.requesterUserId,
    currency: record.currency,
    amountMinor: record.amountMinor,
    feeReversalMinor: record.feeReversalMinor,
    status: record.status,
    reason: record.reason,
    ledgerTransactionId: record.ledgerTransactionId,
    createdAt: record.createdAt.toISOString(),
    completedAt: record.completedAt?.toISOString() ?? null,
  };
}

function toRecurringDto(record: RecurringRecord) {
  return {
    id: record.id,
    payerUserId: record.payerUserId,
    merchantId: record.merchantId,
    productId: record.productId,
    currency: record.currency,
    amountMinor: record.amountMinor,
    feeMinor: record.feeMinor,
    interval: record.interval,
    status: record.status,
    nextRunAt: record.nextRunAt?.toISOString() ?? null,
    lastRunAt: record.lastRunAt?.toISOString() ?? null,
    endAt: record.endAt?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    runs: (record.runs ?? []).map((run) => ({
      id: run.id,
      transferId: run.transferId,
      recurringId: run.recurringId,
      scheduledFor: run.scheduledFor,
      status: run.status,
      amountMinor: run.amountMinor,
      feeMinor: run.feeMinor,
      netMinor: run.netMinor,
      ledgerTransactionId: run.ledgerTransactionId,
      reason: run.reason,
      at: run.at,
    })),
  };
}

type Call<TContext, TInput> = { context: TContext; input: TInput };

export function createRefundsActions<TContext extends LifecycleTransportContext>() {
  return {
    requestRefund: async ({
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
        reason?: string;
        idempotencyKey: string;
      }
    >) =>
      await invokeLifecycle(async () => {
        const actor = requireActor(context);
        const service = createLifecycleServiceForRequest();
        const result = await service.requestRefund(actor, {
          ...(input.transferId ? { transferId: input.transferId } : {}),
          ...(input.checkoutSessionId ? { checkoutSessionId: input.checkoutSessionId } : {}),
          ...(input.invoiceId ? { invoiceId: input.invoiceId } : {}),
          amountMinor: input.amountMinor,
          currency: input.currency,
          ...(input.reason !== undefined ? { reason: input.reason } : {}),
          idempotencyKey: input.idempotencyKey,
        });
        return toRefundDto(result);
      }),
    listRefunds: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        limit?: number;
        cursor?: string;
        role?: "requester" | "merchant" | "all";
        status?: string;
      }
    >) =>
      await invokeLifecycle(async () => {
        const actor = requireActor(context);
        const service = createLifecycleServiceForRequest();
        const page = await service.listRefunds(actor, {
          ...(input.role ? { role: input.role } : {}),
          ...(input.status ? { status: input.status } : {}),
          ...(input.limit !== undefined ? { limit: input.limit } : {}),
          ...(input.cursor ? { cursor: input.cursor } : {}),
        });
        return { items: page.items.map(toRefundDto), nextCursor: page.nextCursor };
      }),
    getRefund: async ({ context, input }: Call<TContext, { refundId: string }>) =>
      await invokeLifecycle(async () => {
        const actor = requireActor(context);
        const service = createLifecycleServiceForRequest();
        return toRefundDto(await service.getRefund(actor, input.refundId));
      }),
    approveRefund: async ({
      context,
      input,
    }: Call<TContext, { refundId: string; feeReversalMinor?: number }>) =>
      await invokeLifecycle(async () => {
        const actor = requireActor(context);
        const service = createLifecycleServiceForRequest();
        return toRefundDto(
          await service.approveRefund(actor, {
            refundId: input.refundId,
            ...(input.feeReversalMinor !== undefined
              ? { feeReversalMinor: input.feeReversalMinor }
              : {}),
          }),
        );
      }),
    rejectRefund: async ({
      context,
      input,
    }: Call<TContext, { refundId: string; reason?: string }>) =>
      await invokeLifecycle(async () => {
        const actor = requireActor(context);
        const service = createLifecycleServiceForRequest();
        return toRefundDto(
          await service.rejectRefund(actor, {
            refundId: input.refundId,
            ...(input.reason !== undefined ? { reason: input.reason } : {}),
          }),
        );
      }),
  };
}

export function createRecurringActions<TContext extends LifecycleTransportContext>() {
  return {
    createRecurring: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        merchantId: string;
        productId?: string;
        amountMinor: number;
        currency: string;
        interval: "day" | "week" | "month" | "year";
        startAt?: string;
        endAt?: string;
        idempotencyKey: string;
      }
    >) =>
      await invokeLifecycle(async () => {
        const actor = requireActor(context);
        const service = createLifecycleServiceForRequest();
        const result = await service.createRecurring(actor, {
          merchantId: input.merchantId,
          ...(input.productId ? { productId: input.productId } : {}),
          amountMinor: input.amountMinor,
          currency: input.currency,
          interval: input.interval,
          ...(input.startAt ? { startAt: new Date(input.startAt) } : {}),
          ...(input.endAt ? { endAt: new Date(input.endAt) } : {}),
          idempotencyKey: input.idempotencyKey,
        });
        return toRecurringDto(result);
      }),
    listRecurring: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        limit?: number;
        cursor?: string;
        role?: "payer" | "merchant" | "all";
        status?: string;
      }
    >) =>
      await invokeLifecycle(async () => {
        const actor = requireActor(context);
        const service = createLifecycleServiceForRequest();
        const page = await service.listRecurring(actor, {
          ...(input.role ? { role: input.role } : {}),
          ...(input.status ? { status: input.status } : {}),
          ...(input.limit !== undefined ? { limit: input.limit } : {}),
          ...(input.cursor ? { cursor: input.cursor } : {}),
        });
        return { items: page.items.map(toRecurringDto), nextCursor: page.nextCursor };
      }),
    getRecurring: async ({ context, input }: Call<TContext, { recurringId: string }>) =>
      await invokeLifecycle(async () => {
        const actor = requireActor(context);
        const service = createLifecycleServiceForRequest();
        return toRecurringDto(await service.getRecurring(actor, input.recurringId));
      }),
    pauseRecurring: async ({ context, input }: Call<TContext, { recurringId: string }>) =>
      await invokeLifecycle(async () => {
        const actor = requireActor(context);
        const service = createLifecycleServiceForRequest();
        return toRecurringDto(await service.pauseRecurring(actor, input.recurringId));
      }),
    resumeRecurring: async ({ context, input }: Call<TContext, { recurringId: string }>) =>
      await invokeLifecycle(async () => {
        const actor = requireActor(context);
        const service = createLifecycleServiceForRequest();
        return toRecurringDto(await service.resumeRecurring(actor, input.recurringId));
      }),
    cancelRecurring: async ({ context, input }: Call<TContext, { recurringId: string }>) =>
      await invokeLifecycle(async () => {
        const actor = requireActor(context);
        const service = createLifecycleServiceForRequest();
        return toRecurringDto(await service.cancelRecurring(actor, input.recurringId));
      }),
  };
}
