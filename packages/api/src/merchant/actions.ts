import { MerchantError, type MerchantActor, type MerchantPort } from "@repo/services/merchant";
import { createMerchantServiceForRequest } from "@repo/services/application";
import { createServiceORPCError } from "../utils/service-error";
import type { MerchantTransportContext } from "./context";

/**
 * Object-level authz for merchant procedures: `paymentsActor` is
 * populated null-safely in the root ApiContext (null when
 * banned/anonymous). Kept in actions.ts (merchant/context.ts untouched).
 */
export function requireMerchantActor(context: MerchantTransportContext): MerchantActor {
  if (!context.paymentsActor?.userId) {
    throw new MerchantError("MERCHANT_UNAUTHENTICATED", "Authentication is required");
  }
  return { userId: context.paymentsActor.userId, role: context.paymentsActor.role ?? null };
}

const merchantErrorCodeMap = {
  MERCHANT_UNAUTHENTICATED: "UNAUTHORIZED",
  MERCHANT_INVALID_INPUT: "BAD_REQUEST",
  MERCHANT_INVALID_AMOUNT: "BAD_REQUEST",
  MERCHANT_INVALID_CURRENCY: "BAD_REQUEST",
  MERCHANT_INVALID_FEE_SCHEDULE: "BAD_REQUEST",
  MERCHANT_NOT_FOUND: "NOT_FOUND",
  MERCHANT_PRODUCT_NOT_FOUND: "NOT_FOUND",
  MERCHANT_INVOICE_NOT_FOUND: "NOT_FOUND",
  MERCHANT_CHECKOUT_SESSION_NOT_FOUND: "NOT_FOUND",
  MERCHANT_PAYER_NOT_FOUND: "BAD_REQUEST",
  MERCHANT_FORBIDDEN: "FORBIDDEN",
  MERCHANT_SELF_PAYMENT: "FORBIDDEN",
  MERCHANT_RISK_BLOCKED: "FORBIDDEN",
  MERCHANT_CONFLICT: "CONFLICT",
  MERCHANT_SLUG_TAKEN: "CONFLICT",
  MERCHANT_SKU_TAKEN: "CONFLICT",
  MERCHANT_IDEMPOTENCY_CONFLICT: "CONFLICT",
  MERCHANT_INVOICE_NOT_PAYABLE: "CONFLICT",
  MERCHANT_INVOICE_ALREADY_PAID: "CONFLICT",
  MERCHANT_WALLET_NOT_FOUND: "CONFLICT",
  MERCHANT_INSUFFICIENT_FUNDS: "CONFLICT",
  MERCHANT_BELOW_PAYOUT_THRESHOLD: "CONFLICT",
  MERCHANT_RISK_CHALLENGE_REQUIRED: "CONFLICT",
  MERCHANT_RISK_HOLD: "CONFLICT",
  MERCHANT_CLEARING_NOT_FOUND: "INTERNAL_SERVER_ERROR",
  MERCHANT_FEE_WALLET_NOT_FOUND: "INTERNAL_SERVER_ERROR",
  MERCHANT_PERSISTENCE_FAILED: "INTERNAL_SERVER_ERROR",
} as const;

async function invokeMerchant<T>(work: (service: MerchantPort) => Promise<T>): Promise<T> {
  try {
    return await work(createMerchantServiceForRequest());
  } catch (error) {
    return createServiceORPCError(error, {
      codeMap: merchantErrorCodeMap,
      fallbackMessage: "The merchant operation failed",
    });
  }
}

function iso(date: Date | null): string | null {
  return date ? date.toISOString() : null;
}

function toMerchantDto(merchant: Awaited<ReturnType<MerchantPort["getMyMerchant"]>> & object) {
  return {
    id: merchant.id,
    ownerUserId: merchant.ownerUserId,
    businessName: merchant.businessName,
    slug: merchant.slug,
    email: merchant.email,
    currency: merchant.currency,
    status: merchant.status,
    feeBps: merchant.feeBps,
    feeFixedMinor: merchant.feeFixedMinor,
    logoStorageKey: merchant.logoStorageKey,
    createdAt: merchant.createdAt.toISOString(),
  };
}

function toProductDto(product: Awaited<ReturnType<MerchantPort["createProduct"]>>) {
  return {
    id: product.id,
    merchantId: product.merchantId,
    name: product.name,
    description: product.description,
    sku: product.sku,
    currency: product.currency,
    priceMinor: product.priceMinor,
    status: product.status,
    paymentLinkId: product.paymentLinkId,
    paymentLinkSlug: product.paymentLinkSlug,
    imageStorageKey: product.imageStorageKey,
    createdAt: product.createdAt.toISOString(),
  };
}

export function toInvoiceDto(invoice: Awaited<ReturnType<MerchantPort["createInvoice"]>>) {
  return {
    id: invoice.id,
    merchantId: invoice.merchantId,
    payerUserId: invoice.payerUserId,
    payerEmail: invoice.payerEmail,
    number: invoice.number,
    currency: invoice.currency,
    amountMinor: invoice.amountMinor,
    feeMinor: invoice.feeMinor,
    netMinor: invoice.netMinor,
    taxMinor: invoice.taxMinor,
    status: invoice.status,
    dueAt: iso(invoice.dueAt),
    paidAt: iso(invoice.paidAt),
    createdAt: invoice.createdAt.toISOString(),
  };
}

function toPayoutDto(payout: Awaited<ReturnType<MerchantPort["requestPayout"]>>) {
  return {
    id: payout.id,
    merchantId: payout.merchantId,
    currency: payout.currency,
    amountMinor: payout.amountMinor,
    feeMinor: payout.feeMinor,
    netMinor: payout.netMinor,
    status: payout.status,
    createdAt: payout.createdAt.toISOString(),
    completedAt: iso(payout.completedAt),
  };
}

type Call<TContext, TInput> = { context: TContext; input: TInput };

export function createMerchantActions<TContext extends MerchantTransportContext>() {
  return {
    getMyMerchant: async ({ context }: Call<TContext, Record<string, never>>) =>
      await invokeMerchant(async (service) => {
        const actor = requireMerchantActor(context);
        const merchant = await service.getMyMerchant(actor);
        return { merchant: merchant ? toMerchantDto(merchant) : null };
      }),

    createMerchant: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        businessName: string;
        slug: string;
        email: string;
        currency?: string;
        logoStorageKey?: string;
      }
    >) =>
      await invokeMerchant(async (service) => {
        const actor = requireMerchantActor(context);
        return toMerchantDto(await service.createMerchant(actor, input));
      }),

    updateMerchant: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        businessName?: string;
        email?: string;
        feeBps?: number;
        feeFixedMinor?: number;
        logoStorageKey?: string;
      }
    >) =>
      await invokeMerchant(async (service) => {
        const actor = requireMerchantActor(context);
        return toMerchantDto(await service.updateMerchant(actor, input));
      }),

    listProducts: async ({ context, input }: Call<TContext, { limit?: number; cursor?: string }>) =>
      await invokeMerchant(async (service) => {
        const actor = requireMerchantActor(context);
        const page = await service.listProducts(actor, input);
        return { items: page.items.map(toProductDto), nextCursor: page.nextCursor };
      }),

    createProduct: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        name: string;
        description?: string;
        sku?: string;
        currency: string;
        priceMinor: number;
      }
    >) =>
      await invokeMerchant(async (service) => {
        const actor = requireMerchantActor(context);
        return toProductDto(await service.createProduct(actor, input));
      }),

    updateProduct: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        productId: string;
        name?: string;
        description?: string;
        priceMinor?: number;
        status?: "active" | "inactive" | "archived";
        imageStorageKey?: string;
      }
    >) =>
      await invokeMerchant(async (service) => {
        const actor = requireMerchantActor(context);
        return toProductDto(await service.updateProduct(actor, input));
      }),

    deactivateProduct: async ({ context, input }: Call<TContext, { productId: string }>) =>
      await invokeMerchant(async (service) => {
        const actor = requireMerchantActor(context);
        return toProductDto(await service.deactivateProduct(actor, input));
      }),

    createInvoice: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        payerUserId?: string;
        payerEmail?: string;
        productId?: string;
        checkoutSessionId?: string;
        lineItems?: Array<{
          productId?: string;
          name: string;
          quantity: number;
          unitPriceMinor: number;
        }>;
        currency: string;
        amountMinor: number;
        taxMinor?: number;
        dueAt?: string;
        idempotencyKey?: string;
        meta?: Record<string, string | number | boolean | null>;
      }
    >) =>
      await invokeMerchant(async (service) => {
        const actor = requireMerchantActor(context);
        const invoice = await service.createInvoice(actor, {
          ...input,
          dueAt: input.dueAt ? new Date(input.dueAt) : undefined,
        });
        return toInvoiceDto(invoice);
      }),

    listInvoices: async ({
      context,
      input,
    }: Call<TContext, { limit?: number; cursor?: string; status?: string }>) =>
      await invokeMerchant(async (service) => {
        const actor = requireMerchantActor(context);
        const page = await service.listInvoices(actor, input);
        return { items: page.items.map(toInvoiceDto), nextCursor: page.nextCursor };
      }),

    getInvoice: async ({ context, input }: Call<TContext, { invoiceId: string }>) =>
      await invokeMerchant(async (service) => {
        const actor = requireMerchantActor(context);
        return toInvoiceDto(await service.getInvoice(actor, input));
      }),

    issueInvoice: async ({ context, input }: Call<TContext, { invoiceId: string }>) =>
      await invokeMerchant(async (service) => {
        const actor = requireMerchantActor(context);
        return toInvoiceDto(await service.issueInvoice(actor, input));
      }),

    voidInvoice: async ({
      context,
      input,
    }: Call<TContext, { invoiceId: string; reason?: string }>) =>
      await invokeMerchant(async (service) => {
        const actor = requireMerchantActor(context);
        return toInvoiceDto(await service.voidInvoice(actor, input));
      }),

    payInvoice: async ({
      context,
      input,
    }: Call<TContext, { invoiceId: string; idempotencyKey: string }>) =>
      await invokeMerchant(async (service) => {
        const actor = requireMerchantActor(context);
        const result = await service.payInvoice(actor, input);
        return { invoice: toInvoiceDto(result.invoice), transferId: result.transferId };
      }),

    requestPayout: async ({
      context,
      input,
    }: Call<TContext, { amountMinor: number; currency: string; idempotencyKey: string }>) =>
      await invokeMerchant(async (service) => {
        const actor = requireMerchantActor(context);
        return toPayoutDto(await service.requestPayout(actor, input));
      }),

    listPayouts: async ({ context, input }: Call<TContext, { limit?: number; cursor?: string }>) =>
      await invokeMerchant(async (service) => {
        const actor = requireMerchantActor(context);
        const page = await service.listPayouts(actor, input);
        return { items: page.items.map(toPayoutDto), nextCursor: page.nextCursor };
      }),
  };
}

/** Server-side invoice lookup used by payment-scoped PDF generation. */
export async function getInvoiceForContext(context: MerchantTransportContext, invoiceId: string) {
  const actor = requireMerchantActor(context);
  const service = createMerchantServiceForRequest();
  return toInvoiceDto(await service.getInvoice(actor, { invoiceId }));
}
