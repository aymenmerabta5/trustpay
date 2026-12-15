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
