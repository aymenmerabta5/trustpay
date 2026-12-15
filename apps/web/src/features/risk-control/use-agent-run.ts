"use client";

import type { RiskControlTranslate } from "./translations";
import type { useAgentRunCommands } from "./use-agent-run-commands";
import type { useAgentRuns } from "./use-agent-runs";

/**
 * Contract consumed by the agents views. The screen composes the read model
 * (`useAgentRuns`) with the commands (`useAgentRunCommands`); neither half
 * returns this whole shape on its own.
 */
export type AgentRunViewProps = ReturnType<typeof useAgentRuns> &
  ReturnType<typeof useAgentRunCommands> & { translate: RiskControlTranslate };
