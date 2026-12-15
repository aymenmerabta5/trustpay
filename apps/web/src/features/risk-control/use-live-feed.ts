"use client";

import * as React from "react";
import {
  initialRiskFeedState,
  riskFeedReducer,
  riskFeedStatus,
  type RiskLiveFeedStatus,
} from "./model";
import {
  RISK_CONTROL_REFETCH_INTERVAL_MS,
  useRiskEventStream,
  useRiskEventsQuery,
} from "./queries";
import type { RiskControlEvent } from "./types";

/**
 * Live Mission Control feed over same-origin SSE.
 *
 * - Pause only buffers locally; it never closes the stream or pauses the
 *   server-side system.
 * - The SSE transport, reconnect watchdog and failure budget live in
 *   `useRiskEventStream` (queries.ts); when the browser has no `EventSource`
 *   or the stream keeps failing, the feed falls back to query polling.
 * - The event window (dedupe by seq, cap, pause buffer, flush) is the pure
 *   `riskFeedReducer` in model.ts.
 * - The hook never scrolls anything; a screen decides how to surface events.
 */

export type { RiskLiveFeedStatus } from "./model";

export interface UseLiveFeedOptions {
  /** Initial cursor (`?after=`). Later events advance it internally. */
  after?: number;
  enabled?: boolean;
}

export interface UseLiveFeedResult {
  status: RiskLiveFeedStatus;
  events: RiskControlEvent[];
  /** Events received while paused and not yet flushed. */
  bufferedCount: number;
  lastEventId: number | null;
  resyncCount: number;
  pause: () => void;
  resume: () => void;
  resync: () => void;
}

export function useLiveFeed(options: UseLiveFeedOptions = {}): UseLiveFeedResult {
  const { after, enabled = true } = options;
  const [feed, dispatch] = React.useReducer(riskFeedReducer, after ?? null, initialRiskFeedState);

  const ingest = React.useCallback((event: RiskControlEvent) => {
    dispatch({ type: "event", event });
  }, []);
  const dropFeed = React.useCallback(() => dispatch({ type: "resync" }), []);
  const stream = useRiskEventStream({ after, enabled, onEvent: ingest, onResync: dropFeed });
  const streamResync = stream.resync;

  const polling = stream.transport === "polling";
  const polled = useRiskEventsQuery({
    after: feed.lastEventId ?? after,
    enabled: enabled && polling && !feed.paused,
    refetchInterval: polling ? RISK_CONTROL_REFETCH_INTERVAL_MS : false,
  });

  React.useEffect(() => {
    for (const item of polled.data?.items ?? []) ingest(item);
  }, [polled.data, ingest]);

  const resync = React.useCallback(() => {
    dispatch({ type: "resync" });
    streamResync();
  }, [streamResync]);

  const status = riskFeedStatus({
    enabled,
    paused: feed.paused,
    polling,
    pollingError: polled.isError,
    connected: stream.connected,
  });

  return {
    status,
    events: feed.events,
    bufferedCount: feed.buffer.length,
    lastEventId: feed.lastEventId,
    resyncCount: feed.resyncCount,
    pause: () => dispatch({ type: "pause" }),
    resume: () => dispatch({ type: "resume" }),
    resync,
  };
}

export type LiveFeedViewProps = ReturnType<typeof useLiveFeed>;
