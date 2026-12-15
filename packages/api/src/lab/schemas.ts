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

export const labScenarioCodeSchema = z.enum([
  "baseline",
  "card_testing",
  "account_takeover",
  "phishing_payout",
  "structuring",
  "velocity_fraud",
  "refund_abuse",
  "chargeback_abuse",
  "merchant_collusion",
  "credential_stuffing",
]);

export const labScenarioDtoSchema = z.object({
  code: labScenarioCodeSchema,
  label: z.string(),
  description: z.string(),
  // Additive (A10, announced): expected defense rule codes for the UI card.
  expectedDefense: z.string(),
});

export const labRunDtoSchema = z.object({
  id: z.string(),
  scenario: z.string(),
  status: z.string(),
  targetUserId: z.string().nullable(),
  outcome: metadataValueSchema.nullable(),
  defenseSummary: metadataValueSchema.nullable(),
  startedAt: z.iso.datetime().nullable(),
  completedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

export const labRunEventDtoSchema = z.object({
  id: z.string(),
  labRunId: z.string(),
  kind: z.string(),
  actorUserId: z.string().nullable(),
  message: z.string(),
  // Additive (A10, announced): flat step meta for timeline badges.
  meta: metadataValueSchema,
  createdAt: z.iso.datetime(),
});

export const labDefenseDtoSchema = z.object({
  scenario: z.string(),
  defenseEnabled: z.boolean(),
  challengeThreshold: z.number().int().nullable(),
  holdThreshold: z.number().int().nullable(),
});

export const listScenariosInputSchema = emptyInputSchema;
export const listScenariosOutputSchema = z.object({ items: z.array(labScenarioDtoSchema) });
export const resetLabInputSchema = z.object({ scenario: labScenarioCodeSchema.optional() });
export const resetLabOutputSchema = z.object({
  reset: z.boolean(),
  walletsReset: z.number().int(),
});
export const runScenarioInputSchema = z.object({
  scenario: labScenarioCodeSchema,
  targetUserId: idInputSchema.optional(),
  defenseEnabled: z.boolean().optional(),
  config: metadataInputSchema.optional(),
});
export const runScenarioOutputSchema = labRunDtoSchema;
export const runQrAdversarialInputSchema = z.object({
  defenseEnabled: z.boolean().optional(),
});
export const runQrAdversarialOutputSchema = labRunDtoSchema;
export const listRunsInputSchema = paginationInputSchema.extend({
  scenario: labScenarioCodeSchema.optional(),
  status: z.string().trim().min(1).max(64).optional(),
});
export const listRunsOutputSchema = pageSchema(labRunDtoSchema);
export const getRunInputSchema = z.object({ runId: idInputSchema });
export const getRunOutputSchema = labRunDtoSchema;
export const listRunEventsInputSchema = paginationInputSchema.extend({ runId: idInputSchema });
export const listRunEventsOutputSchema = pageSchema(labRunEventDtoSchema);
export const getDefensesInputSchema = z.object({ scenario: labScenarioCodeSchema.optional() });
export const getDefensesOutputSchema = z.object({ items: z.array(labDefenseDtoSchema) });
export const updateDefensesInputSchema = z.object({
  scenario: labScenarioCodeSchema,
  defenseEnabled: z.boolean().optional(),
  challengeThreshold: z.number().int().min(0).nullable().optional(),
  holdThreshold: z.number().int().min(0).nullable().optional(),
  config: metadataInputSchema.optional(),
});
export const updateDefensesOutputSchema = labDefenseDtoSchema;
