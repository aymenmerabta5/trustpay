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

export const qrPayloadInputSchema = z.string().trim().min(1).max(1024);
export const qrSourceInputSchema = z.enum(["camera", "gallery", "url"]);
export const checkoutQrInputShape = {
  /** Raw EMVCo merchant-presented payload scanned or pasted by the payer. */
  qrPayload: qrPayloadInputSchema.optional(),
  qrSource: qrSourceInputSchema.optional(),
  /** Merchant name printed next to the code. */
  printedMerchantName: z.string().trim().max(200).optional(),
  /** The customer explicitly confirmed a printed-name mismatch. */
  merchantNameConfirmed: z.boolean().optional(),
};

export const qrVerificationDtoSchema = z.object({
  merchantName: z.string().nullable(),
  merchantTrusted: z.boolean(),
  isDynamic: z.boolean(),
  boundAmountDzd: z.number().nullable(),
  currency: z.string().nullable(),
  hardRejects: z.array(z.string()),
  warnings: z.array(z.string()),
  reasonCodes: z.array(z.string()),
});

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
  // Additive (A05): invoice created on completion, guest payer email,
  // and the last risk intent (challenge resume / wallet hold).
  ledgerTransactionId: z.string().nullable().optional(),
  transferId: z.string().nullable().optional(),
  invoiceId: z.string().nullable().optional(),
  guestEmail: z.string().nullable().optional(),
  riskDecision: z.string().nullable().optional(),
  holdId: z.string().nullable().optional(),
  challengeId: z.string().nullable().optional(),
  challengeRequired: z.boolean().optional(),
  // Additive: QR integrity/merchant verification snapshot.
  qrVerification: qrVerificationDtoSchema.nullable().optional(),
});

export const createCheckoutSessionInputSchema = z.object({
  merchantId: idInputSchema.optional(),
  paymentLinkId: idInputSchema.optional(),
  amountMinor: amountMinorInputSchema.optional(),
  currency: currencyCodeInputSchema,
  idempotencyKey: idempotencyKeyInputSchema.optional(),
  expiresInMinutes: z.number().int().min(1).max(1440).optional(),
  meta: metadataInputSchema.optional(),
  // Additive (A05): token alias for paymentLinkId (slug from /pay/[token])
  // and the guest payer email captured before account creation.
  paymentLinkToken: idInputSchema.optional(),
  guestEmail: z.string().trim().email().max(255).optional(),
  ...checkoutQrInputShape,
});
export const createCheckoutSessionOutputSchema = checkoutSessionDtoSchema;
export const getCheckoutSessionInputSchema = z.object({ sessionId: idInputSchema });
export const getCheckoutSessionOutputSchema = checkoutSessionDtoSchema;
export const payCheckoutSessionInputSchema = z.object({
  sessionId: idInputSchema,
  idempotencyKey: idempotencyKeyInputSchema,
  // Server-issued challenge id + OTP; a boolean "completed" flag is never
  // accepted. The OTP is verified and consumed server-side.
  challengeId: idInputSchema.optional(),
  otpCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/)
    .optional(),
  guestEmail: z.string().trim().email().max(255).optional(),
  ...checkoutQrInputShape,
});
export const payCheckoutSessionOutputSchema = z.object({
  session: checkoutSessionDtoSchema,
  transferId: z.string().nullable(),
  ledgerTransactionId: z.string().nullable(),
  // Additive (A05): purchase invoice created for this checkout.
  invoiceId: z.string().nullable().optional(),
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
  // Additive (A05): shareable token (the slug) and one-time mode.
  token: z.string().optional(),
  oneTime: z.boolean().optional(),
  merchantSlug: z.string().nullable().optional(),
  /** Verified registry business name (not the QR payload name). */
  merchantName: z.string().nullable().optional(),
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
  // Additive (A05): merchant id/slug override and one-time mode.
  merchantId: idInputSchema.optional(),
  oneTime: z.boolean().optional(),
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
  // Additive (A05): mode flip and redirect/expiry edits.
  oneTime: z.boolean().optional(),
  successUrl: z.string().trim().max(1024).nullable().optional(),
  cancelUrl: z.string().trim().max(1024).nullable().optional(),
  expiresAt: z.iso.datetime().nullable().optional(),
});
export const updatePaymentLinkOutputSchema = paymentLinkDtoSchema;
export const deactivatePaymentLinkInputSchema = z.object({ linkId: idInputSchema });
export const deactivatePaymentLinkOutputSchema = paymentLinkDtoSchema;

export const verifyCheckoutQrInputSchema = z.object({
  paymentLinkId: idInputSchema,
  amountMinor: amountMinorInputSchema.optional(),
  ...checkoutQrInputShape,
});
export const verifyCheckoutQrOutputSchema = z.object({
  ok: z.boolean(),
  merchantName: z.string().nullable(),
  merchantTrusted: z.boolean(),
  amountMinor: amountMinorValueSchema,
  currency: currencyValueSchema,
  isDynamic: z.boolean(),
  boundAmountDzd: z.number().nullable(),
  warnings: z.array(z.string()),
  hardRejects: z.array(z.string()),
  reasonCodes: z.array(z.string()),
});
