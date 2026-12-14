import { z } from "zod";

export const currencyCodeInputSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .pipe(z.string().regex(/^[A-Z]{3}$/));

export const currencyValueSchema = z.string().regex(/^[A-Z]{3}$/);
export const amountMinorInputSchema = z.number().int().positive();
export const amountMinorValueSchema = z.number().int();
export const idempotencyKeyInputSchema = z.string().trim().min(8).max(128);
export const idInputSchema = z.string().trim().min(1).max(128);
export const paginationInputSchema = z.object({
  limit: z.number().int().min(1).max(100).optional(),
  cursor: z.string().trim().min(1).max(512).optional(),
});

export function pageSchema<T>(itemSchema: z.ZodType<T>) {
  return z.object({ items: z.array(itemSchema), nextCursor: z.string().nullable() });
}

export const moneyInputSchema = z.object({
  amountMinor: amountMinorInputSchema,
  currency: currencyCodeInputSchema,
});

export const moneyDtoSchema = z.object({
  amountMinor: amountMinorValueSchema,
  currency: currencyValueSchema,
});

export const metadataInputSchema = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.null()]),
);

export const metadataValueSchema = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.null()]),
);

export const emptyInputSchema = z.object({}).strict();

export const checkoutSessionDtoSchema = z.object({
  id: z.string(),
  paymentLinkId: z.string().nullable(),
  merchantId: z.string(),
  merchantSlug: z.string().nullable(),
  payerUserId: z.string().nullable(),
  currency: currencyValueSchema,
  amountMinor: amountMinorValueSchema,
  feeMinor: amountMinorValueSchema,
  netMinor: amountMinorValueSchema,
  status: z.string(),
  expiresAt: z.iso.datetime(),
  paidAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

export const createCheckoutSessionInputSchema = z.object({
  merchantId: idInputSchema.optional(),
  paymentLinkId: idInputSchema.optional(),
  amountMinor: amountMinorInputSchema.optional(),
  currency: currencyCodeInputSchema,
  idempotencyKey: idempotencyKeyInputSchema.optional(),
  expiresInMinutes: z.number().int().min(1).max(1440).optional(),
  meta: metadataInputSchema.optional(),
});
export const createCheckoutSessionOutputSchema = checkoutSessionDtoSchema;
export const getCheckoutSessionInputSchema = z.object({ sessionId: idInputSchema });
export const getCheckoutSessionOutputSchema = checkoutSessionDtoSchema;
export const payCheckoutSessionInputSchema = z.object({
  sessionId: idInputSchema,
  idempotencyKey: idempotencyKeyInputSchema,
});
export const payCheckoutSessionOutputSchema = z.object({
  session: checkoutSessionDtoSchema,
  transferId: z.string().nullable(),
  ledgerTransactionId: z.string().nullable(),
});
export const cancelCheckoutSessionInputSchema = z.object({ sessionId: idInputSchema });
export const cancelCheckoutSessionOutputSchema = checkoutSessionDtoSchema;
export const listCheckoutSessionsInputSchema = paginationInputSchema.extend({
  role: z.enum(["payer", "merchant", "all"]).optional(),
  status: z.string().trim().min(1).max(64).optional(),
});
export const listCheckoutSessionsOutputSchema = pageSchema(checkoutSessionDtoSchema);

export const paymentLinkDtoSchema = z.object({
  id: z.string(),
  merchantId: z.string(),
  slug: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  currency: currencyValueSchema,
  amountMinor: amountMinorValueSchema.nullable(),
  status: z.string(),
  successUrl: z.string().nullable(),
  cancelUrl: z.string().nullable(),
  expiresAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

export const createPaymentLinkInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).optional(),
  amountMinor: amountMinorInputSchema.optional(),
  currency: currencyCodeInputSchema,
  slug: z.string().trim().min(3).max(64).optional(),
  successUrl: z.string().trim().max(1024).optional(),
  cancelUrl: z.string().trim().max(1024).optional(),
  expiresAt: z.iso.datetime().optional(),
});
export const createPaymentLinkOutputSchema = paymentLinkDtoSchema;
export const listPaymentLinksInputSchema = paginationInputSchema.extend({
  status: z.string().trim().min(1).max(64).optional(),
});
export const listPaymentLinksOutputSchema = pageSchema(paymentLinkDtoSchema);
export const getPaymentLinkInputSchema = z.object({ linkId: idInputSchema });
export const getPaymentLinkOutputSchema = paymentLinkDtoSchema;
export const updatePaymentLinkInputSchema = z.object({
  linkId: idInputSchema,
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(1000).optional(),
  amountMinor: amountMinorInputSchema.nullable().optional(),
  status: z.enum(["active", "inactive", "archived"]).optional(),
});
export const updatePaymentLinkOutputSchema = paymentLinkDtoSchema;
export const deactivatePaymentLinkInputSchema = z.object({ linkId: idInputSchema });
export const deactivatePaymentLinkOutputSchema = paymentLinkDtoSchema;
