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

export const adminMetricsDtoSchema = z.object({
  currency: currencyValueSchema.nullable(),
  activeUsers: z.number().int(),
  walletsCount: z.number().int(),
  totalVolumeMinor: amountMinorValueSchema,
  feesCollectedMinor: amountMinorValueSchema,
  openDisputes: z.number().int(),
  heldRiskEvents: z.number().int(),
});

export const auditLogDtoSchema = z.object({
  id: z.string(),
  actorUserId: z.string().nullable(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  currency: currencyValueSchema.nullable(),
  amountMinor: amountMinorValueSchema.nullable(),
  createdAt: z.iso.datetime(),
});

export const userRiskDtoSchema = z.object({
  userId: z.string(),
  riskScore: z.number().int(),
  heldEvents: z.number().int(),
  openDisputes: z.number().int(),
});

export const getMetricsInputSchema = z.object({
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
  currency: currencyCodeInputSchema.optional(),
});
export const getMetricsOutputSchema = adminMetricsDtoSchema;
export const listAuditLogsInputSchema = paginationInputSchema.extend({
  actorUserId: idInputSchema.optional(),
  action: z.string().trim().min(1).max(128).optional(),
  entityType: z.string().trim().min(1).max(128).optional(),
});
export const listAuditLogsOutputSchema = pageSchema(auditLogDtoSchema);
export const freezeWalletInputSchema = z.object({
  walletId: idInputSchema,
  reason: z.string().trim().max(500).optional(),
});
export const freezeWalletOutputSchema = z.object({ walletId: z.string(), status: z.string() });
export const unfreezeWalletInputSchema = z.object({ walletId: idInputSchema });
export const unfreezeWalletOutputSchema = z.object({ walletId: z.string(), status: z.string() });
export const listUsersRiskInputSchema = paginationInputSchema.extend({
  minScore: z.number().int().min(0).optional(),
});
export const listUsersRiskOutputSchema = pageSchema(userRiskDtoSchema);
