// Pure contracts for the TrustPay risk control plane: Tier 2/Tier 3 agent
// runs, the human action gateway and the live control state.
//
// This folder is framework-free: no `server-only`, database, harness, HTTP or
// provider SDK import. The same contracts are shared by packages/services, the
// oRPC transport, the job workers and the harness tool gateway.

import type { SafetyPermission } from "../../safety/rbac";

// --- Tiers and runs ------------------------------------------------------

export const RISK_AGENT_TIERS = ["tier2", "tier3"] as const;

/** Tier 2 investigates one case; Tier 3 sweeps a population/window. */
export type RiskAgentTier = (typeof RISK_AGENT_TIERS)[number];

export const RISK_AGENT_RUN_STATUSES = [
  "queued",
  "dispatching",
  "running",
  "waiting_approval",
  "completed",
  "failed",
  "cancelled",
  "expired",
] as const;

export type RiskAgentRunStatus = (typeof RISK_AGENT_RUN_STATUSES)[number];

/** Staff actor as seen by the control plane (role is a Better Auth role). */
export interface RiskActor {
  userId: string;
  role: string | null;
}

// --- Control state -------------------------------------------------------

/**
 * Live singleton control state (`risk_control_state`). Every flag is a kill
 * switch: when it is false the matching capability fails closed at the
 * dispatcher, the tool gateway and the action executor.
 */
export interface RiskControlState {
  agentsEnabled: boolean;
  tier2Enabled: boolean;
  tier3Enabled: boolean;
  actionsEnabled: boolean;
  autoDispatchEnabled: boolean;
  maxConcurrentRuns: number;
  maxRunsPerHour: number;
  dailyBudgetMinor: number;
  spentTodayMinor: number;
  /** Optimistic concurrency token; updates must match the current row. */
  version: number;
  updatedBy: string;
  updatedAt: Date;
  reason: string | null;
}

// --- Run budgets ---------------------------------------------------------

/** Per-run limits. A usage equal to a limit is already exhausted. */
export interface RiskAgentBudget {
  maxSteps: number;
  maxToolCalls: number;
  maxTokens: number;
  maxWallClockMs: number;
  maxCostMinor: number;
}

export interface RiskAgentUsage {
  steps: number;
  toolCalls: number;
  tokens: number;
  costMinor: number;
  elapsedMs: number;
}

export type RiskBudgetExceededReason = "steps" | "tool_calls" | "tokens" | "cost" | "wall_clock";

export interface RiskBudgetCheck {
  exceeded: boolean;
  reason: RiskBudgetExceededReason | null;
}

// --- Tier 1 gate inputs --------------------------------------------------

/** Mirrors `fraud_assessments.action` (the internal cost-sensitive action). */
export type RiskTier1Action = "approve" | "challenge" | "hold" | "review" | "block";

/** Mirrors `analyst_queue.status`. */
export type RiskQueueStatus = "pending" | "in_review" | "decided" | "escalated" | "expired";

export type RiskCaseStatus = "open" | "in_review" | "escalated" | "closed";

// --- Actions -------------------------------------------------------------

export const RISK_ACTION_RISK_LEVELS = ["low", "medium", "high", "critical"] as const;

export type RiskActionRiskLevel = (typeof RISK_ACTION_RISK_LEVELS)[number];

export const RISK_ACTION_REVERSIBILITIES = ["reversible", "compensable", "irreversible"] as const;

export type RiskActionReversibility = (typeof RISK_ACTION_REVERSIBILITIES)[number];

export const RISK_ACTION_STATUSES = [
  "proposed",
  "approved",
  "denied",
  "executing",
  "executed",
  "failed",
  "revoked",
  "expired",
  "superseded",
] as const;

export type RiskActionStatus = (typeof RISK_ACTION_STATUSES)[number];

/**
 * Fixed action vocabulary from plan §10.2. `change_role` and `delete_user` stay
 * in the vocabulary to keep it closed, but the control plane never registers
 * them for execution: Better Auth/admin paths own them.
 */
export const RISK_ACTION_TYPES = [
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
] as const;

export type RiskActionType = (typeof RISK_ACTION_TYPES)[number];

export const RISK_TARGET_TYPES = [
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
] as const;

export type RiskTargetType = (typeof RISK_TARGET_TYPES)[number];

export const RISK_APPROVER_ROLES = ["analyst", "admin", "superAdmin"] as const;

export type RiskApproverRole = (typeof RISK_APPROVER_ROLES)[number];

/** An agent proposal is never an approval; a human must still approve. */
export type RiskProposerType = "agent" | "human";

export interface RiskApprover {
  userId: string;
  role: RiskApproverRole;
}

export interface RiskApprovalRequirement {
  role: RiskApproverRole;
  /** A second, different human must approve (plan §10.3). */
  fourEyes: boolean;
}

/**
 * Transport projection of one action registry entry (plan §6.3). Executable
 * handlers live in the API adapter; the UI must not duplicate this policy.
 */
export interface RiskActionDefinition {
  type: RiskActionType;
  riskLevel: RiskActionRiskLevel;
  reversibility: RiskActionReversibility;
  targetTypes: readonly RiskTargetType[];
  agentAllowed: boolean;
  requiredPermission: SafetyPermission;
  approval: RiskApprovalRequirement;
}

/**
 * Input for the four-eyes check. `approverId`/`proposerId` extend the plan's
 * shorthand so "same actor" and "different human" are decidable; the agent
 * proposer never counts as an eye.
 */
export interface RiskFourEyesInput {
  riskLevel: RiskActionRiskLevel;
  proposerType: RiskProposerType;
  proposerId?: string | null;
  approverId: string;
  approverRole: RiskApproverRole;
  otherApprovers: readonly RiskApprover[];
}

export type RiskActionRevalidation = "ok" | "stale" | "expired" | "not_approved";

// --- Next actions --------------------------------------------------------

export const RISK_NEXT_ACTION_KINDS = [
  "approval",
  "sla_overdue",
  "sla_near",
  "failed_run",
  "high_risk_case",
  "stale_control",
  "drift_alert",
] as const;

export type RiskNextActionKind = (typeof RISK_NEXT_ACTION_KINDS)[number];
