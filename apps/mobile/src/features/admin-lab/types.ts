import type { ApiClient } from "@/lib/orpc";

/** Attack-lab DTOs derived from the frozen lab procedures (type-only). */
export type LabScenario = Awaited<ReturnType<ApiClient["lab"]["listScenarios"]>>["items"][number];
export type LabRun = Awaited<ReturnType<ApiClient["lab"]["listRuns"]>>["items"][number];
export type LabRunEvent = Awaited<ReturnType<ApiClient["lab"]["listRunEvents"]>>["items"][number];
export type LabDefense = Awaited<ReturnType<ApiClient["lab"]["getDefenses"]>>["items"][number];

export type LabScenarioCode = LabScenario["code"];
export type LabDecision = "allowed" | "challenged" | "held" | "blocked";
export type LabVerdict = "stopped" | "succeeded" | "baseline_passed";

export interface LabComparison {
  scenario: LabScenarioCode;
  offRunId: string;
  onRunId: string;
}
