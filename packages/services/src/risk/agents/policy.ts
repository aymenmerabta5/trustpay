// Pure risk-control policy: Tier 2 dispatch gate, continuation addresses,
// four-eyes approval matrix, agent action allowlist, budgets and next-action
// priorities.
//
// No clock, database or network access: time is always an argument, so every
// function here is deterministic and directly `bun test`-able.

import type {
  RiskActionDefinition,
  RiskActionRevalidation,
  RiskActionStatus,
  RiskActionType,
  RiskAgentBudget,
  RiskAgentTier,
  RiskAgentUsage,
  RiskApprover,
  RiskApproverRole,
  RiskBudgetCheck,
  RiskBudgetExceededReason,
  RiskCaseStatus,
  RiskControlState,
  RiskFourEyesInput,
  RiskNextActionKind,
  RiskQueueStatus,
  RiskTier1Action,
} from "./contracts";

// --- Tier 2 dispatch gate ------------------------------------------------

export interface Tier2DispatchInput {
  /** Internal cost-sensitive action, not only the external decision. */
  action: RiskTier1Action;
  queueStatus: RiskQueueStatus;
  caseStatus: RiskCaseStatus;
  control: RiskControlState;
}

/**
 * Plan §3.2: dispatch Tier 2 only for `hold`/`review` on a pending queue item
 * whose case is not closed, and only while the master and Tier 2 switches are
 * on. `autoDispatchEnabled` is checked by the dispatcher (§9.2), not here, so a
 * manual "Investigate" request can still create a run while auto-dispatch is
 * off.
 */
export function shouldDispatchTier2(input: Tier2DispatchInput): boolean {
  if (!input.control.agentsEnabled || !input.control.tier2Enabled) return false;
  if (input.queueStatus !== "pending") return false;
  if (input.caseStatus === "closed") return false;
  return input.action === "hold" || input.action === "review";
}

// --- Continuation addresses ---------------------------------------------

function addressPart(value: string, field: string): string {
  const part = value.trim();
  if (part === "") throw new RangeError(`Risk address ${field} must be a non-empty string`);
  return part;
}

function instantPart(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value.trim();
}

export interface Tier2AddressInput {
  caseKey: string;
  /** Stable hash of the case snapshot (item count, latest item, status...). */
  caseVersion: string;
}

/** `risk-case:<caseKey>:<caseVersion>`: a material case change gets a new address. */
export function tier2Address(input: Tier2AddressInput): string {
  return `risk-case:${addressPart(input.caseKey, "caseKey")}:${addressPart(
    input.caseVersion,
    "caseVersion",
  )}`;
}

export interface Tier2QueueAddressInput {
  queueId: string;
  queueVersion: string;
}

/** Queue fallback used when no case has been materialized yet. */
export function tier2QueueAddress(input: Tier2QueueAddressInput): string {
  return `risk-case:queue:${addressPart(input.queueId, "queueId")}:${addressPart(
    input.queueVersion,
    "queueVersion",
  )}`;
}

export interface Tier3AddressInput {
  /** Hash of the normalized scope filters. */
  scopeHash: string;
  windowStart: string | Date;
  windowEnd: string | Date;
}

/** `risk-sweep:<scopeHash>:<windowStart>:<windowEnd>`. */
export function tier3Address(input: Tier3AddressInput): string {
  return `risk-sweep:${addressPart(input.scopeHash, "scopeHash")}:${addressPart(
    instantPart(input.windowStart),
    "windowStart",
  )}:${addressPart(instantPart(input.windowEnd), "windowEnd")}`;
}

// --- Four-eyes approval matrix ------------------------------------------

function isAdminRole(role: RiskApproverRole): boolean {
  return role === "admin" || role === "superAdmin";
}

function hasCriticalRolePair(
  approverRole: RiskApproverRole,
  others: readonly RiskApprover[],
): boolean {
  const roles = new Set<RiskApproverRole>([approverRole, ...others.map((other) => other.role)]);
  return roles.has("superAdmin") && roles.has("admin");
}

/**
 * Whether the four-eyes rule still requires another distinct approval before
 * this action can execute (plan §10.3).
 *
 * - `low`: never; one human approver is enough even for an agent proposal.
 * - `medium`: at least one other different human beyond the current approver.
 * - `high`: the current approver must be admin/superAdmin and a different
 *   admin/superAdmin must already have approved.
 * - `critical`: a superAdmin and an admin, both distinct humans.
 *
 * A proposer can never be one of the eyes, and one actor never counts twice.
 * Returning `true` means "not satisfied yet"; callers reject the approval with
 * `RISK_APPROVAL_FOUR_EYES`.
 */
export function requiresFourEyes(input: RiskFourEyesInput): boolean {
  if (input.riskLevel === "low") return false;

  // Self-approval is never a valid eye, whatever the collected set says.
  if (
    input.proposerType === "human" &&
    input.proposerId != null &&
    input.approverId === input.proposerId
  ) {
    return true;
  }

  const others = input.otherApprovers.filter(
    (other) => other.userId !== input.approverId && other.userId !== input.proposerId,
  );

  switch (input.riskLevel) {
    case "medium":
      return others.length === 0;
    case "high":
      return !isAdminRole(input.approverRole) || !others.some((other) => isAdminRole(other.role));
    case "critical":
      return !hasCriticalRolePair(input.approverRole, others);
  }
}

// --- Agent action allowlist ---------------------------------------------

/**
 * Tier allowlist for v1 (plan §10.2). Expanding it requires measured precision
 * and a security review; high/critical actions are human-only regardless.
 */
export const RISK_AGENT_TIER_ALLOWLIST: Readonly<Record<RiskAgentTier, readonly RiskActionType[]>> =
  {
    tier2: [
      "release_hold",
      "assign_case",
      "escalate_case",
      "close_case",
      "request_human",
      "add_note",
    ],
    tier3: ["create_case", "assign_case", "escalate_case", "request_human", "add_note"],
  };

/**
 * Action registry projection: one entry per action type. `requiredPermission`
 * uses the closest shipped staff permission for v1; the §11.2 `agent:*` /
 * `action:*` permissions refine it when the RBAC wave lands.
 *
 * `change_role` and `delete_user` are listed only so the vocabulary stays
 * closed; no executor may register them.
 */
export const RISK_ACTION_DEFINITIONS: Readonly<Record<RiskActionType, RiskActionDefinition>> = {
  release_hold: {
    type: "release_hold",
    riskLevel: "medium",
    reversibility: "compensable",
    targetTypes: ["wallet_hold"],
    agentAllowed: true,
    requiredPermission: "queue:override",
    approval: { role: "admin", fourEyes: true },
  },
  assign_case: {
    type: "assign_case",
    riskLevel: "low",
    reversibility: "reversible",
    targetTypes: ["queue", "case"],
    agentAllowed: true,
    requiredPermission: "queue:decide",
    approval: { role: "analyst", fourEyes: false },
  },
  escalate_case: {
    type: "escalate_case",
    riskLevel: "low",
    reversibility: "reversible",
    targetTypes: ["queue", "case"],
    agentAllowed: true,
    requiredPermission: "queue:decide",
    approval: { role: "analyst", fourEyes: false },
  },
  close_case: {
    type: "close_case",
    riskLevel: "low",
    reversibility: "compensable",
    targetTypes: ["case"],
    agentAllowed: true,
    requiredPermission: "queue:decide",
    approval: { role: "analyst", fourEyes: false },
  },
  request_human: {
    type: "request_human",
    riskLevel: "low",
    reversibility: "reversible",
    targetTypes: ["task"],
    agentAllowed: true,
    requiredPermission: "queue:decide",
    approval: { role: "analyst", fourEyes: false },
  },
  add_note: {
    type: "add_note",
    riskLevel: "low",
    reversibility: "compensable",
    targetTypes: ["case"],
    agentAllowed: true,
    requiredPermission: "queue:decide",
    approval: { role: "analyst", fourEyes: false },
  },
  pause_mandate: {
    type: "pause_mandate",
    riskLevel: "low",
    reversibility: "reversible",
    targetTypes: ["recurring_mandate"],
    agentAllowed: true,
    requiredPermission: "queue:decide",
    approval: { role: "analyst", fourEyes: true },
  },
  create_case: {
    type: "create_case",
    riskLevel: "medium",
    reversibility: "compensable",
    targetTypes: ["case"],
    agentAllowed: true,
    requiredPermission: "queue:assign",
    approval: { role: "admin", fourEyes: true },
  },
  lock_account: {
    type: "lock_account",
    riskLevel: "medium",
    reversibility: "reversible",
    targetTypes: ["account"],
    agentAllowed: false,
    requiredPermission: "queue:override",
    approval: { role: "admin", fourEyes: true },
  },
  unlock_account: {
    type: "unlock_account",
    riskLevel: "high",
    reversibility: "reversible",
    targetTypes: ["account"],
    agentAllowed: false,
    requiredPermission: "queue:override",
    approval: { role: "admin", fourEyes: true },
  },
  revoke_session: {
    type: "revoke_session",
    riskLevel: "medium",
    reversibility: "irreversible",
    targetTypes: ["session"],
    agentAllowed: false,
    requiredPermission: "queue:override",
    approval: { role: "admin", fourEyes: true },
  },
  revoke_api_key: {
    type: "revoke_api_key",
    riskLevel: "high",
    reversibility: "irreversible",
    targetTypes: ["api_key"],
    agentAllowed: false,
    requiredPermission: "queue:override",
    approval: { role: "admin", fourEyes: true },
  },
  disable_rule: {
    type: "disable_rule",
    riskLevel: "high",
    reversibility: "reversible",
    targetTypes: ["risk_rule"],
    agentAllowed: false,
    requiredPermission: "queue:override",
    approval: { role: "admin", fourEyes: true },
  },
  enable_rule: {
    type: "enable_rule",
    riskLevel: "high",
    reversibility: "reversible",
    targetTypes: ["risk_rule"],
    agentAllowed: false,
    requiredPermission: "queue:override",
    approval: { role: "admin", fourEyes: true },
  },
  rollback_model: {
    type: "rollback_model",
    riskLevel: "high",
    reversibility: "compensable",
    targetTypes: ["fraud_model"],
    agentAllowed: false,
    requiredPermission: "queue:override",
    approval: { role: "admin", fourEyes: true },
  },
  capture_hold: {
    type: "capture_hold",
    riskLevel: "critical",
    reversibility: "irreversible",
    targetTypes: ["wallet_hold"],
    agentAllowed: false,
    requiredPermission: "queue:override",
    approval: { role: "superAdmin", fourEyes: true },
  },
  refund: {
    type: "refund",
    riskLevel: "critical",
    reversibility: "irreversible",
    targetTypes: ["wallet_hold"],
    agentAllowed: false,
    requiredPermission: "queue:override",
    approval: { role: "superAdmin", fourEyes: true },
  },
  payout: {
    type: "payout",
    riskLevel: "critical",
    reversibility: "irreversible",
    targetTypes: ["account"],
    agentAllowed: false,
    requiredPermission: "queue:override",
    approval: { role: "superAdmin", fourEyes: true },
  },
  change_role: {
    type: "change_role",
    riskLevel: "critical",
    reversibility: "irreversible",
    targetTypes: ["account"],
    agentAllowed: false,
    requiredPermission: "queue:override",
    approval: { role: "superAdmin", fourEyes: true },
  },
  delete_user: {
    type: "delete_user",
    riskLevel: "critical",
    reversibility: "irreversible",
    targetTypes: ["account"],
    agentAllowed: false,
    requiredPermission: "queue:override",
    approval: { role: "superAdmin", fourEyes: true },
  },
};

export interface CanAgentProposeActionInput {
  definition: RiskActionDefinition;
  tier: RiskAgentTier;
  control: RiskControlState;
}

/**
 * Whether an agent may propose this action now: the switches are on, the
 * action is agent-allowed for the tier, and high/critical actions stay
 * human-only even if a definition is misconfigured.
 */
export function canAgentProposeAction(input: CanAgentProposeActionInput): boolean {
  const { definition, tier, control } = input;
  if (!control.agentsEnabled) return false;
  if (tier === "tier2" ? !control.tier2Enabled : !control.tier3Enabled) return false;
  if (!control.actionsEnabled) return false;
  if (!definition.agentAllowed) return false;
  if (definition.riskLevel === "high" || definition.riskLevel === "critical") return false;
  return RISK_AGENT_TIER_ALLOWLIST[tier].includes(definition.type);
}

// --- Budgets -------------------------------------------------------------

/**
 * First exhausted run budget, in a fixed precedence: steps, tool calls,
 * tokens, cost, wall clock. Usage equal to a limit counts as exhausted: the
 * next step would exceed it. Callers stop the run and return a partial report.
 */
export function budgetExceeded(input: {
  budget: RiskAgentBudget;
  usage: RiskAgentUsage;
}): RiskBudgetCheck {
  const { budget, usage } = input;
  const reasons: readonly [RiskBudgetExceededReason, number, number][] = [
    ["steps", usage.steps, budget.maxSteps],
    ["tool_calls", usage.toolCalls, budget.maxToolCalls],
    ["tokens", usage.tokens, budget.maxTokens],
    ["cost", usage.costMinor, budget.maxCostMinor],
    ["wall_clock", usage.elapsedMs, budget.maxWallClockMs],
  ];
  for (const [reason, used, limit] of reasons) {
    if (used >= limit) return { exceeded: true, reason };
  }
  return { exceeded: false, reason: null };
}

// --- Next actions --------------------------------------------------------

/** Lower number = more urgent; the order mirrors plan §4.9. */
export const NEXT_ACTION_PRIORITY: Readonly<Record<RiskNextActionKind, number>> = {
  approval: 10,
  sla_overdue: 20,
  sla_near: 21,
  failed_run: 30,
  high_risk_case: 40,
  stale_control: 50,
  drift_alert: 60,
};

export function nextActionPriority(kind: RiskNextActionKind): number {
  return NEXT_ACTION_PRIORITY[kind];
}

// --- Action revalidation -------------------------------------------------

export interface ActionRevalidationInput {
  status: RiskActionStatus;
  /** Hash the approval is bound to. */
  payloadHash: string;
  /** Hash of the current canonical payload. */
  currentPayloadHash: string;
  expiresAt: Date | null;
  now: Date;
}

/**
 * Executor-side revalidation verdict (plan §10.4). Only `approved` (before the
 * claim) and `executing` (after the claim) can pass. A changed payload is
 * `stale`, an expired approval is `expired`, and both win over execution:
 * `ok` is the only value that may proceed to the owning service.
 */
export function actionRequiresRevalidation(input: ActionRevalidationInput): RiskActionRevalidation {
  if (input.status !== "approved" && input.status !== "executing") return "not_approved";
  if (input.payloadHash !== input.currentPayloadHash) return "stale";
  if (input.expiresAt !== null && input.expiresAt.getTime() <= input.now.getTime()) {
    return "expired";
  }
  return "ok";
}
