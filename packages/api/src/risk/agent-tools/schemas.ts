import { z } from "zod";

// Shared tool contract between the harness risk tools and the internal agent
// tool gateway (docs/trustpay/RISK-TIERS-0-3-CONTROL-PLANE.md §7.2 and §8.3).
//
// This file is the single source of truth for the tool names and their input
// shapes: the gateway validates every call with these schemas and any test
// (or harness adapter) uses the same constants. Pure zod only: no database,
// harness or `server-only` import, so it is safe to load from any runtime.

// --- Tool names -----------------------------------------------------------

export const RISK_AGENT_TOOL_NAMES = [
  "risk_get_case",
  "risk_get_entity_links",
  "risk_get_policy",
  "risk_propose_action",
  "risk_request_human",
  "risk_complete_run",
] as const;

export type RiskAgentToolName = (typeof RISK_AGENT_TOOL_NAMES)[number];

export const riskAgentToolNameSchema = z.enum(RISK_AGENT_TOOL_NAMES);

// --- Shared fragments -----------------------------------------------------

export const riskEntityTypeSchema = z.enum(["device", "merchant", "beneficiary", "payer"]);

export type RiskEntityType = z.infer<typeof riskEntityTypeSchema>;

/**
 * The entity is already hashed upstream (`hashEntityId` is a SHA-256 hex
 * digest); a raw payer/device/merchant/beneficiary identifier never passes.
 */
export const riskEntityHashSchema = z
  .string()
  .trim()
  .regex(/^[a-f0-9]{64}$/i, "entityHash must be a SHA-256 hex digest");

const boundedRecordSchema = (maxKeys: number) =>
  z
    .record(z.string().max(128), z.unknown())
    .refine((value) => Object.keys(value).length <= maxKeys, {
      message: `At most ${maxKeys} keys are allowed`,
    });

// --- Per-tool inputs ------------------------------------------------------

/** Exactly one subject: a queue item or a materialized case. */
export const riskGetCaseInputSchema = z
  .object({
    queueId: z.string().trim().min(1).max(128).optional(),
    caseKey: z.string().trim().min(1).max(256).optional(),
  })
  .strict()
  .refine(
    (value) => Number(value.queueId !== undefined) + Number(value.caseKey !== undefined) === 1,
    { message: "Exactly one of queueId or caseKey is required" },
  );

export const riskGetEntityLinksInputSchema = z
  .object({
    entityType: riskEntityTypeSchema,
    entityHash: riskEntityHashSchema,
    windowDays: z.number().int().min(1).max(90).optional(),
  })
  .strict();

export const riskGetPolicyInputSchema = z
  .object({
    amountMinor: z.number().int().nonnegative().max(1_000_000_000_000).optional(),
    currency: z.literal("DZD").optional(),
  })
  .strict();

export const riskProposeActionInputSchema = z
  .object({
    actionType: z.string().trim().min(1).max(64),
    targetType: z.string().trim().min(1).max(64),
    targetId: z.string().trim().min(1).max(256),
    payload: boundedRecordSchema(50),
    rationale: z.string().trim().min(1).max(2000),
  })
  .strict();

export const riskRequestHumanInputSchema = z
  .object({
    reason: z.string().trim().min(1).max(2000),
    questions: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
  })
  .strict();

export const riskCompleteRunInputSchema = z
  .object({
    summary: z.string().trim().min(1).max(4000),
    outcomeSchemaVersion: z.number().int().min(1).max(100),
    outcome: boundedRecordSchema(100).refine((value) => JSON.stringify(value).length <= 32_000, {
      message: "outcome is too large",
    }),
  })
  .strict();

// --- Structured outcomes (plan §8.5) -------------------------------------
//
// Tier 2 completes with a `CaseRecommendation`, Tier 3 with a
// `PortfolioReport`. Both are strict: unknown keys are rejected and every
// array/string is capped so one runaway model reply cannot inflate the stored
// outcome or the event payload. The outer `outcomeSchemaVersion` is
// authoritative; an `outcome.schemaVersion` may only agree with it.

export type RiskOutcomeTier = "tier2" | "tier3";

const MAX_OUTCOME_TEXT = 4000;
const MAX_OUTCOME_LABEL = 300;
const MAX_OUTCOME_REFERENCE = 200;
const MAX_OUTCOME_CASE_ID = 128;

const outcomeReferenceSchema = z.string().trim().min(1).max(MAX_OUTCOME_REFERENCE);
const outcomeLabelSchema = z.string().trim().min(1).max(MAX_OUTCOME_LABEL);
const outcomeLimitationsSchema = z.array(z.string().trim().min(1).max(500)).max(20);

export const caseRecommendationDispositionSchema = z.enum([
  "confirmed_fraud",
  "legitimate",
  "escalated",
]);

export const caseLayerFindingSchema = z
  .object({
    layerId: outcomeReferenceSchema,
    verdict: z.enum(["catch", "warning", "clear"]),
    evidenceId: outcomeReferenceSchema,
  })
  .strict();

export const caseEvidenceSchema = z
  .object({
    id: outcomeReferenceSchema,
    kind: z.enum(["assessment", "queue", "case", "rule", "audit"]),
    label: outcomeLabelSchema,
  })
  .strict();

export const caseProposedActionSchema = z
  .object({
    actionType: z.string().trim().min(1).max(64),
    targetType: z.string().trim().min(1).max(64),
    targetId: z.string().trim().min(1).max(256),
    payload: boundedRecordSchema(50),
    rationale: z.string().trim().min(1).max(2000),
  })
  .strict();

/** Tier 2 outcome: one case investigation recommendation. */
export const caseRecommendationSchema = z
  .object({
    schemaVersion: z.number().int().min(1).max(100),
    summary: z.string().trim().min(1).max(MAX_OUTCOME_TEXT),
    recommendedDisposition: caseRecommendationDispositionSchema,
    confidence: z.number().min(0).max(1),
    reasonCodes: z.array(z.string().trim().min(1).max(120)).max(50),
    layerFindings: z.array(caseLayerFindingSchema).max(100),
    evidence: z.array(caseEvidenceSchema).max(100),
    proposedActions: z.array(caseProposedActionSchema).max(30),
    questionsForAnalyst: z.array(z.string().trim().min(1).max(500)).max(20),
    limitations: outcomeLimitationsSchema,
  })
  .strict();

export const portfolioScopeSchema = z
  .object({
    windowStart: z.string().trim().min(1).max(64),
    windowEnd: z.string().trim().min(1).max(64),
    filters: boundedRecordSchema(30),
  })
  .strict();

export const portfolioCountsSchema = z
  .object({
    cases: z.number().int().nonnegative(),
    nearSla: z.number().int().nonnegative(),
    overdue: z.number().int().nonnegative(),
    amountMinor: z.number().int().nonnegative(),
  })
  .strict();

export const portfolioClusterSchema = z
  .object({
    entityType: riskEntityTypeSchema,
    entityHash: riskEntityHashSchema,
    caseIds: z.array(z.string().trim().min(1).max(MAX_OUTCOME_CASE_ID)).max(100),
    risk: z.enum(["high", "medium", "low"]),
  })
  .strict();

export const portfolioSlaRiskSchema = z
  .object({
    caseId: z.string().trim().min(1).max(MAX_OUTCOME_CASE_ID),
    bucket: z.enum(["near", "overdue", "aged"]),
    owner: z.string().trim().max(128),
  })
  .strict();

export const portfolioLayerGapSchema = z
  .object({
    layerId: outcomeReferenceSchema,
    count: z.number().int().nonnegative(),
    note: z.string().trim().max(500),
  })
  .strict();

export const portfolioRecommendedCaseSchema = z
  .object({
    caseId: z.string().trim().min(1).max(MAX_OUTCOME_CASE_ID),
    reason: z.string().trim().min(1).max(500),
    proposedAction: z.enum(["escalate", "assign", "new_case"]),
  })
  .strict();

/** Tier 3 outcome: one portfolio sweep report. */
export const portfolioReportSchema = z
  .object({
    schemaVersion: z.number().int().min(1).max(100),
    scope: portfolioScopeSchema,
    summary: z.string().trim().min(1).max(MAX_OUTCOME_TEXT),
    counts: portfolioCountsSchema,
    clusters: z.array(portfolioClusterSchema).max(50),
    slaRisks: z.array(portfolioSlaRiskSchema).max(100),
    layerGaps: z.array(portfolioLayerGapSchema).max(50),
    recommendedCases: z.array(portfolioRecommendedCaseSchema).max(20),
    limitations: outcomeLimitationsSchema,
  })
  .strict();

/** The outcome schema is selected by the run tier, never by the model. */
export function riskOutcomeSchemaForTier(tier: RiskOutcomeTier) {
  return tier === "tier2" ? caseRecommendationSchema : portfolioReportSchema;
}

export type RiskOutcomeValidation =
  | { ok: true; outcome: Record<string, unknown> }
  | { ok: false; message: string };

/**
 * Validate one `risk_complete_run` outcome against the run tier. The outer
 * version wins: a conflicting `outcome.schemaVersion` is rejected before the
 * shape check (a spread must never let the model override the version).
 */
export function validateRiskRunOutcome(input: {
  tier: RiskOutcomeTier;
  outcomeSchemaVersion: number;
  outcome: Record<string, unknown>;
}): RiskOutcomeValidation {
  const declared = input.outcome.schemaVersion;
  if (declared !== undefined && declared !== input.outcomeSchemaVersion) {
    return {
      ok: false,
      message: "outcome.schemaVersion must match outcomeSchemaVersion",
    };
  }
  const parsed = riskOutcomeSchemaForTier(input.tier).safeParse({
    ...input.outcome,
    schemaVersion: input.outcomeSchemaVersion,
  });
  if (!parsed.success) {
    const detail = parsed.error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join(".") || "outcome"}: ${issue.message}`)
      .join("; ");
    return { ok: false, message: detail.slice(0, 300) || "The outcome is invalid" };
  }
  return { ok: true, outcome: parsed.data as Record<string, unknown> };
}

// --- Registry -------------------------------------------------------------

export const riskAgentToolInputSchemas = {
  risk_get_case: riskGetCaseInputSchema,
  risk_get_entity_links: riskGetEntityLinksInputSchema,
  risk_get_policy: riskGetPolicyInputSchema,
  risk_propose_action: riskProposeActionInputSchema,
  risk_request_human: riskRequestHumanInputSchema,
  risk_complete_run: riskCompleteRunInputSchema,
} as const satisfies Record<RiskAgentToolName, z.ZodType>;

export type RiskAgentToolInput = {
  [Name in RiskAgentToolName]: z.infer<(typeof riskAgentToolInputSchemas)[Name]>;
};

export function isRiskAgentToolName(value: string): value is RiskAgentToolName {
  return (RISK_AGENT_TOOL_NAMES as readonly string[]).includes(value);
}

// --- Gateway request envelopes -------------------------------------------

/**
 * Body of `POST /api/internal/risk/agent/tool`. `harnessSessionId` comes from
 * `ctx.session.id` and `callId` from `ctx.callId`; the model never carries a
 * run id or a secret it could hallucinate.
 */
export const riskAgentToolRequestSchema = z
  .object({
    harnessSessionId: z.string().trim().min(1).max(256),
    callId: z.string().trim().min(1).max(256),
    tool: z.string().trim().min(1).max(128),
    input: z.unknown().optional(),
  })
  .strict();

export type RiskAgentToolRequest = z.infer<typeof riskAgentToolRequestSchema>;

/**
 * Body of `POST /api/internal/risk/agent/lifecycle`. Unknown event types are
 * accepted and ignored on purpose: the callback is a safety net, never a
 * reason to wedge the harness.
 */
export const riskAgentLifecycleRequestSchema = z.object({
  eventType: z.string().trim().min(1).max(128),
  sessionId: z.string().trim().min(1).max(256),
  address: z.string().trim().min(1).max(1024).optional(),
  runId: z.string().trim().min(1).max(128).optional(),
  finishReason: z.string().max(1000).optional(),
});

export type RiskAgentLifecycleRequest = z.infer<typeof riskAgentLifecycleRequestSchema>;
