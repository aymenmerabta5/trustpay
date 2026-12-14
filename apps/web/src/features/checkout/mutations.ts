import { orpcClient } from "@/lib/orpc";
import type { CheckoutSessionItem, PaymentLinkItem } from "./models";

export function createPaymentLink(input: {
  title: string;
  description?: string;
  amountMinor?: number;
  currency: string;
  oneTime?: boolean;
  expiresAt?: string;
}): Promise<PaymentLinkItem> {
  return orpcClient.payments.links.createPaymentLink({
    title: input.title,
    ...(input.description ? { description: input.description } : {}),
    ...(input.amountMinor !== undefined ? { amountMinor: input.amountMinor } : {}),
    currency: input.currency,
    ...(input.oneTime !== undefined ? { oneTime: input.oneTime } : {}),
    ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}),
  });
}

export function deactivatePaymentLink(linkId: string): Promise<PaymentLinkItem> {
  return orpcClient.payments.links.deactivatePaymentLink({ linkId });
}

export function reactivatePaymentLink(linkId: string): Promise<PaymentLinkItem> {
  return orpcClient.payments.links.updatePaymentLink({ linkId, status: "active" });
}

export function createCheckoutSession(input: {
  paymentLinkId: string;
  amountMinor?: number;
  currency: string;
  idempotencyKey: string;
  guestEmail?: string;
}): Promise<CheckoutSessionItem> {
  return orpcClient.payments.checkout.createCheckoutSession({
    paymentLinkId: input.paymentLinkId,
    ...(input.amountMinor !== undefined ? { amountMinor: input.amountMinor } : {}),
    currency: input.currency,
    idempotencyKey: input.idempotencyKey,
    ...(input.guestEmail ? { guestEmail: input.guestEmail } : {}),
  });
}

export function payCheckoutSession(input: {
  sessionId: string;
  idempotencyKey: string;
  stepUpCompleted?: boolean;
  guestEmail?: string;
}): Promise<{
  session: CheckoutSessionItem;
  transferId: string | null;
  ledgerTransactionId: string | null;
  invoiceId?: string | null;
}> {
  return orpcClient.payments.checkout.payCheckoutSession({
    sessionId: input.sessionId,
    idempotencyKey: input.idempotencyKey,
    ...(input.stepUpCompleted !== undefined ? { stepUpCompleted: input.stepUpCompleted } : {}),
    ...(input.guestEmail ? { guestEmail: input.guestEmail } : {}),
  });
}

export function cancelCheckoutSession(sessionId: string): Promise<CheckoutSessionItem> {
  return orpcClient.payments.checkout.cancelCheckoutSession({ sessionId });
}

/** Fetches the payment-scoped invoice PDF through the authorized route. */
export async function fetchInvoicePdf(invoiceId: string): Promise<Blob> {
  const response = await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/pdf`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!response.ok) throw new Error(`INVOICE_PDF_${response.status}`);
  return await response.blob();
}
