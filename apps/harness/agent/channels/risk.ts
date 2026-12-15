import { createHmac } from "node:crypto";
import { defineChannel, POST, type Session } from "eve/channels";
import { routeAuth, verifyHttpBasic, withAuthChallenges, type AuthFn } from "eve/channels/auth";
import { z } from "zod";

/**
 * TrustPay risk control plane channel.
 *
 * The risk dispatcher (a TrustPay service, never a browser) starts Tier 2/Tier 3
 * agent runs on stable continuation addresses and can cancel them. This channel
 * only transports work into Eve; it never executes a risk action.
 *
 * Routes are app URLs, not `/eve/v1/*` framework routes.
 *
 * Design notes:
 * - Dispatch runs in Eve's `task` mode. A task session has no HITL capability,
 *   so `ask_question` is never advertised and a pending-input park fails fast
 *   instead of waiting forever. This channel therefore intentionally has no
 *   `respond` route: `risk_request_human` is an ordinary tool call into the
 *   control plane, not an Eve human-in-the-loop park.
 * - Ownership. Eve 0.44.4 exposes channel adapter state to event handlers and
 *   `deliver` hooks, but not to routes: `resolveSession(address)` returns an
 *   ID-only session handle. To reject a second run on an address, every
 *   dispatch message is tagged with its run id and the owning session's
 *   durable event stream is read back to recover that tag. An address whose
 *   tag cannot be read is treated as owned by an unknown run and fails closed
 *   with 409; it is never treated as free. Eve 0.44.4 has no atomic claim
 *   primitive, so a concurrent duplicate dispatch can still lose the race
 *   between resolveSession and send; the runtime then delivers it to the
 *   existing owner.
 * - The former optional `token` field was removed rather than kept as an
 *   accepted-and-ignored value. The authenticated service principal (HTTP
 *   Basic over the shared harness secret) plus address/run ownership is the
 *   real dispatch capability, and a second bearer token minted from the same
 *   secret added no independent authority.
 * - Lifecycle callbacks are a safety net. `message.completed` fires for every
 *   assistant step, including preamble text before a tool call, so only final
 *   messages (finish reason other than `tool-calls`) are reported. One
 *   reconciliation per turn is claimed by turn id.
 */

const DISPATCHER_USERNAME = "trustpay-risk-dispatcher";
const LIFECYCLE_PATH = "/api/internal/risk/agent/lifecycle";
const CALLBACK_TIMEOUT_MS = 5_000;
const MAX_BODY_BYTES = 256 * 1024;
const OWNER_PROBE_TIMEOUT_MS = 5_000;
const OWNER_PROBE_MAX_EVENTS = 128;

/**
 * `risk-case:<caseKey>:<version>` or `risk-sweep:<scopeHash>:<window>`.
 * The character class excludes whitespace, control characters, and path
 * separators; `..` is rejected separately so an address can never be read as
 * traversal.
 */
const ADDRESS_PATTERN = /^risk-(case|sweep):[A-Za-z0-9._:-]{1,200}$/;

function isRiskAddress(value: string): boolean {
  return ADDRESS_PATTERN.test(value) && !value.includes("..");
}

const addressSchema = z
  .string()
  .refine(
    isRiskAddress,
    "address must match risk-case:<id> or risk-sweep:<id> and must not contain traversal",
  );

const dispatchSchema = z.object({
  address: addressSchema,
  runId: z.uuid(),
  message: z.string().min(1).max(20_000),
});

const cancelSchema = z.object({
  address: addressSchema,
  runId: z.uuid(),
});

/** First line of every dispatch message; read back to prove address ownership. */
const RUN_MARKER_PATTERN = /^\s*\[trustpay-risk-session run=([0-9a-fA-F-]{36})\]/;

interface RiskChannelState {
  runId: string | null;
  lastTurnId: string | null;
  settledTurnId: string | null;
}

function configuredSecret(): string | null {
  const value = process.env.HARNESS_INTERNAL_AUTH_SECRET?.trim();
  if (!value || value.length < 32 || value.startsWith("REPLACE_WITH")) return null;
  return value;
}

/**
 * TRUSTPAY_APP_ORIGIN must be a bare http(s) origin: https everywhere, http
 * only for loopback, and never credentials, a query, or a fragment. There is no
 * localhost default in production; an unset value is only tolerated outside
 * production.
 */
function resolveAppOrigin(): string | null {
  const configured = process.env.TRUSTPAY_APP_ORIGIN?.trim();
  if (!configured) {
    return process.env.NODE_ENV === "production" ? null : "http://localhost:3000";
  }
  try {
    const value = new URL(configured);
    const loopback =
      value.hostname === "localhost" ||
      value.hostname === "127.0.0.1" ||
      value.hostname === "[::1]";
    if (
      value.username ||
      value.password ||
      value.search ||
      value.hash ||
      (value.protocol !== "https:" && !(value.protocol === "http:" && loopback))
    ) {
      return null;
    }
    return value.origin;
  } catch {
    return null;
  }
}

const dispatcherAuth: AuthFn<Request> = withAuthChallenges(
  (request) => {
    const password = configuredSecret();
    if (!password) return null;
    const result = verifyHttpBasic(request.headers.get("authorization"), {
      username: DISPATCHER_USERNAME,
      password,
    });
    if (!result.ok) return null;
    return { ...result.sessionAuth, principalType: "service" };
  },
  [{ scheme: "Basic", parameters: { realm: "trustpay-risk", charset: "UTF-8" } }],
);

async function authenticate(request: Request): Promise<Response | null> {
  const result = await routeAuth(request, dispatcherAuth);
  return result instanceof Response ? result : null;
}

function jsonError(status: number, code: string, error: string): Response {
  return Response.json({ ok: false, code, error }, { status });
}

function invalidRequest(detail: string): Response {
  return jsonError(400, "INVALID_REQUEST", detail);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Read the JSON body with a running byte cap. Content-Length is only a fast
 * path: a chunked or lying request is still bounded while it streams.
 */
async function readJsonBody(
  request: Request,
): Promise<{ ok: true; value: unknown } | { ok: false; response: Response }> {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    const parsedLength = Number(declaredLength);
    if (!Number.isSafeInteger(parsedLength) || parsedLength < 0) {
      return { ok: false, response: invalidRequest("The Content-Length header is invalid.") };
    }
    if (parsedLength > MAX_BODY_BYTES) {
      return {
        ok: false,
        response: jsonError(413, "PAYLOAD_TOO_LARGE", "The request body is too large."),
      };
    }
  }

  const contentType = request.headers.get("content-type");
  if (
    request.body !== null &&
    contentType?.split(";", 1)[0]?.trim().toLowerCase() !== "application/json"
  ) {
    return {
      ok: false,
      response: jsonError(415, "UNSUPPORTED_MEDIA_TYPE", "Expected application/json."),
    };
  }
  if (request.body === null) return { ok: true, value: {} };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        return {
          ok: false,
          response: jsonError(413, "PAYLOAD_TOO_LARGE", "The request body is too large."),
        };
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let source: string;
  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { ok: false, response: invalidRequest("The request body must be UTF-8 JSON.") };
  }
  try {
    return { ok: true, value: JSON.parse(source) as unknown };
  } catch {
    return {
      ok: false,
      response: jsonError(400, "INVALID_JSON", "The request body must be valid JSON."),
    };
  }
}

function summarizeIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`)
    .join("; ");
}

function tagDispatchMessage(runId: string, message: string): string {
  return `[trustpay-risk-session run=${runId.toLowerCase()}]\n${message}`;
}

function readRunMarker(message: string): string | null {
  const match = RUN_MARKER_PATTERN.exec(message);
  return match?.[1]?.toLowerCase() ?? null;
}

function withTimeout<T>(task: Promise<T>, timeoutMs: number): Promise<T | "timeout"> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve("timeout"), timeoutMs);
    task.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Recover the run id that created `session` from the first received message on
 * its durable stream. Returns null when the marker is absent or the stream
 * cannot be read in time; callers treat null as "unknown owner" and fail closed.
 */
async function probeOwnerRunId(session: Session): Promise<string | null> {
  try {
    const stream = await session.getEventStream({ startIndex: 0 });
    const reader = stream.getReader();
    try {
      const deadline = Date.now() + OWNER_PROBE_TIMEOUT_MS;
      for (let index = 0; index < OWNER_PROBE_MAX_EVENTS; index += 1) {
        const remaining = deadline - Date.now();
        if (remaining <= 0) return null;
        const next = await withTimeout(reader.read(), remaining);
        if (next === "timeout" || next.done) return null;
        if (next.value.type !== "message.received") continue;
        return readRunMarker(next.value.data.message);
      }
      return null;
    } finally {
      await reader.cancel().catch(() => undefined);
    }
  } catch {
    return null;
  }
}

/** True the first time a turn reaches a terminal signal; false for replays. */
function claimTurn(state: RiskChannelState, turnId: string | undefined): boolean {
  if (turnId === undefined) return true;
  if (state.settledTurnId === turnId) return false;
  state.settledTurnId = turnId;
  return true;
}

type RiskLifecycleEventType =
  | "message.completed"
  | "session.waiting"
  | "session.failed"
  | "session.completed";

interface RiskLifecycleEvent {
  readonly eventType: RiskLifecycleEventType;
  readonly sessionId: string;
  readonly address?: string;
  readonly runId?: string;
  /** Extra correlation field; the control plane ignores fields it does not know. */
  readonly turnId?: string;
  readonly finishReason?: string;
}

/**
 * Best-effort lifecycle callback to the TrustPay control plane. A callback
 * failure is logged and swallowed: it must never fail the agent session, and
 * the explicit `risk_complete_run` tool remains the source of truth.
 */
async function postLifecycle(event: RiskLifecycleEvent): Promise<void> {
  const secret = configuredSecret();
  if (!secret) return;
  const origin = resolveAppOrigin();
  if (!origin) {
    console.error(
      "[risk-channel] TRUSTPAY_APP_ORIGIN is missing or invalid; lifecycle callback skipped",
    );
    return;
  }
  const body = JSON.stringify(event);
  const timestamp = String(Date.now());
  const signature = createHmac("sha256", secret)
    .update(`${timestamp}\nPOST\n${LIFECYCLE_PATH}\n${body}`)
    .digest("base64url");
  try {
    const response = await fetch(origin + LIFECYCLE_PATH, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-trustpay-harness-timestamp": timestamp,
        "x-trustpay-harness-signature": signature,
      },
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(CALLBACK_TIMEOUT_MS),
    });
    if (!response.ok) {
      console.error(`[risk-channel] lifecycle callback rejected with status ${response.status}`);
    }
  } catch (error) {
    console.error(
      `[risk-channel] lifecycle callback failed: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

export default defineChannel({
  // The run id travels with the session so lifecycle events can correlate back
  // to the TrustPay run without re-reading the dispatch request. The turn
  // fields dedupe lifecycle callbacks across durable step replays.
  state: { runId: null, lastTurnId: null, settledTurnId: null },

  metadata() {
    // Dynamic resolvers narrow per-session capabilities with this projection.
    return { surface: "risk" };
  },

  context(state) {
    return { state };
  },

  routes: [
    POST<RiskChannelState>("/risk/v1/dispatch", async (request, { from, resolveSession }) => {
      const authFailure = await authenticate(request);
      if (authFailure) return authFailure;

      const body = await readJsonBody(request);
      if (!body.ok) return body.response;
      if (isRecord(body.value) && "token" in body.value) {
        return invalidRequest("token is not accepted; dispatcher route auth is the capability.");
      }
      const parsed = dispatchSchema.safeParse(body.value);
      if (!parsed.success) return invalidRequest(summarizeIssues(parsed.error));

      const { address, message, runId } = parsed.data;
      const expectedRunId = runId.toLowerCase();
      try {
        const owner = await resolveSession(address);
        if (owner) {
          const ownerRunId = await probeOwnerRunId(owner);
          if (ownerRunId !== expectedRunId) {
            return jsonError(
              409,
              "RISK_AGENT_ADDRESS_OWNED",
              "Another risk agent run owns this address.",
            );
          }
          // Same run: the original dispatch is already durable, so acknowledge
          // it without steering a second message into the session.
          return Response.json({ sessionId: owner.id });
        }
        const session = await from(address).send(tagDispatchMessage(runId, message), {
          auth: null,
          // Task mode removes HITL: no ask_question, no approval park, no
          // respond route needed.
          mode: "task",
          state: { runId: expectedRunId, lastTurnId: null, settledTurnId: null },
        });
        return Response.json({ sessionId: session.id });
      } catch (error) {
        console.error(
          `[risk-channel] dispatch failed: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
        return jsonError(
          502,
          "RISK_AGENT_DISPATCH_FAILED",
          "The risk agent could not accept the dispatch.",
        );
      }
    }),

    POST<RiskChannelState>("/risk/v1/cancel", async (request, { resolveSession }) => {
      const authFailure = await authenticate(request);
      if (authFailure) return authFailure;

      const body = await readJsonBody(request);
      if (!body.ok) return body.response;
      const parsed = cancelSchema.safeParse(body.value);
      if (!parsed.success) return invalidRequest(summarizeIssues(parsed.error));

      const { address, runId } = parsed.data;
      const expectedRunId = runId.toLowerCase();
      try {
        // Snapshot the owner once and cancel through that fixed handle. A second
        // from(address) lookup could cancel a replacement owner (TOCTOU).
        const owner = await resolveSession(address);
        if (!owner) {
          // Idempotent: cancelling an unowned address is a successful no-op.
          return Response.json({ status: "no_active_session" });
        }
        const ownerRunId = await probeOwnerRunId(owner);
        if (ownerRunId !== expectedRunId) {
          return jsonError(
            409,
            "RISK_AGENT_RUN_MISMATCH",
            "The address is not owned by the requested run.",
          );
        }
        return Response.json(await owner.cancel());
      } catch (error) {
        console.error(
          `[risk-channel] cancel failed: ${error instanceof Error ? error.message : String(error)}`,
        );
        return jsonError(
          500,
          "RISK_AGENT_CANCEL_FAILED",
          "The risk agent session could not be cancelled.",
        );
      }
    }),
  ],

  events: {
    "turn.started"(event, channel) {
      channel.state.lastTurnId = event.turnId;
    },

    async "message.completed"(event, channel, ctx) {
      // Eve emits message.completed for every assistant step. A step that ends
      // in a tool call is preamble narration, not the end of the turn.
      if (event.finishReason === "tool-calls") return;
      if (!claimTurn(channel.state, event.turnId)) return;
      await postLifecycle({
        eventType: "message.completed",
        sessionId: ctx.session.id,
        address: channel.continuation?.token,
        runId: channel.state.runId ?? undefined,
        turnId: event.turnId,
        finishReason: event.finishReason,
      });
    },

    async "session.waiting"(_event, channel, ctx) {
      // Turn boundary fallback: no final assistant message was reported.
      const turnId = channel.state.lastTurnId ?? undefined;
      if (!claimTurn(channel.state, turnId)) return;
      await postLifecycle({
        eventType: "session.waiting",
        sessionId: ctx.session.id,
        address: channel.continuation?.token,
        runId: channel.state.runId ?? undefined,
        turnId,
      });
    },

    async "turn.failed"(event, channel, ctx) {
      // A failed turn is terminal for this one-shot dispatch, so report it as a
      // session failure the control plane can reconcile. A later session.failed
      // is idempotent on the control-plane side.
      if (!claimTurn(channel.state, event.turnId)) return;
      await postLifecycle({
        eventType: "session.failed",
        sessionId: ctx.session.id,
        address: channel.continuation?.token,
        runId: channel.state.runId ?? undefined,
        turnId: event.turnId,
        finishReason: `turn.failed:${event.code}`,
      });
    },

    async "session.completed"(_event, channel, ctx) {
      await postLifecycle({
        eventType: "session.completed",
        sessionId: ctx.session.id,
        address: channel.continuation?.token,
        runId: channel.state.runId ?? undefined,
        turnId: channel.state.lastTurnId ?? undefined,
      });
    },

    async "session.failed"(event, channel) {
      // Runs outside session context: the event carries the session id.
      await postLifecycle({
        eventType: "session.failed",
        sessionId: event.sessionId,
        address: channel.continuation?.token,
        runId: channel.state.runId ?? undefined,
        turnId: channel.state.lastTurnId ?? undefined,
      });
    },
  },
});
