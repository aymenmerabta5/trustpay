import { createHmac } from "node:crypto";
import { defineChannel, POST } from "eve/channels";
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
 */

const DISPATCHER_USERNAME = "trustpay-risk-dispatcher";
const LIFECYCLE_PATH = "/api/internal/risk/agent/lifecycle";
const CALLBACK_TIMEOUT_MS = 5_000;
const MAX_BODY_BYTES = 256 * 1024;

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
  // Short-lived dispatcher capability. The dispatcher adapter owns minting and
  // verification; this transport only bounds the value and never logs it.
  token: z.string().min(1).max(4_096).optional(),
});

const cancelSchema = z.object({
  address: addressSchema,
  runId: z.uuid(),
});

function configuredSecret(): string | null {
  const value = process.env.HARNESS_INTERNAL_AUTH_SECRET?.trim();
  if (!value || value.length < 32 || value.startsWith("REPLACE_WITH")) return null;
  return value;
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

async function readJsonBody(
  request: Request,
): Promise<{ ok: true; value: unknown } | { ok: false; response: Response }> {
  const declaredLength = Number.parseInt(request.headers.get("content-length") ?? "", 10);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return {
      ok: false,
      response: jsonError(413, "PAYLOAD_TOO_LARGE", "The request body is too large."),
    };
  }
  try {
    return { ok: true, value: await request.json() };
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

interface RiskLifecycleEvent {
  readonly eventType: "message.completed" | "session.failed";
  readonly sessionId: string;
  readonly address?: string;
  readonly runId?: string;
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
  const origin = (process.env.TRUSTPAY_APP_ORIGIN ?? "http://localhost:3000").replace(/\/+$/, "");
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
  // to the TrustPay run without re-reading the dispatch request.
  state: { runId: null as string | null },

  context(state) {
    return { state };
  },

  routes: [
    POST<{ runId: string | null }>("/risk/v1/dispatch", async (request, { from }) => {
      const authFailure = await authenticate(request);
      if (authFailure) return authFailure;

      const body = await readJsonBody(request);
      if (!body.ok) return body.response;
      const parsed = dispatchSchema.safeParse(body.value);
      if (!parsed.success) return invalidRequest(summarizeIssues(parsed.error));

      const { address, message, runId } = parsed.data;
      try {
        const session = await from(address).send(message, {
          auth: null,
          state: { runId },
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

    POST("/risk/v1/cancel", async (request, { from, resolveSession }) => {
      const authFailure = await authenticate(request);
      if (authFailure) return authFailure;

      const body = await readJsonBody(request);
      if (!body.ok) return body.response;
      const parsed = cancelSchema.safeParse(body.value);
      if (!parsed.success) return invalidRequest(summarizeIssues(parsed.error));

      const { address } = parsed.data;
      try {
        // Cancel only targets an existing owner. It must never create a
        // session, so an unowned address is reported instead of dispatched.
        const owner = await resolveSession(address);
        if (!owner) {
          return jsonError(
            404,
            "RISK_AGENT_RUN_NOT_FOUND",
            "No active risk agent session owns this address.",
          );
        }
        // Cancellation is idempotent: `no_active_turn` is a successful outcome.
        return Response.json(await from(address).cancel());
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
    "message.completed"(event, channel, ctx) {
      return postLifecycle({
        eventType: "message.completed",
        sessionId: ctx.session.id,
        address: channel.continuation?.token,
        runId: channel.state.runId ?? undefined,
        finishReason: event.finishReason,
      });
    },
    "session.failed"(event, channel) {
      // Runs outside session context: the event carries the session id.
      return postLifecycle({
        eventType: "session.failed",
        sessionId: event.sessionId,
        address: channel.continuation?.token,
        runId: channel.state.runId ?? undefined,
      });
    },
  },
});
