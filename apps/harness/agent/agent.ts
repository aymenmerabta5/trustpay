import { defineAgent } from "eve";
import type { LanguageModel } from "ai";
import { createOpenRouterLanguageModel } from "./lib/openrouter-model";

const GATEWAY_MODEL_ID = "anthropic/claude-sonnet-5";
const DEFAULT_CONTEXT_WINDOW_TOKENS = 1_000_000;

/**
 * A bare model id is routed through the Vercel AI Gateway. Deployments that
 * call a provider directly opt into that path with AGENT_MODEL_PROVIDER;
 * the adapter reads OPENROUTER_API_KEY lazily on each model call.
 */
function resolveModel(): LanguageModel {
  const provider = process.env.AGENT_MODEL_PROVIDER?.trim().toLowerCase();
  const modelId = process.env.AGENT_MODEL_ID?.trim();
  if (provider === "openrouter" && modelId) {
    return createOpenRouterLanguageModel({ modelId });
  }
  return GATEWAY_MODEL_ID;
}

function resolveContextWindowTokens(): number {
  const configured = Number.parseInt(process.env.AGENT_MODEL_CONTEXT_WINDOW_TOKENS ?? "", 10);
  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_CONTEXT_WINDOW_TOKENS;
}

export default defineAgent({
  model: resolveModel(),
  // Pinned so agent compilation never depends on an AI Gateway catalog fetch.
  modelContextWindowTokens: resolveContextWindowTokens(),
});
