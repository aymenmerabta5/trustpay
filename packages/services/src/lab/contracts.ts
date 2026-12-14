import "server-only";

import type { LabScenarioCode } from "./pure";

export type { LabScenarioCode };

export interface LabActor {
  userId: string;
  role?: string | null;
}

export interface LabScenarioRecord {
  code: LabScenarioCode;
  label: string;
  description: string;
  /** Additive DTO field: rule codes / workflow expected to stop the attack. */
  expectedDefense: string;
}

export type LabRunStatus = "queued" | "running" | "completed" | "failed";

export interface LabRunRecord {
  id: string;
  scenario: string;
  status: string;
  targetUserId: string | null;
  /** Flat primitive record (frozen DTO); nested detail lives in run events. */
  outcome: Record<string, string | number | boolean | null> | null;
  defenseSummary: Record<string, string | number | boolean | null> | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
}

export interface LabRunEventRecord {
  id: string;
  labRunId: string;
  kind: string;
  actorUserId: string | null;
  message: string;
  /** Additive DTO field: flat step meta (decision, amountMinor, ruleCode...). */
  meta: Record<string, string | number | boolean | null>;
  createdAt: Date;
}

export interface LabDefenseRecord {
  scenario: string;
  defenseEnabled: boolean;
  challengeThreshold: number | null;
  holdThreshold: number | null;
}

export interface ResetLabInput {
  scenario?: LabScenarioCode;
}

export interface ResetLabResult {
  reset: boolean;
  walletsReset: number;
}

export interface RunScenarioInput {
  scenario: LabScenarioCode;
  targetUserId?: string;
  /**
   * When provided, the mapped risk rules are flipped to this state for the
   * run and restored afterwards (defense-off comparison runs). When
   * omitted, the persistent lab defense settings apply.
   */
  defenseEnabled?: boolean;
  config?: Record<string, string | number | boolean | null>;
}

export interface ListRunsInput {
  scenario?: LabScenarioCode;
  status?: string;
  limit?: number;
  cursor?: string;
}

export interface ListRunEventsInput {
  runId: string;
  limit?: number;
  cursor?: string;
}

export interface GetDefensesInput {
  scenario?: LabScenarioCode;
}

export interface UpdateDefensesInput {
  scenario: LabScenarioCode;
  defenseEnabled?: boolean;
  challengeThreshold?: number | null;
  holdThreshold?: number | null;
  config?: Record<string, string | number | boolean | null>;
}
