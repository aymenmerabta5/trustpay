import { orpcClient } from "@/lib/orpc";
import type { PaymentRequestItem, TransferItem } from "./models";

export interface SendTransferMutationInput {
  recipientIdentifier: string;
  amountMinor: number;
  currency: string;
  recipientCurrency?: string;
  note?: string;
  idempotencyKey: string;
  escrowHold?: boolean;
  stepUpCompleted?: boolean;
}

export function sendTransfer(input: SendTransferMutationInput): Promise<TransferItem> {
  return orpcClient.payments.transfers.sendTransfer({
    recipientIdentifier: input.recipientIdentifier,
    amountMinor: input.amountMinor,
    currency: input.currency,
    ...(input.recipientCurrency ? { recipientCurrency: input.recipientCurrency } : {}),
    ...(input.note ? { note: input.note } : {}),
    idempotencyKey: input.idempotencyKey,
    ...(input.escrowHold !== undefined ? { escrowHold: input.escrowHold } : {}),
    ...(input.stepUpCompleted !== undefined ? { stepUpCompleted: input.stepUpCompleted } : {}),
  });
}

export function cancelTransfer(transferId: string): Promise<TransferItem> {
  return orpcClient.payments.transfers.cancelTransfer({ transferId });
}

export function confirmTransfer(transferId: string): Promise<TransferItem> {
  return orpcClient.payments.transfers.confirmTransfer({ transferId });
}

export interface CreatePaymentRequestMutationInput {
  payerIdentifier?: string;
  amountMinor: number;
  currency: string;
  note?: string;
  expiresAt?: string;
  idempotencyKey?: string;
}

export function createPaymentRequest(
  input: CreatePaymentRequestMutationInput,
): Promise<PaymentRequestItem> {
  return orpcClient.payments.requests.createPaymentRequest({
    ...(input.payerIdentifier ? { payerIdentifier: input.payerIdentifier } : {}),
    amountMinor: input.amountMinor,
    currency: input.currency,
    ...(input.note ? { note: input.note } : {}),
    ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}),
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

export function payPaymentRequest(input: {
  requestId: string;
  idempotencyKey: string;
  stepUpCompleted?: boolean;
}): Promise<{ request: PaymentRequestItem; transferId: string }> {
  return orpcClient.payments.requests.payPaymentRequest({
    requestId: input.requestId,
    idempotencyKey: input.idempotencyKey,
    ...(input.stepUpCompleted !== undefined ? { stepUpCompleted: input.stepUpCompleted } : {}),
  });
}

export function declinePaymentRequest(input: {
  requestId: string;
  reason?: string;
}): Promise<PaymentRequestItem> {
  return orpcClient.payments.requests.declinePaymentRequest({
    requestId: input.requestId,
    ...(input.reason ? { reason: input.reason } : {}),
  });
}

export function cancelPaymentRequest(requestId: string): Promise<PaymentRequestItem> {
  return orpcClient.payments.requests.cancelPaymentRequest({ requestId });
}
