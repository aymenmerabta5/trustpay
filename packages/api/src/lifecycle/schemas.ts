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

export const refundDtoSchema = z.object({
  id: z.string(),
  transferId: z.string().nullable(),
  checkoutSessionId: z.string().nullable(),
  invoiceId: z.string().nullable(),
  merchantId: z.string().nullable(),
  requesterUserId: z.string(),
  currency: currencyValueSchema,
  amountMinor: amountMinorValueSchema,
  feeReversalMinor: amountMinorValueSchema,
  status: z.string(),
  reason: z.string().nullable(),
  ledgerTransactionId: z.string().nullable(),
  createdAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
});

export const requestRefundInputSchema = z.object({
  transferId: idInputSchema.optional(),
  checkoutSessionId: idInputSchema.optional(),
  invoiceId: idInputSchema.optional(),
  amountMinor: amountMinorInputSchema,
  currency: currencyCodeInputSchema,
  reason: z.string().trim().max(500).optional(),
  idempotencyKey: idempotencyKeyInputSchema,
});
export const requestRefundOutputSchema = refundDtoSchema;
export const listRefundsInputSchema = paginationInputSchema.extend({
  role: z.enum(["requester", "merchant", "all"]).optional(),
  status: z.string().trim().min(1).max(64).optional(),
});
export const listRefundsOutputSchema = pageSchema(refundDtoSchema);
export const getRefundInputSchema = z.object({ refundId: idInputSchema });
export const getRefundOutputSchema = refundDtoSchema;
export const approveRefundInputSchema = z.object({
  refundId: idInputSchema,
  feeReversalMinor: z.number().int().min(0).optional(),
});
export const approveRefundOutputSchema = refundDtoSchema;
export const rejectRefundInputSchema = z.object({
  refundId: idInputSchema,
  reason: z.string().trim().max(500).optional(),
});
export const rejectRefundOutputSchema = refundDtoSchema;

export const recurringPaymentDtoSchema = z.object({
  id: z.string(),
  payerUserId: z.string(),
  merchantId: z.string(),
  productId: z.string().nullable(),
  currency: currencyValueSchema,
  amountMinor: amountMinorValueSchema,
  feeMinor: amountMinorValueSchema,
  interval: z.string(),
  status: z.string(),
  nextRunAt: z.iso.datetime().nullable(),
  lastRunAt: z.iso.datetime().nullable(),
  endAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  // ADDITIVE (A07, announced): run history rides on the recurring DTO
  // because the frozen procedure set has no list-runs endpoint.
  runs: z
    .array(
      z.object({
        id: z.string().nullable(),
        transferId: z.string().nullable(),
        recurringId: z.string(),
        scheduledFor: z.string(),
        status: z.string(),
        amountMinor: amountMinorValueSchema,
        feeMinor: amountMinorValueSchema,
        netMinor: amountMinorValueSchema,
        ledgerTransactionId: z.string().nullable(),
        reason: z.string().nullable(),
        at: z.string(),
      }),
    )
    .optional(),
});

export const createRecurringInputSchema = z.object({
  merchantId: idInputSchema,
  productId: idInputSchema.optional(),
  amountMinor: amountMinorInputSchema,
  currency: currencyCodeInputSchema,
  interval: z.enum(["day", "week", "month", "year"]),
  startAt: z.iso.datetime().optional(),
  endAt: z.iso.datetime().optional(),
  idempotencyKey: idempotencyKeyInputSchema,
});
export const createRecurringOutputSchema = recurringPaymentDtoSchema;
export const listRecurringInputSchema = paginationInputSchema.extend({
  role: z.enum(["payer", "merchant", "all"]).optional(),
  status: z.string().trim().min(1).max(64).optional(),
});
export const listRecurringOutputSchema = pageSchema(recurringPaymentDtoSchema);
export const getRecurringInputSchema = z.object({ recurringId: idInputSchema });
export const getRecurringOutputSchema = recurringPaymentDtoSchema;
export const pauseRecurringInputSchema = z.object({ recurringId: idInputSchema });
export const pauseRecurringOutputSchema = recurringPaymentDtoSchema;
export const resumeRecurringInputSchema = z.object({ recurringId: idInputSchema });
export const resumeRecurringOutputSchema = recurringPaymentDtoSchema;
export const cancelRecurringInputSchema = z.object({ recurringId: idInputSchema });
export const cancelRecurringOutputSchema = recurringPaymentDtoSchema;
