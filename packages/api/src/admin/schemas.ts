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

/** Additive (A12): a trailing-window operations read model for the admin dashboard. */
export const adminOverviewInputSchema = z.object({
  days: z.number().int().min(7).max(90).optional(),
  currency: currencyCodeInputSchema.optional(),
});

export const insightsDailyPointDtoSchema = z.object({
  date: z.string(),
  volumeMinor: amountMinorValueSchema,
  feesMinor: amountMinorValueSchema,
  payments: z.number().int(),
  fraud: z.number().int(),
});

export const insightsCurrencyBookDtoSchema = z.object({
  currency: currencyValueSchema,
  volumeMinor: amountMinorValueSchema,
  feesMinor: amountMinorValueSchema,
  walletBalanceMinor: amountMinorValueSchema,
  heldMinor: amountMinorValueSchema,
});

export const insightsSystemWalletDtoSchema = z.object({
  currency: currencyValueSchema,
  systemKind: z.string(),
  balanceMinor: amountMinorValueSchema,
  heldMinor: amountMinorValueSchema,
});

export const insightsRiskMixDtoSchema = z.object({
  total: z.number().int(),
  allow: z.number().int(),
  challenge: z.number().int(),
  hold: z.number().int(),
  block: z.number().int(),
  pendingReview: z.number().int(),
});

export const insightsDisputeMixDtoSchema = z.object({
  open: z.number().int(),
  underReview: z.number().int(),
  resolved: z.number().int(),
  withdrawn: z.number().int(),
  total: z.number().int(),
});

export const insightsRiskRuleDtoSchema = z.object({
  ruleCode: z.string(),
  count: z.number().int(),
  block: z.number().int(),
  hold: z.number().int(),
});

export const insightsRiskEventDtoSchema = z.object({
  id: z.string(),
  decision: z.string(),
  score: z.number().int(),
  subjectType: z.string(),
  subjectId: z.string().nullable(),
  reason: z.string().nullable(),
  userId: z.string().nullable(),
  userLabel: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export const insightsAuditEntryDtoSchema = z.object({
  id: z.string(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  actorUserId: z.string().nullable(),
  actorLabel: z.string().nullable(),
  currency: currencyValueSchema.nullable(),
  amountMinor: amountMinorValueSchema.nullable(),
  createdAt: z.iso.datetime(),
});

export const adminOverviewOutputSchema = z.object({
  days: z.number().int(),
  currency: currencyValueSchema,
  metrics: adminMetricsDtoSchema,
  series: z.array(insightsDailyPointDtoSchema),
  currencies: z.array(insightsCurrencyBookDtoSchema),
  systemWallets: z.array(insightsSystemWalletDtoSchema),
  risk: insightsRiskMixDtoSchema,
  disputes: insightsDisputeMixDtoSchema,
  topRules: z.array(insightsRiskRuleDtoSchema),
  recentRiskEvents: z.array(insightsRiskEventDtoSchema),
  recentAudit: z.array(insightsAuditEntryDtoSchema),
  generatedAt: z.iso.datetime(),
});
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

// ---------------------------------------------------------------------------
// C1 fraud cases and label governance (areas 8 and 9).
// ---------------------------------------------------------------------------

export const fraudCaseEntityKindSchema = z.enum(["payer", "device", "merchant", "beneficiary"]);
export const fraudCaseStatusSchema = z.enum(["open", "in_review", "escalated", "closed"]);
export const fraudCaseDispositionSchema = z.enum(["confirmed_fraud", "legitimate", "escalated"]);

/** One persisted reason: SHAP model contribution or rule code. */
export const fraudCaseReasonDtoSchema = z.object({
  code: z.string(),
  label: z.string(),
  source: z.string(),
  contribution: z.number(),
});

/** Per-payment explanation linked to a case (top-3 model + rule reasons). */
export const fraudCasePaymentDtoSchema = z.object({
  queueId: z.string(),
  txnId: z.string(),
  queueStatus: z.string(),
  topReasons: z.array(fraudCaseReasonDtoSchema),
});

export const fraudCaseDtoSchema = z.object({
  caseKey: z.string(),
  entityKind: fraudCaseEntityKindSchema,
  entityHash: z.string(),
  status: fraudCaseStatusSchema,
  priority: z.number().int(),
  expectedLossMinor: z.number().int(),
  itemCount: z.number().int(),
  assignedAnalystId: z.string().nullable(),
  claimedAt: z.iso.datetime().nullable(),
  slaDueAt: z.iso.datetime().nullable(),
  oldestFlaggedAt: z.iso.datetime().nullable(),
  closedAt: z.iso.datetime().nullable(),
  disposition: z.string().nullable(),
  topReasons: z.array(fraudCaseReasonDtoSchema),
  /** The individual payments, each with its own top-3 reasons. */
  payments: z.array(fraudCasePaymentDtoSchema),
  updatedAt: z.iso.datetime(),
});

export const listFraudCasesInputSchema = z.object({
  status: fraudCaseStatusSchema.optional(),
  limit: z.number().int().min(1).max(100).optional(),
});
export const listFraudCasesOutputSchema = z.object({
  items: z.array(fraudCaseDtoSchema),
  totalItems: z.number().int(),
  generatedAt: z.iso.datetime(),
});

export const fraudCaseKeyInputSchema = z.object({
  caseKey: z.string().trim().min(1).max(512),
});
export const getFraudCaseOutputSchema = fraudCaseDtoSchema;
export const assignFraudCaseInputSchema = fraudCaseKeyInputSchema.extend({
  analystId: idInputSchema,
});
export const closeFraudCaseInputSchema = fraudCaseKeyInputSchema.extend({
  disposition: fraudCaseDispositionSchema,
});

/**
 * Maturity window in days for a decided label. Defaults to the
 * `DEFAULT_LABEL_MATURITY_DAYS` value of the label-governance module.
 */
export const fraudLabelMetricsInputSchema = z.object({
  maturityDays: z.number().int().min(0).max(90).optional(),
});

export const fraudLabelMetricsOutputSchema = z.object({
  maturityDays: z.number().int(),
  totalLabels: z.number().int(),
  confirmedFraud: z.number().int(),
  legitimate: z.number().int(),
  escalated: z.number().int(),
  censored: z.number().int(),
  simulatedExcluded: z.number().int(),
  eligible: z.number().int(),
  mature: z.number().int(),
  immature: z.number().int(),
  byDisposition: z.array(
    z.object({ disposition: z.string(), source: z.string(), total: z.number().int() }),
  ),
});

export const activeLearningInputSchema = z.object({
  limit: z.number().int().min(1).max(500).optional(),
  minPriority: z.number().min(0).max(10).optional(),
});
export const activeLearningRowDtoSchema = z.object({
  queueId: z.string(),
  score: z.number(),
  reviewThreshold: z.number(),
  blockThreshold: z.number(),
  decision: z.string(),
  status: z.string(),
  uncertainty: z.number(),
  disagreement: z.boolean(),
  priority: z.number(),
});
export const activeLearningOutputSchema = z.object({
  items: z.array(activeLearningRowDtoSchema),
  generatedAt: z.iso.datetime(),
});

export const secondaryReviewDispositionSchema = z.enum([
  "confirmed_fraud",
  "legitimate",
  "escalated",
]);
export const recordSecondaryReviewInputSchema = z.object({
  queueId: z.string().uuid(),
  secondDisposition: secondaryReviewDispositionSchema,
  notes: z.string().trim().max(2_000).optional(),
});
export const fraudLabelReviewDtoSchema = z.object({
  id: z.string(),
  labelId: z.string(),
  queueId: z.string(),
  reviewerId: z.string().nullable(),
  round: z.number().int(),
  firstDisposition: z.string(),
  secondDisposition: z.string(),
  agreed: z.boolean(),
  reviewedAt: z.iso.datetime().nullable(),
});
export const secondaryReviewMetricsDtoSchema = z.object({
  reviewed: z.number().int(),
  agreed: z.number().int(),
  partial: z.number().int(),
  disagreed: z.number().int(),
  agreementRate: z.number().nullable(),
  kappa: z.number(),
  observedAgreement: z.number(),
  expectedAgreement: z.number(),
  pairs: z.number().int(),
  categories: z.array(z.string()),
  degenerate: z.boolean(),
});
export const secondaryReviewMetricsInputSchema = z.object({
  limit: z.number().int().min(1).max(5_000).optional(),
});
export const recordSecondaryReviewOutputSchema = z.object({
  review: fraudLabelReviewDtoSchema,
  metrics: secondaryReviewMetricsDtoSchema,
});
export const secondaryReviewMetricsOutputSchema = secondaryReviewMetricsDtoSchema;
export const secondaryReviewSampleInputSchema = z.object({
  rate: z.number().min(0).max(1).optional(),
  seed: z.string().trim().min(1).max(128).optional(),
  limit: z.number().int().min(1).max(5_000).optional(),
});
export const secondaryReviewSampleDtoSchema = z.object({
  labelId: z.string(),
  queueId: z.string(),
  disposition: z.string(),
  round: z.number().int(),
  decidedAt: z.iso.datetime(),
  score: z.number().nullable(),
});
export const secondaryReviewSampleOutputSchema = z.array(secondaryReviewSampleDtoSchema);

export const fraudRetrainingDecisionInputSchema = z.object({
  minConfirmations: z.number().int().min(0).max(10_000).optional(),
  maxAgeDays: z.number().min(0).max(3650).optional(),
  maturityDays: z.number().int().min(0).max(90).optional(),
});
export const fraudRetrainingDecisionOutputSchema = z.object({
  shouldRetrain: z.boolean(),
  reasons: z.array(z.string()),
  newConfirmations: z.number().int(),
  driftAlert: z.boolean(),
  watchAlertCodes: z.array(z.string()),
  lastTrainedAt: z.iso.datetime().nullable(),
});
