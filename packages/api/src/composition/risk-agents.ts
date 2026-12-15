import "server-only";
import { db } from "@repo/database";
import {
  RiskAgentError,
  createRiskControlService,
  type RiskActionExecutor,
  type RiskAgentDispatcher,
} from "@repo/services/risk/agents";
import { createRiskControlPostgresStore } from "../adapters/risk-agents/postgres-store";

// Composition of the Mission Control service for one request.
//
// Phase 1/2 of the control plane ships the durable ledger, the human approval
// gateway and the kill-switch state. The harness dispatcher and the action
// executor are deliberately unavailable here: they must fail loudly with a
// typed error instead of pretending a run was dispatched or an action executed.
// The real adapters replace these two objects in a later phase.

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

/** Fails closed: no allowlisted action is executed or revoked in this phase. */
const unavailableExecutor: RiskActionExecutor = {
  async execute() {
    throw new RiskAgentError(
      "RISK_ACTION_NOT_ALLOWED",
      "Risk action execution is not available in this deployment",
    );
  },
  async revoke() {
    throw new RiskAgentError(
      "RISK_ACTION_NOT_ALLOWED",
      "Risk action revocation is not available in this deployment",
    );
  },
};

export function createRiskControlServiceForRequest() {
  return createRiskControlService({
    store: createRiskControlPostgresStore({ db }),
    dispatcher: unavailableDispatcher,
    executor: unavailableExecutor,
    clock: { now: () => new Date() },
    ids: { id: () => crypto.randomUUID() },
    promptVersion: promptVersion(),
    model: modelId(),
    policyVersion: policyVersion(),
  });
}
