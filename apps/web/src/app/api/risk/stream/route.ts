import "server-only";
import { hasSafetyPermission } from "@repo/services/safety";
import {
  STREAM_HEADERS,
  STREAM_RETRY_MS,
  createRiskEventStream,
  parseAfterCursor,
  shouldResyncCursor,
  type RiskEventSource,
} from "./stream";

/**
 * Mission Control live feed (plan §4.5 / §7.3).
 *
 * `GET /api/risk/stream?after=<seq>` streams the append-only
 * `risk_control_events` ledger as `text/event-stream`. Session + `agent:read`
 * are required, `Last-Event-ID` resumes after a reconnect, and the SSE helpers
 * live in `stream.ts` because a Next route module may only export handlers and
 * route config.
 *
 * The handler reads the request signal and streams the response, so Next
 * renders it dynamically; `cacheComponents` rejects explicit runtime/dynamic
 * route segment configs.
 */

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
        return new Response(`retry: ${STREAM_RETRY_MS}\n\nevent: resync\ndata: {}\n\n`, {
          headers: STREAM_HEADERS,
        });
      }
    } catch {
      // Fall through: the stream loop owns retry and resync.
    }
  }

  return new Response(createRiskEventStream({ source, initialCursor, signal: request.signal }), {
    headers: STREAM_HEADERS,
  });
}
