"use client";

import { orpc } from "@/lib/orpc";
import { resolveRpcError } from "@/lib/query-client";
import type {
  RiskActionStatus,
  RiskAgentRunStatus,
  RiskAgentRunSubjectType,
  RiskAgentRunTier,
} from "./types";

/**
 * Remote reads for Mission Control (`payments.risk.control.*`). Options and
 * keys only; the workflow hooks own TanStack Query usage and the live feed
 * switches to `RISK_CONTROL_REFETCH_INTERVAL_MS` polling when SSE is down.
 */

/** Polling fallback when the SSE stream is unavailable or keeps failing. */
export const RISK_CONTROL_REFETCH_INTERVAL_MS = 5_000;

export const RISK_CONTROL_EVENTS_LIMIT = 50;
export const RISK_CONTROL_RUNS_LIMIT = 50;
export const RISK_CONTROL_APPROVALS_LIMIT = 50;

// --- Control state -------------------------------------------------------

export function controlStateQueryOptions() {
  return orpc.payments.risk.control.getState.queryOptions({ input: {} });
}

export function controlStateQueryKey() {
  return orpc.payments.risk.control.getState.key({ type: "query" });
}

// --- Event feed ----------------------------------------------------------

export interface EventsQueryInput {
  /** SSE cursor: only events with a greater `seq` are returned. */
  after?: number;
}

export function eventsQueryOptions({ after }: EventsQueryInput = {}) {
  return orpc.payments.risk.control.listEvents.queryOptions({
    input: {
      limit: RISK_CONTROL_EVENTS_LIMIT,
      ...(after === undefined ? {} : { after }),
    },
  });
}

export function eventsQueryKey(after?: number) {
  return after === undefined
    ? orpc.payments.risk.control.listEvents.key({ type: "query" })
    : orpc.payments.risk.control.listEvents.key({
        type: "query",
        input: { limit: RISK_CONTROL_EVENTS_LIMIT, after },
      });
}

// --- Agent runs ----------------------------------------------------------

export interface RiskRunFilters {
  tier?: RiskAgentRunTier;
  status?: RiskAgentRunStatus;
  subjectType?: RiskAgentRunSubjectType;
  subjectId?: string;
}

export function runsQueryOptions(filters: RiskRunFilters = {}) {
  return orpc.payments.risk.control.listRuns.queryOptions({
    input: { limit: RISK_CONTROL_RUNS_LIMIT, ...filters },
  });
}

export function runsQueryKey() {
  return orpc.payments.risk.control.listRuns.key({ type: "query" });
}

export function runDetailQueryOptions(runId: string) {
  return orpc.payments.risk.control.getRun.queryOptions({ input: { runId } });
}

export function runDetailQueryKey(runId: string) {
  return orpc.payments.risk.control.getRun.key({ type: "query", input: { runId } });
}

/** Prefix key for every run-detail query (used when the run id is unknown). */
export function runDetailCollectionQueryKey() {
  return orpc.payments.risk.control.getRun.key({ type: "query" });
}

// --- Approvals -----------------------------------------------------------

export interface RiskApprovalFilters {
  status?: RiskActionStatus;
}

export function approvalsQueryOptions(filters: RiskApprovalFilters = {}) {
  return orpc.payments.risk.control.listApprovals.queryOptions({
    input: { limit: RISK_CONTROL_APPROVALS_LIMIT, ...filters },
  });
}

export function approvalsQueryKey() {
  return orpc.payments.risk.control.listApprovals.key({ type: "query" });
}

// --- Next actions --------------------------------------------------------

export function nextActionsQueryOptions() {
  return orpc.payments.risk.control.listNextActions.queryOptions({ input: {} });
}

export function nextActionsQueryKey() {
  return orpc.payments.risk.control.listNextActions.key({ type: "query" });
}

// --- Errors --------------------------------------------------------------

/** oRPC error message for the UI, or null when there is no error. */
export function resolveRiskControlError(error: unknown): string | null {
  if (!error) return null;
  return resolveRpcError(error)?.message ?? null;
}
