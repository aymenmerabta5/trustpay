import { orpcClient } from "@/lib/orpc";
import type { RecurringIntervalValue, RecurringItem, RefundItem } from "./models";

export function requestRefund(input: {
  transferId?: string;
  checkoutSessionId?: string;
  invoiceId?: string;
  amountMinor: number;
  currency: string;
  reason?: string;
  idempotencyKey: string;
}): Promise<RefundItem> {
  return orpcClient.payments.refunds.requestRefund({
    ...(input.transferId ? { transferId: input.transferId } : {}),
    ...(input.checkoutSessionId ? { checkoutSessionId: input.checkoutSessionId } : {}),
    ...(input.invoiceId ? { invoiceId: input.invoiceId } : {}),
    amountMinor: input.amountMinor,
    currency: input.currency,
    ...(input.reason ? { reason: input.reason } : {}),
    idempotencyKey: input.idempotencyKey,
  });
}

export function approveRefund(refundId: string): Promise<RefundItem> {
  return orpcClient.payments.refunds.approveRefund({ refundId });
}

export function rejectRefund(refundId: string): Promise<RefundItem> {
  return orpcClient.payments.refunds.rejectRefund({ refundId });
}

export function createRecurring(input: {
  merchantId: string;
  amountMinor: number;
  currency: string;
  interval: RecurringIntervalValue;
  idempotencyKey: string;
}): Promise<RecurringItem> {
  return orpcClient.payments.recurring.createRecurring({
    merchantId: input.merchantId,
    amountMinor: input.amountMinor,
    currency: input.currency,
    interval: input.interval,
    idempotencyKey: input.idempotencyKey,
  });
}

export function pauseRecurring(recurringId: string): Promise<RecurringItem> {
  return orpcClient.payments.recurring.pauseRecurring({ recurringId });
}

export function resumeRecurring(recurringId: string): Promise<RecurringItem> {
  return orpcClient.payments.recurring.resumeRecurring({ recurringId });
}

export function cancelRecurring(recurringId: string): Promise<RecurringItem> {
  return orpcClient.payments.recurring.cancelRecurring({ recurringId });
}
