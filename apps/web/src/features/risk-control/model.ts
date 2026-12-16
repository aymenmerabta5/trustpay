import type { ControlStateFormValues, Tier3SweepFormValues } from "./schema";
import type { RiskControlMessageKey } from "./translations";
import type {
  RiskActionReversibility,
  RiskActionRiskLevel,
  RiskActionStatus,
  RiskActionType,
  RiskAgentAction,
  RiskAgentRunStatus,
  RiskAgentRunTier,
  RiskAgentRunTrigger,
  RiskApproverRole,
  RiskControlEvent,
  RiskControlEventSeverity,
  RiskControlState,
  RiskControlStatePatch,
  RiskControlTab,
  RiskNextAction,
  RiskNextActionKind,
  RiskSweepScope,
} from "./types";

/**
 * Pure Mission Control model: ordering, grouping, label-key selection and the
 * conservative UI projection of the approval/revocation policy. No React,
 * routing, network or clock access; `now` is always an argument.
 */

// --- Severity ------------------------------------------------------------

const SEVERITY_ORDER: readonly RiskControlEventSeverity[] = ["critical", "warning", "info"];

/** Lower rank = more severe, so ascending sorts put critical first. */
export function severityRank(severity: RiskControlEventSeverity): number {
  const rank = SEVERITY_ORDER.indexOf(severity);
  return rank === -1 ? SEVERITY_ORDER.length : rank;
}

export function compareEventsBySeverity(left: RiskControlEvent, right: RiskControlEvent): number {
  return severityRank(left.severity) - severityRank(right.severity) || right.seq - left.seq;
}

export function severityLabelKey(severity: RiskControlEventSeverity): RiskControlMessageKey {
  switch (severity) {
    case "critical":
      return "severity.critical";
    case "warning":
      return "severity.warning";
    default:
      return "severity.info";
  }
}

// --- Event grouping ------------------------------------------------------

export type RiskEventSubjectType = "run" | "case" | "queue" | "action" | "event";

export interface RiskEventSubject {
  type: RiskEventSubjectType;
  id: string;
}

export interface RiskEventGroup {
  key: string;
  subject: RiskEventSubject;
  events: RiskControlEvent[];
  latestSeq: number;
}

/** Stable correlation key: a run, then a case, then a queue item or action. */
export function eventSubject(event: RiskControlEvent): RiskEventSubject {
  if (event.runId) return { type: "run", id: event.runId };
  if (event.caseId) return { type: "case", id: event.caseId };
  if (event.queueId) return { type: "queue", id: event.queueId };
  if (event.actionId) return { type: "action", id: event.actionId };
  return { type: "event", id: event.id };
}

export function eventSubjectKey(event: RiskControlEvent): string {
  const subject = eventSubject(event);
  return `${subject.type}:${subject.id}`;
}

/** Group the flat feed by subject; groups are ordered by their latest event. */
export function groupEventsBySubject(events: readonly RiskControlEvent[]): RiskEventGroup[] {
  const groups = new Map<string, RiskEventGroup>();
  for (const event of events) {
    const key = eventSubjectKey(event);
    const existing = groups.get(key);
    if (existing) {
      existing.events.push(event);
      existing.latestSeq = Math.max(existing.latestSeq, event.seq);
    } else {
      groups.set(key, {
        key,
        subject: eventSubject(event),
        events: [event],
        latestSeq: event.seq,
      });
    }
  }
  return [...groups.values()].sort((left, right) => right.latestSeq - left.latestSeq);
}

// --- Live feed -----------------------------------------------------------

/** In-memory cap for the flat feed and the pause buffer. */
export const RISK_FEED_MAX_EVENTS = 200;

export interface RiskFeedState {
  events: RiskControlEvent[];
  /** Events received while paused and not yet flushed. */
  buffer: RiskControlEvent[];
  /** Highest accepted seq; repeated or older events are dropped. */
  lastSeq: number;
  lastEventId: number | null;
  paused: boolean;
  resyncCount: number;
}

export type RiskFeedAction =
  | { type: "event"; event: RiskControlEvent }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "resync" };

export function initialRiskFeedState(after: number | null = null): RiskFeedState {
  return {
    events: [],
    buffer: [],
    lastSeq: -1,
    lastEventId: after,
    paused: false,
    resyncCount: 0,
  };
}

/**
 * Event accumulator for the live feed: dedupe by monotonically increasing
 * `seq`, cap both lists, buffer while paused and flush on resume. A resync
 * drops the cursor and the accumulated window.
 */
export function riskFeedReducer(state: RiskFeedState, action: RiskFeedAction): RiskFeedState {
  switch (action.type) {
    case "event": {
      const { event } = action;
      if (event.seq <= state.lastSeq) return state;
      const accepted: RiskFeedState = { ...state, lastSeq: event.seq, lastEventId: event.seq };
      return state.paused
        ? { ...accepted, buffer: [...state.buffer, event].slice(-RISK_FEED_MAX_EVENTS) }
        : { ...accepted, events: [...state.events, event].slice(-RISK_FEED_MAX_EVENTS) };
    }
    case "pause":
      return state.paused ? state : { ...state, paused: true };
    case "resume":
      return state.paused
        ? {
            ...state,
            paused: false,
            buffer: [],
            events: [...state.events, ...state.buffer].slice(-RISK_FEED_MAX_EVENTS),
          }
        : state;
    case "resync":
      return { ...initialRiskFeedState(), resyncCount: state.resyncCount + 1 };
    default:
      return state;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Minimal guard over the redacted SSE wire DTO; the server owns the projection. */
export function parseRiskControlEvent(raw: string): RiskControlEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  const { seq, id, type, severity, title, createdAt } = parsed;
  if (typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 0) return null;
  if (typeof id !== "string" || id === "") return null;
  if (typeof type !== "string" || type === "") return null;
  if (severity !== "info" && severity !== "warning" && severity !== "critical") return null;
  if (typeof title !== "string" || typeof createdAt !== "string") return null;
  return parsed as unknown as RiskControlEvent;
}

export type RiskLiveFeedStatus = "connecting" | "live" | "polling" | "offline" | "paused";

export interface RiskFeedStatusInput {
  enabled: boolean;
  paused: boolean;
  polling: boolean;
  pollingError: boolean;
  connected: boolean;
}

/** Single status projection shared by the feed hook and its badge. */
export function riskFeedStatus(input: RiskFeedStatusInput): RiskLiveFeedStatus {
  if (!input.enabled) return "offline";
  if (input.paused) return "paused";
  if (input.polling) return input.pollingError ? "offline" : "polling";
  return input.connected ? "live" : "connecting";
}

// --- Relative time -------------------------------------------------------

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

function elapsedMs(iso: string, now: Date): number {
  const timestamp = Date.parse(iso);
  if (Number.isNaN(timestamp)) return 0;
  return Math.max(0, now.getTime() - timestamp);
}

/** Message key for a compact relative label; pair with `relativeTimeCount`. */
export function relativeTimeLabelKey(iso: string, now: Date): RiskControlMessageKey {
  const elapsed = elapsedMs(iso, now);
  if (elapsed < MINUTE_MS) return "time.justNow";
  if (elapsed < HOUR_MS) return "time.minutesAgo";
  if (elapsed < DAY_MS) return "time.hoursAgo";
  return "time.daysAgo";
}

/** Interpolation value for `relativeTimeLabelKey` (0 for "just now"). */
export function relativeTimeCount(iso: string, now: Date): number {
  const elapsed = elapsedMs(iso, now);
  if (elapsed < MINUTE_MS) return 0;
  if (elapsed < HOUR_MS) return Math.floor(elapsed / MINUTE_MS);
  if (elapsed < DAY_MS) return Math.floor(elapsed / HOUR_MS);
  return Math.floor(elapsed / DAY_MS);
}

// --- Next actions --------------------------------------------------------

/** Plan §4.9 order; the server's numeric priority is authoritative. */
const NEXT_ACTION_KIND_ORDER: readonly RiskNextActionKind[] = [
  "approval",
  "sla_overdue",
  "sla_near",
  "failed_run",
  "high_risk_case",
  "stale_control",
  "drift_alert",
];

function nextActionKindRank(kind: RiskNextActionKind): number {
  const rank = NEXT_ACTION_KIND_ORDER.indexOf(kind);
  return rank === -1 ? NEXT_ACTION_KIND_ORDER.length : rank;
}

/** Deterministic copy-sort: priority, then kind, then oldest, then id. */
export function sortNextActions(actions: readonly RiskNextAction[]): RiskNextAction[] {
  return [...actions].sort(
    (left, right) =>
      left.priority - right.priority ||
      nextActionKindRank(left.kind) - nextActionKindRank(right.kind) ||
      Date.parse(left.createdAt) - Date.parse(right.createdAt) ||
      left.id.localeCompare(right.id),
  );
}

// --- Status tones --------------------------------------------------------

export type RiskControlTone = "neutral" | "info" | "success" | "warning" | "danger" | "muted";

export function runStatusTone(status: RiskAgentRunStatus): RiskControlTone {
  switch (status) {
    case "queued":
    case "dispatching":
    case "running":
      return "info";
    case "waiting_approval":
      return "warning";
    case "completed":
      return "success";
    case "failed":
      return "danger";
    case "cancelled":
    case "expired":
      return "muted";
    default:
      return "neutral";
  }
}

export function actionStatusTone(status: RiskActionStatus): RiskControlTone {
  switch (status) {
    case "proposed":
      return "warning";
    case "approved":
    case "executing":
      return "info";
    case "executed":
      return "success";
    case "denied":
    case "failed":
      return "danger";
    case "revoked":
    case "expired":
    case "superseded":
      return "muted";
    default:
      return "neutral";
  }
}

export function severityTone(severity: RiskControlEventSeverity): RiskControlTone {
  switch (severity) {
    case "critical":
      return "danger";
    case "warning":
      return "warning";
    default:
      return "info";
  }
}

// --- Approval / revocation projection -----------------------------------

/** Only these staff roles may take an approval decision; the server re-checks. */
export function approverRoleOf(role: string | null): RiskApproverRole | null {
  return role === "analyst" || role === "admin" || role === "superAdmin" ? role : null;
}

/**
 * Revoke is offered only for an executed action the registry can undo:
 * reversible or compensable, not already revoked/compensated.
 */
export function canRevoke(
  action: Pick<RiskAgentAction, "status" | "reversibility" | "revokedAt" | "compensationActionId">,
): boolean {
  if (action.status !== "executed") return false;
  if (action.reversibility === "irreversible") return false;
  if (action.revokedAt !== null || action.compensationActionId !== null) return false;
  return true;
}

/**
 * Conservative mirror of the server approval projection. It only answers
 * "may this role submit an approval attempt now": four-eyes completion is not
 * visible in the DTO and stays server-authoritative, so this never certifies
 * that an approval will execute. When a fact is unknown, it returns false.
 */
export function canApprove(
  action: Pick<
    RiskAgentAction,
    "status" | "riskLevel" | "approvedBy" | "deniedAt" | "executedAt" | "revokedAt" | "expiresAt"
  >,
  role: RiskApproverRole | null,
  now?: Date,
): boolean {
  if (role === null) return false;
  if (action.status !== "proposed") return false;
  if (
    action.approvedBy !== null ||
    action.deniedAt !== null ||
    action.executedAt !== null ||
    action.revokedAt !== null
  ) {
    return false;
  }
  if (now) {
    const expiresAt = Date.parse(action.expiresAt);
    if (Number.isNaN(expiresAt) || expiresAt <= now.getTime()) return false;
  }
  switch (action.riskLevel) {
    case "low":
    case "medium":
      // Medium still needs a second, different human; the first eye may be any
      // approver role and the server enforces the rest.
      return true;
    case "high":
    case "critical":
      return role === "admin" || role === "superAdmin";
    default:
      return false;
  }
}

// --- Money ---------------------------------------------------------------

/** DZD has two minor digits (100 centimes per dinar). */
export const DZD_MINOR_UNIT = 100;

export function formatMinorAmount(amountMinor: number, locale = "en"): string {
  if (!Number.isFinite(amountMinor)) return "—";
  return new Intl.NumberFormat(locale, { style: "currency", currency: "DZD" }).format(
    amountMinor / DZD_MINOR_UNIT,
  );
}

export function parseWholeNumber(raw: string): number | null {
  const value = Number.parseInt(raw.trim(), 10);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

// --- Form <-> contract mapping -------------------------------------------

export const EMPTY_CONTROL_STATE_FORM: ControlStateFormValues = {
  agentsEnabled: true,
  tier2Enabled: true,
  tier3Enabled: true,
  actionsEnabled: true,
  autoDispatchEnabled: true,
  maxConcurrentRuns: "0",
  maxRunsPerHour: "0",
  dailyBudgetMinor: "0",
  reason: "",
};

export function controlStateFormValues(state: RiskControlState): ControlStateFormValues {
  return {
    agentsEnabled: state.agentsEnabled,
    tier2Enabled: state.tier2Enabled,
    tier3Enabled: state.tier3Enabled,
    actionsEnabled: state.actionsEnabled,
    autoDispatchEnabled: state.autoDispatchEnabled,
    maxConcurrentRuns: String(state.maxConcurrentRuns),
    maxRunsPerHour: String(state.maxRunsPerHour),
    dailyBudgetMinor: String(state.dailyBudgetMinor),
    reason: "",
  };
}

export function controlStatePatchFromForm(values: ControlStateFormValues): RiskControlStatePatch {
  const patch: RiskControlStatePatch = {
    agentsEnabled: values.agentsEnabled,
    tier2Enabled: values.tier2Enabled,
    tier3Enabled: values.tier3Enabled,
    actionsEnabled: values.actionsEnabled,
    autoDispatchEnabled: values.autoDispatchEnabled,
  };
  const maxConcurrentRuns = parseWholeNumber(values.maxConcurrentRuns);
  const maxRunsPerHour = parseWholeNumber(values.maxRunsPerHour);
  const dailyBudgetMinor = parseWholeNumber(values.dailyBudgetMinor);
  if (maxConcurrentRuns !== null) patch.maxConcurrentRuns = maxConcurrentRuns;
  if (maxRunsPerHour !== null) patch.maxRunsPerHour = maxRunsPerHour;
  if (dailyBudgetMinor !== null) patch.dailyBudgetMinor = dailyBudgetMinor;
  return patch;
}

/** Normalized Tier 3 filters; empty selects become "all". */
export function tier3ScopeFromForm(values: Tier3SweepFormValues): RiskSweepScope {
  const scope: RiskSweepScope = {};
  if (values.entityType !== "") scope.entityTypes = [values.entityType];
  if (values.status !== "") scope.statuses = [values.status];
  return scope;
}

/** ISO form input -> canonical UTC instant; null when unparsable. */
export function normalizeIsoInstant(value: string): string | null {
  const timestamp = Date.parse(value.trim());
  return Number.isNaN(timestamp) ? null : new Date(timestamp).toISOString();
}

// --- Label-key selection -------------------------------------------------

export function tabMessageKey(tab: RiskControlTab): RiskControlMessageKey {
  switch (tab) {
    case "live":
      return "tabs.live";
    case "cases":
      return "tabs.cases";
    case "approvals":
      return "tabs.approvals";
    case "agents":
      return "tabs.agents";
    case "controls":
      return "tabs.controls";
    case "audit":
      return "tabs.audit";
    default:
      return "tabs.overview";
  }
}

export function runStatusLabelKey(status: RiskAgentRunStatus): RiskControlMessageKey {
  switch (status) {
    case "queued":
      return "runStatus.queued";
    case "dispatching":
      return "runStatus.dispatching";
    case "running":
      return "runStatus.running";
    case "waiting_approval":
      return "runStatus.waiting_approval";
    case "completed":
      return "runStatus.completed";
    case "failed":
      return "runStatus.failed";
    case "cancelled":
      return "runStatus.cancelled";
    default:
      return "runStatus.expired";
  }
}

export function actionStatusLabelKey(status: RiskActionStatus): RiskControlMessageKey {
  switch (status) {
    case "approved":
      return "actionStatus.approved";
    case "denied":
      return "actionStatus.denied";
    case "executing":
      return "actionStatus.executing";
    case "executed":
      return "actionStatus.executed";
    case "failed":
      return "actionStatus.failed";
    case "revoked":
      return "actionStatus.revoked";
    case "expired":
      return "actionStatus.expired";
    case "superseded":
      return "actionStatus.superseded";
    default:
      return "actionStatus.proposed";
  }
}

export function actionRiskLabelKey(riskLevel: RiskActionRiskLevel): RiskControlMessageKey {
  switch (riskLevel) {
    case "low":
      return "risk.low";
    case "medium":
      return "risk.medium";
    case "high":
      return "risk.high";
    default:
      return "risk.critical";
  }
}

export function reversibilityLabelKey(
  reversibility: RiskActionReversibility,
): RiskControlMessageKey {
  switch (reversibility) {
    case "reversible":
      return "reversibility.reversible";
    case "compensable":
      return "reversibility.compensable";
    default:
      return "reversibility.irreversible";
  }
}

export function actionTypeLabelKey(actionType: RiskActionType): RiskControlMessageKey {
  switch (actionType) {
    case "release_hold":
      return "actions.release_hold";
    case "assign_case":
      return "actions.assign_case";
    case "escalate_case":
      return "actions.escalate_case";
    case "close_case":
      return "actions.close_case";
    case "request_human":
      return "actions.request_human";
    case "add_note":
      return "actions.add_note";
    case "pause_mandate":
      return "actions.pause_mandate";
    case "create_case":
      return "actions.create_case";
    case "lock_account":
      return "actions.lock_account";
    case "unlock_account":
      return "actions.unlock_account";
    case "revoke_session":
      return "actions.revoke_session";
    case "revoke_api_key":
      return "actions.revoke_api_key";
    case "disable_rule":
      return "actions.disable_rule";
    case "enable_rule":
      return "actions.enable_rule";
    case "rollback_model":
      return "actions.rollback_model";
    case "capture_hold":
      return "actions.capture_hold";
    case "refund":
      return "actions.refund";
    case "payout":
      return "actions.payout";
    case "change_role":
      return "actions.change_role";
    case "delete_user":
      return "actions.delete_user";
    default:
      return "actions.unknown";
  }
}

export function nextActionKindLabelKey(kind: RiskNextActionKind): RiskControlMessageKey {
  switch (kind) {
    case "approval":
      return "nextActions.kind.approval";
    case "sla_overdue":
      return "nextActions.kind.sla_overdue";
    case "sla_near":
      return "nextActions.kind.sla_near";
    case "failed_run":
      return "nextActions.kind.failed_run";
    case "high_risk_case":
      return "nextActions.kind.high_risk_case";
    case "stale_control":
      return "nextActions.kind.stale_control";
    default:
      return "nextActions.kind.drift_alert";
  }
}

export function tierLabelKey(tier: RiskAgentRunTier): RiskControlMessageKey {
  return tier === "tier2" ? "tier.tier2" : "tier.tier3";
}

export function triggerLabelKey(trigger: RiskAgentRunTrigger): RiskControlMessageKey {
  switch (trigger) {
    case "queue":
      return "runs.trigger.queue";
    case "case":
      return "runs.trigger.case";
    case "schedule":
      return "runs.trigger.schedule";
    case "incident":
      return "runs.trigger.incident";
    default:
      return "runs.trigger.manual";
  }
}

// --- Analyst cases -------------------------------------------------------

/** Status chip for one queue item; unknown server values stay explicit. */
export function queueStatusLabelKey(status: string): RiskControlMessageKey {
  switch (status) {
    case "pending":
      return "queueStatus.pending";
    case "in_review":
      return "queueStatus.in_review";
    case "decided":
      return "queueStatus.decided";
    case "escalated":
      return "queueStatus.escalated";
    case "expired":
      return "queueStatus.expired";
    default:
      return "queueStatus.unknown";
  }
}

export function queueStatusTone(status: string): RiskControlTone {
  switch (status) {
    case "pending":
      return "warning";
    case "in_review":
      return "info";
    case "decided":
      return "success";
    case "escalated":
      return "danger";
    case "expired":
      return "muted";
    default:
      return "neutral";
  }
}

/** Tier 1 decision attached to a queue item. */
export function queueDecisionLabelKey(decision: string): RiskControlMessageKey {
  switch (decision) {
    case "approve":
      return "queueDecision.approve";
    case "review":
      return "queueDecision.review";
    case "block":
      return "queueDecision.block";
    default:
      return "queueDecision.unknown";
  }
}

/** Cost-sensitive action the model recommended (`fraud_assessments.action`). */
export function recommendedActionLabelKey(action: string | null): RiskControlMessageKey {
  switch (action) {
    case "approve":
      return "recommendedAction.approve";
    case "review":
      return "recommendedAction.review";
    case "challenge":
      return "recommendedAction.challenge";
    case "hold":
      return "recommendedAction.hold";
    case "block":
      return "recommendedAction.block";
    default:
      return "recommendedAction.unknown";
  }
}

/** Human disposition recorded on the item, or null while none exists. */
export function dispositionLabelKey(disposition: string | null): RiskControlMessageKey | null {
  switch (disposition) {
    case "confirmed_fraud":
      return "disposition.confirmed_fraud";
    case "legitimate":
      return "disposition.legitimate";
    case "escalated":
      return "disposition.escalated";
    default:
      return null;
  }
}

/** Terminal label: 1 confirmed fraud, 0 legitimate, null still open. */
export function finalLabelKey(finalLabel: number | null): RiskControlMessageKey {
  if (finalLabel === 1) return "finalLabel.confirmed";
  if (finalLabel === 0) return "finalLabel.legitimate";
  return "finalLabel.open";
}

export interface CaseCapabilities {
  /** Claim, release, escalate, reopen and record a disposition (`queue:decide`). */
  canDecide: boolean;
  /** Override an existing disposition (`queue:override`). */
  canOverride: boolean;
  /** Read the append-only decision log (the procedure is admin-only). */
  canReadDecisionLog: boolean;
  /** Request a Tier 2 investigation (`agent:run`). */
  canRequestTier2: boolean;
}

/**
 * Client-side projection of `packages/services/src/safety/rbac.ts` for the
 * queue permissions. A `null` role means the session is still unknown: offer
 * the action and let the server reject it. The server is always authoritative.
 */
export function caseCapabilities(role: string | null): CaseCapabilities {
  const staff = role === null || role === "analyst" || role === "admin" || role === "superAdmin";
  const elevated = role === null || role === "admin" || role === "superAdmin";
  return {
    canDecide: staff,
    canOverride: elevated,
    canReadDecisionLog: elevated,
    canRequestTier2: staff,
  };
}

/** Comma-separated reason codes -> the transport's trimmed list (or none). */
export function parseReasonCodes(raw: string): string[] | undefined {
  const codes = raw
    .split(",")
    .map((code) => code.trim())
    .filter(Boolean);
  return codes.length > 0 ? codes : undefined;
}
