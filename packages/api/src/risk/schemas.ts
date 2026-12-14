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
  // Additive (A08): rule condition jsonb + derived rule type, so the admin
  // UI can edit thresholds without a second round-trip.
  condition: z.record(z.string(), z.unknown()).optional(),
  ruleType: z.string().nullable().optional(),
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
  // Additive (A08): payload snapshot / review metadata + user agent.
  userAgent: z.string().nullable().optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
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
  // Additive (A08): payment/wallet references stored on the risk event.
  walletId: idInputSchema.optional(),
  subjectId: idInputSchema.optional(),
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
  // Additive (A08): editable thresholds/scope so admins can tune rules.
  scope: z.string().trim().min(1).max(64).optional(),
  condition: z.record(z.string(), z.unknown()).optional(),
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

/** Additive (A12): fraud decision trend and rule hit aggregates for admins. */
export const riskAnalyticsInputSchema = z.object({
  days: z.number().int().min(7).max(90).optional(),
});
export const riskAnalyticsPointDtoSchema = z.object({
  date: z.string(),
  allow: z.number().int(),
  challenge: z.number().int(),
  hold: z.number().int(),
  block: z.number().int(),
});
export const riskAnalyticsOutputSchema = z.object({
  days: z.number().int(),
  totals: z.object({
    total: z.number().int(),
    allow: z.number().int(),
    challenge: z.number().int(),
    hold: z.number().int(),
    block: z.number().int(),
    pendingReview: z.number().int(),
  }),
  series: z.array(riskAnalyticsPointDtoSchema),
  topRules: z.array(
    z.object({
      ruleCode: z.string(),
      count: z.number().int(),
      block: z.number().int(),
      hold: z.number().int(),
    }),
  ),
  recent: z.array(riskEventDtoSchema),
});

// --- Additive A08 procedures: step-up challenges, blacklist, account lock ---

export const challengePayloadInputSchema = z.record(z.string(), z.unknown());

export const createChallengeInputSchema = z.object({
  action: z.string().trim().min(1).max(64),
  actorUserId: idInputSchema.optional(),
  counterpartyUserId: idInputSchema.optional(),
  currency: currencyCodeInputSchema,
  amountMinor: amountMinorInputSchema,
  ipAddress: z.string().trim().max(64).optional(),
  userAgent: z.string().trim().max(512).optional(),
  meta: metadataInputSchema.optional(),
  walletId: idInputSchema.optional(),
  subjectId: idInputSchema.optional(),
  payload: challengePayloadInputSchema,
  ttlMinutes: z.number().int().min(1).max(60).optional(),
  idempotencyKey: idempotencyKeyInputSchema.optional(),
});
export const createChallengeOutputSchema = z.object({
  challengeId: z.string(),
  status: z.string(),
  decision: z.string(),
  expiresAt: z.iso.datetime().nullable(),
  // Simulated delivery: the code is returned to the authenticated owner so
  // the demo/lab can complete the flow (A11 wires real email delivery).
  otpCode: z.string().nullable(),
});

export const getChallengeInputSchema = z.object({ challengeId: idInputSchema });
export const getChallengeOutputSchema = z.object({
  challengeId: z.string(),
  status: z.string(),
  decision: z.string(),
  score: z.number().int(),
  reason: z.string().nullable(),
  subjectType: z.string(),
  subjectId: z.string().nullable(),
  userId: z.string().nullable(),
  amountMinor: z.number().int().nullable(),
  currency: z.string().nullable(),
  payload: z.record(z.string(), z.unknown()),
  expiresAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

export const verifyChallengeInputSchema = z.object({
  challengeId: idInputSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/),
});
export const verifyChallengeOutputSchema = z.object({
  challengeId: z.string(),
  verified: z.boolean(),
  alreadyConsumed: z.boolean(),
  resumed: z.boolean(),
  status: z.string(),
  referenceId: z.string().nullable(),
});

export const blacklistEntryDtoSchema = z.object({
  kind: z.enum(["user", "email", "device", "ip"]),
  value: z.string(),
});
export const listBlacklistInputSchema = emptyInputSchema;
export const listBlacklistOutputSchema = pageSchema(blacklistEntryDtoSchema);
export const addBlacklistEntryInputSchema = z.object({
  kind: z.enum(["user", "email", "device", "ip"]),
  value: z.string().trim().min(1).max(320),
});
export const addBlacklistEntryOutputSchema = blacklistEntryDtoSchema;
export const removeBlacklistEntryInputSchema = addBlacklistEntryInputSchema;
export const removeBlacklistEntryOutputSchema = z.object({ removed: z.boolean() });

export const setAccountLockedInputSchema = z.object({
  userId: idInputSchema,
  locked: z.boolean(),
  reason: z.string().trim().max(500).optional(),
});
export const setAccountLockedOutputSchema = z.object({
  userId: z.string(),
  locked: z.boolean(),
  banned: z.boolean(),
});
