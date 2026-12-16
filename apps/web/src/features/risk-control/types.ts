import type { ApiClient } from "@/lib/orpc";

/**
 * Mission Control DTOs, derived type-only from the oRPC client
 * (`payments.risk.control.*`). Nothing here imports the API package at
 * runtime, so the types stay a projection of the transport contract.
 */

type ControlClient = ApiClient["payments"]["risk"]["control"];

export type RiskControlState = Awaited<ReturnType<ControlClient["getState"]>>;
export type RiskControlEvent = Awaited<ReturnType<ControlClient["listEvents"]>>["items"][number];
export type RiskAgentRun = Awaited<ReturnType<ControlClient["listRuns"]>>["items"][number];
export type RiskAgentRunDetail = Awaited<ReturnType<ControlClient["getRun"]>>;
export type RiskAgentStep = RiskAgentRunDetail["steps"][number];
export type RiskAgentAction = Awaited<ReturnType<ControlClient["listApprovals"]>>["items"][number];
export type RiskNextAction = Awaited<ReturnType<ControlClient["listNextActions"]>>[number];

// --- Domain unions projected from the contract ---------------------------

export type RiskAgentRunTier = RiskAgentRun["tier"];
export type RiskAgentRunStatus = RiskAgentRun["status"];
export type RiskAgentRunTrigger = RiskAgentRun["trigger"];
export type RiskAgentRunSubjectType = NonNullable<RiskAgentRun["subjectType"]>;
export type RiskActionStatus = RiskAgentAction["status"];
export type RiskActionRiskLevel = RiskAgentAction["riskLevel"];
export type RiskActionReversibility = RiskAgentAction["reversibility"];
export type RiskActionType = RiskAgentAction["actionType"];
export type RiskTargetType = RiskAgentAction["targetType"];
export type RiskControlEventSeverity = RiskControlEvent["severity"];
export type RiskControlActorType = RiskControlEvent["actorType"];
export type RiskNextActionKind = RiskNextAction["kind"];

/** Staff roles that may take an approval decision (server re-checks). */
export const RISK_APPROVER_ROLES = ["analyst", "admin", "superAdmin"] as const;
export type RiskApproverRole = (typeof RISK_APPROVER_ROLES)[number];

// --- Procedure inputs ----------------------------------------------------

export type UpdateControlStateInput = Parameters<ControlClient["updateState"]>[0];
export type RiskControlStatePatch = UpdateControlStateInput["patch"];
export type CancelRunInput = Parameters<ControlClient["cancelRun"]>[0];
export type RequestTier2Input = Parameters<ControlClient["requestTier2"]>[0];
export type StartTier3SweepInput = Parameters<ControlClient["startTier3Sweep"]>[0];
export type RiskSweepScope = StartTier3SweepInput["scope"];
export type ApproveActionInput = Parameters<ControlClient["approveAction"]>[0];
export type DenyActionInput = Parameters<ControlClient["denyAction"]>[0];
export type RevokeActionInput = Parameters<ControlClient["revokeAction"]>[0];

// --- Analyst cases (`payments.risk.*` queue) -----------------------------

type PaymentsRiskClient = ApiClient["payments"]["risk"];

/** One flagged transaction in the analyst queue: the model report + lifecycle. */
export type AnalystQueueItem = Awaited<
  ReturnType<PaymentsRiskClient["listAnalystQueue"]>
>["items"][number];
/** One append-only decision-log entry for a queue item. */
export type AnalystDecision = Awaited<
  ReturnType<PaymentsRiskClient["listAnalystDecisions"]>
>["items"][number];
export type AnalystQueueStatus = "pending" | "in_review" | "decided" | "escalated" | "expired";
export type AnalystDisposition = "confirmed_fraud" | "legitimate" | "escalated";

/** Server filters accepted by `listAnalystQueue`; the UI exposes the status. */
export interface AnalystQueueFilters {
  status?: AnalystQueueStatus;
}

export type ClaimQueueItemInput = Parameters<PaymentsRiskClient["claimAnalystQueueItem"]>[0];
export type ReleaseQueueItemInput = Parameters<PaymentsRiskClient["releaseAnalystQueueItem"]>[0];
export type DispositionQueueItemInput = Parameters<PaymentsRiskClient["setAnalystDisposition"]>[0];
export type EscalateQueueItemInput = Parameters<PaymentsRiskClient["escalateAnalystQueueItem"]>[0];
export type ReopenQueueItemInput = Parameters<PaymentsRiskClient["reopenAnalystQueueItem"]>[0];
export type OverrideQueueItemInput = Parameters<
  PaymentsRiskClient["overrideAnalystDisposition"]
>[0];

// --- Mission Control navigation -----------------------------------------

/** `/risk` tab vocabulary (plan §4.3). */
export const RISK_CONTROL_TABS = [
  "overview",
  "live",
  "cases",
  "approvals",
  "agents",
  "controls",
  "audit",
] as const;

export type RiskControlTab = (typeof RISK_CONTROL_TABS)[number];
