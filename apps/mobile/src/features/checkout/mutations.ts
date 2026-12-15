import { orpcClient } from "@/lib/orpc";
import type { CheckoutSessionItem, PaymentLinkItem, VerifyCheckoutQrItem } from "./models";

export interface CheckoutQrFields {
  qrPayload?: string;
  qrSource?: "camera" | "gallery" | "url";
  printedMerchantName?: string;
  merchantNameConfirmed?: boolean;
}

function qrFields(input: CheckoutQrFields) {
  return {
    ...(input.qrPayload ? { qrPayload: input.qrPayload } : {}),
    ...(input.qrSource ? { qrSource: input.qrSource } : {}),
    ...(input.printedMerchantName ? { printedMerchantName: input.printedMerchantName } : {}),
    ...(input.merchantNameConfirmed !== undefined
      ? { merchantNameConfirmed: input.merchantNameConfirmed }
      : {}),
  };
}

export function fetchPaymentLinkByToken(token: string): Promise<PaymentLinkItem> {
  return orpcClient.payments.links.getPaymentLink({ linkId: token });
}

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

export function createCheckoutSession(
  input: {
    paymentLinkId: string;
    amountMinor?: number;
    currency: string;
    idempotencyKey: string;
    guestEmail?: string;
  } & CheckoutQrFields,
): Promise<CheckoutSessionItem> {
  return orpcClient.payments.checkout.createCheckoutSession({
    paymentLinkId: input.paymentLinkId,
    ...(input.amountMinor !== undefined ? { amountMinor: input.amountMinor } : {}),
    currency: input.currency,
    idempotencyKey: input.idempotencyKey,
    ...(input.guestEmail ? { guestEmail: input.guestEmail } : {}),
    ...qrFields(input),
  });
}

export function payCheckoutSession(
  input: {
    sessionId: string;
    idempotencyKey: string;
    challengeId?: string;
    otpCode?: string;
    guestEmail?: string;
  } & CheckoutQrFields,
): Promise<{
  session: CheckoutSessionItem;
  transferId: string | null;
  ledgerTransactionId: string | null;
  invoiceId?: string | null;
}> {
  return orpcClient.payments.checkout.payCheckoutSession({
    sessionId: input.sessionId,
    idempotencyKey: input.idempotencyKey,
    ...(input.challengeId !== undefined ? { challengeId: input.challengeId } : {}),
    ...(input.otpCode !== undefined ? { otpCode: input.otpCode } : {}),
    ...(input.guestEmail ? { guestEmail: input.guestEmail } : {}),
    ...qrFields(input),
  });
}

/** Read-only QR verification for the pay screen (no session, no money). */
export function verifyCheckoutQr(
  input: {
    paymentLinkId: string;
    amountMinor?: number;
  } & CheckoutQrFields,
): Promise<VerifyCheckoutQrItem> {
  return orpcClient.payments.checkout.verifyCheckoutQr({
    paymentLinkId: input.paymentLinkId,
    ...(input.amountMinor !== undefined ? { amountMinor: input.amountMinor } : {}),
    ...qrFields(input),
  });
}

export function cancelCheckoutSession(sessionId: string): Promise<CheckoutSessionItem> {
  return orpcClient.payments.checkout.cancelCheckoutSession({ sessionId });
}

/** Server-side daily-limit preflight before a checkout session is created. */
export function checkPaymentAllowed(input: { amountMinor: number; currency: string }) {
  return orpcClient.payments.profiles.safety.checkPayment(input);
}
