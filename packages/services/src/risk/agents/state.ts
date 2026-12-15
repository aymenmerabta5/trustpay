// Pure transition guards for risk agent runs and risk actions.
//
// The tables mirror the state machines in plan §5.7. Terminal states have no
// outgoing edges; an executed action can still be revoked because revocation
// is recorded on the same action record.

import type { RiskActionReversibility, RiskActionStatus, RiskAgentRunStatus } from "./contracts";

export const RISK_AGENT_STATE_ERROR_CODES = [
  "RUN_TRANSITION_INVALID",
  "ACTION_TRANSITION_INVALID",
] as const;

export type RiskAgentStateErrorCode = (typeof RISK_AGENT_STATE_ERROR_CODES)[number];

/** Typed error for callers that must reject an illegal transition. */
export class RiskAgentStateError extends Error {
  readonly code: RiskAgentStateErrorCode;
  readonly from: string;
  readonly to: string;

  constructor(code: RiskAgentStateErrorCode, from: string, to: string) {
    super(`${code}: ${from} -> ${to}`);
    this.name = "RiskAgentStateError";
    this.code = code;
    this.from = from;
    this.to = to;
  }
}

/**
 * Run transitions. `dispatching -> failed` covers dispatch retries that
 * exhausted their attempts (§9.5); cancellation and expiry are always allowed
 * from a non-terminal state.
 */
export const RISK_AGENT_RUN_TRANSITIONS: Readonly<
  Record<RiskAgentRunStatus, readonly RiskAgentRunStatus[]>
> = {
  queued: ["dispatching", "cancelled", "expired"],
  dispatching: ["running", "failed", "cancelled", "expired"],
  running: ["completed", "waiting_approval", "failed", "cancelled", "expired"],
  waiting_approval: ["completed", "failed", "cancelled", "expired"],
  completed: [],
  failed: [],
  cancelled: [],
  expired: [],
};

/**
 * Action transitions. A target change can supersede a proposal or an approval
 * before execution (§10.4); `executed -> revoked` is the undo/compensation
 * path and keeps the original receipt.
 */
export const RISK_ACTION_TRANSITIONS: Readonly<
  Record<RiskActionStatus, readonly RiskActionStatus[]>
> = {
  proposed: ["approved", "denied", "expired", "superseded"],
  approved: ["executing", "revoked", "expired", "superseded"],
  executing: ["executed", "failed", "superseded"],
  executed: ["revoked"],
  denied: [],
  failed: [],
  revoked: [],
  expired: [],
  superseded: [],
};

/** Statuses that keep a run's address/session claimed (partial unique indexes). */
export const ACTIVE_RUN_STATUSES: readonly RiskAgentRunStatus[] = [
  "queued",
  "dispatching",
  "running",
  "waiting_approval",
];

export function isActiveRunStatus(status: RiskAgentRunStatus): boolean {
  return ACTIVE_RUN_STATUSES.includes(status);
}

/**
 * Statuses with no outgoing transition. `executed` is intentionally absent: an
 * executed action may still be revoked or compensated.
 */
export const TERMINAL_ACTION_STATUSES: readonly RiskActionStatus[] = [
  "denied",
  "failed",
  "revoked",
  "expired",
  "superseded",
];

export function isTerminalActionStatus(status: RiskActionStatus): boolean {
  return TERMINAL_ACTION_STATUSES.includes(status);
}

export function canTransitionRun(from: RiskAgentRunStatus, to: RiskAgentRunStatus): boolean {
  return RISK_AGENT_RUN_TRANSITIONS[from].includes(to);
}

/** Throws `RiskAgentStateError` (`RUN_TRANSITION_INVALID`) when illegal. */
export function assertRunTransition(from: RiskAgentRunStatus, to: RiskAgentRunStatus): void {
  if (!canTransitionRun(from, to)) {
    throw new RiskAgentStateError("RUN_TRANSITION_INVALID", from, to);
  }
}

export function canTransitionAction(from: RiskActionStatus, to: RiskActionStatus): boolean {
  return RISK_ACTION_TRANSITIONS[from].includes(to);
}

/** Throws `RiskAgentStateError` (`ACTION_TRANSITION_INVALID`) when illegal. */
export function assertActionTransition(from: RiskActionStatus, to: RiskActionStatus): void {
  if (!canTransitionAction(from, to)) {
    throw new RiskAgentStateError("ACTION_TRANSITION_INVALID", from, to);
  }
}

export interface CanRevokeActionInput {
  status: RiskActionStatus;
  reversibility: RiskActionReversibility;
}

/**
 * Whether a revoke request can start from this state (plan §4.8):
 * - `proposed`/`approved`: cancel the record, no side effect yet;
 * - `executing`: request a cancel; the executor re-checks the flag before the
 *   side effect and falls back to executed semantics if it already committed;
 * - `executed`: only reversible/compensable actions can be undone;
 * - anything else: no.
 */
export function canRevokeAction(input: CanRevokeActionInput): boolean {
  switch (input.status) {
    case "proposed":
    case "approved":
    case "executing":
      return true;
    case "executed":
      return input.reversibility !== "irreversible";
    default:
      return false;
  }
}
