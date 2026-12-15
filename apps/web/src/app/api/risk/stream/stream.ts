import "server-only";
import type { RiskControlEvent } from "@/features/risk-control/types";

/**
 * SSE helpers and the poll-based event stream for the Mission Control live feed
 * (plan §4.5 / §7.3).
 *
 * `route.ts` keeps only the authenticated GET handler: a Next route module may
 * export handlers and route config, nothing else. Everything here is pure or
 * takes its dependencies as arguments, so the stream loop is exercised in tests
 * with a fake source instead of a database.
 */

const encoder = new TextEncoder();

const POLL_INTERVAL_MS = 1_000;
const HEARTBEAT_INTERVAL_MS = 15_000;
const EVENT_BATCH_LIMIT = 50;
const MAX_CONSECUTIVE_FAILURES = 3;
const MAX_TITLE_LENGTH = 200;
const MAX_SUMMARY_LENGTH = 400;
/** Reconnection delay advertised to `EventSource` after a broken stream. */
export const STREAM_RETRY_MS = 3_000;

export const STREAM_HEADERS = {
  "Cache-Control": "no-store, no-transform",
  "Content-Type": "text/event-stream; charset=utf-8",
  Vary: "Cookie",
  "X-Accel-Buffering": "no",
  "X-Content-Type-Options": "nosniff",
} as const;

// --- Pure helpers ---------------------------------------------------------

/** Strict non-negative integer cursor; anything else restarts from the latest page. */
export function parseAfterCursor(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = raw.trim();
  if (!/^\d{1,16}$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) ? value : null;
}

/**
 * A cursor is stale when the oldest retained event is already newer than it:
 * events between the two were pruned, so the client must resync rather than
 * believe the feed is contiguous. Cursor 0 means "from the beginning".
 */
export function shouldResyncCursor(cursor: number, oldestAvailableSeq: number | null): boolean {
  return cursor > 0 && oldestAvailableSeq !== null && oldestAvailableSeq > cursor;
}

function clip(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

/** Small, redacted wire shape: no payload blob and no raw actor identifier. */
export type RiskStreamEvent = Omit<RiskControlEvent, "actorId" | "payload">;

export function projectRiskEvent(event: RiskControlEvent): RiskStreamEvent {
  const { actorId: _actorId, payload: _payload, ...rest } = event;
  return {
    ...rest,
    title: clip(event.title, MAX_TITLE_LENGTH),
    summary: clip(event.summary, MAX_SUMMARY_LENGTH),
  };
}

/** One SSE frame: `id` is the seq the browser echoes in `Last-Event-ID`. */
export function formatRiskEventFrame(event: RiskControlEvent): Uint8Array {
  return encoder.encode(
    `id: ${event.seq}\nevent: risk\ndata: ${JSON.stringify(projectRiskEvent(event))}\n\n`,
  );
}

export function formatControlFrame(event: "resync"): Uint8Array {
  return encoder.encode(`event: ${event}\ndata: {}\n\n`);
}

/**
 * `retry:` field: how long `EventSource` waits before reconnecting. It is sent
 * only when the stream is about to fail, so a healthy connection is untouched.
 */
export function formatRetryFrame(retryMs: number = STREAM_RETRY_MS): Uint8Array {
  return encoder.encode(`retry: ${retryMs}\n\n`);
}

/** Named `error` frame carrying the retry hint the client can surface. */
export function formatErrorFrame(retryMs: number = STREAM_RETRY_MS): Uint8Array {
  return encoder.encode(`event: error\ndata: ${JSON.stringify({ retryMs })}\n\n`);
}

// --- Stream loop ----------------------------------------------------------

export interface RiskEventSource {
  listEvents(input: {
    after: number;
    limit: number;
  }): Promise<{ items: readonly RiskControlEvent[] }>;
}

export interface RiskEventStreamOptions {
  source: RiskEventSource;
  /** Exclusive sequence cursor; 0 starts from the oldest retained event. */
  initialCursor: number;
  /** Request signal: the stream closes when it aborts. */
  signal: AbortSignal;
  pollIntervalMs?: number;
  heartbeatIntervalMs?: number;
  maxConsecutiveFailures?: number;
  batchLimit?: number;
}

/**
 * Poll-based SSE body. Each iteration is one short read; no transaction is
 * opened or held. The stream closes on abort, on a stale cursor (`event:
 * resync`) or a failing source (`retry` + `event: error`, then resync) or when
 * the consumer cancels it.
 */
export function createRiskEventStream(options: RiskEventStreamOptions): ReadableStream<Uint8Array> {
  const { source, initialCursor, signal } = options;
  const pollIntervalMs = options.pollIntervalMs ?? POLL_INTERVAL_MS;
  const heartbeatIntervalMs = options.heartbeatIntervalMs ?? HEARTBEAT_INTERVAL_MS;
  const maxConsecutiveFailures = options.maxConsecutiveFailures ?? MAX_CONSECUTIVE_FAILURES;
  const batchLimit = options.batchLimit ?? EVENT_BATCH_LIMIT;

  let cursor = initialCursor;
  let stopped = signal.aborted;
  let heartbeatAt = Date.now() + heartbeatIntervalMs;

  return new ReadableStream<Uint8Array>({
    start(controller) {
      let finished = false;

      const finish = (): void => {
        if (finished) return;
        finished = true;
        stopped = true;
        try {
          controller.close();
        } catch {
          // The consumer already cancelled the stream.
        }
      };

      const send = (chunk: Uint8Array): void => {
        if (finished) return;
        try {
          controller.enqueue(chunk);
        } catch {
          finish();
        }
      };

      const resync = (): void => {
        send(formatControlFrame("resync"));
        finish();
      };

      // A repeatedly failing source is not cursor loss: advertise a retry
      // delay, surface an `error` frame, then still resync so the client drops
      // its stale snapshot instead of silently skipping events.
      const fail = (): void => {
        send(formatRetryFrame());
        send(formatErrorFrame());
        resync();
      };

      const onAbort = (): void => {
        stopped = true;
        finish();
      };
      signal.addEventListener("abort", onAbort, { once: true });

      const wait = (ms: number): Promise<void> =>
        new Promise((resolve) => {
          if (stopped) {
            resolve();
            return;
          }
          const done = (): void => {
            clearTimeout(timer);
            signal.removeEventListener("abort", done);
            resolve();
          };
          const timer = setTimeout(done, ms);
          signal.addEventListener("abort", done, { once: true });
        });

      const pump = async (): Promise<void> => {
        let failures = 0;
        while (!stopped) {
          try {
            const page = await source.listEvents({ after: cursor, limit: batchLimit });
            failures = 0;
            for (const event of page.items) {
              cursor = event.seq;
              send(formatRiskEventFrame(event));
            }
            // A full batch may hide newer events: drain before sleeping, but
            // still honor the heartbeat while a backlog is being drained.
            if (page.items.length >= batchLimit) {
              if (Date.now() >= heartbeatAt) {
                send(encoder.encode(": ping\n\n"));
                heartbeatAt = Date.now() + heartbeatIntervalMs;
              }
              continue;
            }
          } catch {
            failures += 1;
            if (failures >= maxConsecutiveFailures) {
              fail();
              return;
            }
          }
          if (Date.now() >= heartbeatAt) {
            send(encoder.encode(": ping\n\n"));
            heartbeatAt = Date.now() + heartbeatIntervalMs;
          }
          await wait(pollIntervalMs);
        }
        finish();
      };

      void pump();
    },
    cancel() {
      stopped = true;
    },
  });
}
