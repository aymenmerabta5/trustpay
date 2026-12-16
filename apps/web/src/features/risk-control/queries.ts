"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";
import { resolveRpcError } from "@/lib/query-client";
import { parseRiskControlEvent } from "./model";
import type { AnalystQueueFilters, RiskControlEvent } from "./types";
import type {
  RiskActionStatus,
  RiskAgentRunStatus,
  RiskAgentRunSubjectType,
  RiskAgentRunTier,
} from "./types";

/**
 * Remote reads for Mission Control (`payments.risk.control.*`): query
 * options/keys, the semantic query hooks the workflows compose, and the SSE
 * transport for the live feed. The feature workflows never import TanStack
 * Query directly.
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

export function useControlStateQuery() {
  return useQuery(controlStateQueryOptions());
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

export interface RiskEventsQueryOptions {
  after?: number;
  enabled?: boolean;
  /** Polling cadence for the feed's fallback transport; false disables it. */
  refetchInterval?: number | false;
}

export function useRiskEventsQuery({
  after,
  enabled = true,
  refetchInterval = false,
}: RiskEventsQueryOptions = {}) {
  return useQuery({
    ...eventsQueryOptions({ after }),
    enabled,
    refetchInterval,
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

export function useRiskRunsQuery(filters: RiskRunFilters = {}) {
  return useQuery(runsQueryOptions(filters));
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

export function useRiskRunDetailQuery(runId: string | null) {
  return useQuery({
    ...runDetailQueryOptions(runId ?? ""),
    enabled: runId !== null,
  });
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

export function useRiskApprovalsQuery(filters: RiskApprovalFilters = {}) {
  return useQuery(approvalsQueryOptions(filters));
}

// --- Next actions --------------------------------------------------------

export function nextActionsQueryOptions() {
  return orpc.payments.risk.control.listNextActions.queryOptions({ input: {} });
}

export function nextActionsQueryKey() {
  return orpc.payments.risk.control.listNextActions.key({ type: "query" });
}

export function useRiskNextActionsQuery() {
  return useQuery(nextActionsQueryOptions());
}

// --- Analyst cases -------------------------------------------------------

/** Page size for the Mission Control case list. */
export const RISK_CASES_LIMIT = 50;
/** Page size for one case's decision log. */
export const RISK_CASE_DECISIONS_LIMIT = 20;

export function analystQueueQueryOptions(filters: AnalystQueueFilters = {}) {
  return orpc.payments.risk.listAnalystQueue.queryOptions({
    input: { limit: RISK_CASES_LIMIT, ...filters },
  });
}

export function analystQueueQueryKey() {
  return orpc.payments.risk.listAnalystQueue.key({ type: "query" });
}

export function useAnalystQueueQuery(filters: AnalystQueueFilters = {}) {
  return useQuery({ ...analystQueueQueryOptions(filters), placeholderData: (prev) => prev });
}

export function analystDecisionsQueryOptions(queueId: string) {
  return orpc.payments.risk.listAnalystDecisions.queryOptions({
    input: { queueId, limit: RISK_CASE_DECISIONS_LIMIT },
  });
}

/** Prefix key when `queueId` is omitted, so every decision list invalidates. */
export function analystDecisionsQueryKey(queueId?: string) {
  return queueId === undefined
    ? orpc.payments.risk.listAnalystDecisions.key({ type: "query" })
    : orpc.payments.risk.listAnalystDecisions.key({
        type: "query",
        input: { queueId, limit: RISK_CASE_DECISIONS_LIMIT },
      });
}

export function useAnalystDecisionsQuery(queueId: string | null, enabled = true) {
  return useQuery({
    ...analystDecisionsQueryOptions(queueId ?? ""),
    enabled: enabled && queueId !== null,
  });
}

// --- Live stream ---------------------------------------------------------

/** Same-origin SSE endpoint served by `apps/web/src/app/api/risk/stream`. */
export const RISK_STREAM_PATH = "/api/risk/stream";

/** Closed stream failures tolerated before switching to polling. */
export const RISK_STREAM_MAX_FAILURES = 3;

/**
 * How long a connection may stay unopened before it counts as a failure.
 * Once open, an idle stream is healthy: heartbeats are comments and are not
 * observable from `EventSource`, so silence is never treated as an error.
 */
export const RISK_STREAM_HEARTBEAT_TOLERANCE_MS = 45_000;

export interface RiskEventStreamOptions {
  /** Initial cursor (`?after=`); accepted events advance it internally. */
  after?: number;
  enabled?: boolean;
  /** Called for every parsed event delivered by the stream. */
  onEvent: (event: RiskControlEvent) => void;
  /** Called when the server asks for a snapshot resync. */
  onResync: () => void;
}

export interface RiskEventStreamResult {
  transport: "sse" | "polling";
  connected: boolean;
  /** Drop the cursor, invalidate the snapshot and reopen the stream. */
  resync: () => void;
}

/**
 * SSE transport for the live feed: connection lifecycle, the connect
 * watchdog, the closed-failure budget, resync generations and snapshot
 * invalidation. It only moves events and connection state; the feed hook owns
 * the event buffer and pause semantics.
 */
export function useRiskEventStream({
  after,
  enabled = true,
  onEvent,
  onResync,
}: RiskEventStreamOptions): RiskEventStreamResult {
  const queryClient = useQueryClient();
  const [transport, setTransport] = React.useState<"sse" | "polling">("sse");
  const [connected, setConnected] = React.useState(false);
  const [generation, setGeneration] = React.useState(0);

  const cursorRef = React.useRef<number | null>(after ?? null);
  const failuresRef = React.useRef(0);
  const callbacksRef = React.useRef({ onEvent, onResync });

  React.useEffect(() => {
    callbacksRef.current = { onEvent, onResync };
  }, [onEvent, onResync]);

  React.useEffect(() => {
    if (!enabled) {
      setConnected(false);
      return;
    }
    if (typeof EventSource === "undefined") {
      setTransport("polling");
      return;
    }

    let disposed = false;
    let source: EventSource | null = null;
    let connectTimer: ReturnType<typeof setTimeout> | null = null;

    const clearConnectTimer = () => {
      if (connectTimer !== null) {
        clearTimeout(connectTimer);
        connectTimer = null;
      }
    };

    const fallBackToPolling = () => {
      source?.close();
      source = null;
      clearConnectTimer();
      setConnected(false);
      setTransport("polling");
    };

    const open = () => {
      if (disposed) return;
      source?.close();
      const cursor = cursorRef.current;
      const url = cursor === null ? RISK_STREAM_PATH : `${RISK_STREAM_PATH}?after=${cursor}`;
      const next = new EventSource(url, { withCredentials: true });
      source = next;

      connectTimer = setTimeout(() => {
        failuresRef.current += 1;
        if (failuresRef.current >= RISK_STREAM_MAX_FAILURES) {
          fallBackToPolling();
          return;
        }
        open();
      }, RISK_STREAM_HEARTBEAT_TOLERANCE_MS);

      next.addEventListener("open", () => {
        if (disposed) return;
        clearConnectTimer();
        failuresRef.current = 0;
        setConnected(true);
        setTransport("sse");
      });

      next.addEventListener("risk", (message: Event) => {
        if (disposed) return;
        const data = (message as MessageEvent<unknown>).data;
        if (typeof data !== "string") return;
        const event = parseRiskControlEvent(data);
        if (!event) return;
        clearConnectTimer();
        failuresRef.current = 0;
        setConnected(true);
        setTransport("sse");
        cursorRef.current = event.seq;
        callbacksRef.current.onEvent(event);
      });

      next.addEventListener("resync", () => {
        if (disposed) return;
        clearConnectTimer();
        cursorRef.current = null;
        callbacksRef.current.onResync();
        void queryClient.invalidateQueries({ queryKey: eventsQueryKey() });
        next.close();
        source = null;
        // Reopen from the latest cursor the server will now accept.
        setGeneration((value) => value + 1);
      });

      next.addEventListener("error", () => {
        if (disposed) return;
        setConnected(false);
        if (next.readyState === EventSource.CLOSED) {
          failuresRef.current += 1;
          if (failuresRef.current >= RISK_STREAM_MAX_FAILURES) fallBackToPolling();
        }
        // CONNECTING means the browser is retrying on its own; an idle but
        // open stream is tolerated because heartbeats are invisible here.
      });
    };

    open();

    return () => {
      disposed = true;
      clearConnectTimer();
      source?.close();
    };
  }, [enabled, generation, queryClient]);

  const resync = React.useCallback(() => {
    cursorRef.current = null;
    failuresRef.current = 0;
    void queryClient.invalidateQueries({ queryKey: eventsQueryKey() });
    setGeneration((value) => value + 1);
  }, [queryClient]);

  return { transport, connected, resync };
}

// --- Errors --------------------------------------------------------------

/** oRPC error message for the UI, or null when there is no error. */
export function resolveRiskControlError(error: unknown): string | null {
  if (!error) return null;
  return resolveRpcError(error)?.message ?? null;
}
