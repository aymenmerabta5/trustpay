"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { eventsQueryKey, eventsQueryOptions, RISK_CONTROL_REFETCH_INTERVAL_MS } from "./queries";
import type { RiskControlEvent } from "./types";

/**
 * Live Mission Control feed over same-origin SSE.
 *
 * - `RISK_STREAM_PATH` is served by `apps/web/src/app/api/risk/stream`.
 * - Pause only buffers locally; it never closes the stream or pauses the
 *   server-side system.
 * - After `RISK_STREAM_MAX_FAILURES` closed failures, or when the browser has
 *   no `EventSource`, the hook falls back to TanStack Query polling.
 * - The hook never scrolls anything; a screen decides how to surface events.
 */

export const RISK_STREAM_PATH = "/api/risk/stream";

/** Closed stream failures tolerated before switching to polling. */
export const RISK_STREAM_MAX_FAILURES = 3;

/**
 * How long a connection may stay unopened before it counts as a failure.
 * Once open, an idle stream is healthy: heartbeats are comments and are not
 * observable from `EventSource`, so silence is never treated as an error.
 */
export const RISK_STREAM_HEARTBEAT_TOLERANCE_MS = 45_000;

/** In-memory cap for the flat feed and the pause buffer. */
export const RISK_FEED_MAX_EVENTS = 200;

export type RiskLiveFeedStatus = "connecting" | "live" | "polling" | "offline" | "paused";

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Minimal guard over the redacted wire DTO; the server owns the projection. */
function parseControlEvent(raw: string): RiskControlEvent | null {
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

export function useLiveFeed(options: UseLiveFeedOptions = {}): UseLiveFeedResult {
  const { after, enabled = true } = options;
  const queryClient = useQueryClient();

  const [events, setEvents] = React.useState<RiskControlEvent[]>([]);
  const [bufferedCount, setBufferedCount] = React.useState(0);
  const [lastEventId, setLastEventId] = React.useState<number | null>(after ?? null);
  const [paused, setPaused] = React.useState(false);
  const [transport, setTransport] = React.useState<"sse" | "polling">("sse");
  const [connected, setConnected] = React.useState(false);
  const [resyncCount, setResyncCount] = React.useState(0);
  const [generation, setGeneration] = React.useState(0);

  const pausedRef = React.useRef(false);
  const cursorRef = React.useRef<number | null>(after ?? null);
  const lastSeqRef = React.useRef<number>(-1);
  const bufferRef = React.useRef<RiskControlEvent[]>([]);
  const failuresRef = React.useRef(0);

  const applyEvent = React.useCallback((event: RiskControlEvent) => {
    if (event.seq <= lastSeqRef.current) return;
    lastSeqRef.current = event.seq;
    cursorRef.current = event.seq;
    setLastEventId(event.seq);
    if (pausedRef.current) {
      bufferRef.current = [...bufferRef.current, event].slice(-RISK_FEED_MAX_EVENTS);
      setBufferedCount(bufferRef.current.length);
      return;
    }
    setEvents((current) => [...current, event].slice(-RISK_FEED_MAX_EVENTS));
  }, []);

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
        const event = parseControlEvent(data);
        if (!event) return;
        clearConnectTimer();
        failuresRef.current = 0;
        setConnected(true);
        setTransport("sse");
        applyEvent(event);
      });

      next.addEventListener("resync", () => {
        if (disposed) return;
        clearConnectTimer();
        cursorRef.current = null;
        lastSeqRef.current = -1;
        bufferRef.current = [];
        setBufferedCount(0);
        setEvents([]);
        setLastEventId(null);
        setResyncCount((count) => count + 1);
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
  }, [applyEvent, enabled, generation, queryClient]);

  const pause = React.useCallback(() => {
    pausedRef.current = true;
    setPaused(true);
  }, []);

  const resume = React.useCallback(() => {
    pausedRef.current = false;
    setPaused(false);
    const buffered = bufferRef.current;
    bufferRef.current = [];
    setBufferedCount(0);
    if (buffered.length > 0) {
      setEvents((current) => [...current, ...buffered].slice(-RISK_FEED_MAX_EVENTS));
    }
  }, []);

  const resync = React.useCallback(() => {
    cursorRef.current = null;
    lastSeqRef.current = -1;
    bufferRef.current = [];
    setBufferedCount(0);
    setEvents([]);
    setLastEventId(null);
    setResyncCount((count) => count + 1);
    void queryClient.invalidateQueries({ queryKey: eventsQueryKey() });
    setGeneration((value) => value + 1);
  }, [queryClient]);

  const polling = transport === "polling";
  const eventsQuery = useQuery({
    // lastEventId starts at `after`; a resync resets it to null (= latest).
    ...eventsQueryOptions({ after: lastEventId ?? undefined }),
    enabled: enabled && polling,
    refetchInterval: polling ? RISK_CONTROL_REFETCH_INTERVAL_MS : false,
  });

  React.useEffect(() => {
    const items = eventsQuery.data?.items;
    if (!items) return;
    for (const item of items) applyEvent(item);
  }, [eventsQuery.data, applyEvent]);

  const status: RiskLiveFeedStatus = !enabled
    ? "offline"
    : paused
      ? "paused"
      : polling
        ? eventsQuery.isError
          ? "offline"
          : "polling"
        : connected
          ? "live"
          : "connecting";

  return {
    status,
    events,
    bufferedCount,
    lastEventId,
    resyncCount,
    pause,
    resume,
    resync,
  };
}

export type LiveFeedViewProps = ReturnType<typeof useLiveFeed>;
