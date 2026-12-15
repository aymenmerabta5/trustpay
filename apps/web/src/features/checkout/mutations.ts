import { useQueryClient } from "@tanstack/react-query";
import { orpcClient } from "@/lib/orpc";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import type { CheckoutSessionItem, PaymentLinkItem, VerifyCheckoutQrItem } from "./models";
import { trustedMerchantsQueryOptions } from "./queries";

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

/** Add or remove a merchant from the customer's trusted list. */
export function setMerchantTrusted(input: { merchantId: string; trusted: boolean }) {
  return orpcClient.payments.profiles.safety.setMerchantTrusted(input);
}

/** Trust toggle with cache invalidation; owned here, never in a workflow hook. */
export function useSetMerchantTrustedMutation() {
  const queryClient = useQueryClient();
  return useAuthOwnedMutation(
    async (input: { merchantId: string; trusted: boolean }) => await setMerchantTrusted(input),
    {
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: trustedMerchantsQueryOptions(queryClient).queryKey,
        });
      },
    },
  );
}

/** Server-side daily-limit preflight before a checkout session is created. */
export function checkPaymentAllowed(input: { amountMinor: number; currency: string }) {
  return orpcClient.payments.profiles.safety.checkPayment(input);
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
