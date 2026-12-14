import { orpcClient } from "@/lib/orpc";
import type { CheckoutSessionItem, PaymentLinkItem } from "./models";

export function fetchPaymentLinkByToken(token: string): Promise<PaymentLinkItem> {
  return orpcClient.payments.links.getPaymentLink({ linkId: token });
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
