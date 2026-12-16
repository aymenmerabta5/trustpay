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

// --- Tier 0 -> Tier 4 showcase DTOs ---------------------------------------

export const tierShowcaseDispositionSchema = z.enum(["confirmed_fraud", "legitimate", "escalated"]);
export const tierShowcaseStepDecisionSchema = z.enum(["allowed", "challenged", "held", "blocked"]);
export const tierShowcaseLayerVerdictSchema = z.enum(["catch", "warning", "clear"]);
export const tierShowcaseEvidenceKindSchema = z.enum([
  "assessment",
  "queue",
  "case",
  "rule",
  "audit",
]);
export const tierShowcaseRiskLevelSchema = z.enum(["low", "medium", "high"]);
export const tierShowcaseReversibilitySchema = z.enum([
  "reversible",
  "compensable",
  "irreversible",
]);
export const tierShowcaseActionDecisionSchema = z.enum(["approved", "denied", "revoked"]);
export const tierShowcaseAudienceSchema = z.enum(["staff", "customer"]);

const tierShowcaseStringListSchema = z.array(z.string());

export const tierShowcaseLayerFindingSchema = z.object({
  layerId: z.string(),
  verdict: tierShowcaseLayerVerdictSchema,
  evidenceId: z.string(),
});

export const tierShowcaseEvidenceRefSchema = z.object({
  id: z.string(),
  kind: tierShowcaseEvidenceKindSchema,
  reference: z.string(),
});

export const tierShowcaseProposedActionSchema = z.object({
  actionType: z.string(),
  targetType: z.string(),
  targetId: z.string(),
  rationaleCode: z.string(),
  payloadHash: z.string(),
  riskLevel: tierShowcaseRiskLevelSchema,
  reversibility: tierShowcaseReversibilitySchema,
  approvalRole: z.enum(["analyst", "admin"]),
  requiresHumanApproval: z.literal(true),
  requiresFourEyes: z.boolean(),
});

export const tierShowcaseTier0Schema = z.object({
  tier: z.literal(0),
  mode: z.literal("live"),
  runId: z.string(),
  verdict: z.string(),
  defenseEnabled: z.boolean(),
  blockedCount: z.number().int(),
  allowedCount: z.number().int(),
  totalCount: z.number().int(),
  layersFired: tierShowcaseStringListSchema,
  codes: tierShowcaseStringListSchema,
});

export const tierShowcaseTier1Schema = z.object({
  tier: z.literal(1),
  mode: z.literal("live"),
  runId: z.string(),
  scenario: z.literal("account_takeover"),
  verdict: z.string(),
  defenseEnabled: z.boolean(),
  decision: tierShowcaseStepDecisionSchema.nullable(),
  stoppedBy: z.string().nullable(),
  stoppedByLayer: z.string().nullable(),
  layersFired: tierShowcaseStringListSchema,
  riskScore: z.number().nullable(),
  amountMinor: z.number().int(),
  currency: z.string(),
  targetUserId: z.string().nullable(),
  stepCount: z.number().int(),
  counts: z.object({
    allowed: z.number().int(),
    challenged: z.number().int(),
    held: z.number().int(),
    blocked: z.number().int(),
  }),
});

export const tierShowcaseTier2Schema = z.object({
  tier: z.literal(2),
  mode: z.literal("simulated"),
  caseId: z.string(),
  sourceRunId: z.string(),
  recommendedDisposition: tierShowcaseDispositionSchema,
  confidence: z.number(),
  reasonCodes: tierShowcaseStringListSchema,
  layerFindings: z.array(tierShowcaseLayerFindingSchema),
  evidence: z.array(tierShowcaseEvidenceRefSchema),
  proposedActions: z.array(tierShowcaseProposedActionSchema),
  limitationCodes: tierShowcaseStringListSchema,
});

export const tierShowcasePortfolioCaseSchema = z.object({
  caseId: z.string(),
  sourceRunId: z.string(),
  kind: z.enum(["case", "control"]),
  disposition: tierShowcaseDispositionSchema,
  confidence: z.number(),
  amountMinor: z.number().int(),
  currency: z.string(),
  reasonCodes: tierShowcaseStringListSchema,
});

export const tierShowcaseNotificationSchema = z.object({
  audience: tierShowcaseAudienceSchema,
  recipientUserId: z.string(),
  recipientName: z.string().nullable(),
  kind: z.string(),
  title: z.string(),
  body: z.string(),
  href: z.string().nullable(),
  data: metadataValueSchema,
  notificationId: z.string().nullable(),
  delivered: z.boolean(),
  failureCode: z.string().nullable(),
});

export const tierShowcaseTier3Schema = z.object({
  tier: z.literal(3),
  mode: z.literal("simulated"),
  windowStart: z.iso.datetime(),
  windowEnd: z.iso.datetime(),
  counts: z.object({
    cases: z.number().int(),
    confirmedFraud: z.number().int(),
    legitimate: z.number().int(),
    escalated: z.number().int(),
    amountMinor: z.number().int(),
  }),
  cases: z.array(tierShowcasePortfolioCaseSchema),
  clusters: z.array(
    z.object({
      entityType: z.string(),
      entityHash: z.string(),
      caseIds: tierShowcaseStringListSchema,
      risk: tierShowcaseRiskLevelSchema,
    }),
  ),
  slaRisks: z.array(
    z.object({
      caseId: z.string(),
      bucket: z.enum(["near", "overdue", "aged"]),
      owner: z.string(),
    }),
  ),
  layerGaps: z.array(
    z.object({
      layerId: z.string(),
      count: z.number().int(),
      noteCode: z.string(),
    }),
  ),
  recommendedCases: z.array(
    z.object({
      caseId: z.string(),
      reasonCode: z.string(),
      proposedAction: z.enum(["escalate", "assign", "new_case"]),
    }),
  ),
  limitationCodes: tierShowcaseStringListSchema,
  notifications: z.array(tierShowcaseNotificationSchema),
});

export const tierShowcaseTier4DecisionSchema = z.object({
  actionId: z.string(),
  caseId: z.string(),
  actionType: z.string(),
  decision: tierShowcaseActionDecisionSchema,
  decidedByUserId: z.string(),
  decidedByName: z.string().nullable(),
  reasonCode: z.string(),
  payloadHash: z.string(),
  requiresFourEyes: z.boolean(),
  executed: z.boolean(),
  mode: z.literal("simulated"),
  finalDisposition: tierShowcaseDispositionSchema,
});

export const tierShowcaseTier4Schema = z.object({
  tier: z.literal(4),
  mode: z.literal("simulated"),
  decisions: z.array(tierShowcaseTier4DecisionSchema),
  controls: z.object({
    agentsEnabled: z.boolean(),
    tier2Enabled: z.boolean(),
    tier3Enabled: z.boolean(),
    actionsEnabled: z.boolean(),
    autoDispatchEnabled: z.boolean(),
    version: z.number().int(),
    reason: z.string().nullable(),
    updatedAt: z.iso.datetime().nullable(),
  }),
  notifications: z.array(tierShowcaseNotificationSchema),
});

export const labTierShowcaseDtoSchema = z.object({
  id: z.string(),
  status: z.string(),
  createdAt: z.iso.datetime(),
  result: z.object({
    version: z.literal(1),
    mode: z.literal("simulated"),
    runs: z.object({
      tier0RunId: z.string(),
      tier1RunId: z.string(),
      controlRunId: z.string(),
    }),
    tier0: tierShowcaseTier0Schema,
    tier1: tierShowcaseTier1Schema,
    tier2: tierShowcaseTier2Schema,
    tier3: tierShowcaseTier3Schema,
    tier4: tierShowcaseTier4Schema,
  }),
});

export const runTierShowcaseInputSchema = emptyInputSchema;
export const runTierShowcaseOutputSchema = labTierShowcaseDtoSchema;
export const getLatestTierShowcaseInputSchema = emptyInputSchema;
export const getLatestTierShowcaseOutputSchema = z.object({
  showcase: labTierShowcaseDtoSchema.nullable(),
});
