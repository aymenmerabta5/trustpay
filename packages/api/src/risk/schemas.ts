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

export const riskDecisionValueSchema = z.enum(["allow", "challenge", "hold", "block"]);

export const riskRuleHitDtoSchema = z.object({
  ruleCode: z.string(),
  scoreContribution: z.number().int(),
  decision: z.string().nullable(),
});

export const riskEvaluationDtoSchema = z.object({
  decision: riskDecisionValueSchema,
  score: z.number().int(),
  ruleHits: z.array(riskRuleHitDtoSchema),
  reason: z.string().nullable(),
});

export const riskRuleDtoSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  scope: z.string(),
  action: z.string(),
  scoreContribution: z.number().int(),
  enabled: z.boolean(),
  priority: z.number().int(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const riskEventDtoSchema = z.object({
  id: z.string(),
  subjectType: z.string(),
  subjectId: z.string().nullable(),
  userId: z.string().nullable(),
  ruleId: z.string().nullable(),
  decision: z.string(),
  score: z.number().int(),
  ruleHits: z.array(riskRuleHitDtoSchema),
  reason: z.string().nullable(),
  ipAddress: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export const evaluateRiskInputSchema = z.object({
  action: z.string().trim().min(1).max(64),
  actorUserId: idInputSchema.optional(),
  counterpartyUserId: idInputSchema.optional(),
  currency: currencyCodeInputSchema,
  amountMinor: amountMinorInputSchema,
  ipAddress: z.string().trim().max(64).optional(),
  userAgent: z.string().trim().max(512).optional(),
  meta: metadataInputSchema.optional(),
});
export const evaluateRiskOutputSchema = riskEvaluationDtoSchema;
export const listRulesInputSchema = paginationInputSchema.extend({
  scope: z.string().trim().min(1).max(64).optional(),
  enabledOnly: z.boolean().optional(),
});
export const listRulesOutputSchema = pageSchema(riskRuleDtoSchema);
export const createRuleInputSchema = z.object({
  code: z.string().trim().min(1).max(128),
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
  scope: z.string().trim().min(1).max(64),
  condition: z.record(z.string(), z.unknown()).optional(),
  action: riskDecisionValueSchema,
  scoreContribution: z.number().int().min(0).optional(),
  priority: z.number().int().optional(),
});
export const createRuleOutputSchema = riskRuleDtoSchema;
export const updateRuleInputSchema = z.object({
  ruleId: idInputSchema,
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  action: riskDecisionValueSchema.optional(),
  scoreContribution: z.number().int().min(0).optional(),
  enabled: z.boolean().optional(),
  priority: z.number().int().optional(),
});
export const updateRuleOutputSchema = riskRuleDtoSchema;
export const deleteRuleInputSchema = z.object({ ruleId: idInputSchema });
export const deleteRuleOutputSchema = z.object({ deleted: z.boolean() });
export const listRiskEventsInputSchema = paginationInputSchema.extend({
  userId: idInputSchema.optional(),
  decision: riskDecisionValueSchema.optional(),
});
export const listRiskEventsOutputSchema = pageSchema(riskEventDtoSchema);
export const listFraudQueueInputSchema = paginationInputSchema.extend({
  decision: riskDecisionValueSchema.optional(),
});
export const listFraudQueueOutputSchema = pageSchema(riskEventDtoSchema);
export const reviewRiskEventInputSchema = z.object({
  eventId: idInputSchema,
  decision: z.enum(["allow", "block", "dismiss"]),
  note: z.string().trim().max(2000).optional(),
});
export const reviewRiskEventOutputSchema = riskEventDtoSchema;
