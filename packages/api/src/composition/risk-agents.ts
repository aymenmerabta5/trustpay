import "server-only";
import { db } from "@repo/database";
import { canonicalJson, sha256Hex } from "@repo/services/risk";
import {
  RiskAgentError,
  createRiskControlService,
  type RiskAgentDispatcher,
  type RiskControlEventSink,
  type RiskControlStore,
} from "@repo/services/risk/agents";
import { createRiskActionExecutor } from "../adapters/risk-agents/action-executor";
import { createRiskControlPostgresStore } from "../adapters/risk-agents/postgres-store";

// Composition of the Mission Control service for one request.
//
// The durable ledger, the human approval gateway, the kill-switch state and
// the allowlisted action executor are real. The harness dispatcher is still
// unavailable here: it fails loudly with a typed error instead of pretending a
// run was dispatched.

const DEFAULT_PROMPT_VERSION = "risk-control/v1";
const DEFAULT_POLICY_VERSION = "risk-control-policy/v1";

function promptVersion(): string {
  return process.env.RISK_AGENT_PROMPT_VERSION?.trim() || DEFAULT_PROMPT_VERSION;
}

function policyVersion(): string {
  return process.env.RISK_AGENT_POLICY_VERSION?.trim() || DEFAULT_POLICY_VERSION;
}

function modelId(): string | null {
  return process.env.RISK_AGENT_MODEL?.trim() || null;
}

/** Fails closed: no run is ever dispatched until the risk channel is wired. */
const unavailableDispatcher: RiskAgentDispatcher = {
  async dispatch() {
    throw new RiskAgentError(
      "RISK_AGENT_DISABLED",
      "Risk agent dispatch is not available in this deployment",
    );
  },
  async cancel() {
    throw new RiskAgentError(
      "RISK_AGENT_DISABLED",
      "Risk agent cancellation is not available in this deployment",
    );
  },
};

/**
 * The executor persists its own control events; this deployment has no SSE
 * bridge to fan them out further. The port stays explicit so the missing
 * fan-out is visible instead of being hidden inside the executor.
 */
const noControlEventFanout: RiskControlEventSink = {
  async record(event) {
    // Already persisted by the executor; nothing else observes it here.
    void event;
  },
};

/** Canonical bytes, so key order never changes the proposal/approval hash. */
export function hashRiskActionPayload(payload: Readonly<Record<string, unknown>>): string {
  return sha256Hex(canonicalJson(payload));
}

/**
 * `executeApproved` marks an action executed after the owning service ran, but
 * ignores a null conditional update. A lost receipt is a failed execution, not
 * a success: surface it so the run records `failed` instead.
 */
export function guardExecutionReceipt(store: RiskControlStore): RiskControlStore {
  return {
    ...store,
    async updateAction(input) {
      const updated = await store.updateAction(input);
      if (!updated && input.patch.status === "executed") {
        throw new RiskAgentError(
          "RISK_ACTION_STALE",
          "The execution receipt could not be persisted",
        );
      }
      return updated;
    },
  };
}

export function createRiskControlServiceForRequest() {
  return createRiskControlService({
    store: guardExecutionReceipt(createRiskControlPostgresStore({ db })),
    dispatcher: unavailableDispatcher,
    executor: createRiskActionExecutor({ db, events: noControlEventFanout }),
    clock: { now: () => new Date() },
    ids: { id: () => crypto.randomUUID() },
    // proposeAction requires an explicit hasher; the approval path must hash
    // the same canonical payload bytes.
    hashPayload: hashRiskActionPayload,
    promptVersion: promptVersion(),
    model: modelId(),
    policyVersion: policyVersion(),
  });
}
