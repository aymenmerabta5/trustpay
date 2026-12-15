import { z } from "zod";
import { analystQueueStatusSchema, idInputSchema, pageSchema } from "../schemas";

// Transport schemas for the risk control plane (Mission Control): agent runs,
// steps, the human action gateway, the append-only event feed and the
// kill-switch state. The vocabulary mirrors the framework-free contracts in
// `packages/services/src/risk/agents/contracts.ts` and the tables in
// `packages/database/src/schema/risk-agents.ts`; this file adds no new fields.

// --- Shared vocabulary ----------------------------------------------------

export const riskAgentTierSchema = z.enum(["tier2", "tier3"]);

export const riskAgentRunStatusSchema = z.enum([
  "queued",
  "dispatching",
  "running",
  "waiting_approval",
  "completed",
  "failed",
  "cancelled",
  "expired",
]);

export const riskAgentRunTriggerSchema = z.enum([
  "queue",
  "case",
  "schedule",
  "manual",
  "incident",
]);

export const riskAgentSubjectTypeSchema = z.enum(["queue", "case", "portfolio"]);

export const riskCreatorTypeSchema = z.enum(["system", "user"]);

export const riskControlEventSeveritySchema = z.enum(["info", "warning", "critical"]);

export const riskControlActorTypeSchema = z.enum(["agent", "user", "system"]);

export const riskActionRiskLevelSchema = z.enum(["low", "medium", "high", "critical"]);

export const riskActionReversibilitySchema = z.enum(["reversible", "compensable", "irreversible"]);

export const riskActionStatusSchema = z.enum([
  "proposed",
  "approved",
  "denied",
  "executing",
  "executed",
  "failed",
  "revoked",
  "expired",
  "superseded",
]);

/**
 * Closed action vocabulary. `change_role` and `delete_user` stay listed so the
 * enum matches the service contract, but the control plane never registers them
 * for execution: Better Auth/admin paths own them.
 */
export const riskActionTypeSchema = z.enum([
  "release_hold",
  "assign_case",
  "escalate_case",
  "close_case",
  "request_human",
  "add_note",
  "pause_mandate",
  "create_case",
  "lock_account",
  "unlock_account",
  "revoke_session",
  "revoke_api_key",
  "disable_rule",
  "enable_rule",
  "rollback_model",
  "capture_hold",
  "refund",
  "payout",
  "change_role",
  "delete_user",
]);

export const riskTargetTypeSchema = z.enum([
  "wallet_hold",
  "queue",
  "case",
  "account",
  "session",
  "api_key",
  "recurring_mandate",
  "risk_rule",
  "fraud_model",
  "agent_run",
  "task",
]);

export const riskNextActionKindSchema = z.enum([
  "approval",
  "sla_overdue",
  "sla_near",
  "failed_run",
  "high_risk_case",
  "stale_control",
  "drift_alert",
]);

export const riskAgentStepKindSchema = z.enum([
  "model",
  "tool",
  "approval",
  "note",
  "error",
  "control",
]);

export const riskAgentStepStatusSchema = z.enum(["ok", "error", "cancelled"]);

// --- Budgets --------------------------------------------------------------

/** Per-run limits; a usage equal to a limit is already exhausted. */
export const riskAgentBudgetDtoSchema = z.object({
  maxSteps: z.number().int().nonnegative(),
  maxToolCalls: z.number().int().nonnegative(),
  maxTokens: z.number().int().nonnegative(),
  maxWallClockMs: z.number().int().nonnegative(),
  maxCostMinor: z.number().int().nonnegative(),
});

export const riskAgentUsageDtoSchema = z.object({
  steps: z.number().int().nonnegative(),
  toolCalls: z.number().int().nonnegative(),
  tokens: z.number().int().nonnegative(),
  costMinor: z.number().int().nonnegative(),
  elapsedMs: z.number().int().nonnegative(),
});

// --- Control state --------------------------------------------------------

/** Singleton kill-switch/budget state (`risk_control_state`). */
export const riskControlStateDtoSchema = z.object({
  agentsEnabled: z.boolean(),
  tier2Enabled: z.boolean(),
  tier3Enabled: z.boolean(),
  actionsEnabled: z.boolean(),
  autoDispatchEnabled: z.boolean(),
  maxConcurrentRuns: z.number().int().nonnegative(),
  maxRunsPerHour: z.number().int().nonnegative(),
  dailyBudgetMinor: z.number().int().nonnegative(),
  spentTodayMinor: z.number().int().nonnegative(),
  version: z.number().int().nonnegative(),
  updatedBy: z.string(),
  updatedAt: z.iso.datetime(),
  reason: z.string().nullable(),
});

/** Only operator-controlled fields; version/spend/audit columns are server-owned. */
export const riskControlStatePatchSchema = z
  .object({
    agentsEnabled: z.boolean().optional(),
    tier2Enabled: z.boolean().optional(),
    tier3Enabled: z.boolean().optional(),
    actionsEnabled: z.boolean().optional(),
    autoDispatchEnabled: z.boolean().optional(),
    maxConcurrentRuns: z.number().int().min(0).max(10_000).optional(),
    maxRunsPerHour: z.number().int().min(0).max(100_000).optional(),
    dailyBudgetMinor: z.number().int().min(0).optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, {
    message: "At least one control field is required",
  });

// --- Event feed -----------------------------------------------------------

/** Redacted projection of `risk_control_events`; `seq` is the SSE cursor. */
export const riskControlEventDtoSchema = z.object({
  seq: z.number().int().nonnegative(),
  id: z.uuid(),
  type: z.string().trim().min(1).max(128),
  severity: riskControlEventSeveritySchema,
  actorType: riskControlActorTypeSchema,
  actorId: z.string(),
  runId: z.string().nullable(),
  actionId: z.string().nullable(),
  queueId: z.string().nullable(),
  caseId: z.string().nullable(),
  title: z.string(),
  summary: z.string(),
  payload: z.record(z.string(), z.unknown()),
  href: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export const riskControlEventPageSchema = pageSchema(riskControlEventDtoSchema);

// --- Agent runs -----------------------------------------------------------

export const riskAgentRunDtoSchema = z.object({
  id: z.uuid(),
  tier: riskAgentTierSchema,
  trigger: riskAgentRunTriggerSchema,
  address: z.string().trim().min(1).max(512),
  harnessSessionId: z.string().nullable(),
  status: riskAgentRunStatusSchema,
  subjectType: riskAgentSubjectTypeSchema.nullable(),
  subjectId: z.string().nullable(),
  scope: z.record(z.string(), z.unknown()),
  model: z.string().nullable(),
  promptVersion: z.string(),
  policyVersion: z.string().nullable(),
  budget: riskAgentBudgetDtoSchema,
  usage: riskAgentUsageDtoSchema,
  outcome: z.record(z.string(), z.unknown()).nullable(),
  error: z.string().nullable(),
  createdByType: riskCreatorTypeSchema,
  createdById: z.string(),
  attempts: z.number().int().nonnegative(),
  startedAt: z.iso.datetime().nullable(),
  completedAt: z.iso.datetime().nullable(),
  cancelledAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const riskAgentRunPageSchema = pageSchema(riskAgentRunDtoSchema);

export const riskAgentStepDtoSchema = z.object({
  id: z.uuid(),
  runId: z.uuid(),
  seq: z.number().int().nonnegative(),
  callId: z.string().nullable(),
  kind: riskAgentStepKindSchema,
  name: z.string(),
  input: z.record(z.string(), z.unknown()),
  output: z.record(z.string(), z.unknown()),
  status: riskAgentStepStatusSchema,
  durationMs: z.number().int().nonnegative(),
  tokenIn: z.number().int().nonnegative(),
  tokenOut: z.number().int().nonnegative(),
  costMinor: z.number().int().nonnegative(),
  error: z.string().nullable(),
  traceId: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

// --- Actions and approvals ------------------------------------------------

export const riskApproverDtoSchema = z.object({
  userId: z.string(),
  role: z.enum(["analyst", "admin", "superAdmin"]),
});

export const riskAgentActionDtoSchema = z.object({
  id: z.uuid(),
  runId: z.uuid().nullable(),
  stepId: z.uuid().nullable(),
  actionType: riskActionTypeSchema,
  targetType: riskTargetTypeSchema,
  targetId: z.string(),
  payload: z.record(z.string(), z.unknown()),
  payloadHash: z.string(),
  riskLevel: riskActionRiskLevelSchema,
  reversibility: riskActionReversibilitySchema,
  status: riskActionStatusSchema,
  approvalRequired: z.boolean(),
  /** Every distinct human eye collected so far (the service record field). */
  approvals: z.array(riskApproverDtoSchema),
  /** Who proposed the action; an agent proposal never counts as an approval eye. */
  proposerType: z.enum(["agent", "human"]),
  proposerId: z.string().nullable(),
  approvedBy: z.string().nullable(),
  approvedAt: z.iso.datetime().nullable(),
  deniedBy: z.string().nullable(),
  deniedAt: z.iso.datetime().nullable(),
  approvalReason: z.string().nullable(),
  executedAt: z.iso.datetime().nullable(),
  executedBy: z.string().nullable(),
  revokedAt: z.iso.datetime().nullable(),
  revokedBy: z.string().nullable(),
  revokeReason: z.string().nullable(),
  compensationActionId: z.uuid().nullable(),
  result: z.record(z.string(), z.unknown()).nullable(),
  error: z.string().nullable(),
  expiresAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const riskAgentActionPageSchema = pageSchema(riskAgentActionDtoSchema);

/** Run detail: header, agent timeline and every action proposed by the run. */
export const riskAgentRunDetailDtoSchema = z.object({
  run: riskAgentRunDtoSchema,
  steps: z.array(riskAgentStepDtoSchema),
  actions: z.array(riskAgentActionDtoSchema),
});

// --- Next actions ---------------------------------------------------------

/** Deterministic priority item (plan §4.9); ordering is not model output. */
export const riskNextActionDtoSchema = z.object({
  id: z.string(),
  kind: riskNextActionKindSchema,
  priority: z.number().int().nonnegative(),
  title: z.string(),
  summary: z.string(),
  href: z.string().nullable(),
  subjectType: riskAgentSubjectTypeSchema.nullable(),
  subjectId: z.string().nullable(),
  runId: z.uuid().nullable(),
  actionId: z.uuid().nullable(),
  queueId: z.string().nullable(),
  caseId: z.string().nullable(),
  dueAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

export const riskNextActionListSchema = z.array(riskNextActionDtoSchema);

// --- Inputs ---------------------------------------------------------------

export const emptyInputSchema = z.object({}).strict();

export const listControlEventsInputSchema = z.object({
  /** SSE cursor: only events with a greater `seq` are returned. */
  after: z.number().int().nonnegative().optional(),
  limit: z.number().int().min(1).max(100),
});

/**
 * One bounded, newest-first page. The control service port has no keyset
 * cursor, so the page contract returns `nextCursor: null` instead of accepting
 * a cursor it cannot honor.
 */
export const listAgentRunsInputSchema = z.object({
  tier: riskAgentTierSchema.optional(),
  status: riskAgentRunStatusSchema.optional(),
  subjectType: riskAgentSubjectTypeSchema.optional(),
  subjectId: idInputSchema.optional(),
  limit: z.number().int().min(1).max(100),
});

export const agentRunIdInputSchema = z.object({ runId: z.uuid() });

export const cancelAgentRunInputSchema = z.object({
  runId: z.uuid(),
  reason: z.string().trim().min(1).max(2000),
});

/**
 * Manual Tier 2 request. The queue/case snapshot versions and the case status
 * are derived server-side from the persisted rows; callers cannot supply them.
 */
export const requestTier2InputSchema = z.object({
  queueId: idInputSchema,
  caseKey: z.string().trim().min(1).max(128).optional(),
  reason: z.string().trim().max(2000).optional(),
});

export const riskSweepEntityTypeSchema = z.enum(["device", "merchant", "beneficiary", "payer"]);

/** Normalized Tier 3 filters; the address hash is computed from these. */
export const riskSweepScopeInputSchema = z.object({
  statuses: z.array(analystQueueStatusSchema).max(10).optional(),
  entityTypes: z.array(riskSweepEntityTypeSchema).max(10).optional(),
  limit: z.number().int().min(1).max(1000).optional(),
  ordering: z.enum(["priority", "oldest", "newest"]).optional(),
});

export const startTier3SweepInputSchema = z
  .object({
    scope: riskSweepScopeInputSchema,
    windowStart: z.iso.datetime(),
    windowEnd: z.iso.datetime(),
  })
  .refine((value) => Date.parse(value.windowStart) < Date.parse(value.windowEnd), {
    message: "windowStart must be before windowEnd",
    path: ["windowEnd"],
  });

/** One bounded page; see `listAgentRunsInputSchema` for the missing cursor. */
export const listApprovalsInputSchema = z.object({
  status: riskActionStatusSchema.optional(),
  limit: z.number().int().min(1).max(100),
});

/** Reason is required for medium+ risk by the service; optional at the schema. */
export const approveActionInputSchema = z.object({
  actionId: z.uuid(),
  reason: z.string().trim().max(2000).optional(),
});

export const denyActionInputSchema = z.object({
  actionId: z.uuid(),
  reason: z.string().trim().min(1).max(2000),
});

export const revokeActionInputSchema = z.object({
  actionId: z.uuid(),
  reason: z.string().trim().min(1).max(2000),
});

export const updateControlStateInputSchema = z.object({
  /** Optimistic concurrency token from the last read. */
  expectedVersion: z.number().int().nonnegative(),
  patch: riskControlStatePatchSchema,
  reason: z.string().trim().min(1).max(2000),
});
