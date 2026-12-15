import "server-only";
import { hasSafetyPermission } from "@repo/services/safety";
import type { RiskControlEvent } from "@/features/risk-control/types";

/**
 * Mission Control live feed (plan §4.5 / §7.3).
 *
 * `GET /api/risk/stream?after=<seq>` streams the append-only
 * `risk_control_events` ledger as `text/event-stream`:
 *
 * - session + `agent:read` are required (same matrix as the `/risk` page);
 * - `id: <seq>` on every event, so `Last-Event-ID` resumes after a reconnect;
 * - a `: ping` heartbeat every 15 s;
 * - one short read per second through the public oRPC control procedure (the
 *   composed `createRiskControlServiceForRequest().listEvents` path), never a
 *   held transaction;
 * - `event: resync` and close when the cursor predates retention or reads keep
 *   failing, so the client refetches a snapshot instead of silently skipping.
 *
 * The router and its composition are imported inside the handler: this module
 * stays cheap to load, and the stream loop below is exercised in tests with a
 * fake source instead of a database.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const encoder = new TextEncoder();

const POLL_INTERVAL_MS = 1_000;
const HEARTBEAT_INTERVAL_MS = 15_000;
const EVENT_BATCH_LIMIT = 50;
const MAX_CONSECUTIVE_FAILURES = 3;
const MAX_TITLE_LENGTH = 200;
const MAX_SUMMARY_LENGTH = 400;

const STREAM_HEADERS = {
  "Cache-Control": "no-store, no-transform",
  "Content-Type": "text/event-stream; charset=utf-8",
  Connection: "keep-alive",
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
 * opened or held. The stream closes on abort, on a stale/failing source
 * (`event: resync` first) or when the consumer cancels it.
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
              resync();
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

// --- Request handler ------------------------------------------------------

function jsonError(code: "UNAUTHORIZED" | "FORBIDDEN", status: 401 | 403): Response {
  return Response.json(
    { code },
    { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } },
  );
}

export async function GET(request: Request): Promise<Response> {
  const [{ appRouter, createContext }, { createRouterClient }] = await Promise.all([
    import("@repo/api"),
    import("@orpc/server"),
  ]);

  const context = await createContext(request.headers);
  if (!context.user?.id || context.user.banned === true) return jsonError("UNAUTHORIZED", 401);
  if (!hasSafetyPermission(context.user.role, "agent:read")) return jsonError("FORBIDDEN", 403);

  const client = createRouterClient(appRouter, { context });
  const source: RiskEventSource = {
    listEvents: (input) => client.payments.risk.control.listEvents(input),
  };

  const url = new URL(request.url);
  const queryCursor = parseAfterCursor(url.searchParams.get("after"));
  const lastEventId = parseAfterCursor(request.headers.get("last-event-id"));
  const hasCursor = lastEventId !== null || queryCursor !== null;
  const initialCursor = lastEventId ?? queryCursor ?? 0;

  // Probe retention once per connection. A failed probe must not block the
  // feed: the stream retries and resyncs on its own if reads keep failing.
  if (hasCursor && initialCursor > 0) {
    try {
      const oldest = await source.listEvents({ after: 0, limit: 1 });
      if (shouldResyncCursor(initialCursor, oldest.items[0]?.seq ?? null)) {
        return new Response("event: resync\ndata: {}\n\n", { headers: STREAM_HEADERS });
      }
    } catch {
      // Fall through: the stream loop owns retry and resync.
    }
  }

  return new Response(createRiskEventStream({ source, initialCursor, signal: request.signal }), {
    headers: STREAM_HEADERS,
  });
}
