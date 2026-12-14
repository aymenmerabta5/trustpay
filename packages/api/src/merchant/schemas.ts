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

// Additive (A06, announced): nullable logo/payment-link/image keys derived
// from storage + the A05 payment_links table. All new fields are nullable
// and every new input field below is optional, so frozen consumers remain
// compatible.
export const merchantDtoSchema = z.object({
  id: z.string(),
  ownerUserId: z.string(),
  businessName: z.string(),
  slug: z.string(),
  email: z.string(),
  currency: currencyValueSchema,
  status: z.string(),
  feeBps: z.number().int(),
  feeFixedMinor: amountMinorValueSchema,
  logoStorageKey: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export const productDtoSchema = z.object({
  id: z.string(),
  merchantId: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  sku: z.string().nullable(),
  currency: currencyValueSchema,
  priceMinor: amountMinorValueSchema,
  status: z.string(),
  paymentLinkId: z.string().nullable(),
  paymentLinkSlug: z.string().nullable(),
  imageStorageKey: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export const invoiceDtoSchema = z.object({
  id: z.string(),
  merchantId: z.string(),
  payerUserId: z.string().nullable(),
  payerEmail: z.string().nullable(),
  number: z.string(),
  currency: currencyValueSchema,
  amountMinor: amountMinorValueSchema,
  feeMinor: amountMinorValueSchema,
  netMinor: amountMinorValueSchema,
  taxMinor: amountMinorValueSchema,
  status: z.string(),
  dueAt: z.iso.datetime().nullable(),
  paidAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

export const payoutDtoSchema = z.object({
  id: z.string(),
  merchantId: z.string(),
  currency: currencyValueSchema,
  amountMinor: amountMinorValueSchema,
  feeMinor: amountMinorValueSchema,
  netMinor: amountMinorValueSchema,
  status: z.string(),
  createdAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
});

export const getMyMerchantInputSchema = emptyInputSchema;
export const getMyMerchantOutputSchema = z.object({ merchant: merchantDtoSchema.nullable() });
export const createMerchantInputSchema = z.object({
  businessName: z.string().trim().min(1).max(200),
  slug: z.string().trim().min(3).max(64),
  email: z.string().trim().email().max(255),
  currency: currencyCodeInputSchema.optional(),
  logoStorageKey: z.string().trim().min(1).max(512).optional(),
});
export const createMerchantOutputSchema = merchantDtoSchema;
export const updateMerchantInputSchema = z.object({
  businessName: z.string().trim().min(1).max(200).optional(),
  email: z.string().trim().email().max(255).optional(),
  feeBps: z.number().int().min(0).max(10000).optional(),
  feeFixedMinor: z.number().int().min(0).optional(),
  logoStorageKey: z.string().trim().min(1).max(512).optional(),
});
export const updateMerchantOutputSchema = merchantDtoSchema;
export const listProductsInputSchema = paginationInputSchema;
export const listProductsOutputSchema = pageSchema(productDtoSchema);
export const createProductInputSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
  sku: z.string().trim().max(128).optional(),
  currency: currencyCodeInputSchema,
  priceMinor: amountMinorInputSchema,
});
export const createProductOutputSchema = productDtoSchema;
export const updateProductInputSchema = z.object({
  productId: idInputSchema,
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  priceMinor: amountMinorInputSchema.optional(),
  status: z.enum(["active", "inactive", "archived"]).optional(),
  imageStorageKey: z.string().trim().min(1).max(512).optional(),
});
export const updateProductOutputSchema = productDtoSchema;
export const deactivateProductInputSchema = z.object({ productId: idInputSchema });
export const deactivateProductOutputSchema = productDtoSchema;
export const invoiceLineItemInputSchema = z.object({
  productId: idInputSchema.optional(),
  name: z.string().trim().min(1).max(200),
  quantity: z.number().int().min(1).max(100000),
  unitPriceMinor: amountMinorInputSchema,
});
export const createInvoiceInputSchema = z.object({
  payerUserId: idInputSchema.optional(),
  payerEmail: z.string().trim().email().max(255).optional(),
  productId: idInputSchema.optional(),
  checkoutSessionId: idInputSchema.optional(),
  lineItems: z.array(invoiceLineItemInputSchema).max(50).optional(),
  currency: currencyCodeInputSchema,
  amountMinor: amountMinorInputSchema,
  taxMinor: z.number().int().min(0).optional(),
  dueAt: z.iso.datetime().optional(),
  idempotencyKey: idempotencyKeyInputSchema.optional(),
  meta: metadataInputSchema.optional(),
});
export const createInvoiceOutputSchema = invoiceDtoSchema;
export const listInvoicesInputSchema = paginationInputSchema.extend({
  status: z.string().trim().min(1).max(64).optional(),
});
export const listInvoicesOutputSchema = pageSchema(invoiceDtoSchema);
export const getInvoiceInputSchema = z.object({ invoiceId: idInputSchema });
export const getInvoiceOutputSchema = invoiceDtoSchema;
export const issueInvoiceInputSchema = z.object({ invoiceId: idInputSchema });
export const issueInvoiceOutputSchema = invoiceDtoSchema;
export const voidInvoiceInputSchema = z.object({
  invoiceId: idInputSchema,
  reason: z.string().trim().max(500).optional(),
});
export const voidInvoiceOutputSchema = invoiceDtoSchema;
export const payInvoiceInputSchema = z.object({
  invoiceId: idInputSchema,
  idempotencyKey: idempotencyKeyInputSchema,
});
export const payInvoiceOutputSchema = z.object({
  invoice: invoiceDtoSchema,
  transferId: z.string().nullable(),
});
export const requestPayoutInputSchema = z.object({
  amountMinor: amountMinorInputSchema,
  currency: currencyCodeInputSchema,
  idempotencyKey: idempotencyKeyInputSchema,
});
export const requestPayoutOutputSchema = payoutDtoSchema;
export const listPayoutsInputSchema = paginationInputSchema;
export const listPayoutsOutputSchema = pageSchema(payoutDtoSchema);
