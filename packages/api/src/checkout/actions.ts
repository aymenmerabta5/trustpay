import { ORPCError } from "@orpc/server";
import {
  createCheckoutServiceForRequest,
  type CheckoutActor,
  type CheckoutSessionRecord,
  type PaymentLinkRecord,
} from "@repo/services/checkout";
import { createServiceORPCError } from "../utils/service-error";
import type { CheckoutTransportContext } from "./context";

const checkoutErrorCodeMap = {
  CHECKOUT_LINK_NOT_FOUND: "NOT_FOUND",
  CHECKOUT_SESSION_NOT_FOUND: "NOT_FOUND",
  CHECKOUT_MERCHANT_NOT_FOUND: "NOT_FOUND",
  CHECKOUT_INVOICE_NOT_FOUND: "NOT_FOUND",
  CHECKOUT_WALLET_NOT_FOUND: "NOT_FOUND",
  CHECKOUT_FORBIDDEN: "FORBIDDEN",
  CHECKOUT_SELF_PAYMENT: "FORBIDDEN",
  CHECKOUT_RECIPIENT_BLOCKED: "FORBIDDEN",
  CHECKOUT_RISK_BLOCKED: "FORBIDDEN",
  CHECKOUT_INVALID_INPUT: "BAD_REQUEST",
  CHECKOUT_INVALID_AMOUNT: "BAD_REQUEST",
  CHECKOUT_INVALID_CURRENCY: "BAD_REQUEST",
  CHECKOUT_LINK_SLUG_TAKEN: "CONFLICT",
  CHECKOUT_LINK_EXPIRED: "CONFLICT",
  CHECKOUT_LINK_INACTIVE: "CONFLICT",
  CHECKOUT_LINK_CONSUMED: "CONFLICT",
  CHECKOUT_MERCHANT_INACTIVE: "CONFLICT",
  CHECKOUT_SESSION_EXPIRED: "CONFLICT",
  CHECKOUT_SESSION_NOT_PAYABLE: "CONFLICT",
  CHECKOUT_ALREADY_PAID: "CONFLICT",
  CHECKOUT_NOT_CANCELLABLE: "CONFLICT",
  CHECKOUT_INSUFFICIENT_FUNDS: "CONFLICT",
  CHECKOUT_CHALLENGE_REQUIRED: "CONFLICT",
  CHECKOUT_CHALLENGE_INVALID: "BAD_REQUEST",
  CHECKOUT_PAYMENT_HELD: "CONFLICT",
  CHECKOUT_QR_INVALID: "BAD_REQUEST",
  CHECKOUT_QR_UNSUPPORTED_CURRENCY: "BAD_REQUEST",
  CHECKOUT_QR_MERCHANT_MISMATCH: "FORBIDDEN",
  CHECKOUT_QR_CONFIRMATION_REQUIRED: "CONFLICT",
  CHECKOUT_DAILY_LIMIT_EXCEEDED: "CONFLICT",
  CHECKOUT_PERSISTENCE_FAILED: "INTERNAL_SERVER_ERROR",
  LEDGER_INSUFFICIENT_FUNDS: "CONFLICT",
  LEDGER_WALLET_NOT_FOUND: "NOT_FOUND",
  LEDGER_WALLET_INACTIVE: "CONFLICT",
  LEDGER_PERSISTENCE_FAILED: "INTERNAL_SERVER_ERROR",
} as const;

async function invokeCheckout<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    return createServiceORPCError(error, {
      codeMap: checkoutErrorCodeMap,
      fallbackMessage: "The checkout operation failed",
      fallbackCode: "INTERNAL_SERVER_ERROR",
    });
  }
}

function requireActor(context: CheckoutTransportContext): CheckoutActor {
  const actor = context.paymentsActor ?? context.riskActor ?? null;
  if (!actor?.userId) {
    throw new ORPCError("UNAUTHORIZED", { message: "Authentication is required" });
  }
  return { userId: actor.userId, role: actor.role ?? null };
}

function optionalActor(context: CheckoutTransportContext): CheckoutActor | null {
  const actor = context.paymentsActor ?? context.riskActor ?? null;
  if (!actor?.userId) return null;
  return { userId: actor.userId, role: actor.role ?? null };
}

function toSessionDto(record: CheckoutSessionRecord) {
  return {
    id: record.id,
    paymentLinkId: record.paymentLinkId,
    merchantId: record.merchantId,
    merchantSlug: record.merchantSlug,
    payerUserId: record.payerUserId,
    currency: record.currency,
    amountMinor: record.amountMinor,
    feeMinor: record.feeMinor,
    netMinor: record.netMinor,
    status: record.status,
    expiresAt: record.expiresAt.toISOString(),
    paidAt: record.paidAt?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    ledgerTransactionId: record.ledgerTransactionId,
    transferId: record.transferId,
    invoiceId: record.invoiceId,
    guestEmail: record.guestEmail,
    riskDecision: record.riskDecision,
    holdId: record.holdId,
    challengeId: record.challengeId,
    challengeRequired: record.challengeRequired,
    qrVerification: record.qrVerification,
  };
}

function toLinkDto(record: PaymentLinkRecord) {
  return {
    id: record.id,
    merchantId: record.merchantId,
    slug: record.slug,
    title: record.title,
    description: record.description,
    currency: record.currency,
    amountMinor: record.amountMinor,
    status: record.status,
    successUrl: record.successUrl,
    cancelUrl: record.cancelUrl,
    expiresAt: record.expiresAt?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    token: record.token,
    oneTime: record.oneTime,
    merchantSlug: record.merchantSlug,
    merchantName: record.merchantName,
  };
}

type QrInputFields = {
  qrPayload?: string;
  qrSource?: "camera" | "gallery" | "url";
  printedMerchantName?: string;
  merchantNameConfirmed?: boolean;
};

function qrFields(input: QrInputFields) {
  return {
    ...(input.qrPayload !== undefined ? { qrPayload: input.qrPayload } : {}),
    ...(input.qrSource !== undefined ? { qrSource: input.qrSource } : {}),
    ...(input.printedMerchantName !== undefined
      ? { printedMerchantName: input.printedMerchantName }
      : {}),
    ...(input.merchantNameConfirmed !== undefined
      ? { merchantNameConfirmed: input.merchantNameConfirmed }
      : {}),
  };
}

type Call<TContext, TInput> = { context: TContext; input: TInput };

export function createCheckoutActions<TContext extends CheckoutTransportContext>() {
  return {
    createCheckoutSession: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        merchantId?: string;
        paymentLinkId?: string;
        paymentLinkToken?: string;
        amountMinor?: number;
        currency: string;
        idempotencyKey?: string;
        expiresInMinutes?: number;
        meta?: Record<string, string | number | boolean | null>;
        guestEmail?: string;
      } & QrInputFields
    >) =>
      await invokeCheckout(async () => {
        const service = createCheckoutServiceForRequest();
        const record = await service.createCheckoutSession(optionalActor(context), {
          ...(input.merchantId !== undefined ? { merchantId: input.merchantId } : {}),
          ...(input.paymentLinkId !== undefined ? { paymentLinkId: input.paymentLinkId } : {}),
          ...(input.paymentLinkToken !== undefined
            ? { paymentLinkToken: input.paymentLinkToken }
            : {}),
          ...(input.amountMinor !== undefined ? { amountMinor: input.amountMinor } : {}),
          currency: input.currency,
          ...(input.idempotencyKey !== undefined ? { idempotencyKey: input.idempotencyKey } : {}),
          ...(input.expiresInMinutes !== undefined
            ? { expiresInMinutes: input.expiresInMinutes }
            : {}),
          ...(input.meta !== undefined ? { meta: input.meta } : {}),
          ...(input.guestEmail !== undefined ? { guestEmail: input.guestEmail } : {}),
          ...qrFields(input),
        });
        return toSessionDto(record);
      }),
    getCheckoutSession: async ({ context, input }: Call<TContext, { sessionId: string }>) =>
      await invokeCheckout(async () => {
        const service = createCheckoutServiceForRequest();
        return toSessionDto(
          await service.getCheckoutSession(optionalActor(context), input.sessionId),
        );
      }),
    payCheckoutSession: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        sessionId: string;
        idempotencyKey: string;
        challengeId?: string;
        otpCode?: string;
        guestEmail?: string;
      } & QrInputFields
    >) =>
      await invokeCheckout(async () => {
        const actor = requireActor(context);
        const service = createCheckoutServiceForRequest();
        const result = await service.payCheckoutSession(actor, {
          sessionId: input.sessionId,
          idempotencyKey: input.idempotencyKey,
          ...(input.challengeId !== undefined ? { challengeId: input.challengeId } : {}),
          ...(input.otpCode !== undefined ? { otpCode: input.otpCode } : {}),
          ...(input.guestEmail !== undefined ? { guestEmail: input.guestEmail } : {}),
          ...qrFields(input),
        });
        return {
          session: toSessionDto(result.session),
          transferId: result.transferId,
          ledgerTransactionId: result.ledgerTransactionId,
          invoiceId: result.invoiceId,
        };
      }),
    cancelCheckoutSession: async ({ context, input }: Call<TContext, { sessionId: string }>) =>
      await invokeCheckout(async () => {
        const actor = requireActor(context);
        const service = createCheckoutServiceForRequest();
        return toSessionDto(await service.cancelCheckoutSession(actor, input.sessionId));
      }),
    listCheckoutSessions: async ({
      context,
      input,
    }: Call<
      TContext,
      { limit?: number; cursor?: string; role?: "payer" | "merchant" | "all"; status?: string }
    >) =>
      await invokeCheckout(async () => {
        const actor = requireActor(context);
        const service = createCheckoutServiceForRequest();
        const page = await service.listCheckoutSessions(actor, {
          ...(input.role ? { role: input.role } : {}),
          ...(input.status ? { status: input.status } : {}),
          ...(input.limit !== undefined ? { limit: input.limit } : {}),
          ...(input.cursor ? { cursor: input.cursor } : {}),
        });
        return { items: page.items.map(toSessionDto), nextCursor: page.nextCursor };
      }),
    verifyCheckoutQr: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        paymentLinkId: string;
        amountMinor?: number;
      } & QrInputFields
    >) =>
      await invokeCheckout(async () => {
        const service = createCheckoutServiceForRequest();
        return await service.verifyCheckoutQr(optionalActor(context), {
          paymentLinkId: input.paymentLinkId,
          ...(input.amountMinor !== undefined ? { amountMinor: input.amountMinor } : {}),
          ...qrFields(input),
        });
      }),
  };
}

export function createLinksActions<TContext extends CheckoutTransportContext>() {
  return {
    createPaymentLink: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        title: string;
        description?: string;
        amountMinor?: number;
        currency: string;
        slug?: string;
        successUrl?: string;
        cancelUrl?: string;
        expiresAt?: string;
        merchantId?: string;
        oneTime?: boolean;
      }
    >) =>
      await invokeCheckout(async () => {
        const actor = requireActor(context);
        const service = createCheckoutServiceForRequest();
        const record = await service.createPaymentLink(actor, {
          title: input.title,
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.amountMinor !== undefined ? { amountMinor: input.amountMinor } : {}),
          currency: input.currency,
          ...(input.slug !== undefined ? { slug: input.slug } : {}),
          ...(input.successUrl !== undefined ? { successUrl: input.successUrl } : {}),
          ...(input.cancelUrl !== undefined ? { cancelUrl: input.cancelUrl } : {}),
          ...(input.expiresAt ? { expiresAt: new Date(input.expiresAt) } : {}),
          ...(input.merchantId !== undefined ? { merchantId: input.merchantId } : {}),
          ...(input.oneTime !== undefined ? { oneTime: input.oneTime } : {}),
        });
        return toLinkDto(record);
      }),
    listPaymentLinks: async ({
      context,
      input,
    }: Call<TContext, { limit?: number; cursor?: string; status?: string }>) =>
      await invokeCheckout(async () => {
        const actor = requireActor(context);
        const service = createCheckoutServiceForRequest();
        const page = await service.listPaymentLinks(actor, {
          ...(input.status ? { status: input.status } : {}),
          ...(input.limit !== undefined ? { limit: input.limit } : {}),
          ...(input.cursor ? { cursor: input.cursor } : {}),
        });
        return { items: page.items.map(toLinkDto), nextCursor: page.nextCursor };
      }),
    getPaymentLink: async ({ context, input }: Call<TContext, { linkId: string }>) =>
      await invokeCheckout(async () => {
        const service = createCheckoutServiceForRequest();
        return toLinkDto(await service.getPaymentLink(optionalActor(context), input.linkId));
      }),
    updatePaymentLink: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        linkId: string;
        title?: string;
        description?: string;
        amountMinor?: number | null;
        status?: "active" | "inactive" | "archived";
        oneTime?: boolean;
        successUrl?: string | null;
        cancelUrl?: string | null;
        expiresAt?: string | null;
      }
    >) =>
      await invokeCheckout(async () => {
        const actor = requireActor(context);
        const service = createCheckoutServiceForRequest();
        const record = await service.updatePaymentLink(actor, input.linkId, {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.amountMinor !== undefined ? { amountMinor: input.amountMinor } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.oneTime !== undefined ? { oneTime: input.oneTime } : {}),
          ...(input.successUrl !== undefined ? { successUrl: input.successUrl ?? "" } : {}),
          ...(input.cancelUrl !== undefined ? { cancelUrl: input.cancelUrl ?? "" } : {}),
          ...(input.expiresAt !== undefined
            ? { expiresAt: input.expiresAt ? new Date(input.expiresAt) : null }
            : {}),
        });
        return toLinkDto(record);
      }),
    deactivatePaymentLink: async ({ context, input }: Call<TContext, { linkId: string }>) =>
      await invokeCheckout(async () => {
        const actor = requireActor(context);
        const service = createCheckoutServiceForRequest();
        return toLinkDto(await service.deactivatePaymentLink(actor, input.linkId));
      }),
  };
}
