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
  /** Fail-safe provenance: present when the path degraded. */
  degraded: z.boolean().optional(),
  mode: z.enum(["full", "rules_only", "fail_closed"]).optional(),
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
  // Governance metadata (item 12): owner, version, lifecycle, expiry/shadow
  // window, test evidence and kill-switch state.
  owner: z.string().optional(),
  version: z.number().int().optional(),
  status: z.string().optional(),
  expiresAt: z.iso.datetime().nullable().optional(),
  shadowUntil: z.iso.datetime().nullable().optional(),
  testRef: z.string().nullable().optional(),
  backtest: z.record(z.string(), z.unknown()).nullable().optional(),
  killedAt: z.iso.datetime().nullable().optional(),
  killReason: z.string().nullable().optional(),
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
export const riskChallengeOutcomesDtoSchema = z.object({
  pending: z.number().int(),
  consumed: z.number().int(),
  expired: z.number().int(),
  locked: z.number().int(),
});
export const riskReasonInsightDtoSchema = z.object({
  reason: z.string(),
  count: z.number().int(),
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
  challengeOutcomes: riskChallengeOutcomesDtoSchema,
  topReasons: z.array(riskReasonInsightDtoSchema),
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

// --- C1 QR fraud detection: model scoring, analyst queue, decision log ---

export const fraudDecisionValueSchema = z.enum(["approve", "review", "block"]);
/** Internal action; challenge/hold/review all surface as `review`. */
export const fraudActionSchema = z.enum(["approve", "review", "challenge", "hold", "block"]);
export const fraudAmountBandSchema = z.enum(["micro", "low", "medium", "high", "very_high"]);

export const fraudExpectedLossDtoSchema = z.object({
  action: fraudActionSchema,
  decision: fraudDecisionValueSchema,
  amountBand: fraudAmountBandSchema,
  thresholds: z.object({ review: z.number(), block: z.number() }),
  fraudProbability: z.number(),
  amountDzd: z.number(),
  expectedFraudLossDzd: z.number(),
  costs: z.object({
    approve: z.number(),
    review: z.number(),
    challenge: z.number(),
    hold: z.number(),
    block: z.number(),
  }),
  chosenCostDzd: z.number(),
  friction: z.object({ challenge: z.number(), hold: z.number(), block: z.number() }),
});
export const analystDispositionSchema = z.enum(["confirmed_fraud", "legitimate", "escalated"]);
export const analystQueueStatusSchema = z.enum([
  "pending",
  "in_review",
  "decided",
  "escalated",
  "expired",
]);
export const fraudEnvironmentSchema = z.enum(["production", "sandbox", "benchmark"]);

export const fraudReasonCodeDtoSchema = z.object({
  code: z.string(),
  label: z.string(),
  detail: z.string(),
  source: z.enum(["model", "rule", "signal"]),
});

export const scoreQrPaymentInputSchema = z
  .object({
    amountDzd: z.number().positive().max(1_000_000).optional(),
    amountMinor: z.number().int().positive().max(100_000_000).optional(),
    currency: currencyCodeInputSchema.optional(),
    channel: z.enum(["tpe", "internet", "mobile", "p2p"]),
    subjectId: idInputSchema.optional(),
    environment: fraudEnvironmentSchema.optional(),
    merchantId: idInputSchema.optional(),
    merchantSectorNaa: z.string().trim().min(1).max(16).optional(),
    merchantWilaya: z.string().trim().min(1).max(64).optional(),
    scfRevenueAccount: z.string().trim().min(1).max(16).optional(),
    payerUserId: idInputSchema.optional(),
    payerHomeWilaya: z.string().trim().min(1).max(64).optional(),
    ipWilaya: z.string().trim().min(1).max(64).optional(),
    ipAddress: z.string().trim().max(64).optional(),
    deviceId: z.string().trim().max(128).optional(),
    deviceOs: z.string().trim().min(1).max(32).optional(),
    deviceAgeDays: z.number().min(0).max(100_000).optional(),
    failedPins1h: z.number().int().min(0).max(100).optional(),
    eventTime: z.iso.datetime({ offset: true }).optional(),
    timezoneOffsetMinutes: z.number().int().min(-720).max(840).optional(),
    qrPayload: z.string().trim().min(1).max(1024).optional(),
    qrSource: z.enum(["camera", "gallery", "url"]).optional(),
    expectedMerchantName: z.string().trim().min(1).max(120).optional(),
    velocity: z
      .object({
        payerTxnCount1h: z.number().int().min(0).optional(),
        payerAmountSum1h: z.number().min(0).optional(),
        deviceTxnCount1h: z.number().int().min(0).optional(),
        merchantTxnCount1h: z.number().int().min(0).optional(),
      })
      .optional(),
  })
  .refine((value) => value.amountDzd !== undefined || value.amountMinor !== undefined, {
    message: "amountDzd or amountMinor is required",
  })
  .refine(
    (value) =>
      value.qrPayload !== undefined ||
      (value.qrSource === undefined && value.expectedMerchantName === undefined),
    { message: "qrSource and expectedMerchantName require qrPayload" },
  );

export const scoreQrPaymentOutputSchema = z.object({
  assessmentId: z.string(),
  queueId: z.string().nullable(),
  decision: fraudDecisionValueSchema,
  action: fraudActionSchema,
  modelDecision: fraudDecisionValueSchema,
  ruleDecision: fraudDecisionValueSchema,
  score: z.number(),
  thresholds: z.object({ review: z.number(), block: z.number() }),
  amountBand: fraudAmountBandSchema.nullable(),
  expectedLoss: fraudExpectedLossDtoSchema.nullable(),
  /** Server-owned step-up intent; the payment still surfaces as review. */
  challengeIntent: z
    .object({
      required: z.literal(true),
      kind: z.enum(["otp", "settlement_hold"]),
      action: z.enum(["challenge", "hold"]),
      reason: z.string(),
    })
    .nullable(),
  reasonCodes: z.array(fraudReasonCodeDtoSchema),
  explanations: z.array(z.string()),
  modelName: z.string(),
  modelVersion: z.string(),
  qrVerification: z
    .object({
      merchantName: z.string().nullable(),
      merchantTrusted: z.boolean(),
      isDynamic: z.boolean(),
      hardRejects: z.array(z.string()),
      warnings: z.array(z.string()),
      boundAmountDzd: z.number().nullable(),
    })
    .nullable(),
});

/** Admin audit view of one persisted assessment (reproducibility check). */
export const fraudAssessmentAuditDtoSchema = z.object({
  id: z.string(),
  subjectId: z.string().nullable(),
  actorUserId: z.string().nullable(),
  beneficiaryId: z.string().nullable(),
  merchantId: z.string().nullable(),
  deviceId: z.string().nullable(),
  ipAddress: z.string().nullable(),
  eventTime: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  decision: z.string(),
  action: z.string().nullable(),
  amountBand: z.string().nullable(),
  score: z.number(),
  calibratedScore: z.number().nullable(),
  productionProbability: z.number().nullable(),
  calibratorVersion: z.string().nullable(),
  thresholds: z.object({ review: z.number(), block: z.number() }),
  expectedLossMinor: z.number().int().nullable(),
  expectedFraudLossMinor: z.number().int().nullable(),
  challengeIntent: z.record(z.string(), z.unknown()).nullable(),
  windowDefinition: z.record(z.string(), z.unknown()).nullable(),
  aggregateSnapshot: z.record(z.string(), z.unknown()).nullable(),
  aggregateHash: z.string().nullable(),
  featureVectorHash: z.string().nullable(),
  policySnapshot: z.record(z.string(), z.unknown()).nullable(),
  policyValues: z.record(z.string(), z.union([z.number(), z.string()])).nullable(),
  reasonCodes: z.array(fraudReasonCodeDtoSchema),
  explanations: z.array(z.string()),
  verification: z.object({
    valid: z.boolean(),
    aggregateHashMatches: z.boolean(),
    featureVectorHashMatches: z.boolean(),
    problems: z.array(z.string()),
  }),
});
export const getFraudAssessmentInputSchema = z.object({ assessmentId: idInputSchema });
export const getFraudAssessmentOutputSchema = fraudAssessmentAuditDtoSchema;

/** Admin visibility of the runtime fraud policy and its operating points. */
export const fraudPolicyConfigDtoSchema = z.object({
  source: z.enum(["database", "default"]),
  effective: z.record(z.string(), z.number()),
  defaults: z.record(z.string(), z.number()),
  overrides: z.record(z.string(), z.number()),
  notes: z.string().nullable(),
  updatedAt: z.iso.datetime().nullable(),
  updatedBy: z.string().nullable(),
  modelVersion: z.string(),
  thresholds: z.object({ review: z.number(), block: z.number() }),
  operatingPoints: z.object({
    published: z.object({ review: z.number(), block: z.number() }),
    capacityReview: z.number().nullable(),
    expectedCostReview: z.number().nullable(),
    expectedCostBlock: z.number().nullable(),
    keptForServing: z.object({ review: z.number(), block: z.number() }),
    reconciliation: z.array(z.string()),
  }),
});
export const getFraudPolicyConfigInputSchema = emptyInputSchema;
export const getFraudPolicyConfigOutputSchema = fraudPolicyConfigDtoSchema;
export const updateFraudPolicyConfigInputSchema = z.object({
  costMatrix: z.record(z.string(), z.number()).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});
export const updateFraudPolicyConfigOutputSchema = fraudPolicyConfigDtoSchema;

export const analystQueueItemDtoSchema = z.object({
  id: z.string(),
  assessmentId: z.string().nullable(),
  txnId: z.string(),
  environment: z.string(),
  flaggedAt: z.iso.datetime(),
  flaggedBy: z.string(),
  modelName: z.string().nullable(),
  modelVersion: z.string().nullable(),
  score: z.number().nullable(),
  decision: z.string(),
  recommendedAction: fraudActionSchema.nullable(),
  amountBand: fraudAmountBandSchema.nullable(),
  expectedLossMinor: z.number().int().nullable(),
  thresholdReview: z.number().nullable(),
  thresholdBlock: z.number().nullable(),
  reasonCodes: z.array(z.string()),
  explanations: z.array(z.string()),
  amountMinor: z.number().int().nullable(),
  currency: z.string().nullable(),
  payerUserId: z.string().nullable(),
  merchantId: z.string().nullable(),
  deviceId: z.string().nullable(),
  ipAddress: z.string().nullable(),
  priority: z.number().int(),
  status: z.string(),
  assignedAnalystId: z.string().nullable(),
  assignedAt: z.iso.datetime().nullable(),
  slaDueAt: z.iso.datetime().nullable(),
  disposition: z.string().nullable(),
  dispositionSource: z.string().nullable(),
  analystId: z.string().nullable(),
  dispositionReasonCodes: z.array(z.string()).nullable(),
  decidedAt: z.iso.datetime().nullable(),
  finalLabel: z.number().int().nullable(),
  notes: z.string().nullable(),
  supersededByQueueId: z.string().nullable(),
  updatedAt: z.iso.datetime(),
});

export const listAnalystQueueInputSchema = paginationInputSchema.extend({
  status: analystQueueStatusSchema.optional(),
  disposition: analystDispositionSchema.optional(),
  decision: fraudDecisionValueSchema.optional(),
  source: z.enum(["analyst", "simulated", "imported_external"]).optional(),
});
export const listAnalystQueueOutputSchema = pageSchema(analystQueueItemDtoSchema);

export const analystQueueIdInputSchema = z.object({ queueId: idInputSchema });
export const analystQueueItemOutputSchema = analystQueueItemDtoSchema;

export const assignAnalystQueueInputSchema = z.object({
  queueId: idInputSchema,
  analystId: idInputSchema,
});

export const setAnalystDispositionInputSchema = z.object({
  queueId: idInputSchema,
  disposition: analystDispositionSchema,
  reasonCodes: z.array(z.string().trim().min(1).max(64)).max(20).optional(),
  notes: z.string().trim().max(2000).optional(),
  /** Records a clearly-labelled simulated disposition (non-production only). */
  simulated: z.boolean().optional(),
});

export const escalateAnalystQueueInputSchema = z.object({
  queueId: idInputSchema,
  reasonCodes: z.array(z.string().trim().min(1).max(64)).max(20).optional(),
  notes: z.string().trim().max(2000).optional(),
});

export const reopenAnalystQueueInputSchema = z.object({
  queueId: idInputSchema,
  notes: z.string().trim().max(2000).optional(),
});

export const overrideAnalystDispositionInputSchema = z.object({
  queueId: idInputSchema,
  disposition: analystDispositionSchema,
  reasonCodes: z.array(z.string().trim().min(1).max(64)).max(20).optional(),
  notes: z.string().trim().max(2000).optional(),
});

export const analystDecisionRecordDtoSchema = z.object({
  id: z.string(),
  queueId: z.string(),
  txnId: z.string(),
  actorType: z.string(),
  actorId: z.string(),
  action: z.string(),
  fromStatus: z.string().nullable(),
  toStatus: z.string().nullable(),
  dispositionBefore: z.string().nullable(),
  dispositionAfter: z.string().nullable(),
  reasonCodes: z.array(z.string()).nullable(),
  scoreSnapshot: z.number().nullable(),
  notes: z.string().nullable(),
  occurredAt: z.iso.datetime(),
  requestId: z.string().nullable(),
  prevHash: z.string().nullable(),
  entryHash: z.string().nullable(),
});

export const listAnalystDecisionsInputSchema = paginationInputSchema.extend({
  queueId: idInputSchema.optional(),
  txnId: idInputSchema.optional(),
});
export const listAnalystDecisionsOutputSchema = pageSchema(analystDecisionRecordDtoSchema);

export const getFraudMetricsInputSchema = z.object({
  days: z.number().int().min(1).max(365).optional(),
});
export const getFraudMetricsOutputSchema = z.object({
  windowDays: z.number().int(),
  assessments: z.object({
    total: z.number().int(),
    approve: z.number().int(),
    review: z.number().int(),
    block: z.number().int(),
    approveRate: z.number().nullable(),
    reviewRate: z.number().nullable(),
    blockRate: z.number().nullable(),
    challenge: z.number().int(),
    hold: z.number().int(),
    frictionRate: z.number().nullable(),
  }),
  queue: z.object({
    open: z.number().int(),
    decided: z.number().int(),
    escalated: z.number().int(),
    oldestOpenAgeHours: z.number().nullable(),
    avgDecisionHours: z.number().nullable(),
    avgFraudConfirmationHours: z.number().nullable(),
  }),
  human: z.object({
    confirmedFraud: z.number().int(),
    legitimate: z.number().int(),
    escalated: z.number().int(),
    precisionAtReview: z.number().nullable(),
    confirmationRate: z.number().nullable(),
    falsePositiveRate: z.number().nullable(),
  }),
  labelMaturity: z.object({
    maturityDays: z.number().int(),
    mature: z.number().int(),
    immature: z.number().int(),
    maturityRate: z.number().nullable(),
  }),
  money: z.object({
    byCurrency: z.array(
      z.object({
        currency: z.string(),
        assessedVolumeMinor: z.number().int(),
        blockedVolumeMinor: z.number().int(),
        blockedLegitimateMinor: z.number().int(),
        confirmedFraudMinor: z.number().int(),
        expectedLossMinor: z.number().int(),
      }),
    ),
  }),
  simulated: z.object({
    confirmedFraud: z.number().int(),
    legitimate: z.number().int(),
    escalated: z.number().int(),
  }),
  falseAlarms: z.number().int(),
  pendingReview: z.number().int(),
  modelBenchmark: z.object({
    modelVersion: z.string(),
    publishedTestPrAuc: z.number(),
    publishedTestAuc: z.number(),
    refitTestPrAuc: z.number(),
    noScenarioTestPrAuc: z.number(),
    caveat: z.string(),
  }),
});

// ---------------------------------------------------------------------------
// Monitoring, champion/challenger, provenance and rules governance (items 7, 12).
// ---------------------------------------------------------------------------

export const driftFeatureReportDtoSchema = z.object({
  feature: z.string(),
  psi: z.number(),
  ks: z.number(),
  status: z.string(),
  expectedCount: z.number().int(),
  actualCount: z.number().int(),
});

export const driftSnapshotDtoSchema = z.object({
  id: z.string(),
  capturedAt: z.iso.datetime(),
  windowStart: z.iso.datetime(),
  windowEnd: z.iso.datetime(),
  windowMinutes: z.number().int(),
  modelVersion: z.string().nullable(),
  assessmentCount: z.number().int(),
  featureReports: z.array(driftFeatureReportDtoSchema),
  scorePsi: z.number(),
  scoreKs: z.number(),
  calibrationEce: z.number(),
  calibrationBrier: z.number(),
  reviewRate: z.number(),
  reviewRateBaseline: z.number(),
  reviewRateDrift: z.number(),
  status: z.string(),
  createdAt: z.iso.datetime(),
});

export const driftAlertDtoSchema = z.object({
  id: z.string(),
  snapshotId: z.string(),
  metric: z.string(),
  level: z.enum(["watch", "alert"]),
  value: z.number(),
  threshold: z.number(),
  message: z.string(),
  dispatchedAt: z.iso.datetime(),
  acknowledgedAt: z.iso.datetime().nullable(),
  acknowledgedBy: z.string().nullable(),
});

export const failsafeEventDtoSchema = z.object({
  id: z.string(),
  actorUserId: z.string().nullable(),
  action: z.string(),
  currency: z.string().nullable(),
  amountMinor: z.number(),
  mode: z.string(),
  reason: z.string(),
  decision: z.string(),
  breakerState: z.string().nullable(),
  latencyMs: z.number().int(),
  p99Ms: z.number().nullable(),
  timedOut: z.boolean(),
  createdAt: z.iso.datetime(),
});

export const driftOverviewDtoSchema = z.object({
  latest: driftSnapshotDtoSchema.nullable(),
  openAlerts: z.array(driftAlertDtoSchema),
  recentFailsafe: z.array(failsafeEventDtoSchema),
});

export const runDriftSnapshotInputSchema = z.object({
  windowMinutes: z.number().int().min(60).max(10080).optional(),
});
export const driftNotificationDtoSchema = z.object({
  delivered: z.number().int(),
  failed: z.number().int(),
  errors: z.array(z.string()),
});
export const runDriftSnapshotOutputSchema = z.object({
  snapshot: driftSnapshotDtoSchema,
  alerts: z.array(driftAlertDtoSchema),
  notification: driftNotificationDtoSchema.nullable().optional(),
});

export const listDriftSnapshotsInputSchema = z.object({
  limit: z.number().int().min(1).max(100).optional(),
});
export const listDriftSnapshotsOutputSchema = z.array(driftSnapshotDtoSchema);

export const listDriftAlertsInputSchema = z.object({
  limit: z.number().int().min(1).max(200).optional(),
  openOnly: z.boolean().optional(),
});
export const listDriftAlertsOutputSchema = z.array(driftAlertDtoSchema);

export const driftAlertIdInputSchema = z.object({ alertId: idInputSchema });
export const acknowledgeDriftAlertOutputSchema = driftAlertDtoSchema;

export const fraudModelDtoSchema = z.object({
  id: z.string(),
  modelName: z.string(),
  modelVersion: z.string(),
  artifactHash: z.string(),
  thresholds: z.record(z.string(), z.number()),
  trainedAt: z.iso.datetime().nullable(),
  activatedAt: z.iso.datetime().nullable(),
  retiredAt: z.iso.datetime().nullable(),
  status: z.string(),
  promotedFrom: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: z.iso.datetime(),
});

export const listFraudModelsInputSchema = emptyInputSchema;
export const listFraudModelsOutputSchema = z.array(fraudModelDtoSchema);

export const registerFraudModelInputSchema = z.object({
  modelName: z.string().trim().min(1).max(120),
  modelVersion: z.string().trim().min(1).max(120),
  artifactHash: z.string().trim().min(8).max(128),
  thresholds: z.record(z.string(), z.number()),
  trainedAt: z.iso.datetime().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export const registerFraudModelOutputSchema = fraudModelDtoSchema;

export const modelIdInputSchema = z.object({ modelId: idInputSchema });
export const modelMutationOutputSchema = fraudModelDtoSchema;

export const startModelShadowInputSchema = z.object({
  modelId: idInputSchema,
  sampleRate: z.number().gt(0).lte(1).optional(),
});

export const activateFraudModelInputSchema = z.object({
  modelId: idInputSchema,
  metric: z.enum(["pr_auc", "precision", "recall"]).optional(),
  minDelta: z.number().min(0).optional(),
  /** Supervisors only: skip the promotion gate (recorded in the audit log). */
  force: z.boolean().optional(),
});

export const rollbackFraudModelInputSchema = z.object({
  toModelId: idInputSchema.optional(),
});

export const evaluateChallengerInputSchema = z.object({
  modelId: idInputSchema,
  metric: z.enum(["pr_auc", "precision", "recall"]).optional(),
  minDelta: z.number().min(0).optional(),
});
export const evaluateChallengerOutputSchema = z.object({
  championVersion: z.string().nullable(),
  challengerVersion: z.string(),
  metric: z.enum(["pr_auc", "precision", "recall"]),
  shadowSamples: z.number().int(),
  championMetric: z.number(),
  challengerMetric: z.number(),
  promote: z.boolean(),
  reason: z.string(),
});

export const listDecisionAuditInputSchema = paginationInputSchema;
export const decisionAuditDtoSchema = z.object({
  id: z.string(),
  assessmentId: z.string(),
  subjectId: z.string().nullable(),
  actorUserId: z.string().nullable(),
  decision: z.string(),
  action: z.string().nullable(),
  championModelVersion: z.string(),
  challengerModelVersion: z.string().nullable(),
  thresholdVersion: z.string(),
  ruleSetVersion: z.string(),
  featureVectorHash: z.string(),
  aggregateHash: z.string().nullable(),
  score: z.number(),
  expectedLossMinor: z.number().nullable(),
  expectedFraudLossMinor: z.number().nullable(),
  decisionAt: z.iso.datetime(),
  inputHash: z.string(),
  prevHash: z.string().nullable(),
  entryHash: z.string(),
  createdAt: z.iso.datetime(),
});
export const listDecisionAuditOutputSchema = pageSchema(decisionAuditDtoSchema);

export const auditChainVerificationInputSchema = z.object({
  /** Explicit cap; verification pages until the chain ends or this cap. */
  maxEntries: z.number().int().min(1).max(1_000_000).optional(),
  batchSize: z.number().int().min(1).max(10_000).optional(),
});
export const auditChainVerificationOutputSchema = z.object({
  analyst: z.object({
    valid: z.boolean(),
    index: z.number().int().nullable(),
    entryId: z.string().nullable(),
    violation: z.string().nullable(),
  }),
  decisionInputs: z.object({
    valid: z.boolean(),
    index: z.number().int().nullable(),
    entryId: z.string().nullable(),
    violation: z.string().nullable(),
    checked: z.number().int(),
  }),
  chainLength: z.object({ analyst: z.number().int(), decisionInputs: z.number().int() }),
  truncated: z.boolean(),
});

export const setRuleKillSwitchInputSchema = z.object({
  ruleId: idInputSchema,
  killed: z.boolean(),
  reason: z.string().trim().max(500).optional(),
});
export const setRuleKillSwitchOutputSchema = riskRuleDtoSchema;

export const promoteRuleInputSchema = z.object({
  ruleId: idInputSchema,
  testRef: z.string().trim().max(500).optional(),
  backtest: z.record(z.string(), z.unknown()).optional(),
});
export const promoteRuleOutputSchema = riskRuleDtoSchema;
