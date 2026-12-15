import { createHmac } from "node:crypto";

/**
 * Client for the TrustPay risk control plane's internal agent tool gateway
 * (`POST /api/internal/risk/agent/tool`, see
 * `docs/trustpay/RISK-TIERS-0-3-CONTROL-PLANE.md` §7.2).
 *
 * The gateway owns every policy decision: service auth, resolving the active
 * run, tier/tool allowlists, run scope, control state, budgets, input
 * validation, redaction, and idempotency keyed by `callId`. This helper only
 * signs and transports one request and normalizes the reply. It never decides
 * policy, and it must not be used to reach arbitrary HTTP endpoints: the
 * `tool` name has to be allowlisted server-side.
 *
 * Callers are Eve tools; `harnessSessionId` comes from `ctx.session.id` and
 * `callId` from `ctx.callId`. A duplicate `callId` is replayed by the gateway
 * and must never re-execute a side effect.
 */

export const RISK_TOOL_PATH = "/api/internal/risk/agent/tool";

/** Bounds one gateway round-trip; the gateway itself enforces tighter limits. */
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_ERROR_MESSAGE_LENGTH = 300;

export type RiskToolResult =
  | { ok: true; data: unknown }
  | { ok: false; error: string; code?: string; retryable: boolean };

export interface RiskToolCallInput {
  /** Gateway-allowlisted tool name, e.g. `risk_get_case`. */
  tool: string;
  /** Tool-specific payload; the gateway validates it with its own Zod schema. */
  input: unknown;
  /** Eve session id (`ctx.session.id`) that must resolve to one active run. */
  harnessSessionId: string;
  /** Step/tool idempotency key (`ctx.callId`). */
  callId: string;
}

interface ServerError {
  code?: string;
  message?: string;
}

function resolveOrigin(): string {
  return (process.env.TRUSTPAY_APP_ORIGIN ?? "http://localhost:3000").replace(/\/+$/, "");
}

function failure(error: string, retryable: boolean, code?: string): RiskToolResult {
  return code ? { ok: false, error, code, retryable } : { ok: false, error, retryable };
}

function readNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/** Collapse and bound server text so an error can never echo a whole body. */
function clampMessage(message: string): string {
  const collapsed = message.replace(/\s+/g, " ").trim();
  return collapsed.length > MAX_ERROR_MESSAGE_LENGTH
    ? `${collapsed.slice(0, MAX_ERROR_MESSAGE_LENGTH)}…`
    : collapsed;
}

/**
 * Extract only the small `{ code, message }` surface from an error payload.
 * Accepts the gateway envelope (`error: { code, message }`), flat
 * `{ code, message }`, and the channel style `{ code, error: "…" }`.
 */
function readServerError(payload: unknown): ServerError {
  if (!payload || typeof payload !== "object") return {};
  const record = payload as Record<string, unknown>;
  const nested = record.error;
  const nestedRecord =
    nested && typeof nested === "object" ? (nested as Record<string, unknown>) : undefined;
  const code = readNonEmptyString(nestedRecord?.code) ?? readNonEmptyString(record.code);
  const message =
    readNonEmptyString(nestedRecord?.message) ??
    readNonEmptyString(record.message) ??
    readNonEmptyString(nested);
  return { code, message };
}

function statusFailure(status: number, server: ServerError, tool: string): RiskToolResult {
  const detail = server.message ? `: ${clampMessage(server.message)}` : "";
  if (status === 401 || status === 403) {
    return failure(
      `risk tool ${tool} was rejected by the gateway (${status})${detail}`,
      false,
      server.code ?? (status === 401 ? "RISK_TOOL_UNAUTHORIZED" : "RISK_TOOL_FORBIDDEN"),
    );
  }
  if (status === 409) {
    return failure(
      `risk tool ${tool} conflicted with the current run state (409)${detail}`,
      false,
      server.code ?? "RISK_TOOL_CONFLICT",
    );
  }
  if (status === 429) {
    return failure(
      `risk tool ${tool} was rate limited or over budget (429)${detail}`,
      true,
      server.code ?? "RISK_TOOL_RATE_LIMITED",
    );
  }
  if (status >= 500) {
    return failure(
      `risk tool ${tool} failed in the gateway (${status})${detail}`,
      true,
      server.code ?? "RISK_TOOL_UPSTREAM_ERROR",
    );
  }
  return failure(
    `risk tool ${tool} was rejected (${status})${detail}`,
    false,
    server.code ?? `RISK_TOOL_HTTP_${status}`,
  );
}

interface ErrorDescription {
  name?: string;
  message: string;
}

/** `AbortSignal.timeout` throws a DOMException, which is not always an `Error`. */
function describeError(error: unknown): ErrorDescription {
  if (error instanceof Error) return { name: error.name, message: error.message };
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    const name = readNonEmptyString(record.name);
    const message = readNonEmptyString(record.message);
    return { name, message: message ?? name ?? "unknown error" };
  }
  return { message: String(error) };
}

function transportFailure(error: unknown, tool: string): RiskToolResult {
  const { name, message } = describeError(error);
  if (name === "TimeoutError" || name === "AbortError") {
    return failure(
      `risk tool ${tool} timed out after ${REQUEST_TIMEOUT_MS} ms`,
      true,
      "RISK_TOOL_TIMEOUT",
    );
  }
  return failure(
    `risk tool ${tool} could not reach the gateway: ${clampMessage(message)}`,
    true,
    "RISK_TOOL_NETWORK_ERROR",
  );
}

interface RiskToolEnvelope {
  ok: boolean;
  data?: unknown;
  error?: ServerError;
}

/** Minimal shape check: `{ ok: boolean; data?: unknown; error?: { code?, message? } }`. */
function readEnvelope(payload: unknown): RiskToolEnvelope | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const record = payload as Record<string, unknown>;
  if (typeof record.ok !== "boolean") return undefined;
  const envelope: RiskToolEnvelope = { ok: record.ok };
  if ("data" in record) envelope.data = record.data;
  const server = readServerError(record);
  if (server.code || server.message) envelope.error = server;
  return envelope;
}

/**
 * Sign and send one tool call to the risk gateway.
 *
 * Never throws: missing configuration, transport failures, timeouts, and
 * malformed replies all come back as `{ ok: false }` with `retryable` set for
 * the caller (a 429/5xx, network, or timeout failure may be retried; auth,
 * conflict, and validation failures may not).
 */
export async function callRiskTool(input: RiskToolCallInput): Promise<RiskToolResult> {
  const tool = input.tool.trim();
  if (!tool) {
    return failure("risk tool name is required", false, "RISK_TOOL_INVALID_INPUT");
  }

  const secret = process.env.HARNESS_INTERNAL_AUTH_SECRET?.trim();
  if (!secret || secret.startsWith("REPLACE_WITH")) {
    return failure(
      "HARNESS_INTERNAL_AUTH_SECRET is not configured",
      false,
      "RISK_TOOL_NOT_CONFIGURED",
    );
  }

  let body: string;
  try {
    body = JSON.stringify({
      tool,
      input: input.input,
      harnessSessionId: input.harnessSessionId,
      callId: input.callId,
    });
  } catch {
    return failure("risk tool input is not JSON-serializable", false, "RISK_TOOL_INVALID_INPUT");
  }

  const timestamp = String(Date.now());
  const signature = createHmac("sha256", secret)
    .update(`${timestamp}\nPOST\n${RISK_TOOL_PATH}\n${body}`)
    .digest("base64url");

  let response: Response;
  try {
    response = await fetch(resolveOrigin() + RISK_TOOL_PATH, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-trustpay-harness-timestamp": timestamp,
        "x-trustpay-harness-signature": signature,
      },
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    return transportFailure(error, tool);
  }

  const text = await response.text().catch(() => "");
  let payload: unknown;
  if (text.length > 0) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = undefined;
    }
  }

  if (!response.ok) {
    return statusFailure(response.status, readServerError(payload), tool);
  }

  const envelope = readEnvelope(payload);
  if (!envelope) {
    return failure(
      `risk tool ${tool} returned an invalid response`,
      false,
      "RISK_TOOL_INVALID_RESPONSE",
    );
  }
  if (!envelope.ok) {
    const { code, message } = envelope.error ?? {};
    return failure(
      `risk tool ${tool} failed${message ? `: ${clampMessage(message)}` : ""}`,
      false,
      code,
    );
  }
  return { ok: true, data: envelope.data };
}
