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

export const disputeDtoSchema = z.object({
  id: z.string(),
  transferId: z.string().nullable(),
  checkoutSessionId: z.string().nullable(),
  invoiceId: z.string().nullable(),
  merchantId: z.string().nullable(),
  openedByUserId: z.string(),
  againstUserId: z.string().nullable(),
  currency: currencyValueSchema,
  amountMinor: amountMinorValueSchema,
  reasonCode: z.string(),
  status: z.string(),
  resolution: z.string().nullable(),
  resolutionNote: z.string().nullable(),
  dueAt: z.iso.datetime().nullable(),
  resolvedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

export const disputeEventDtoSchema = z.object({
  id: z.string(),
  disputeId: z.string(),
  actorUserId: z.string().nullable(),
  actorKind: z.string(),
  eventType: z.string(),
  body: z.string(),
  evidenceUrl: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export const openDisputeInputSchema = z.object({
  transferId: idInputSchema.optional(),
  checkoutSessionId: idInputSchema.optional(),
  invoiceId: idInputSchema.optional(),
  amountMinor: amountMinorInputSchema,
  currency: currencyCodeInputSchema,
  reasonCode: z.enum([
    "product_not_received",
    "not_as_described",
    "fraud",
    "duplicate",
    "credit_not_processed",
    "other",
  ]),
  againstUserId: idInputSchema.optional(),
  details: z.string().trim().max(2000).optional(),
  idempotencyKey: idempotencyKeyInputSchema.optional(),
});
export const openDisputeOutputSchema = disputeDtoSchema;
export const listDisputesInputSchema = paginationInputSchema.extend({
  role: z.enum(["opener", "against", "merchant", "all"]).optional(),
  status: z.string().trim().min(1).max(64).optional(),
});
export const listDisputesOutputSchema = pageSchema(disputeDtoSchema);
export const getDisputeInputSchema = z.object({ disputeId: idInputSchema });
export const exportDisputeAuditInputSchema = z.object({ disputeId: idInputSchema });
export const exportDisputeAuditOutputSchema = z.record(z.string(), z.unknown());
export const getDisputeOutputSchema = disputeDtoSchema;
export const submitEvidenceInputSchema = z.object({
  disputeId: idInputSchema,
  body: z.string().trim().min(1).max(4000),
  evidenceUrl: z.string().trim().max(2048).optional(),
});
export const submitEvidenceOutputSchema = disputeEventDtoSchema;
export const addDisputeMessageInputSchema = z.object({
  disputeId: idInputSchema,
  body: z.string().trim().min(1).max(4000),
});
export const addDisputeMessageOutputSchema = disputeEventDtoSchema;
export const escalateDisputeInputSchema = z.object({
  disputeId: idInputSchema,
  reason: z.string().trim().max(2000).optional(),
});
export const escalateDisputeOutputSchema = disputeDtoSchema;
export const withdrawDisputeInputSchema = z.object({
  disputeId: idInputSchema,
  reason: z.string().trim().max(2000).optional(),
});
export const withdrawDisputeOutputSchema = disputeDtoSchema;
export const resolveDisputeInputSchema = z.object({
  disputeId: idInputSchema,
  resolution: z.enum(["resolved_buyer", "resolved_seller", "split"]),
  resolutionNote: z.string().trim().max(4000).optional(),
  amountMinor: amountMinorInputSchema.optional(),
});
export const resolveDisputeOutputSchema = disputeDtoSchema;
export const listDisputeEventsInputSchema = paginationInputSchema.extend({
  disputeId: idInputSchema,
});
export const listDisputeEventsOutputSchema = pageSchema(disputeEventDtoSchema);
export const disputeMetricsInputSchema = z.object({
  days: z.number().int().min(1).max(365).optional(),
});
export const disputeMetricsOutputSchema = z.object({
  windowDays: z.number().int().min(1).max(365),
  totals: z.object({
    total: z.number().int(),
    open: z.number().int(),
    underReview: z.number().int(),
    resolved: z.number().int(),
    withdrawn: z.number().int(),
    overdue: z.number().int(),
  }),
  resolutions: z.object({
    resolvedBuyer: z.number().int(),
    resolvedSeller: z.number().int(),
    split: z.number().int(),
    decided: z.number().int(),
    buyerWinRate: z.number().nullable(),
  }),
  reasonMix: z.array(
    z.object({
      reasonCode: z.string(),
      count: z.number().int(),
    }),
  ),
  byCurrency: z.array(
    z.object({
      currency: currencyValueSchema,
      disputedAmountMinor: amountMinorValueSchema,
      openAmountMinor: amountMinorValueSchema,
      resolvedAmountMinor: amountMinorValueSchema,
    }),
  ),
  avgResolutionHours: z.number().nullable(),
});
