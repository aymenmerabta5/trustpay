import "server-only";
import { Buffer } from "node:buffer";
import { createHmac, timingSafeEqual } from "node:crypto";
import { RiskError, canonicalJson, sha256Hex } from "@repo/services/risk";
import {
  RISK_ACTION_DEFINITIONS,
  RiskAgentError,
  budgetExceeded,
  canAgentProposeAction,
  type RiskActionType,
  type RiskAgentRunRecord,
  type RiskAgentStepRecord,
  type RiskControlService,
  type RiskControlStore,
} from "@repo/services/risk/agents";
import {
  RiskToolError,
  assertActionTargetInScope,
  createRiskActionTargetResolver,
  createRiskToolActions,
  type RiskActionTargetResolver,
} from "./actions";
import type { RiskToolActions } from "./actions";
import {
  isRiskAgentToolName,
  riskAgentLifecycleRequestSchema,
  riskAgentToolInputSchemas,
  riskAgentToolRequestSchema,
  type RiskAgentToolInput,
  type RiskAgentToolName,
} from "./schemas";

// Internal agent tool gateway (docs/trustpay/RISK-TIERS-0-3-CONTROL-PLANE.md
// §7.2, §8.3 and §11).
//
// The harness signs every call with HARNESS_INTERNAL_AUTH_SECRET; the gateway
// resolves the active run from the Harness session id, enforces the tool
// allowlist, tier, control state and budget, dispatches to a redacted read or a
// proposal through the risk control service, and records one idempotent step
// per callId. It never trusts the model with a run id or a secret, and it never
// returns SQL, stacks, secrets or raw identifiers.

export const RISK_AGENT_TOOL_PATH = "/api/internal/risk/agent/tool";
export const RISK_AGENT_LIFECYCLE_PATH = "/api/internal/risk/agent/lifecycle";

const MAX_BODY_BYTES = 64 * 1024;
const TIMESTAMP_WINDOW_MS = 5 * 60 * 1000;
const MAX_SIGNATURE_LENGTH = 128;
const MAX_STEP_BYTES = 8 * 1024;

const TOOL_CALLABLE_STATUSES = ["running", "waiting_approval"] as const;

/** Explicit marker returned instead of a silently oversized payload. */
export interface RiskToolTruncationMarker {
  truncated: true;
  originalBytes: number;
  preview: string;
}

type RiskToolEnvelope =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; error: { code: string; message: string } };

// --- HTTP helpers ---------------------------------------------------------

function jsonResponse(status: number, value: unknown): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });
}

function errorResponse(status: number, code: string, message: string): Response {
  return jsonResponse(status, { ok: false, error: { code, message } } satisfies RiskToolEnvelope);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

// --- Service authentication ----------------------------------------------

type AuthenticationResult = { ok: true; body: string } | { ok: false; response: Response };

function configuredSecret(): string | null {
  const secret = process.env.HARNESS_INTERNAL_AUTH_SECRET?.trim();
  if (!secret || secret.startsWith("REPLACE_WITH")) return null;
  return secret;
}

function signatureMatches(expected: string, received: string): boolean {
  const left = Buffer.from(expected, "ascii");
  const right = Buffer.from(received, "ascii");
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Read at most `MAX_BODY_BYTES`; `null` means the declared/actual body is too large. */
async function readBoundedBody(request: Request): Promise<Uint8Array | null> {
  const declared = request.headers.get("content-length");
  if (declared !== null) {
    const length = Number(declared);
    if (!Number.isSafeInteger(length) || length < 0 || length > MAX_BODY_BYTES) return null;
  }
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/**
 * HMAC-SHA256 (base64url) over `${timestamp}\nPOST\n${path}\n${body}` with the
 * shared harness secret, fresh within five minutes. The body is read once and
 * returned to the caller; no user principal exists on this internal boundary.
 */
async function authenticate(request: Request, path: string): Promise<AuthenticationResult> {
  if (request.method !== "POST") {
    return {
      ok: false,
      response: errorResponse(405, "RISK_GATEWAY_METHOD_NOT_ALLOWED", "Method not allowed"),
    };
  }
  const secret = configuredSecret();
  if (!secret) {
    return {
      ok: false,
      response: errorResponse(
        503,
        "RISK_GATEWAY_NOT_CONFIGURED",
        "The risk agent gateway is not configured",
      ),
    };
  }
  const timestamp = request.headers.get("x-trustpay-harness-timestamp") ?? "";
  const signature = request.headers.get("x-trustpay-harness-signature") ?? "";
  if (
    !/^\d{13}$/.test(timestamp) ||
    signature.length === 0 ||
    signature.length > MAX_SIGNATURE_LENGTH
  ) {
    return {
      ok: false,
      response: errorResponse(401, "RISK_GATEWAY_UNAUTHORIZED", "Invalid request signature"),
    };
  }
  if (Math.abs(Date.now() - Number(timestamp)) > TIMESTAMP_WINDOW_MS) {
    return {
      ok: false,
      response: errorResponse(401, "RISK_GATEWAY_UNAUTHORIZED", "Stale request timestamp"),
    };
  }
  const bytes = await readBoundedBody(request);
  if (!bytes) {
    return {
      ok: false,
      response: errorResponse(
        413,
        "RISK_GATEWAY_PAYLOAD_TOO_LARGE",
        "The request body is too large",
      ),
    };
  }
  let body: string;
  try {
    body = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return {
      ok: false,
      response: errorResponse(400, "RISK_GATEWAY_INVALID_REQUEST", "The request body is invalid"),
    };
  }
  const expected = createHmac("sha256", secret)
    .update(`${timestamp}\nPOST\n${path}\n${body}`)
    .digest("base64url");
  if (!signatureMatches(expected, signature)) {
    return {
      ok: false,
      response: errorResponse(401, "RISK_GATEWAY_UNAUTHORIZED", "Invalid request signature"),
    };
  }
  return { ok: true, body };
}

// --- Error mapping --------------------------------------------------------

const SAFE_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  RISK_AGENT_DISABLED: "Risk agents or actions are disabled",
  RISK_AGENT_FORBIDDEN: "The risk agent operation is not permitted",
  RISK_AGENT_BUDGET_EXCEEDED: "The risk agent run exceeded its budget",
  RISK_AGENT_RUN_NOT_FOUND: "The risk agent run was not found",
  RISK_AGENT_RUN_CANCELLED: "The risk agent run is cancelled",
  RISK_ACTION_NOT_ALLOWED: "The risk agent action is not allowed",
  RISK_ACTION_STALE: "The risk agent run or action changed; reload and retry",
  RISK_ACTION_ALREADY_EXECUTED: "The risk action was already executed",
  RISK_ACTION_NOT_REVERSIBLE: "The risk action is not reversible",
  RISK_APPROVAL_REQUIRED: "A human approval is required",
  RISK_APPROVAL_FOUR_EYES: "A second human approval is required",
  RISK_APPROVAL_EXPIRED: "The approval window expired",
};

const ERROR_STATUS: Readonly<Record<string, number>> = {
  RISK_AGENT_DISABLED: 403,
  RISK_AGENT_FORBIDDEN: 403,
  RISK_AGENT_BUDGET_EXCEEDED: 429,
  RISK_AGENT_RUN_NOT_FOUND: 404,
  RISK_AGENT_RUN_CANCELLED: 409,
  RISK_ACTION_NOT_ALLOWED: 403,
  RISK_ACTION_STALE: 409,
  RISK_ACTION_ALREADY_EXECUTED: 409,
  RISK_ACTION_NOT_REVERSIBLE: 422,
  RISK_APPROVAL_REQUIRED: 403,
  RISK_APPROVAL_FOUR_EYES: 403,
  RISK_APPROVAL_EXPIRED: 409,
};

// A domain `RiskError` (e.g. RISK_QUEUE_NOT_FOUND) is an expected outcome, not
// an internal failure: map it to a safe status and a fixed message, never to
// the error's own text (it may name a row or an identifier).
const RISK_ERROR_STATUS: Readonly<Record<string, number>> = {
  RISK_UNAUTHENTICATED: 401,
  RISK_FORBIDDEN: 403,
  RISK_INVALID_INPUT: 400,
  RISK_RULE_NOT_FOUND: 404,
  RISK_EVENT_NOT_FOUND: 404,
  RISK_CHALLENGE_NOT_FOUND: 404,
  RISK_CHALLENGE_EXPIRED: 409,
  RISK_CHALLENGE_CONSUMED: 409,
  RISK_CHALLENGE_LOCKED: 429,
  RISK_OTP_INVALID: 400,
  RISK_BLOCKED: 403,
  RISK_CONFLICT: 409,
  RISK_ACCOUNT_NOT_FOUND: 404,
  RISK_QUEUE_NOT_FOUND: 404,
  RISK_QUEUE_CONFLICT: 409,
  RISK_PERSISTENCE_FAILED: 500,
};

const RISK_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  RISK_UNAUTHENTICATED: "Authentication is required",
  RISK_FORBIDDEN: "The risk operation is not permitted",
  RISK_INVALID_INPUT: "The risk input is invalid",
  RISK_RULE_NOT_FOUND: "The risk rule was not found",
  RISK_EVENT_NOT_FOUND: "The risk event was not found",
  RISK_CHALLENGE_NOT_FOUND: "The challenge was not found",
  RISK_CHALLENGE_EXPIRED: "The challenge expired",
  RISK_CHALLENGE_CONSUMED: "The challenge was already used",
  RISK_CHALLENGE_LOCKED: "The challenge is temporarily locked",
  RISK_OTP_INVALID: "The verification code is invalid",
  RISK_BLOCKED: "The risk operation is blocked",
  RISK_CONFLICT: "The risk operation conflicted; reload and retry",
  RISK_ACCOUNT_NOT_FOUND: "The account was not found",
  RISK_QUEUE_NOT_FOUND: "The queue item was not found",
  RISK_QUEUE_CONFLICT: "The queue item changed; reload and retry",
  RISK_PERSISTENCE_FAILED: "The risk operation could not be persisted",
};

function mapToolError(error: unknown): { code: string; message: string; status: number } {
  if (error instanceof RiskToolError) {
    return { code: error.code, message: error.message, status: error.status };
  }
  if (error instanceof RiskAgentError) {
    return {
      code: error.code,
      message: SAFE_ERROR_MESSAGES[error.code] ?? "The risk agent rejected the tool call",
      status: ERROR_STATUS[error.code] ?? 400,
    };
  }
  if (error instanceof RiskError) {
    return {
      code: error.code,
      message: RISK_ERROR_MESSAGES[error.code] ?? "The risk operation was rejected",
      status: RISK_ERROR_STATUS[error.code] ?? 400,
    };
  }
  if (error instanceof RangeError) {
    // Validation messages describe fields ("must be a non-negative integer"),
    // never values or rows.
    return {
      code: "RISK_INVALID_INPUT",
      message: error.message.slice(0, 300),
      status: 400,
    };
  }
  console.error(
    "[risk-agent-tool] unexpected failure",
    error instanceof Error ? error.name : "unknown",
  );
  return { code: "RISK_INTERNAL_ERROR", message: "The risk agent tool failed", status: 500 };
}

// --- Step redaction -------------------------------------------------------

function maskReference(value: string): string {
  if (value.length <= 8) return "••••";
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

function textValue(value: unknown, max = 64): string | null {
  return typeof value === "string" ? value.slice(0, max) : null;
}

function maskedValue(value: unknown): string | null {
  return typeof value === "string" ? maskReference(value) : null;
}

/**
 * Redacted projection persisted with the step: identifiers are masked, free
 * text is replaced by a length, and payload/outcome values are only counted.
 * The full evidence stays in the run's structured outcome, never in steps.
 */
function redactedToolInput(tool: string, input: unknown): Record<string, unknown> {
  const record = isRecord(input) ? input : {};
  switch (tool) {
    case "risk_get_case":
      return { queueId: maskedValue(record.queueId), caseKey: maskedValue(record.caseKey) };
    case "risk_get_entity_links":
      return {
        entityType: textValue(record.entityType),
        // An entity hash is already one-way and is the lookup key.
        entityHash: textValue(record.entityHash, 64),
        windowDays: typeof record.windowDays === "number" ? record.windowDays : null,
      };
    case "risk_get_policy":
      return {
        amountMinor: typeof record.amountMinor === "number" ? record.amountMinor : null,
        currency: textValue(record.currency, 8),
      };
    case "risk_propose_action": {
      const payload = isRecord(record.payload) ? record.payload : {};
      return {
        actionType: textValue(record.actionType),
        targetType: textValue(record.targetType),
        targetId: maskedValue(record.targetId),
        payloadKeys: Object.keys(payload)
          .slice(0, 20)
          .map((key) => key.slice(0, 64)),
        rationaleLength: typeof record.rationale === "string" ? record.rationale.length : 0,
      };
    }
    case "risk_request_human":
      return {
        reasonLength: typeof record.reason === "string" ? record.reason.length : 0,
        questionCount: Array.isArray(record.questions) ? record.questions.length : 0,
      };
    case "risk_complete_run": {
      const outcome = isRecord(record.outcome) ? record.outcome : {};
      return {
        outcomeSchemaVersion:
          typeof record.outcomeSchemaVersion === "number" ? record.outcomeSchemaVersion : null,
        summaryLength: typeof record.summary === "string" ? record.summary.length : 0,
        outcomeKeys: Object.keys(outcome)
          .slice(0, 20)
          .map((key) => key.slice(0, 64)),
      };
    }
    default:
      return { tool: tool.slice(0, 64) };
  }
}

/** Stable hash of the raw tool input; binds a callId replay to its arguments. */
function toolInputHash(input: unknown): string {
  return sha256Hex(canonicalJson(input ?? {}));
}

/** Hard 8 KB cap; the envelope is already redacted, so a preview is still safe. */
function capForStep(value: Record<string, unknown>): Record<string, unknown> {
  const text = JSON.stringify(value) ?? "{}";
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes <= MAX_STEP_BYTES) return value;
  return { ...truncationMarker(text, bytes) };
}

function truncateUtf8(text: string, maxBytes: number): string {
  const bytes = Buffer.from(text, "utf8");
  if (bytes.byteLength <= maxBytes) return text;
  return new TextDecoder("utf-8").decode(bytes.subarray(0, maxBytes));
}

function truncationMarker(text: string, bytes: number): RiskToolTruncationMarker {
  return {
    truncated: true,
    originalBytes: bytes,
    preview: truncateUtf8(text, MAX_STEP_BYTES - 256),
  };
}

/**
 * The model sees the same 8 KB ceiling as the persisted step: an oversized
 * success becomes an explicit typed marker instead of an unbounded reply.
 */
function capEnvelope(envelope: RiskToolEnvelope): RiskToolEnvelope {
  const text = JSON.stringify(envelope) ?? "{}";
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes <= MAX_STEP_BYTES) return envelope;
  if (envelope.ok) {
    return { ok: true, data: { ...truncationMarker(text, bytes) } };
  }
  return {
    ok: false,
    error: {
      code: envelope.error.code.slice(0, 64),
      message: "The risk agent tool response was truncated",
    },
  };
}

function replayStep(step: RiskAgentStepRecord): RiskToolEnvelope {
  const output = step.output;
  if (isRecord(output) && typeof output.ok === "boolean") {
    return capEnvelope(output as RiskToolEnvelope);
  }
  return capEnvelope({ ok: true, data: output ?? {} });
}

// --- Policy helpers -------------------------------------------------------

function effectiveUsage(run: RiskAgentRunRecord) {
  const startedAt = run.startedAt?.getTime();
  const wallClockMs = startedAt
    ? Math.max(run.usage.elapsedMs, Date.now() - startedAt)
    : run.usage.elapsedMs;
  return { ...run.usage, elapsedMs: wallClockMs };
}

/**
 * Tier tool allowlist. Both tiers get the six tools; Tier 3 is restricted to
 * case-level action targets by `assertActionTargetInScope`.
 */
const TIER_TOOL_ALLOWLIST: Readonly<Record<RiskAgentRunRecord["tier"], readonly string[]>> = {
  tier2: [
    "risk_get_case",
    "risk_get_entity_links",
    "risk_get_policy",
    "risk_propose_action",
    "risk_request_human",
    "risk_complete_run",
  ],
  tier3: [
    "risk_get_case",
    "risk_get_entity_links",
    "risk_get_policy",
    "risk_propose_action",
    "risk_request_human",
    "risk_complete_run",
  ],
};

function tierAllowsTool(tier: RiskAgentRunRecord["tier"], tool: string): boolean {
  return TIER_TOOL_ALLOWLIST[tier].includes(tool);
}

// --- Runtime --------------------------------------------------------------

/**
 * Narrow ports the gateway actually uses. The real service and store satisfy
 * them; a test double can implement exactly this surface.
 */
export type RiskAgentGatewayService = Pick<
  RiskControlService,
  "recordStep" | "proposeAction" | "completeRun" | "failRun"
>;
export type RiskAgentGatewayStore = Pick<
  RiskControlStore,
  "findActiveRunBySessionId" | "listSteps" | "getState"
>;

export interface RiskAgentGatewayRuntime {
  service: RiskAgentGatewayService;
  store: RiskAgentGatewayStore;
  /** Resolves an action target to its owning case/queue; absent = deny. */
  resolveTargetScope?: RiskActionTargetResolver;
}

export interface RiskAgentToolGatewayDependencies {
  loadRuntime: () => Promise<RiskAgentGatewayRuntime>;
}

export interface RiskAgentToolGateway {
  handleToolRequest(request: Request): Promise<Response>;
  handleLifecycleRequest(request: Request): Promise<Response>;
}

async function loadDefaultRuntime(): Promise<RiskAgentGatewayRuntime> {
  const [{ createRiskControlServiceForRequest }, { createRiskControlPostgresStore }, { db }] =
    await Promise.all([
      import("../../composition/risk-agents"),
      import("../../adapters/risk-agents/postgres-store"),
      import("@repo/database"),
    ]);
  return {
    service: createRiskControlServiceForRequest(),
    store: createRiskControlPostgresStore({ db }),
    resolveTargetScope: createRiskActionTargetResolver(),
  };
}

// --- Gateway --------------------------------------------------------------

export function createRiskAgentToolGateway(
  dependencies: RiskAgentToolGatewayDependencies,
): RiskAgentToolGateway {
  async function recordStep(input: {
    runtime: RiskAgentGatewayRuntime;
    run: RiskAgentRunRecord;
    tool: string;
    callId: string;
    rawInput: unknown;
    startedAt: number;
    status: "ok" | "error";
    envelope: RiskToolEnvelope;
    errorCode: string | null;
  }): Promise<void> {
    try {
      await input.runtime.service.recordStep({
        runId: input.run.id,
        callId: input.callId,
        kind: "tool",
        name: input.tool,
        input: {
          ...redactedToolInput(input.tool, input.rawInput),
          // The raw input is never stored, but its canonical hash is what a
          // replay must match before a prior output is returned.
          inputHash: toolInputHash(input.rawInput),
        },
        output: capForStep(input.envelope),
        status: input.status,
        durationMs: Math.max(0, Date.now() - input.startedAt),
        error: input.errorCode,
      });
    } catch {
      // A run that completed or was cancelled while the tool ran can no longer
      // accept a step. The tool result is still returned; completion and
      // cancellation already emitted their own control events.
    }
  }

  async function deny(input: {
    runtime: RiskAgentGatewayRuntime;
    run: RiskAgentRunRecord;
    tool: string;
    callId: string;
    rawInput: unknown;
    startedAt: number;
    code: string;
    message: string;
    status: number;
  }): Promise<Response> {
    const envelope = capEnvelope({
      ok: false,
      error: { code: input.code, message: input.message },
    } satisfies RiskToolEnvelope);
    await recordStep({
      runtime: input.runtime,
      run: input.run,
      tool: input.tool,
      callId: input.callId,
      rawInput: input.rawInput,
      startedAt: input.startedAt,
      status: "error",
      envelope,
      errorCode: input.code,
    });
    return jsonResponse(input.status, envelope);
  }

  function dispatch(
    actions: RiskToolActions,
    tool: RiskAgentToolName,
    run: RiskAgentRunRecord,
    input: unknown,
  ): Promise<Record<string, unknown>> {
    switch (tool) {
      case "risk_get_case":
        return actions.getCase(run, input as RiskAgentToolInput["risk_get_case"]);
      case "risk_get_entity_links":
        return actions.getEntityLinks(run, input as RiskAgentToolInput["risk_get_entity_links"]);
      case "risk_get_policy":
        return actions.getPolicy(input as RiskAgentToolInput["risk_get_policy"]);
      case "risk_propose_action":
        return actions.proposeAction(run, input as RiskAgentToolInput["risk_propose_action"]);
      case "risk_request_human":
        return actions.requestHuman(run, input as RiskAgentToolInput["risk_request_human"]);
      case "risk_complete_run":
        return actions.completeRun(run, input as RiskAgentToolInput["risk_complete_run"]);
    }
  }

  /**
   * Resolve only the targets the scope guard cannot check from the run alone.
   * A missing resolver returns null, which the guard treats as a denial.
   */
  async function resolveTargetForScope(
    runtime: RiskAgentGatewayRuntime,
    run: RiskAgentRunRecord,
    targetType: string,
    targetId: string,
  ) {
    if (!runtime.resolveTargetScope) return null;
    const needsResolution =
      targetType === "wallet_hold" ||
      (targetType === "task" && targetId !== run.subjectId && targetId !== run.id) ||
      (run.tier === "tier3" && (targetType === "queue" || targetType === "case"));
    if (!needsResolution) return null;
    return await runtime.resolveTargetScope(targetType, targetId);
  }

  async function executeTool(
    runtime: RiskAgentGatewayRuntime,
    run: RiskAgentRunRecord,
    request: { tool: string; callId: string; input?: unknown },
  ): Promise<Response> {
    const startedAt = Date.now();
    const denyFor = (code: string, message: string, status: number) =>
      deny({
        runtime,
        run,
        tool: request.tool,
        callId: request.callId,
        rawInput: request.input,
        startedAt,
        code,
        message,
        status,
      });

    if (!isRiskAgentToolName(request.tool)) {
      return await denyFor("RISK_ACTION_NOT_ALLOWED", "Unknown risk agent tool", 403);
    }
    const tool = request.tool;

    if (run.status === "cancelled") {
      return errorResponse(409, "RISK_AGENT_RUN_CANCELLED", "The risk agent run is cancelled");
    }
    if (!(TOOL_CALLABLE_STATUSES as readonly string[]).includes(run.status)) {
      return errorResponse(409, "RISK_ACTION_STALE", "The risk agent run is not accepting tools");
    }

    // Idempotency: a replayed callId returns the recorded result only when it
    // names the same tool with the same canonical input; a mismatch is a 409
    // and never another tool's output. recordStep is keyed by (runId, callId).
    const inputHash = toolInputHash(request.input);
    const steps = await runtime.store.listSteps(run.id);
    const prior = steps.find((step) => step.callId === request.callId);
    if (prior) {
      const priorHash =
        isRecord(prior.input) && typeof prior.input.inputHash === "string"
          ? prior.input.inputHash
          : null;
      if (prior.name !== tool || priorHash !== inputHash) {
        return errorResponse(
          409,
          "RISK_ACTION_STALE",
          "The callId was already used with a different tool or input",
        );
      }
      return jsonResponse(200, replayStep(prior));
    }

    const control = await runtime.store.getState();
    if (!control.agentsEnabled) {
      return await denyFor("RISK_AGENT_DISABLED", "Risk agents are disabled", 403);
    }
    const tierEnabled = run.tier === "tier2" ? control.tier2Enabled : control.tier3Enabled;
    if (!tierEnabled) {
      return await denyFor("RISK_AGENT_DISABLED", `Risk agent ${run.tier} is disabled`, 403);
    }
    if (!tierAllowsTool(run.tier, tool)) {
      return await denyFor(
        "RISK_ACTION_NOT_ALLOWED",
        "This tool is not allowed for the run tier",
        403,
      );
    }
    // Wind-down calls must still land after a budget stop, so a partial
    // outcome and the human hand-off can be stored.
    const windDownTool = tool === "risk_complete_run" || tool === "risk_request_human";
    if (!windDownTool) {
      const budget = budgetExceeded({ budget: run.budget, usage: effectiveUsage(run) });
      if (budget.exceeded) {
        return await denyFor(
          "RISK_AGENT_BUDGET_EXCEEDED",
          `The run budget is exhausted (${budget.reason ?? "limit"})`,
          429,
        );
      }
      if (control.dailyBudgetMinor > 0 && control.spentTodayMinor >= control.dailyBudgetMinor) {
        return await denyFor(
          "RISK_AGENT_BUDGET_EXCEEDED",
          "The daily risk agent budget is exhausted",
          429,
        );
      }
    }

    const parsed = riskAgentToolInputSchemas[tool].safeParse(request.input ?? {});
    if (!parsed.success) {
      const detail = parsed.error.issues
        .slice(0, 5)
        .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
        .join("; ");
      return await denyFor("RISK_INVALID_INPUT", detail.slice(0, 300) || "Invalid tool input", 400);
    }

    if (tool === "risk_propose_action") {
      const input = parsed.data as RiskAgentToolInput["risk_propose_action"];
      if (!control.actionsEnabled) {
        return await denyFor("RISK_AGENT_DISABLED", "Risk actions are disabled", 403);
      }
      const definition = Object.hasOwn(RISK_ACTION_DEFINITIONS, input.actionType)
        ? RISK_ACTION_DEFINITIONS[input.actionType as RiskActionType]
        : undefined;
      if (!definition) {
        return await denyFor("RISK_ACTION_NOT_ALLOWED", "Unknown action type", 403);
      }
      if (!canAgentProposeAction({ definition, tier: run.tier, control })) {
        return await denyFor(
          "RISK_ACTION_NOT_ALLOWED",
          "The agent may not propose this action",
          403,
        );
      }
      try {
        const resolved = await resolveTargetForScope(
          runtime,
          run,
          input.targetType,
          input.targetId,
        );
        assertActionTargetInScope(run, input.targetType, input.targetId, resolved);
      } catch (error) {
        const mapped = mapToolError(error);
        return await denyFor(mapped.code, mapped.message, mapped.status);
      }
    }

    if (tool === "risk_request_human") {
      if (!control.actionsEnabled) {
        return await denyFor("RISK_AGENT_DISABLED", "Risk actions are disabled", 403);
      }
      const definition = RISK_ACTION_DEFINITIONS.request_human;
      if (!definition || !canAgentProposeAction({ definition, tier: run.tier, control })) {
        return await denyFor(
          "RISK_ACTION_NOT_ALLOWED",
          "The agent may not request a human task",
          403,
        );
      }
      try {
        assertActionTargetInScope(run, "task", run.subjectId ?? run.id);
      } catch (error) {
        const mapped = mapToolError(error);
        return await denyFor(mapped.code, mapped.message, mapped.status);
      }
    }

    const actions = createRiskToolActions(runtime);
    try {
      const data = await dispatch(actions, tool, run, parsed.data);
      const envelope = capEnvelope({ ok: true, data });
      await recordStep({
        runtime,
        run,
        tool,
        callId: request.callId,
        rawInput: request.input,
        startedAt,
        status: "ok",
        envelope,
        errorCode: null,
      });
      return jsonResponse(200, envelope);
    } catch (error) {
      const mapped = mapToolError(error);
      const envelope = capEnvelope({
        ok: false,
        error: { code: mapped.code, message: mapped.message },
      });
      await recordStep({
        runtime,
        run,
        tool,
        callId: request.callId,
        rawInput: request.input,
        startedAt,
        status: "error",
        envelope,
        errorCode: mapped.code,
      });
      return jsonResponse(mapped.status, envelope);
    }
  }

  async function handleToolRequest(request: Request): Promise<Response> {
    const auth = await authenticate(request, RISK_AGENT_TOOL_PATH);
    if (!auth.ok) return auth.response;

    const parsed = riskAgentToolRequestSchema.safeParse(parseJson(auth.body));
    if (!parsed.success) {
      return errorResponse(400, "RISK_GATEWAY_INVALID_REQUEST", "The tool request is invalid");
    }
    const runtime = await dependencies.loadRuntime();
    const run = await runtime.store.findActiveRunBySessionId(parsed.data.harnessSessionId);
    if (!run) {
      return errorResponse(
        404,
        "RISK_AGENT_RUN_NOT_FOUND",
        "No active risk agent run matches this session",
      );
    }
    return await executeTool(runtime, run, parsed.data);
  }

  async function handleLifecycleRequest(request: Request): Promise<Response> {
    const auth = await authenticate(request, RISK_AGENT_LIFECYCLE_PATH);
    if (!auth.ok) return auth.response;

    const parsed = riskAgentLifecycleRequestSchema.safeParse(parseJson(auth.body));
    if (!parsed.success) {
      return errorResponse(
        400,
        "RISK_GATEWAY_INVALID_REQUEST",
        "The lifecycle callback is invalid",
      );
    }
    const event = parsed.data;
    const runtime = await dependencies.loadRuntime();
    const run = await runtime.store.findActiveRunBySessionId(event.sessionId);
    if (!run) {
      // Unknown or already-terminal session: acknowledge so the harness is
      // never wedged by a callback, and keep the log free of identifiers.
      console.warn(
        `[risk-agent-lifecycle] ignored ${event.eventType.slice(0, 64)} for an inactive session`,
      );
      return jsonResponse(202, { ok: true });
    }

    try {
      if (event.eventType === "session.failed") {
        await runtime.service.failRun({
          runId: run.id,
          code: "HARNESS_SESSION_FAILED",
          message: "The harness session failed",
        });
      } else if (event.eventType === "message.completed") {
        // The explicit risk_complete_run tool is the source of truth; this is
        // the safety net. Never infer actions from the free-text finish reason.
        if (run.status === "running" || run.status === "waiting_approval") {
          if (run.outcome === null) {
            await runtime.service.failRun({
              runId: run.id,
              code: "AGENT_NO_OUTPUT",
              message: "The agent completed without a structured outcome",
            });
          }
        }
      }
    } catch (error) {
      // Idempotent reconciliation: a stale or already-terminal run is logged
      // and acknowledged, not retried forever.
      if (
        error instanceof RiskAgentError &&
        (error.code === "RISK_ACTION_STALE" || error.code === "RISK_AGENT_RUN_CANCELLED")
      ) {
        return jsonResponse(202, { ok: true });
      }
      console.error(
        "[risk-agent-lifecycle] reconciliation failed",
        error instanceof Error ? error.name : "unknown",
      );
    }
    return jsonResponse(202, { ok: true });
  }

  return { handleToolRequest, handleLifecycleRequest };
}

const defaultGateway = createRiskAgentToolGateway({ loadRuntime: loadDefaultRuntime });

export function handleRiskToolRequest(request: Request): Promise<Response> {
  return defaultGateway.handleToolRequest(request);
}

export function handleRiskLifecycleRequest(request: Request): Promise<Response> {
  return defaultGateway.handleLifecycleRequest(request);
}
