import { ORPCError } from "@orpc/server";
import {
  createTransfersServiceForRequest,
  type PaymentRequestRecord,
  type SendTransferResult,
  type TransferActor,
  type TransferRecord,
} from "@repo/services/transfers";
import { createServiceORPCError } from "../utils/service-error";
import type { TransfersTransportContext } from "./context";

const transferErrorCodeMap = {
  TRANSFER_RECIPIENT_NOT_FOUND: "NOT_FOUND",
  TRANSFER_NOT_FOUND: "NOT_FOUND",
  TRANSFER_REQUEST_NOT_FOUND: "NOT_FOUND",
  TRANSFER_WALLET_NOT_FOUND: "NOT_FOUND",
  TRANSFER_FORBIDDEN: "FORBIDDEN",
  TRANSFER_RECIPIENT_BLOCKED: "FORBIDDEN",
  TRANSFER_RISK_BLOCKED: "FORBIDDEN",
  TRANSFER_SELF_TRANSFER: "BAD_REQUEST",
  TRANSFER_SELF_REQUEST: "BAD_REQUEST",
  TRANSFER_INVALID_AMOUNT: "BAD_REQUEST",
  TRANSFER_INVALID_CURRENCY: "BAD_REQUEST",
  TRANSFER_INVALID_INPUT: "BAD_REQUEST",
  TRANSFER_FX_PAIR_UNSUPPORTED: "BAD_REQUEST",
  TRANSFER_INSUFFICIENT_FUNDS: "CONFLICT",
  TRANSFER_NOT_CANCELLABLE: "CONFLICT",
  TRANSFER_NOT_CONFIRMABLE: "CONFLICT",
  TRANSFER_REQUEST_NOT_PAYABLE: "CONFLICT",
  TRANSFER_REQUEST_ALREADY_PAID: "CONFLICT",
  TRANSFER_REQUEST_EXPIRED: "CONFLICT",
  TRANSFER_CHALLENGE_REQUIRED: "CONFLICT",
  TRANSFER_PAYMENT_HELD: "CONFLICT",
  TRANSFER_PERSISTENCE_FAILED: "INTERNAL_SERVER_ERROR",
  LEDGER_INSUFFICIENT_FUNDS: "CONFLICT",
  LEDGER_WALLET_NOT_FOUND: "NOT_FOUND",
  LEDGER_WALLET_INACTIVE: "CONFLICT",
  LEDGER_PERSISTENCE_FAILED: "INTERNAL_SERVER_ERROR",
} as const;

async function invokeTransfer<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    return createServiceORPCError(error, {
      codeMap: transferErrorCodeMap,
      fallbackMessage: "The transfer operation failed",
      fallbackCode: "INTERNAL_SERVER_ERROR",
    });
  }
}

function requireActor(context: TransfersTransportContext): TransferActor {
  const actor = context.paymentsActor ?? context.riskActor ?? null;
  if (!actor?.userId) {
    throw new ORPCError("UNAUTHORIZED", { message: "Authentication is required" });
  }
  return { userId: actor.userId, role: actor.role ?? null };
}

function toTransferDto(record: TransferRecord | SendTransferResult) {
  return {
    id: record.id,
    senderUserId: record.senderUserId,
    recipientUserId: record.recipientUserId,
    recipientIdentifier: record.recipientIdentifier,
    currency: record.currency,
    amountMinor: record.amountMinor,
    feeMinor: record.feeMinor,
    netMinor: record.netMinor,
    status: record.status,
    note: record.note,
    idempotencyKey: record.idempotencyKey,
    ledgerTransactionId: record.ledgerTransactionId,
    riskDecision: record.riskDecision,
    createdAt: record.createdAt.toISOString(),
    completedAt: record.completedAt?.toISOString() ?? null,
    ...("challengeRequired" in record && record.challengeRequired !== undefined
      ? { challengeRequired: record.challengeRequired }
      : {}),
    ...("holdId" in record && record.holdId !== undefined ? { holdId: record.holdId } : {}),
  };
}

function toPaymentRequestDto(record: PaymentRequestRecord) {
  return {
    id: record.id,
    requesterUserId: record.requesterUserId,
    payerUserId: record.payerUserId,
    payerIdentifier: record.payerIdentifier,
    currency: record.currency,
    amountMinor: record.amountMinor,
    feeMinor: record.feeMinor,
    note: record.note,
    status: record.status,
    expiresAt: record.expiresAt?.toISOString() ?? null,
    paidTransferId: record.paidTransferId,
    createdAt: record.createdAt.toISOString(),
    token: record.token,
  };
}

type Call<TContext, TInput> = { context: TContext; input: TInput };

export function createTransfersActions<TContext extends TransfersTransportContext>() {
  return {
    sendTransfer: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        recipientIdentifier: string;
        amountMinor: number;
        currency: string;
        recipientCurrency?: string;
        note?: string;
        idempotencyKey: string;
        escrowHold?: boolean;
        stepUpCompleted?: boolean;
      }
    >) =>
      await invokeTransfer(async () => {
        const actor = requireActor(context);
        const service = createTransfersServiceForRequest();
        const result = await service.sendTransfer(actor, {
          recipientIdentifier: input.recipientIdentifier,
          amountMinor: input.amountMinor,
          currency: input.currency,
          ...(input.recipientCurrency ? { recipientCurrency: input.recipientCurrency } : {}),
          ...(input.note !== undefined ? { note: input.note } : {}),
          idempotencyKey: input.idempotencyKey,
          ...(input.escrowHold !== undefined ? { escrowHold: input.escrowHold } : {}),
          ...(input.stepUpCompleted !== undefined
            ? { stepUpCompleted: input.stepUpCompleted }
            : {}),
        });
        return toTransferDto(result);
      }),
    getTransfer: async ({ context, input }: Call<TContext, { transferId: string }>) =>
      await invokeTransfer(async () => {
        const actor = requireActor(context);
        const service = createTransfersServiceForRequest();
        return toTransferDto(await service.getTransfer(actor, input.transferId));
      }),
    listTransfers: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        limit?: number;
        cursor?: string;
        direction?: "sent" | "received" | "all";
        currency?: string;
        status?: string;
      }
    >) =>
      await invokeTransfer(async () => {
        const actor = requireActor(context);
        const service = createTransfersServiceForRequest();
        const page = await service.listTransfers(actor, {
          ...(input.direction ? { direction: input.direction } : {}),
          ...(input.currency ? { currency: input.currency } : {}),
          ...(input.status ? { status: input.status } : {}),
          ...(input.limit !== undefined ? { limit: input.limit } : {}),
          ...(input.cursor ? { cursor: input.cursor } : {}),
        });
        return { items: page.items.map(toTransferDto), nextCursor: page.nextCursor };
      }),
    cancelTransfer: async ({ context, input }: Call<TContext, { transferId: string }>) =>
      await invokeTransfer(async () => {
        const actor = requireActor(context);
        const service = createTransfersServiceForRequest();
        return toTransferDto(await service.cancelTransfer(actor, input.transferId));
      }),
    confirmTransfer: async ({ context, input }: Call<TContext, { transferId: string }>) =>
      await invokeTransfer(async () => {
        const actor = requireActor(context);
        const service = createTransfersServiceForRequest();
        return toTransferDto(await service.confirmTransfer(actor, input.transferId));
      }),
  };
}

export function createRequestsActions<TContext extends TransfersTransportContext>() {
  return {
    createPaymentRequest: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        payerIdentifier?: string;
        amountMinor: number;
        currency: string;
        note?: string;
        expiresAt?: string;
        idempotencyKey?: string;
      }
    >) =>
      await invokeTransfer(async () => {
        const actor = requireActor(context);
        const service = createTransfersServiceForRequest();
        const result = await service.createPaymentRequest(actor, {
          ...(input.payerIdentifier !== undefined
            ? { payerIdentifier: input.payerIdentifier }
            : {}),
          amountMinor: input.amountMinor,
          currency: input.currency,
          ...(input.note !== undefined ? { note: input.note } : {}),
          ...(input.expiresAt ? { expiresAt: new Date(input.expiresAt) } : {}),
          ...(input.idempotencyKey !== undefined ? { idempotencyKey: input.idempotencyKey } : {}),
        });
        return toPaymentRequestDto(result);
      }),
    listPaymentRequests: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        limit?: number;
        cursor?: string;
        role?: "requester" | "payer" | "all";
        status?: string;
      }
    >) =>
      await invokeTransfer(async () => {
        const actor = requireActor(context);
        const service = createTransfersServiceForRequest();
        const page = await service.listPaymentRequests(actor, {
          ...(input.role ? { role: input.role } : {}),
          ...(input.status ? { status: input.status } : {}),
          ...(input.limit !== undefined ? { limit: input.limit } : {}),
          ...(input.cursor ? { cursor: input.cursor } : {}),
        });
        return { items: page.items.map(toPaymentRequestDto), nextCursor: page.nextCursor };
      }),
    getPaymentRequest: async ({ context, input }: Call<TContext, { requestId: string }>) =>
      await invokeTransfer(async () => {
        const actor = requireActor(context);
        const service = createTransfersServiceForRequest();
        return toPaymentRequestDto(await service.getPaymentRequest(actor, input.requestId));
      }),
    payPaymentRequest: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        requestId: string;
        idempotencyKey: string;
        stepUpCompleted?: boolean;
      }
    >) =>
      await invokeTransfer(async () => {
        const actor = requireActor(context);
        const service = createTransfersServiceForRequest();
        const result = await service.payPaymentRequest(actor, {
          requestId: input.requestId,
          idempotencyKey: input.idempotencyKey,
          ...(input.stepUpCompleted !== undefined
            ? { stepUpCompleted: input.stepUpCompleted }
            : {}),
        });
        return { request: toPaymentRequestDto(result.request), transferId: result.transferId };
      }),
    declinePaymentRequest: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        requestId: string;
        reason?: string;
      }
    >) =>
      await invokeTransfer(async () => {
        const actor = requireActor(context);
        const service = createTransfersServiceForRequest();
        return toPaymentRequestDto(
          await service.declinePaymentRequest(actor, {
            requestId: input.requestId,
            ...(input.reason !== undefined ? { reason: input.reason } : {}),
          }),
        );
      }),
    cancelPaymentRequest: async ({ context, input }: Call<TContext, { requestId: string }>) =>
      await invokeTransfer(async () => {
        const actor = requireActor(context);
        const service = createTransfersServiceForRequest();
        return toPaymentRequestDto(await service.cancelPaymentRequest(actor, input.requestId));
      }),
  };
}
